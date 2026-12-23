import type { AccountsScope, TenantScope } from '@/lib/db';

type Nothing = Record<string, never>;
/**
 * Every alert to a person inside the product, with what its text needs. The texts are in the
 * messages under security.alerts. Phone numbers only masked, see maskPhone().
 */
export type Alerts = {
  new_device: { device: string };
  password_changed: Nothing;
  passkey_added: { name: string };
  passkey_removed: { name: string };
  authenticator_added: Nothing;
  authenticator_removed: Nothing;
  recovery_codes_made: Nothing;
  recovery_code_used: Nothing;
  /** Also at a recovery. This is the chance of the real person to stop it. */
  phone_change_started: { phone: string };
  phone_change_cancelled: { phone: string };
  phone_changed: { phone: string };
  role_changed: { business: string };
  access_closed: { business: string };
  ownership_received: { business: string };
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
