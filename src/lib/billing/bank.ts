import type { TenantScope } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Money } from '@/lib/money';
import type { Answer, Run } from '@/lib/payment';
import {
  begin,
  LEAST,
  lookAt,
  MOST,
  verifyVisit,
  zarinpalMode,
  zarinpalName,
} from '@/lib/payment/zarinpal';

type Source = Record<string, string | undefined>;
type Visit = { id: string; reference: string; amount: Money };

/** Where businesses pay us online. Our own account, never one of a business. */
export type OwnBank = {
  name: string;
  start: (visit: {
    id: string;
    amount: Money;
    page: string;
    title: string;
  }) => Promise<{ reference: string; url: string }>;
  /** How a visit stands, without taking the money. */
  look: (visit: Visit) => Promise<'ready' | 'waiting' | 'failed' | 'unknown'>;
  verify: (visit: Visit) => Promise<Answer>;
};

export const OWN_TEST = 'test';

/** Stands in for a bank, as src/lib/payment/test-provider.ts does for a shop. */
const testBank = (run: Run): OwnBank => {
  const pressed = (id: string) =>
    run(({ tx }) =>
      tx.platformPayment.findFirst({
        where: { id, provider: OWN_TEST },
        select: { testState: true },
      }),
    );
  return {
    name: OWN_TEST,
    start: async ({ id, page }) => ({ reference: `own-${id}`, url: `${page}/test` }),
    look: async ({ id }) => {
      const state = (await pressed(id))?.testState;
      return state === 'paid' ? 'ready' : state ? 'failed' : 'waiting';
    },
    verify: async ({ id, amount }) =>
      (await pressed(id))?.testState === 'paid'
        ? { status: 'paid', amount, receipt: `T${id.slice(-8).toUpperCase()}` }
        : { status: 'failed' },
  };
};

export function ownBank(
  run: Run,
  env: Source = process.env,
  request: typeof fetch = fetch,
): OwnBank | null {
  const mode = zarinpalMode(env);
  const merchantId = env.CRM_PLATFORM_ZARINPAL_ID;
  if (mode === 'off') return isForDevelopers(env) && env.CRM_PILOT !== 'on' ? testBank(run) : null;
  if (!merchantId) return null;
  return {
    // Never the same name as the payments of shops: a receipt counts once for each.
    name: `own-${zarinpalName(mode)}`,
    async start({ id, amount, page, title }) {
      if (amount.currency !== 'IRR' || amount.amount < LEAST) throw new AppError('payment.amount');
      if (amount.amount > MOST) throw new AppError('payment.too_large');
      const found = await begin(request, mode, {
        merchantId,
        amount: amount.amount,
        title,
        page,
        order: id,
      });
      if (!found.ok) throw new AppError('payment.unreachable');
      return { reference: found.reference, url: found.url };
    },
    look: ({ reference }) => lookAt(request, mode, merchantId, reference),
    verify: ({ reference, amount }) =>
      verifyVisit(request, mode, merchantId, { reference, amount }),
  };
}

/** Our bank account for a transfer, as the owner of the platform wrote it. */
export const ownAccount = (env: Source = process.env): string | null =>
  env.CRM_PLATFORM_ACCOUNT?.trim() ||
  (isForDevelopers(env) ? 'IR00 0000 0000 0000 0000 0000 00' : null);

/** The buttons of the test bank. The first answer stays. */
export const answerOwnTest = ({ tx }: TenantScope, id: string, answer: 'paid' | 'cancelled') =>
  tx.platformPayment.updateMany({
    where: { id, provider: OWN_TEST, status: 'started', testState: null },
    data: { testState: answer },
  });
