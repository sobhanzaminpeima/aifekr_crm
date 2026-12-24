import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import type { Proof } from '@/lib/accounts/proof';
import { requireMember, type Member } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';
import { contextOf, proofOf, proofPage } from '../staff/server';

// For the pages and server actions of support access and the audit log. The services decide.

export const HERE = '/app/support-access';

/** The problems that people can do something about. `field`: where the form shows it. */
const PROBLEMS = {
  'access.denied': { text: 'support.problems.denied' },
  not_found: { text: 'support.problems.not_found' },
  'support.over': { text: 'support.problems.over' },
  'support.reason': { text: 'support.problems.reason', field: 'reason' },
  'support.hours': { text: 'support.problems.hours', field: 'hours' },
  'support.scope': { text: 'support.problems.scope', field: 'scope' },
  'support.open_already': { text: 'support.problems.open_already' },
} as const satisfies Record<string, { text: MessageKey; field?: string }>;
const isProblem = (code: string): code is keyof typeof PROBLEMS => Object.hasOwn(PROBLEMS, code);

export async function change(
  work: (scope: TenantScope, proof: Proof | undefined) => Promise<unknown>,
): Promise<FormResult> {
  const member = await requireMember();
  try {
    await withTenant(contextOf(member), (scope) => work(scope, proofOf(member)));
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(proofPage(HERE));
    if (!isProblem(error.code)) throw error;
    const problem = PROBLEMS[error.code];
    const text = (await getT())(problem.text);
    return 'field' in problem ? { errors: { [problem.field]: text } } : { message: text };
  }
  revalidatePath('/app', 'layout');
  return {};
}

/** The clock of the business. */
export const businessZone = (member: Member): Promise<string> =>
  withTenant(contextOf(member), async ({ tx, businessId }) => {
    const { region } = await tx.business.findUniqueOrThrow({
      where: { id: businessId },
      select: { region: true },
    });
    return zoneOfRegion(region);
  });
export const zoneOfRegion = (region: string) => (region === 'iran' ? 'Asia/Tehran' : 'UTC');

type Query = Record<string, string | string[] | undefined>;
/** One value from the address of a page. One that comes twice does not count. */
export const one = (query: Query, name: string): string | undefined => {
  const value = query[name];
  return typeof value === 'string' && value ? value : undefined;
};
