import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { adminProofPage, requireStaff } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';

/**
 * For a server action on the own sign-in. The services do their slow work outside of a transaction,
 * so this gives them the person and not a scope as change() does. Without a fresh proof it leads to
 * the page that asks for one, and back. `stay`: the page is not drawn again.
 */
export async function changeOwn(
  here: `/admin/${string}`,
  work: (staff: StaffSession) => Promise<FormResult | void>,
  { stay = false }: { stay?: boolean } = {},
): Promise<FormResult> {
  const staff = await requireStaff();
  let answer: FormResult | void;
  try {
    answer = await work(staff);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(adminProofPage(here));
    const t = await getT();
    switch (error.code) {
      case 'not_found':
        return { message: t('platform.problems.not_found') };
      case 'access.denied':
        return { message: t('platform.problems.denied') };
      case 'me.last_factor':
        return { message: t('platformPeople.me.lastFactor') };
      case 'staff.login':
        return { errors: { login: t('platformPeople.staff.problems.login') } };
      case 'staff.login_taken':
        return { errors: { login: t('platformPeople.staff.problems.login_taken') } };
      case 'emergency.exists':
        return { message: t('platformPeople.staff.problems.exists') };
    }
    throw error;
  }
  if (answer) return answer;
  if (!stay) refresh();
  return {};
}
