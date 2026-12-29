import type { PlatformRole, PlatformScope } from '@/lib/db';

type Nothing = Record<string, never>;
/**
 * Every alert to our own people, with what its text needs. The texts are in the messages under
 * platform.alerts.
 */
export type PlatformAlerts = {
  new_device: { device: string };
  sign_in_failed: Nothing;
  password_changed: Nothing;
  factor_added: Nothing;
  factor_removed: Nothing;
  recovery_code_used: Nothing;
  recovery_codes_made: Nothing;
  passkey_suspicious: { name: string };
  /** To every owner: somebody signed in with the emergency account. */
  emergency_used: { device: string };
  staff_added: { person: string };
  staff_changed: { person: string };
  approval_waiting: { person: string };
  approval_decided: { person: string };
  /** To the owner and finance: a reseller is late, blocked, or its businesses may leave. */
  reseller_unpaid: { reseller: string };
  support_opened: { business: string };
  /** `incident`: a name of src/lib/platform/operations/watch.ts, which has its own text. */
  incident: { incident: string };
};
export type PlatformAlertKind = keyof PlatformAlerts;

type Scope = Pick<PlatformScope, 'tx'>;

/** In the transaction of the change it tells about. */
export async function alertStaff<Kind extends PlatformAlertKind>(
  { tx }: Scope,
  staffIds: readonly string[],
  kind: Kind,
  data: PlatformAlerts[Kind],
): Promise<void> {
  await tx.platformAlert.createMany({
    data: staffIds.map((staffId) => ({ staffId, kind, data })),
  });
}

/** Everybody who can sign in, except the emergency account; or only some roles, or not one person. */
export async function staffIdsOf(
  { tx }: Scope,
  { roles, except }: { roles?: PlatformRole[]; except?: string } = {},
): Promise<string[]> {
  const rows = await tx.platformStaff.findMany({
    where: {
      status: 'active',
      isEmergency: false,
      ...(roles && { role: { in: roles } }),
      ...(except && { id: { not: except } }),
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  return rows.map(({ id }) => id);
}
