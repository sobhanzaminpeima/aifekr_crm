'use server';

import type { FormResult } from '@/components/ui/form';
import { security } from '@/lib/security';
import { change } from '../work';

const PAGE = '/app/account/alerts';

export async function readAlert(id: string): Promise<FormResult> {
  return change(PAGE, (person) => security().alerts.markRead(person.userId, String(id)));
}

export async function readAllAlerts(): Promise<FormResult> {
  return change(PAGE, (person) => security().alerts.markRead(person.userId));
}
