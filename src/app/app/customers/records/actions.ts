'use server';
import { z } from 'zod';
import { notFound, redirect } from 'next/navigation';
import { isForDevelopers } from '@/lib/developer';
import { withTenant } from '@/lib/db';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { AppError } from '@/lib/errors';
import { calendarOf, readDay } from '@/lib/time';
import { defineKind, fieldTypes, saveEntry, rememberView, kinds } from '@/lib/crm/custom';

export async function submitRecord(
  businessId: string,
  mode: 'define' | 'record' | 'view',
  form: FormData,
) {
  if (!isForDevelopers()) notFound();
  const member = await requireMember();
  const t = await getT();
  if (businessId !== member.businessId) return { message: t('ui.noPermission.title') };
  let path: string;
  try {
    const get = (name: string) => z.string().max(2000).parse(form.get(name));
    path = await withTenant(
      { businessId, actor: { type: 'user', id: member.person.userId } },
      async (s) => {
        if (mode === 'define') {
          const fields = form.getAll('index').map((value) => {
            const key = z
              .string()
              .regex(/^\d{1,5}$/)
              .parse(value);
            const type = z.enum(fieldTypes).parse(get('type' + key));
            return {
              type,
              label: get('label' + key),
              restricted: form.has('restricted' + key),
              choices: type === 'choice' ? get('choices' + key).split(/[,،]/u) : [],
            };
          });
          const { id } = await defineKind(s, {
            name: get('name'),
            single: form.has('single'),
            fields,
          });
          return '/app/customers/records?kind=' + id;
        }
        const kindId = z.uuid().parse(get('kindId'));
        if (mode === 'view') {
          const id = await rememberView(
            s,
            { kindId, field: get('field'), term: get('term') },
            get('name'),
          );
          return '/app/customers/records?view=' + id;
        }
        if (mode !== 'record') throw new AppError('access.denied');
        const contactId = z.uuid().parse(get('contactId'));
        const kind = (await kinds(s)).find((k) => k.id === kindId);
        if (!kind) throw new AppError('access.denied');
        const data: Record<string, string> = {};
        for (const field of kind.fields) {
          if (!form.has(field.key)) continue;
          const raw = get(field.key);
          if (field.type === 'date') {
            const day = readDay(raw, calendarOf(t.locale));
            if (!day.ok) throw new AppError('crm.invalid');
            data[field.key] = day.day ?? '';
          } else data[field.key] = raw;
        }
        await saveEntry(s, {
          contactId,
          kindId,
          data,
          ...(form.has('id') ? { id: get('id'), version: Number(get('version')) } : {}),
        });
        return '/app/customers/' + contactId + '?saved=1';
      },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return { message: t('crm.recordInvalid') };
    if (!(e instanceof AppError)) throw e;
    if (e.code === 'crm.conflict') return { message: t('crm.conflict') };
    if (e.code === 'access.denied') return { message: t('ui.noPermission.title') };
    if (['crm.invalid', 'not_found'].includes(e.code)) return { message: t('crm.recordInvalid') };
    throw e;
  }
  redirect(path);
}
