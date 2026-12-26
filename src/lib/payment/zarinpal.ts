import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import { AppError } from '@/lib/errors';
import { toExactNumber, type Money } from '@/lib/money';
import { HOST } from './hosts';
import type { PaymentProvider, Run, Visit } from '.';

// Zarinpal, version 4 of its gateway, by its own documentation:
// https://www.zarinpal.com/docs/paymentGateway/ (read on 26 December 2026).
// Amounts go in rials, always with the currency. A paid visit counts only after `verify`; what is not
// verified goes back to the buyer by itself. `inquiry` only looks and never replaces `verify`.

export type ZarinpalMode = 'off' | 'sandbox' | 'live';
export const zarinpalMode = (env: Record<string, string | undefined>): ZarinpalMode =>
  env.CRM_ZARINPAL === 'live' || env.CRM_ZARINPAL === 'sandbox' ? env.CRM_ZARINPAL : 'off';
/** Payments of the sandbox can never be taken for real ones, also after the switch is turned. */
export const zarinpalName = (mode: 'sandbox' | 'live') =>
  mode === 'live' ? 'zarinpal' : 'zarinpal-sandbox';

export const ACCOUNT_PURPOSE = 'payment-account';

/** The limits of one payment, in rials. Above, it has to be paid in parts. */
export const LEAST = 1_000n;
export const MOST = 1_000_000_000n;

const PAID = 100;
const PAID_BEFORE = 101;
const OTHER_AMOUNT = -50;
/** The visit is over or was never paid. */
const NOT_PAID = [-51, -54, -55];
/** Wrong or closed merchant id, wrong address of this server or of the return. */
const ACCOUNT = [-10, -11, -14, -15, -16, -17, -18, -19];
const VALIDATION = -9;

// 36 signs. Not every one of them is a UUID of a known version.
const merchant = z.guid();
export const readMerchant = (text: string): string | null => {
  const found = merchant.safeParse(text.trim().toLowerCase());
  return found.success ? found.data : null;
};

const reply = z.object({
  data: z.unknown(),
  errors: z.unknown(),
});
const coded = z.object({ code: z.coerce.number().int() }).loose();
type Said = { code: number; data: Record<string, unknown>; fields: string[] };
type Fetch = typeof fetch;

