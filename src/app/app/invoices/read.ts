import { dayProblemText } from '@/components/ui/date/problem-text';
import type { goods, Party } from '@/lib/invoices/common';
import type { CurrencyCode } from '@/lib/money';
import { parsePhone } from '@/lib/phone';
import { stepOf } from '@/lib/shop/pricing';
import { parseDay, type Calendar, type Day } from '@/lib/time';
import type { z } from 'zod';
import { FieldProblem, type Reader } from '../products/work';

// What a person has typed into the forms of the papers. The services check it once more.

/** An empty field is null. */
export function dayFrom(read: Reader, name: string, calendar: Calendar): Day | null {
  const found = parseDay(read.text(name), calendar);
  if (found.ok) return found.day;
  if (found.reason === 'empty') return null;
  const { reason } = found;
  throw new FieldProblem(name, 'ui.date.problems.no_such_day', (t) =>
    dayProblemText(t, reason, calendar),
  );
}
export function phoneFrom(read: Reader, name = 'phone'): string {
  const typed = read.text(name);
  if (!typed) return '';
  const phone = parsePhone(typed);
  if (!phone.ok) throw new FieldProblem(name, 'validation.phone.invalid');
  return phone.e164;
}
const signsFrom = (read: Reader, name: string, most: number): string => {
  const plain = (read.code(name) ?? '').replace(/[\s-]/g, '');
  if (!/^[\dA-Za-z]*$/.test(plain) || plain.length > most)
    throw new FieldProblem(name, 'shop.problems.number');
  return plain;
};
/** Who stands on the paper. The name of the seller may stay empty. */
export const partyFrom = (read: Reader, mayBeNameless = false): Party => {
  if (!mayBeNameless && !read.text('name')) throw new FieldProblem('name', 'validation.required');
  return {
    name: read.text('name'),
    phone: phoneFrom(read),
    nationalId: signsFrom(read, 'nationalId', 16),
    economicCode: signsFrom(read, 'economicCode', 16),
    address: read.text('address'),
    postalCode: signsFrom(read, 'postalCode', 12),
  };
};

const MOST = 100;
type Goods = z.input<typeof goods>;
/** The lines of the form. One that nobody has filled in does not count. */
export function linesFrom(read: Reader, currency: CurrencyCode): Goods {
  const all: Goods = [];
  for (let index = 0; index < MOST && read.has(`title-${index}`); index += 1) {
    const [title, price] = [`title-${index}`, `price-${index}`];
    if (!read.text(title) && !read.text(price)) continue;
    if (!read.text(title)) throw new FieldProblem(title, 'validation.required');
    const quantity = read.count(`quantity-${index}`);
    if (quantity < 1 || quantity > 999_999)
      throw new FieldProblem(`quantity-${index}`, 'shop.problems.number');
    const unitPrice = read.money(price, currency);
    if (unitPrice % stepOf(currency) !== 0n) throw new FieldProblem(price, 'shop.problems.amount');
    const taxRate = read.mayBe(`tax-${index}`, read.percent) ?? 0;
    if (taxRate < 0 || taxRate > 10_000)
      throw new FieldProblem(`tax-${index}`, 'shop.problems.percent');
    all.push({
      title: read.text(title),
      variantId: read.text(`variant-${index}`) || null,
      unit: read.text(`unit-${index}`),
      quantity,
      unitPrice,
      taxRate,
      taxIncluded: read.text(`inside-${index}`) === 'yes',
    });
  }
  if (!all.length) throw new FieldProblem('title-0', 'validation.required');
  return all;
}

/** The discount and the cost of sending under the lines. */
export function costsFrom(read: Reader, currency: CurrencyCode) {
  const kind = read.text('handKind');
  const value =
    kind === 'percent'
      ? BigInt(read.percent('handValue'))
      : kind === 'amount'
        ? read.money('handValue', currency)
        : 0n;
  if (kind && (value <= 0n || (kind === 'percent' && value > 10_000n)))
    throw new FieldProblem('handValue', 'shop.problems.percent');
  return {
    hand: value > 0n ? { kind: kind as 'percent' | 'amount', value } : null,
    shipping: read.mayBe('shipping', (name) => read.money(name, currency)) ?? 0n,
  };
}
