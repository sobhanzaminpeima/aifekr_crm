'use server';

import { refresh } from 'next/cache';
import { requireMember } from '@/lib/accounts/server';
import { markRead } from '@/lib/announcements';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { contextOf } from '../staff/server';

/** One that is not there any more needs no answer: the page is new afterwards anyway. */
export async function readAnnouncement(id: string): Promise<void> {
  const member = await requireMember();
  try {
    await withTenant(contextOf(member), (scope) => markRead(scope, id));
  } catch (error) {
    if (!(error instanceof AppError && error.code === 'not_found')) throw error;
  }
  refresh();
}
