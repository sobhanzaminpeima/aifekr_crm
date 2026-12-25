import type { SmsSender, SmsMessage } from '.';
import { setImmediate as yieldTurn } from 'node:timers/promises';

export type SmsKind = 'login' | 'service' | 'campaign';
export type SmsRoute = {
  id: string;
  priority: number;
  types: SmsKind[];
  line: string;
  template: string;
  approved: boolean;
  price: bigint;
  credit: bigint;
  limit: number;
};
export type Traffic =
  | { type: 'login'; message: SmsMessage }
  | {
      type: 'service' | 'campaign';
      businessId: string;
      to: string;
      text: string;
      consent: boolean;
    };
export type Submit = (
  route: SmsRoute,
  traffic: Traffic,
) => Promise<'accepted' | 'rejected' | 'unknown'>;
export type Report = {
  provider: string;
  businessId: string | null;
  state: 'accepted' | 'rejected' | 'unknown';
  cost: bigint;
  low: boolean;
};

/** Independent workers. An ambiguous response reserves credit and must not trigger a second send. */
export function createSmsRouter(
  routes: readonly SmsRoute[],
  login: Submit,
  bulk: Submit,
  report: (result: Report) => void,
) {
  const ordered = routes
    .map((r) => ({ ...r }))
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const usage = new Map<string, number>();
  async function deliver(traffic: Traffic) {
    if (traffic.type !== 'login' && !traffic.consent) return false;
    const businessId = traffic.type === 'login' ? null : traffic.businessId;
    for (const r of ordered) {
      const bucket = JSON.stringify([r.id, businessId, traffic.type]);
      const used = usage.get(bucket) ?? 0;
      if (
        !r.types.includes(traffic.type) ||
        !r.approved ||
        !r.template ||
        !r.line ||
        r.credit < r.price ||
        r.price < 0n ||
        used >= r.limit
      )
        continue;
      usage.set(bucket, used + 1);
      r.credit -= r.price;
      let state: Report['state'];
      try {
        state = await (traffic.type === 'login' ? login : bulk)(r, traffic);
      } catch {
        state = 'unknown';
      }
      if (state === 'rejected') r.credit += r.price;
      report({
        provider: r.id,
        businessId,
        state,
        cost: state === 'accepted' ? r.price : 0n,
        low: r.credit < 10n * r.price,
      });
      if (state !== 'rejected') return state === 'accepted';
    }
    return false;
  }
  const sender: SmsSender = {
    async send(message) {
      if (!(await deliver({ type: 'login', message }))) throw new Error('sms.unavailable');
    },
  };
  async function campaign(items: Iterable<Exclude<Traffic, { type: 'login' }>>) {
    let sent = 0,
      processed = 0;
    for (const item of items) {
      if (await deliver(item)) sent++;
      if (++processed % 32 === 0) await yieldTurn();
    }
    return { sent, processed };
  }
  return { sender, campaign };
}
