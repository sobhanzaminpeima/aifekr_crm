import { databaseNow, type PlatformScope } from '@/lib/db';
import { mayPlatform, type PlatformAction } from './actions';
import { authorizePlatform } from './authorize';
import { weeksOf } from './care';
import { waitingThreads } from './messages';
import { readMoney } from './money';

// The first page of /admin: what needs somebody now, then income, new, leaving, margin and health.

type Tx = PlatformScope['tx'];
type Need = {
  action: PlatformAction;
  /** Something is broken or somebody loses money meanwhile. */
  urgent?: true;
  count: (scope: PlatformScope, me: string, now: Date) => Promise<number>;
};
const soon = (now: Date) => new Date(now.getTime() + 7 * 86_400_000);
const NEEDS = {
  incidents: {
    action: 'health.view',
    urgent: true,
    count: ({ tx }) => tx.operationIncident.count({ where: { resolvedAt: null } }),
  },
  approvals: {
    action: 'approval.decide',
    count: ({ tx }, me, now) =>
      tx.platformApproval.count({
        where: { status: 'waiting', expiresAt: { gt: now }, requestedById: { not: me } },
      }),
  },
  payments: {
    action: 'money.confirm',
    urgent: true,
    count: ({ tx }, _me, now) =>
      tx.platformPayment.count({
        where: {
          OR: [
            { method: 'transfer', status: 'reported' },
            {
              method: 'online',
              status: 'started',
              askedAt: { lt: new Date(now.getTime() - 3_600_000) },
            },
          ],
        },
      }),
  },
  reseller_payments: {
    action: 'money.confirm',
    count: ({ tx }) => tx.resellerPayment.count({ where: { status: 'reported' } }),
  },
  refunds: {
    action: 'money.refund',
    count: ({ tx }) => tx.platformInvoice.count({ where: { kind: 'refund', status: 'due' } }),
  },
  overdue: {
    action: 'money.view',
    count: ({ tx }) =>
      tx.subscription.count({ where: { status: 'past_due', business: { status: 'active' } } }),
  },
  messages: { action: 'message.send', count: (scope) => waitingThreads(scope) },
  care: {
    action: 'care.decide',
    count: ({ tx }, _me, now) =>
      tx.careTouch.count({
        where: { state: 'proposed', expiresAt: { gt: now }, business: { status: 'active' } },
      }),
  },
  disputes: {
    action: 'dispute.decide',
    count: ({ tx }) => tx.creditDispute.count({ where: { status: 'open' } }),
  },
  resellers: {
    action: 'reseller.edit',
    count: ({ tx }) => tx.reseller.count({ where: { status: 'applied' } }),
  },
  erasures: {
    action: 'business.erase',
    count: ({ tx }) => tx.erasureRequest.count({ where: { status: 'waiting' } }),
  },
  trials: {
    action: 'care.decide',
    count: ({ tx }, _me, now) =>
      tx.subscription.count({
        where: {
          status: 'trial',
          endsAt: { gt: now, lt: soon(now) },
          business: { status: 'active' },
        },
      }),
  },
} as const satisfies Record<string, Need>;
export type NeedName = keyof typeof NEEDS;

const risky = (tx: Tx) => tx.$queryRaw<{ red: number; known: number }[]>`
  select (count(*) filter (where "data"->>'colour' = 'red'))::int as "red", count(*)::int as "known"
  from (select distinct on (s."businessId") s."data" from "BusinessSignal" s
    join "Business" b on b."id" = s."businessId" and b."status" = 'active'
    where s."kind" = 'health' order by s."businessId", s."day" desc) h`;

export async function readHome(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'approval.view');
  const { role } = me;
  const now = await databaseNow(scope.tx);
  const needs: { name: NeedName; count: number; urgent: boolean }[] = [];
  for (const name of Object.keys(NEEDS) as NeedName[]) {
    const need: Need = NEEDS[name];
    if (!mayPlatform(role, need.action)) continue;
    const count = await need.count(scope, me.staffId, now);
    if (count > 0) needs.push({ name, count, urgent: !!need.urgent });
  }
  needs.sort((a, b) => Number(b.urgent) - Number(a.urgent));

  let money = null;
  if (mayPlatform(role, 'money.view')) {
    const { monthly, got, customers, aiCost } = await readMoney(scope);
    const rials = got.find(({ currency }) => currency === 'IRR')?.amount ?? 0n;
    // What the assistants cost us is paid in rials. Other income is not mixed into it.
    money = { monthly, got, customers, aiCost, margin: rials - aiCost };
  }
  let people = null;
  if (mayPlatform(role, 'retention.view')) {
    const [week] = await weeksOf(scope, now, 1);
    const [risk] = await risky(scope.tx);
    people = { ...week!, risk: risk!.red, known: risk!.known };
  }
  const isWell = mayPlatform(role, 'health.view')
    ? (await scope.tx.operationIncident.count({ where: { resolvedAt: null } })) === 0
    : null;
  return { needs, money, people, isWell };
}
export type HomePage = Awaited<ReturnType<typeof readHome>>;
