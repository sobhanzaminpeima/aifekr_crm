import 'server-only';
import { headers } from 'next/headers';
import { z } from 'zod';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { hashToken, isToken } from '@/lib/accounts/token';
import { database, withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Run } from '@/lib/payment';
import { paymentByToken } from './payments';

/** The buyer has no account. The secret in the address is all that he brings. */
export type PayAddress = { businessId: string; token: string };

/** Only inside the business of the address, and only what the services of the payment do there. */
export const runFor =
  (businessId: string): Run =>
  (work) =>
    withTenant({ businessId, actor: { type: 'system', id: 'pay' } }, work);

/** The payment of this address, or null for everything that is wrong with it. */
export async function readPayment({ businessId, token }: PayAddress) {
  if (!isForPilot() || !z.uuid().safeParse(businessId).success || !isToken(token)) return null;
  try {
    return await runFor(businessId)((scope) => paymentByToken(scope, token));
  } catch (error) {
    if (error instanceof AppError && error.code === 'not_found') return null;
    throw error;
  }
}

/** One visitor can make us ask the bank only so often. */
export async function mayAsk(): Promise<boolean> {
  const address = visitorAddress((await headers()).get('x-forwarded-for'), accounts().proxyHops);
  const { waitSeconds } = await database().withAccounts(({ tx }) =>
    countAll(tx, [{ name: 'address', key: hashToken('pay:ip:' + address) }], {
      ...LIMITS,
      address: { max: 60, seconds: 60 },
    }),
  );
  return waitSeconds === 0;
}
