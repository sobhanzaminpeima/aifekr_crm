import { z } from 'zod';
import type { AccountsScope, Database, TenantScope } from '@/lib/db';

type Nothing = Record<string, never>;
/**
 * Every alert to a person inside the product, with what its text needs. The texts are in the
 * messages under security.alerts. Phone numbers only masked, see maskPhone().
 */
export type Alerts = {
  credit_warning: Nothing;
  /** Our own subscription, to all owners. */
  plan_renewal: { business: string; day: string; amount: string; currency: string };
  plan_paid: { business: string };
  /** The invoice was paid already. That money goes back. */
  plan_paid_twice: { business: string };
  plan_unpaid: { business: string };
  plan_ended: { business: string };
  plan_trial_over: { business: string };
  plan_paused: { business: string };
  plan_wish_gone: { business: string; plan: string };
  plan_pause_over: { business: string };
  morning: { due: string; open: string; queue: string; waiting: string };
  backup_created: Nothing;
  /** Somebody asked for a file with everything. To all owners, at once. */
  export_requested: Nothing;
  export_ready: Nothing;
  erasure_requested: Nothing;
  erasure_cancelled: Nothing;
  welcome: Nothing;
  first_result: Nothing;
  weekly: { answered: string; unanswered: string; approved: string; deals: string };
  /** A week without an answer or a deal is never told as a success. */
  weekly_weak: { answered: string; unanswered: string; approved: string; deals: string };
  /** Also what the agents have finished, with the saved minutes and how they are counted. */
  weekly_saved: Record<string, string>;
  // The other journeys that keep customers, see src/lib/care.
  first_steps_channel: Nothing;
  first_steps_answer: Nothing;
  use_falls: Nothing;
  sorry_late: Nothing;
  sorry_answers: Nothing;
  monthly: Record<string, string>;
  monthly_unanswered: Record<string, string>;
  monthly_weak: Record<string, string>;
  tip_automation: Nothing;
  tip_knowledge: Nothing;
  tip_target: Nothing;
  anniversary: { years: string };
  year_results: { answered: string; deals: string; day: string };
  after_leaving: Nothing;
  reason_fixed: Nothing;
  /** The words of a person of ours instead of the usual ones. */
  care_note: { text: string };
  /** It came back to itself, ran too often, or may no longer do its work. It is off now. */
  automation_stopped: { name: string; reason: string };
  automation_note: { name: string; text: string };
  target_reached: Nothing;
  /** Three days without an answer of the receiver. */
  webhook_off: { host: string };
  agent_handover: Nothing;
  inbox_received: { business: string };
  /** An order came in, or its money. To whoever it belongs to. */
  order_placed: { business: string; number: string };
  order_paid: { business: string; number: string };
  /** Money came in and the goods are gone, or the amount is wrong. A person has to act. */
  order_problem: { business: string; number: string };
  invoice_paid: { business: string; number: string };
  /** More came in than the invoice costs, another amount, or nobody knows. A person has to look. */
  invoice_problem: { business: string; number: string };
  /** To all owners: the money of online payments goes somewhere else now, or nowhere. */
  payment_account_changed: { business: string };
  /** To all owners: the gateway did not take the account when a customer wanted to pay. */
  payment_account_refused: { business: string };
  /** Every morning with something to do: what customers owe, and what comes due. */
  money_day: { business: string; got: string; overdue: string; due: string; cheques: string };
  /** A buyer has left the shop in the chat and waits for a person. */
  buyer_waits: { business: string };
  new_device: { device: string };
  password_changed: Nothing;
  password_removed: Nothing;
  /** Found at a sign-in, when the first check could not be finished. */
  password_leaked: Nothing;
  passkey_added: { name: string };
  passkey_removed: { name: string };
  /** Its counter did not grow: maybe a copy. The sign-in was refused. */
  passkey_suspicious: { name: string };
  authenticator_added: Nothing;
  authenticator_removed: Nothing;
  /** The first ones; there were none before. */
  recovery_codes_first: Nothing;
  recovery_codes_made: Nothing;
  recovery_code_used: Nothing;
  /** Wrong codes at the recovery of a lost number, until a limit was reached. */
  recovery_failed: Nothing;
  /** Wrong proofs inside a session, until the limit was reached. */
  proof_failed: Nothing;
  /** The first proof was right and the second wrong again and again. */
  second_factor_failed: Nothing;
  /** Also at a recovery. This is the chance of the real person to stop it. */
  phone_change_started: { phone: string };
  phone_change_cancelled: { phone: string };
  phone_changed: { phone: string };
  /** In the meantime the new number belongs to another account. */
  phone_change_failed: { phone: string };
  /** For the other owners of a business. `person` is empty when there is no name. */
  owner_phone_change_started: { business: string; person: string; phone: string };
  role_changed: { business: string };
  access_opened: { business: string };
  access_closed: { business: string };
  ownership_received: { business: string };
  // Only the platform raises these, with scope.alertOwners() of src/lib/db/platform.ts.
  support_requested: { business: string; person: string };
  support_ended: { business: string };
  business_suspended: { business: string };
  business_closed: { business: string };
  business_opened: { business: string };
  erasure_approved: { business: string };
  plan_changed: { business: string; plan: string };
  /** We did not find the transfer that an owner told us of. */
  plan_transfer_refused: { business: string; reason: string };
  plan_refunded: { business: string };
  credit_dispute_decided: { business: string };
  /** The one who sells and serves did not renew the plan. */
  provider_unpaid: { business: string; provider: string };
  /** The owner may leave that one without asking. */
  provider_released: { business: string; provider: string };
  move_asked: { business: string };
  gift_given: { business: string; units: string };
  /** For a business that this one had recommended. */
  referral_earned: { units: string };
  thanks_received: { business: string };
};

