import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Translate } from '@/lib/i18n/translate';
import { getT } from '@/lib/i18n/server';
import type { PlatformProof } from '@/lib/platform/proof';
import { adminProofPage, asStaff, requireStaff } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';

// For the pages and server actions of /admin. The services decide; this passes on who is there and
// turns a refusal into words.

/** `field`: where the form shows it. */
export type Problems = Record<string, { text: (t: Translate) => string; field?: string }>;

/** The problems of every area. Each area adds its own as the last argument of change(). */
const SHARED: Problems = {
  'access.denied': { text: (t) => t('platform.problems.denied') },
  not_found: { text: (t) => t('platform.problems.not_found') },
  'approval.needed': { text: (t) => t('platform.problems.approval_needed') },
  'approval.over': { text: (t) => t('platform.problems.approval_over') },
  'approval.own': { text: (t) => t('platform.problems.approval_own') },
  'approval.reason': { text: (t) => t('platform.problems.approval_reason'), field: 'reason' },
  'staff.last_owner': { text: (t) => t('platform.problems.last_owner') },
};

/**
 * Runs one change in one transaction for a server action. `here` is the page of the form: people come
 * back to it after they have shown who they are.
 */
export async function change(
  here: `/admin${string}`,
  work: (scope: PlatformScope, proof: PlatformProof | undefined) => Promise<unknown>,
  problems: Problems = {},
): Promise<FormResult> {
  const staff = await requireStaff();
  try {
    await asStaff(staff, work);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(adminProofPage(here));
    const problem = { ...SHARED, ...problems }[error.code];
    if (!problem) throw error;
    const text = problem.text(await getT());
    return problem.field ? { errors: { [problem.field]: text } } : { message: text };
  }
  revalidatePath('/admin', 'layout');
  return {};
}

/** What a page shows, or why there is nothing. */
export async function read<Found>(
  staff: StaffSession,
  work: (scope: PlatformScope) => Promise<Found>,
): Promise<{ found: Found } | { found: null; why: 'denied' | 'missing' }> {
  try {
    return { found: await asStaff(staff, work) };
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
