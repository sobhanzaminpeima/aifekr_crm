import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember, type Member } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';

// What the pages and the server actions of the settings share. The services decide who may do what.

type Work<T> = (scope: TenantScope, member: Member) => Promise<T>;

async function inBusiness<T>(work: Work<T>): Promise<T> {
  const member = await requireMember();
  const { businessId, person } = member;
  return withTenant({ businessId, actor: { type: 'user', id: person.userId } }, (scope) =>
    work(scope, member),
  );
}

export type Why = 'denied' | 'off';

/** For a page: what the service gives, or why this person cannot see it. */
export async function look<T>(
  work: Work<T>,
): Promise<{ why: null; found: T } | { why: Why; found?: undefined }> {
  try {
    return { why: null, found: await inBusiness(work) };
  } catch (error) {
    if (error instanceof AppError && error.code === 'access.denied') return { why: 'denied' };
    if (error instanceof AppError && error.code === 'module.off') return { why: 'off' };
    throw error;
  }
}

/** The text of each expected problem, and the field that it belongs to. */
const PROBLEMS = {
  'access.denied': { key: 'ui.noPermission.title' },
  not_found: { key: 'business.problems.not_found' },
  'business.name': { key: 'business.problems.name', field: 'name' },
  'business.industry': { key: 'business.problems.industry', field: 'industry' },
  'branch.name_taken': { key: 'business.problems.branch_name_taken', field: 'name' },
  'branch.too_many': { key: 'business.problems.branch_too_many' },
  'branch.stock': { key: 'business.problems.branch_stock' },
  'branch.last': { key: 'business.problems.branch_last' },
  'branch.only_place': { key: 'business.problems.branch_only_place' },
  'module.off': { key: 'business.problems.module_off' },
  'module.not_in_plan': { key: 'business.problems.module_not_in_plan' },
} as const satisfies Record<string, { key: MessageKey; field?: string }>;
const isProblem = (code: string): code is keyof typeof PROBLEMS => Object.hasOwn(PROBLEMS, code);

/** For a server action: the page is new afterwards, or the answer says what is wrong. */
export async function change(page: string, work: Work<unknown>): Promise<FormResult> {
  try {
    await inBusiness(work);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(withNext('/app/account/prove', page));
    if (!isProblem(error.code)) throw error;
    const problem = PROBLEMS[error.code];
    const text = (await getT())(problem.key);
    return 'field' in problem ? { errors: { [problem.field]: text } } : { message: text };
  }
  refresh();
  return {};
}
