import type { TenantScope } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import type { Money } from '@/lib/money';
import { testProvider } from './test-provider';
import { zarinpal, zarinpalMode, zarinpalName } from './zarinpal';

/** What a provider says when our server asks it. Never what the browser of the buyer brings back. */
export type Answer =
  | { status: 'paid'; amount: Money; receipt: string }
  /** Not paid yet, or the provider cannot say it now. Ask again later. */
  | { status: 'pending' }
  | {
      status: 'failed';
      /** The bank knows another amount than we do. A person has to look. */
      reason?: 'amount';
    };
/** One visit to the bank. */
export type Visit = { paymentId: string; reference: string; amount: Money };

/**
 * One way to pay online. No transaction of the database is open while it works. A provider that
 * cannot be reached throws from `start` and answers `pending` from `verify`.
 */
export type PaymentProvider = {
  name: string;
  /**
   * A visit that fails does not end the payment: the buyer can go to the bank again. Then `look` is
   * there too, and only one visit is ever verified.
   */
  manyVisits?: true;
  /** Tells the provider about the payment. The buyer goes on at `url` and comes back to `page`. */
  start: (request: {
    paymentId: string;
    amount: Money;
    /** Our own page of this payment, without a slash at the end. */
    page: string;
    /** What the buyer reads at the bank. */
    title?: string;
  }) => Promise<{
    reference: string;
    url: string;
    /** The account that the money goes to. The same one is asked later. */
    accountId?: string;
  }>;
  /**
   * How a visit stands, without taking the money. `ready`: it is paid and waits for `verify`; what is
   * never verified goes back to the buyer by itself. `unknown`: the provider did not answer.
   */
  look?: (visit: Visit) => Promise<'ready' | 'waiting' | 'failed' | 'unknown'>;
  verify: (visit: Visit) => Promise<Answer>;
};
export type Run = <T>(work: (scope: TenantScope) => Promise<T>) => Promise<T>;
type Source = Record<string, string | undefined>;

/**
 * The provider of this server, or null: then nobody can pay online, and the shop says that a
 * colleague will arrange it. The test one moves no money and exists only where the pages for
 * developers do, and never on a server of the pilot: anybody could press "paid".
 */
export const onlineProvider = (run: Run, env: Source = process.env): PaymentProvider | null => {
  const mode = zarinpalMode(env);
  if (mode !== 'off') return zarinpal(run, mode);
  return hasTestBank(env) ? testProvider(run) : null;
};
const hasTestBank = (env: Source) => isForDevelopers(env) && env.CRM_PILOT !== 'on';

/**
 * The name of the provider that this business can use now, or null. A business without an own
 * merchant id that works has none: its buyers never pay to somebody else.
 */
export async function payWay(
  { tx }: Pick<TenantScope, 'tx'>,
  env: Source = process.env,
): Promise<string | null> {
  const mode = zarinpalMode(env);
  if (mode === 'off') return hasTestBank(env) ? 'test' : null;
  const account = await tx.paymentAccount.findFirst({
    where: { provider: 'zarinpal', status: 'works', deletedAt: null },
    select: { id: true },
  });
  return account && zarinpalName(mode);
}
