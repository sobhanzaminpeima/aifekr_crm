'use server';

import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { endColleagueSession } from '@/lib/platform/security';

export async function endSession(sessionId: string): Promise<FormResult> {
  return change('/admin/security', (scope, proof) => endColleagueSession(scope, sessionId, proof));
}
