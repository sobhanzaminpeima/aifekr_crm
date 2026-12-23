import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember, type Member } from '@/lib/accounts/server';
import { withTenant, type TenantContext, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { MessageKey } from '@/lib/i18n/translate';
import { getT } from '@/lib/i18n/server';

// For the pages and server actions of staff and roles. The services decide; this only passes on who
// is there and turns a refusal into words.

/** The problems that people can do something about. `field`: where the form shows it. */
const PROBLEMS: Record<string, { text: MessageKey; field?: string }> = {
  'access.denied': { text: 'staff.problems.denied' },
  'access.more_than_own': { text: 'staff.problems.more_than_own' },
  'access.unknown_action': { text: 'staff.problems.actions', field: 'actions' },
  not_found: { text: 'staff.problems.not_found' },
  'plan.users_full': { text: 'staff.problems.users_full' },
  'staff.last_owner': { text: 'staff.problems.last_owner' },
  'staff.wrong_receiver': { text: 'staff.problems.wrong_receiver' },
  'staff.name': { text: 'staff.problems.name', field: 'name' },
  'staff.phone': { text: 'staff.problems.phone', field: 'phone' },
  'staff.landline': { text: 'staff.problems.landline', field: 'phone' },
  'staff.already_member': { text: 'staff.problems.already_member', field: 'phone' },
  'staff.already_invited': { text: 'staff.problems.already_invited', field: 'phone' },
  'staff.invited_elsewhere': { text: 'staff.problems.invited_elsewhere', field: 'phone' },
  'staff.role': { text: 'staff.problems.role', field: 'role' },
  'staff.branches': { text: 'staff.problems.branches', field: 'branches' },
  'staff.too_many_invitations': { text: 'staff.problems.too_many_invitations' },
  'staff.invitation_over': { text: 'staff.problems.invitation_over' },
  'staff.role_gone': { text: 'staff.problems.role_gone' },
  'staff.branches_gone': { text: 'staff.problems.branches_gone' },
  'staff.role_name': { text: 'staff.problems.role_name', field: 'name' },
  'staff.role_name_taken': { text: 'staff.problems.role_name_taken', field: 'name' },
  'staff.actions': { text: 'staff.problems.actions', field: 'actions' },
  'staff.too_many_roles': { text: 'staff.problems.too_many_roles' },
  'staff.role_in_use': { text: 'staff.problems.role_in_use' },
};

export const contextOf = ({ businessId, person }: Member): TenantContext => ({
  businessId,
  actor: { type: 'user', id: person.userId },
});

/** The page where people show again who they are. They come back to `next`. */
export const proofPage = (next: string) => withNext('/app/account/prove', next);

/** Without one the service says "proof.needed", when this change asks for it at all. */
export const proofOf = ({ person }: Member): Proof | undefined =>
  person.provedNow ? requireProof(person) : undefined;

/**
 * Runs one change for a server action. `here` is the page of the form: people come back to it after
 * they have shown who they are.
 */
export async function change(
  here: string,
  work: (member: Member) => Promise<unknown>,
): Promise<FormResult> {
  const member = await requireMember();
  try {
    await work(member);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(proofPage(here));
    const problem = PROBLEMS[error.code];
    if (!problem) throw error;
    const t = await getT();
    const text = t(problem.text as 'staff.problems.denied');
    return problem.field ? { errors: { [problem.field]: text } } : { message: text };
  }
  revalidatePath('/app', 'layout');
  return {};
}

/** The same for a change that needs only the business. */
export const changeInside = (
  here: string,
  work: (scope: TenantScope, proof: Proof | undefined) => Promise<unknown>,
) =>
  change(here, (member) => withTenant(contextOf(member), (scope) => work(scope, proofOf(member))));

/** For a button without fields: only the text of the problem. */
export const problemOf = ({ message, errors }: FormResult): string | undefined =>
  message ?? Object.values(errors ?? {})[0];

/** What a page shows, or why there is nothing: `missing` also means "not yours". */
export async function read<Found>(
  member: Member,
  work: (scope: TenantScope) => Promise<Found>,
): Promise<{ found: Found } | { found: null; why: 'denied' | 'missing' }> {
  try {
    return { found: await withTenant(contextOf(member), work) };
  } catch (error) {
    if (error instanceof AppError && error.code === 'access.denied') {
      return { found: null, why: 'denied' };
    }
    if (error instanceof AppError && error.code === 'not_found') {
      return { found: null, why: 'missing' };
    }
    throw error;
  }
}
