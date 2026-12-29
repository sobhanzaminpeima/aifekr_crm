import { PARTNER_ROLES, type PartnerRole, type PartnerScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

/**
 * Everything a person of a reseller can do in /partner. The functions of the database look at the same
 * roles once more. `proof`: only within some minutes after a passkey or an authenticator.
 */
type Info = { roles: readonly PartnerRole[]; proof?: true };
export const PARTNER_ACTIONS = {
  'business.view': { roles: PARTNER_ROLES },
  'business.create': { roles: ['owner', 'sales'] },
  'business.sell': { roles: ['owner', 'sales'] },
  'business.refund': { roles: ['owner', 'finance'], proof: true },
  'money.view': { roles: ['owner', 'finance'] },
  'money.report': { roles: ['owner', 'finance'] },
  'message.use': { roles: ['owner', 'sales', 'support'] },
  'mailing.send': { roles: ['owner', 'sales'], proof: true },
  'brand.edit': { roles: ['owner'] },
  'domain.edit': { roles: ['owner'], proof: true },
  'terms.view': { roles: ['owner', 'finance'] },
  'terms.agree': { roles: ['owner'], proof: true },
  'staff.view': { roles: PARTNER_ROLES },
  'staff.edit': { roles: ['owner'], proof: true },
} as const satisfies Record<string, Info>;
export type PartnerAction = keyof typeof PARTNER_ACTIONS;

export const mayPartner = (role: PartnerRole, action: PartnerAction): boolean =>
  (PARTNER_ACTIONS[action].roles as readonly PartnerRole[]).includes(role);

declare const checked: unique symbol;
/** Says that this person of a reseller showed within the last minutes who it is. */
export type PartnerProof = Readonly<{ userId: string; [checked]: true }>;
export const partnerProofOf = (person: { userId: string; provedNow: boolean }) =>
  person.provedNow ? (Object.freeze({ userId: person.userId }) as PartnerProof) : undefined;

/** Every service of /partner calls this first. */
export function authorizePartner(
  { me }: Pick<PartnerScope, 'me'>,
  action: PartnerAction,
  proof?: PartnerProof,
): void {
  if (!mayPartner(me.role, action)) throw new AppError('access.denied');
  const info: Info = PARTNER_ACTIONS[action];
  if (info.proof && proof?.userId !== me.userId) throw new AppError('proof.needed');
}
