'use server';

import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { spend } from '@/lib/accounts/heavy';
import { requireMember } from '@/lib/accounts/server';
import { authorize } from '@/lib/access';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import {
  importRules,
  lastColumns,
  requestProductImport,
  saveProductPreview,
} from '@/lib/shop/import';
import {
  PRODUCT_FIELDS,
  readProductFile,
  type ProductColumn,
  type ProductField,
} from '@/lib/shop/import-read';
import { readSetting } from '@/lib/shop/setting';
import { problemText, reader, shopWork } from '../work';

/** Next.js takes at most one megabyte in one action. */
const MAX_BYTES = 900_000;
const encoding = z.enum(['utf-8', 'utf-16le', 'utf-16be', 'windows-1256']);

export type ProductInspection = {
  headers: string[];
  fields: [column: number, field: ProductField][];
  asksUnit: boolean;
  remembered: boolean;
};

/** Reads the file: first to ask what its columns mean, then to show what would happen. */
export async function readGoods(
  business: string,
  mode: 'inspect' | 'preview',
  form: FormData,
): Promise<{ message?: string; inspection?: ProductInspection }> {
  if (!isForPilot()) notFound();
  const t = await getT();
  const member = await requireMember();
  if (member.businessId !== business) return { message: t('ui.noPermission.title') };
  const context = {
    businessId: business,
    actor: { type: 'user' as const, id: member.person.userId },
  };
  let id: string;
  try {
    await spend(member.person.userId, 'import');
    const file = form.get('file');
    if (!(file instanceof File) || file.size > MAX_BYTES)
      throw new AppError('import.file_too_large');
    const format = z.enum(['xlsx', 'csv']).parse(file.name.split('.').at(-1)?.toLowerCase());
    const { currency, saved } = await withTenant(context, async (scope) => {
      await authorize(scope, 'data.import');
      return { currency: (await readSetting(scope)).currency, saved: await lastColumns(scope) };
    });
    const columns: ProductColumn[] = [];
    for (const [key, value] of form) {
      const column = /^field-(\d{1,3})$/.exec(key)?.[1];
      if (column && value)
        columns.push({ column: Number(column), field: z.enum(PRODUCT_FIELDS).parse(value) });
    }
    const read = await readProductFile(
      {
        bytes: new Uint8Array(await file.arrayBuffer()),
        format,
        encoding: form.get('encoding') ? encoding.parse(form.get('encoding')) : undefined,
      },
      {
        currency,
        unit: z
          .enum(['toman', 'rial'])
          .nullable()
          .parse(form.get('unit') || null),
      },
      mode === 'preview' ? { columns } : { saved },
    );
    if (mode === 'inspect' || read.asksUnit)
      return {
        inspection: {
          headers: read.headers,
          fields: read.columns.map(({ column, field }) => [column, field]),
          asksUnit: read.asksUnit,
          remembered: mode === 'inspect' && saved.length > 0,
        },
      };
    const rules = importRules.parse({ stock: form.get('stock'), status: form.get('status') });
    id = (await withTenant(context, (scope) => saveProductPreview(scope, rules, read))).id;
  } catch (error) {
    if (error instanceof z.ZodError) return { message: t('shop.problems.file') };
    const message = problemText(error, t);
    if (message) return { message };
    if (error instanceof AppError && error.code === 'limit.reached')
      return { message: t('ui.form.failed') };
    throw error;
  }
  redirect('/app/products/import?id=' + id);
}

export async function startGoods(business: string, data: FormData): Promise<FormResult> {
  return shopWork(business, async (scope) => {
    const { id, version } = reader(data).revision();
    await requestProductImport(scope, { id, version });
    return '/app/products/import?id=' + id;
  });
}