/**
 * Tells a person about something that concerns the own access, in the transaction of the change. With
 * withTenant() it reaches the members of that business, also just deactivated ones; with
 * withAccounts() only the person of actAs().
 */
export async function raiseAlert<Kind extends keyof Alerts>(
  { tx }: { tx: Pick<TenantScope['tx'] | AccountsScope['tx'], '$queryRaw'> },
  userId: string,
  kind: Kind,
  data: Alerts[Kind],
): Promise<void> {
  await tx.$queryRaw`
    select raise_alert(${userId}::uuid, ${kind}, ${JSON.stringify(data)}::jsonb)::text as done`;
}

export const ALERTS_SHOWN = 100;

/** The alerts of one person, for this person only. The kind may come from a newer version. */
export const createAlerts = (db: Pick<Database, 'withAccounts'>) => ({
  list: (userId: string) =>
    db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).alert.findMany({
        where: { userId },
        select: { id: true, kind: true, data: true, createdAt: true, readAt: true },
        orderBy: { id: 'desc' },
        take: ALERTS_SHOWN,
      }),
    ),

  unread: (userId: string): Promise<number> =>
    db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).alert.count({ where: { userId, readAt: null } }),
    ),

  /** What the menu of the person shows on every page, with one question to the database. */
  waiting: (userId: string): Promise<{ unread: number; invitations: number }> =>
    db.withAccounts(async (scope) => {
      await scope.actAs(userId);
      const [row] = await scope.tx.$queryRaw<{ unread: number; invitations: number }[]>`
        select
          (select count(*) from "Alert"
            where "userId" = ${userId}::uuid and "readAt" is null)::int as unread,
          (select count(*) from invitations_of(${userId}::uuid))::int as invitations`;
      return row!;
    }),

  /** One, or all without an id. An alert of somebody else is the same as none. */
  markRead: async (userId: string, id?: string): Promise<void> => {
    if (id !== undefined && !z.uuid().safeParse(id).success) return;
    await db.withAccounts(async ({ actAs }) => {
      const where = { userId, readAt: null, ...(id && { id }) };
      await (await actAs(userId)).alert.updateMany({ where, data: { readAt: new Date() } });
    });
  },
});
