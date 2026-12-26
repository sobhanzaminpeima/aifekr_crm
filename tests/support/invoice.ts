import type { Client } from 'pg';
import type { Database, TenantScope } from '@/lib/db';
import type { Proof } from '@/lib/accounts/proof';
import { createInvoice, invoiceById, issueInvoice, type DraftInput } from '@/lib/invoices/invoices';
import { newShop } from './shop';

export const proofOf = (userId: string) => ({ userId }) as unknown as Proof;

/** A shop with a customer, and short ways to write and read its invoices. Prices are in rials. */
export async function newOffice(db: Database, owner: Client) {
  const shop = await newShop(db, owner);
  const { as, boss } = shop;
  const contactId = (await shop.customer()).id;
  const run = <T>(work: (s: TenantScope) => Promise<T>) => as(boss, work);
  const line = (unitPrice: bigint, quantity = 1, title = 'خدمات') => ({
    title,
    quantity,
    unitPrice,
  });
  const draft = (more: Partial<DraftInput> = {}): DraftInput => ({
    contactId,
    buyer: { name: 'مشتری نمونه' },
    lines: [line(1_000_000n)],
    ...more,
  });
  const issued = async (more: Partial<DraftInput> = {}) => {
    const made = await run((s) => createInvoice(s, draft(more)));
    return run((s) => issueInvoice(s, { id: made.id, version: made.version }));
  };
  const read = (id: string, who = boss) => as(who, (s) => invoiceById(s, id));
  const at = async (id: string) => ({ id, version: (await read(id)).version });
  return { ...shop, contactId, run, line, draft, issued, read, at };
}
export type Office = Awaited<ReturnType<typeof newOffice>>;

type Visit = { merchant: string; amount: number; status: string; refId: number };
/**
 * The gateway of Zarinpal as its documentation describes it: the same addresses, fields and codes,
 * all in the memory of the test.
 */
export function fakeZarinpal(merchants: readonly string[]) {
  const visits = new Map<string, Visit>();
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  let down: string | null = null;
  let lost: string | null = null;
  let refusal: number | null = null;
  const good = (data: object) => Response.json({ data, errors: [] });
  const bad = (code: number, status = 401, validations: object[] = []) =>
    Response.json({ data: [], errors: { code, message: 'x', validations } }, { status });
  const answer = (method: string, body: Record<string, unknown>): Response => {
    const merchant = String(body.merchant_id);
    if (!merchants.includes(merchant)) return bad(-10);
    if (method === 'request' && refusal !== null) return bad(refusal);
    if (method === 'request') {
      const reference = 'S' + crypto.randomUUID().replaceAll('-', '').padStart(35, '0');
      visits.set(reference, {
        merchant,
        amount: Number(body.amount),
        status: 'IN_BANK',
        refId: visits.size + 1000,
      });
      return good({ code: 100, message: 'Success', authority: reference, fee_type: 'Merchant' });
    }
    const visit = visits.get(String(body.authority));
    if (!visit) return bad(-54);
    if (visit.merchant !== merchant) return bad(-53);
    if (method === 'inquiry') return good({ code: 100, message: 'Success', status: visit.status });
    if (visit.status === 'VERIFIED') return good({ code: 101, ref_id: visit.refId });
    if (visit.status !== 'PAID') return bad(-51);
    if (visit.amount !== Number(body.amount)) return bad(-50);
    visit.status = 'VERIFIED';
    return good({ code: 100, ref_id: visit.refId, card_pan: '502229******5995' });
  };
  const request = (async (url: string, init: RequestInit) => {
    const method = /\/pg\/v4\/payment\/(\w+)\.json$/.exec(url)![1]!;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ method, body });
    if (down === method || down === 'all') throw new TypeError('fetch failed');
    const said = answer(method, body);
    // The bank has worked and nobody has heard the answer.
    if (lost === method) throw new DOMException('timeout', 'TimeoutError');
    return said;
  }) as typeof fetch;
  return {
    request,
    calls,
    visits,
    /** What the buyer does at the bank. */
    pay: (reference: string) => void (visits.get(reference)!.status = 'PAID'),
    cancel: (reference: string) => void (visits.get(reference)!.status = 'FAILED'),
    fail: (method: string | null) => void (down = method),
    /** Every new payment is answered with this code. */
    refuse: (code: number | null) => void (refusal = code),
    lose: (method: string | null) => void (lost = method),
  };
}
