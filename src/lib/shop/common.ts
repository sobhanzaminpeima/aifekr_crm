import { z } from 'zod';
import { type Action } from '@/lib/access';
import { requireModule } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency, type CurrencyCode } from '@/lib/money';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { isPrice } from './pricing';

/** Every change of a person in the shop: the right, the lock of the business, and the module. */
export async function begin(scope: TenantScope, action: Action) {
  const found = await startWork(scope, action);
  await requireModule(scope, 'shop');
  return found;
}
/** Every page and every list. */
export async function look(scope: TenantScope, action: Action) {
  const found = await startReading(scope, action);
  await requireModule(scope, 'shop');
  return found;
}

export const line = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform(cleanLine)
    .pipe(z.string().min(1).max(max));
export const mayBeLine = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform(cleanLine)
    .pipe(z.string().max(max));
export const lines = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform(cleanText)
    .pipe(z.string().max(max));
/** Letters, digits and signs that every scanner and every sheet keeps. */
export const code = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((text) => cleanLine(text).toUpperCase())
    .pipe(z.string().regex(new RegExp(`^[A-Z0-9][A-Z0-9._/-]{0,${max - 1}}$`)));
export const amount = z.bigint().nonnegative();

export function currencyOf(text: string): CurrencyCode {
  if (!isCurrency(text)) throw new AppError('shop.amount');
  return text;
}
/** Refuses parts of a toman and amounts that no order could hold. */
export function price(value: bigint, currency: CurrencyCode): bigint {
  if (!isPrice(value, currency)) throw new AppError('shop.amount');
  return value;
}
/** An amount in the log, which a person reads as money. */
export const audited = (value: bigint | null, currency: string): string | null =>
  value === null ? null : `${currency} ${value}`;
/** What an assistant may ask for. It says how many of what, and never what it costs. */
export const orderLines = z
  .array(z.strictObject({ variantId: z.uuid(), quantity: z.int().min(1).max(99) }))
  .min(1)
  .max(20);
