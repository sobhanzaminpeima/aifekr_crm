import { databaseNow, type TenantScope } from '@/lib/db';
import { todayOf } from './common';
import { contractById } from './contracts';
import { invoiceById } from './invoices';
import {
  contractFile,
  dayText,
  numberText,
  paperFile,
  type Paper,
  type PaperLine,
  type Place,
} from './paper';
import { quoteById } from './quotes';
import { moneySetting, sellerOf } from './setting';
import { numberOf } from './settle';

// What stands on a paper is read in a transaction; the file is made after it, because that takes time.

export type Ready = { name: string; make: () => Promise<Buffer> };
type Line = Omit<PaperLine, 'unit'> & { unit: string | null };
const plain = (lines: Line[]): PaperLine[] =>
  lines.map((one) => ({ ...one, unit: one.unit ?? '' }));

async function placeOf(scope: TenantScope): Promise<Place & { footer: string }> {
  const { region, calendar } = await todayOf(scope);
  return { region, calendar, footer: (await moneySetting(scope)).footer };
}

export async function invoiceFile(scope: TenantScope, id: string): Promise<Ready> {
  const row = await invoiceById(scope, id);
  const { footer, ...place } = await placeOf(scope);
  const number = numberOf(row);
  const facts: Paper['facts'] = [];
  if (row.issuedOn) facts.push({ key: 'day', value: dayText(row.issuedOn, place) });
  if (row.kind === 'invoice' && row.dueOn)
    facts.push({ key: 'dueOn', value: dayText(row.dueOn, place) });
  if (row.source) facts.push({ key: 'of', value: numberText(numberOf(row.source), place) });
  if (row.reason) facts.push({ key: 'reason', value: row.reason });
  const paper: Paper = {
    kind: row.kind,
    isDraft: row.status === 'draft',
    number: numberText(number, place),
    title: '',
    facts,
    seller: row.seller,
    buyer: row.buyer,
    currency: row.currency,
    lines: plain(row.lines),
    subtotal: row.subtotal,
    discountTotal: row.discountTotal,
    taxTotal: row.taxTotal,
    shipping: row.shipping,
    total: row.total,
    note: row.note,
    footer,
  };
  const date = row.issuedAt ?? (await databaseNow(scope.tx));
  return {
    name: `${row.kind}-${number || 'draft'}.pdf`,
    make: () => paperFile(paper, place, date),
  };
}

export async function quoteFile(scope: TenantScope, id: string, round?: number): Promise<Ready> {
  const row = await quoteById(scope, id, round);
  const { footer, ...place } = await placeOf(scope);
  const { shown } = row;
  const date = shown.sentAt ?? (await databaseNow(scope.tx));
  const paper: Paper = {
    kind: 'quote',
    isDraft: !shown.sentAt,
    number: numberText(row.number, place),
    title: row.title,
    facts: [
      { key: 'validUntil', value: dayText(shown.validUntil, place) },
      ...(row.round > 1 ? [{ key: 'round' as const, value: numberText(shown.round, place) }] : []),
    ],
    seller: row.seller,
    buyer: shown.buyer,
    currency: row.currency,
    lines: plain(shown.lines),
    subtotal: shown.subtotal,
    discountTotal: shown.discountTotal,
    taxTotal: shown.taxTotal,
    shipping: shown.shipping,
    total: shown.total,
    note: shown.note,
    footer,
  };
  return {
    name: `quote-${row.number}-${shown.round}.pdf`,
    make: () => paperFile(paper, place, date),
  };
}

export async function contractPaper(
  scope: TenantScope,
  id: string,
  round?: number,
): Promise<Ready> {
  const row = await contractById(scope, id, round);
  const place = await placeOf(scope);
  const { shown } = row;
  const date = shown.sentAt ?? (await databaseNow(scope.tx));
  const { name: seller } = await sellerOf(scope);
  const paper = {
    number: numberText(row.number, place),
    title: row.title,
    round: shown.round,
    isDraft: !shown.sentAt,
    text: shown.text,
    seller,
  };
  return {
    name: `contract-${row.number}-${shown.round}.pdf`,
    make: () => contractFile(paper, place, date),
  };
}
