'use server';

import type { FormResult } from '@/components/ui/form';
import { people } from '@/lib/platform/people';
import { changeOwn } from '../work';

const PAGE = '/admin/me/sessions';

export async function endOwnSession(id: string): Promise<FormResult> {
  return changeOwn(PAGE, async (staff) => void (await people().me.endSessions(staff, String(id))));
}

export async function endOtherSessions(): Promise<FormResult> {
  return changeOwn(PAGE, async (staff) => void (await people().me.endSessions(staff)));
}
