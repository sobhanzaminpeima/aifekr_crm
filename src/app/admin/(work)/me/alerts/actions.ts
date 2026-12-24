'use server';

import type { FormResult } from '@/components/ui/form';
import { people } from '@/lib/platform/people';
import { changeOwn } from '../work';

const PAGE = '/admin/me/alerts';

export async function readOwnAlert(id: string): Promise<FormResult> {
  return changeOwn(PAGE, (staff) => people().me.markRead(staff, String(id)));
}

export async function readOwnAlerts(): Promise<FormResult> {
  return changeOwn(PAGE, (staff) => people().me.markRead(staff));
}
