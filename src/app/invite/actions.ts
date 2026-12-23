'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { accounts } from '@/lib/accounts';
import { requireSignedIn } from '@/lib/accounts/server';
import { database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { acceptInvitation, declineInvitation } from '@/lib/staff/accept';

/** The id comes from the browser. Only an invitation for the own number is found by it. */
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

async function problemOf(error: unknown): Promise<string> {
  const t = await getT();
  if (error instanceof AppError && error.code === 'plan.users_full') {
    return t('staff.problems.users_full');
  }
  if (error instanceof AppError && error.code === 'not_found') {
    return t('staff.problems.invitation_gone');
  }
  throw error;
}

/** Makes the person a member and leads into the business. */
export async function accept(invitationId: string): Promise<string | void> {
  const person = await requireSignedIn();
  try {
    if (!isId(invitationId)) throw new AppError('not_found');
    const { businessId } = await acceptInvitation(database(), {
      invitationId,
      userId: person.userId,
    });
    await accounts().enter(person, businessId);
  } catch (error) {
    return problemOf(error);
  }
  redirect('/app');
}

export async function decline(invitationId: string): Promise<string | void> {
  const { userId } = await requireSignedIn();
  try {
    if (!isId(invitationId)) throw new AppError('not_found');
    await declineInvitation(database(), { invitationId, userId });
  } catch (error) {
    return problemOf(error);
  }
  revalidatePath('/invite');
}
