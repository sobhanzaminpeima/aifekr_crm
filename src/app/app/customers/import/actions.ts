'use server';
import { z } from 'zod';
import { notFound, redirect } from 'next/navigation';
import { spend } from '@/lib/accounts/heavy';
import { requireMember } from '@/lib/accounts/server';
import { isForPilot } from '@/lib/developer';
import { withTenant, databaseNow } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { problemText } from '@/app/app/products/work';

import { AppError } from '@/lib/errors';
import { authorize } from '@/lib/access';
import { dayIn } from '@/lib/time';
import {
  FIELDS,
  savedMappingSchema,
  type DatePlan,
  type AmountUnit,
  type Field,
} from '@/lib/import';
import { prepareImport } from '@/lib/crm/prepare-import';
import {
  savePreview,
  requestImport,
  undoImport,
  importById,
  choice,
} from '@/lib/crm/import-service';
import { zoneFor } from '../../deals/work';
import { readForm } from '@/lib/http/read-form';

const revision = z.strictObject({
  id: z.uuid(),
  version: z.coerce.number().int().positive(),
  confirm: z.literal('yes'),
});
const encoding = z.enum(['utf-8', 'utf-16le', 'utf-16be', 'windows-1256']);
export type Inspection = {
  headers: string[];
  fields: [number, Field][];
  questions: { column: number; kind: 'amount_unit' | 'yearLast' | 'twoDigitYear' }[];
};
export async function intake(
  businessId: string,
  mode: 'inspect' | 'preview' | 'start' | 'undo',
  form: FormData,
): Promise<{ message?: string; inspection?: Inspection }> {
  if (!isForPilot()) notFound();
  const t = await getT();
  const member = await requireMember();
  if (member.businessId !== businessId) return { message: t('ui.noPermission.title') };
  const context = { businessId, actor: { type: 'user' as const, id: member.person.userId } };
  let id: string;
  try {
    if (mode === 'start' || mode === 'undo') {
      const data = readForm(revision, form);
      id = data.id;
      await withTenant(context, (s) =>
        mode === 'start'
          ? requestImport(s, data.id, data.version, true)
          : undoImport(s, data.id, data.version, true),
      );
    } else {
      await spend(member.person.userId, 'import');
      const file = form.get('file');
      if (!(file instanceof File) || file.size >= 900000)
        throw new AppError('import.file_too_large');
      const format = z
        .enum(['xlsx', 'csv', 'vcf'])
        .parse(file.name.split('.').at(-1)?.toLowerCase());
      const { today, saved } = await withTenant(context, async (s) => {
        for (const key of [
          'data.import',
          'customer.edit',
          'customer.view',
          'customer.contact_details',
        ] as const)
          await authorize(s, key);
        const prior = form.get('prior');
        return {
          today: dayIn(await databaseNow(s.tx), await zoneFor(s)),
          saved:
            prior && mode === 'inspect'
              ? savedMappingSchema.parse((await importById(s, z.uuid().parse(prior))).mapping)
              : undefined,
        };
      });
      const mapping = new Map<number, Field>(),
        dates = new Map<number, DatePlan>(),
        units = new Map<number, AmountUnit>();
      for (const [k, v] of form) {
        const key = /^(field|amount_unit|yearLast|twoDigitYear)-(\d{1,3})$/.exec(k);
        if (!key || !v) continue;
        const index = Number(key[2]);
        const date = dates.get(index) ?? {};
        switch (key[1]) {
          case 'field':
            mapping.set(index, z.enum(FIELDS).parse(v));
            break;
          case 'amount_unit':
            units.set(index, z.enum(['toman', 'rial']).parse(v));
            break;
          case 'yearLast':
            dates.set(index, { ...date, yearLast: z.enum(['dmy', 'mdy']).parse(v) });
            break;
          case 'twoDigitYear': {
            const [calendar, order] = String(v).split('-');
            dates.set(index, {
              ...date,
              twoDigitYear: {
                calendar: z.enum(['jalali', 'gregorian']).parse(calendar),
                order: z.enum(['mdy', 'dmy', 'ymd']).parse(order),
              },
            });
            break;
          }
        }
      }
      const preview = await prepareImport(
        {
          bytes: new Uint8Array(await file.arrayBuffer()),
          format,
          encoding: form.get('encoding') ? encoding.parse(form.get('encoding')) : undefined,
        },
        { today },
        {
          mapping: mode === 'preview' && format !== 'vcf' ? mapping : undefined,
          saved,
          answers: { dates, units },
        },
      );
      if (mode === 'inspect' || preview.questions.length)
        return {
          inspection: {
            headers: preview.headers,
            fields: preview.mapping?.columns.map((c) => [c.column, c.field]) ?? [],
            questions: preview.questions.map((q) => ({
              column: q.column,
              kind: q.kind === 'date_reading' ? q.doubt : q.kind,
            })),
          },
        };
      if (format !== 'vcf' && !mapping.size) throw new AppError('import.mapping');
      id = (
        await withTenant(context, (s) =>
          savePreview(
            s,
            z.uuid().parse(form.get('branchId')),
            choice.parse(form.get('policy')),
            preview,
          ),
        )
      ).id;
    }
  } catch (e) {
    if (e instanceof z.ZodError) return { message: t('crm.uploadFail') };
    if (!(e instanceof AppError)) throw e;
    if (e.code.startsWith('plan.')) return { message: problemText(e, t) ?? t('crm.uploadFail') };
    return {
      message: t(
        e.code === 'access.denied'
          ? 'ui.noPermission.title'
          : e.code === 'crm.conflict'
            ? 'crm.conflict'
            : 'crm.uploadFail',
      ),
    };
  }
  redirect('/app/customers/import?id=' + id);
}
