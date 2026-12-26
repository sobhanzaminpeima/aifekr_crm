import type { TenantScope } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import type { Money } from '@/lib/money';
import { testProvider } from './test-provider';

/** What a provider says when our server asks it. Never what the browser of the buyer brings back. */
export type Answer =
  | { status: 'paid'; amount: Money; receipt: string }
  /** Not paid yet, or the provider cannot say it now. Ask again later. */
  | { status: 'pending' }
  | { status: 'failed' };

/**
 * One way to pay online. No transaction of the database is open while it works. A provider that
 * cannot be reached throws from `start` and answers `pending` from `verify`.
 */
export type PaymentProvider = {
  name: string;
  /** Tells the provider about the payment. The buyer goes on at `url` and comes back to `back`. */
  start: (request: {
    paymentId: string;
    amount: Money;
    /** Our own page of this payment, without a slash at the end. */
    page: string;
  }) => Promise<{ reference: string; url: string }>;
  verify: (request: { paymentId: string; reference: string; amount: Money }) => Promise<Answer>;
};
export type Run = <T>(work: (scope: TenantScope) => Promise<T>) => Promise<T>;

/**
 * The provider of this server, or null: then nobody can pay online, and the shop says that a
 * colleague will arrange it. The real ones come in stage 09; the test one moves no money and exists
 * only where the pages for developers do, and never on a server of the pilot: anybody could press "paid".
 */
export const onlineProvider = (
  run: Run,
  env: Record<string, string | undefined> = process.env,
): PaymentProvider | null => (canPayOnline(env) ? testProvider(run) : null);
/** The same answer without a database, for choosing the words. */
export const canPayOnline = (env: Record<string, string | undefined> = process.env): boolean =>
  isForDevelopers(env) && env.CRM_PILOT !== 'on';