/** What Zarinpal answers, or null when it does not, or says something that we do not know. */
async function ask(
  request: Fetch,
  mode: 'sandbox' | 'live',
  method: string,
  body: object,
): Promise<Said | null> {
  try {
    const answer = await request(`${HOST[mode]}/pg/v4/payment/${method}.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    // Errors come with 4xx and the same shape. Behind 5xx nothing is certain.
    if (answer.status >= 500) return null;
    const text = await answer.text();
    if (text.length > 100_000) return null;
    const { data, errors } = reply.parse(JSON.parse(text));
    const good = coded.safeParse(data);
    if (good.success) return { code: good.data.code, data: good.data, fields: [] };
    const bad = coded.safeParse(errors);
    if (!bad.success) return null;
    const { validations } = bad.data;
    const fields = Array.isArray(validations)
      ? validations.flatMap((one) => (one && typeof one === 'object' ? Object.keys(one) : []))
      : validations && typeof validations === 'object'
        ? Object.keys(validations)
        : [];
    return { code: bad.data.code, data: {}, fields };
  } catch {
    // Never the reason: the text of an error could hold the merchant id.
    return null;
  }
}

/** Sandbox and live have the same form; the first sign differs. */
const authority = z.string().regex(/^[AS][0-9A-Za-z]{35}$/);

type Begin = { merchantId: string; amount: bigint; title: string; page: string; order: string };
type Begun =
  | { ok: true; reference: string; url: string }
  | { ok: false; why: 'account' | 'amount' | 'unreachable' };
async function begin(
  request: Fetch,
  mode: 'sandbox' | 'live',
  { merchantId, amount, title, page, order }: Begin,
): Promise<Begun> {
  const said = await ask(request, mode, 'request', {
    merchant_id: merchantId,
    amount: toExactNumber({ amount }),
    currency: 'IRR',
    description: title.slice(0, 200),
    callback_url: page,
    metadata: { order_id: order },
  });
  if (!said) return { ok: false, why: 'unreachable' };
  const reference = authority.safeParse(said.data.authority);
  if (said.code === PAID && reference.success)
    return {
      ok: true,
      reference: reference.data,
      url: `${HOST[mode]}/pg/StartPay/${reference.data}`,
    };
  if (ACCOUNT.includes(said.code) || said.fields.includes('merchant_id'))
    return { ok: false, why: 'account' };
  if (said.code === -41 || (said.code === VALIDATION && said.fields.includes('amount')))
    return { ok: false, why: 'amount' };
  return { ok: false, why: 'unreachable' };
}

/** Asks for a small payment that nobody pays: the only way to know that a merchant id works. */
export async function tryMerchant(
  mode: 'sandbox' | 'live',
  merchantId: string,
  page: string,
  request: Fetch = fetch,
): Promise<'works' | 'refused' | 'unknown'> {
  const found = await begin(request, mode, {
    merchantId,
    amount: 10_000n,
    title: 'Connection test',
    page,
    order: 'test',
  });
  if (found.ok) return 'works';
  return found.why === 'account' ? 'refused' : 'unknown';
}

export function zarinpal(
  run: Run,
  mode: 'sandbox' | 'live',
  request: Fetch = fetch,
): PaymentProvider {
  const name = zarinpalName(mode);
  /** The merchant id that the visit began with, also when the business has another one since. */
  const merchantOf = (reference: string) =>
    run(async (scope) => {
      const visit = await scope.tx.paymentTry.findFirst({
        where: { provider: name, reference },
        select: { account: { select: { secretBox: true } } },
      });
      return visit?.account ? decrypt(scope, ACCOUNT_PURPOSE, visit.account.secretBox) : null;
    });
  const inRials = ({ currency }: Money) => currency === 'IRR';
  return {
    name,
    manyVisits: true,
    async start({ paymentId, amount, page, title }) {
      if (!inRials(amount) || amount.amount < LEAST) throw new AppError('payment.amount');
      if (amount.amount > MOST) throw new AppError('payment.too_large');
      const account = await run(async (scope) => {
        const row = await scope.tx.paymentAccount.findFirst({
          where: { provider: 'zarinpal', status: 'works', deletedAt: null },
          select: { id: true, secretBox: true },
        });
        // Never an id of ours: the money of a shop goes to that shop or nowhere.
        if (!row) throw new AppError('payment.no_account');
        return { id: row.id, merchantId: await decrypt(scope, ACCOUNT_PURPOSE, row.secretBox) };
      });
      const found = await begin(request, mode, {
        merchantId: account.merchantId,
        amount: amount.amount,
        title: title ?? 'Payment',
        page,
        order: paymentId,
      });
      if (found.ok) return { reference: found.reference, url: found.url, accountId: account.id };
      if (found.why === 'amount') throw new AppError('payment.amount');
      if (found.why === 'unreachable') throw new AppError('payment.unreachable');
      await run(({ tx }) =>
        tx.paymentAccount.updateMany({
          where: { id: account.id, status: 'works' },
          data: { status: 'refused', version: { increment: 1 } },
        }),
      );
      throw new AppError('payment.account_refused');
    },
    async look({ reference }: Visit) {
      const merchantId = await merchantOf(reference);
      if (!merchantId) return 'unknown';
      const said = await ask(request, mode, 'inquiry', {
        merchant_id: merchantId,
        authority: reference,
      });
      if (!said) return 'unknown';
      if (NOT_PAID.includes(said.code)) return 'failed';
      if (said.code !== PAID) return 'unknown';
      switch (said.data.status) {
        case 'PAID':
        case 'VERIFIED':
          return 'ready';
        case 'IN_BANK':
          return 'waiting';
        case 'FAILED':
        case 'REVERSED':
          return 'failed';
        default:
          return 'unknown';
      }
    },
    async verify({ reference, amount }: Visit) {
      const merchantId = await merchantOf(reference);
      if (!merchantId || !inRials(amount)) return { status: 'pending' };
      const said = await ask(request, mode, 'verify', {
        merchant_id: merchantId,
        amount: toExactNumber(amount),
        authority: reference,
      });
      if (!said) return { status: 'pending' };
      if (said.code === PAID || said.code === PAID_BEFORE)
        return { status: 'paid', amount, receipt: String(said.data.ref_id ?? '').slice(0, 40) };
      if (said.code === OTHER_AMOUNT) return { status: 'failed', reason: 'amount' };
      return { status: NOT_PAID.includes(said.code) ? 'failed' : 'pending' };
    },
  };
}
