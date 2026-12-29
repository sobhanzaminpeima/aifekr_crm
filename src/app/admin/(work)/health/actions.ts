'use server';

import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { retryDead } from '@/lib/platform/operations/events';

export async function retryEvents(): Promise<FormResult> {
  return change('/admin/health', (scope, proof) => retryDead(scope, proof));
}
