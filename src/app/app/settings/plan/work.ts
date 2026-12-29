import { requireMember } from '@/lib/accounts/server';
import { ownBank } from '@/lib/billing/bank';
import { withTenant } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import type { Run } from '@/lib/payment';

/** For work in several steps, where the bank is asked between two of them. */
export async function runOfMember() {
  const member = await requireMember();
  const { businessId, person } = member;
  const run: Run = (work) =>
    withTenant({ businessId, actor: { type: 'user', id: person.userId } }, work);
  return { run, member, bank: ownBank(run) };
}
export const PLAN = '/app/settings/plan';
export const visitPage = (id: string) => `${PLAN}/visit/${id}`;
export const invoicePage = (id: string) => `${PLAN}/invoice/${id}`;
/** The address that the bank leads back to. */
export const bankPage = (id: string) =>
  new URL(visitPage(id), parseEnv(process.env).CRM_APP_URL).href;
