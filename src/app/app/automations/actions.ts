'use server';

import {
  createAutomation,
  editAutomation,
  removeAutomation,
  restoreVersion,
  switchAutomation,
  testRun,
} from '@/lib/automation';
import { AppError } from '@/lib/errors';
import { isEventType } from '@/lib/events';
import { placeOfBusiness } from '@/lib/billing/rules';
import type { TenantScope } from '@/lib/db';
import { reader, shopWork } from '../products/work';
import { readSteps } from './read';

const LIST = '/app/automations';
type Known = { id: string; version: number };

async function contentOf(s: TenantScope, data: FormData) {
  const { text } = reader(data);
  const trigger = text('trigger');
  const steps = data.get('steps');
  if (!isEventType(trigger) || typeof steps !== 'string' || steps.length > 80_000)
    throw new AppError('automation.content');
  const { region } = await placeOfBusiness(s);
  return {
    name: text('name'),
    trigger,
    steps: readSteps(steps, region === 'iran' ? 'IRR' : 'USD'),
  };
}

export async function create(business: string, data: FormData) {
  return shopWork(business, async (s) => {
    const { id } = await createAutomation(s, await contentOf(s, data));
    return `${LIST}/${id}?done=saved`;
  });
}
export async function edit(business: string, known: Known, data: FormData) {
  return shopWork(business, async (s) => {
    await editAutomation(s, {
      ...(await contentOf(s, data)),
      id: known.id,
      version: known.version,
    });
    return `${LIST}/${known.id}?done=saved`;
  });
}
export async function turn(business: string, { id, version }: Known, on: boolean) {
  return shopWork(business, (s) => switchAutomation(s, { id, version, on: on === true }));
}
export async function remove(business: string, { id, version }: Known) {
  return shopWork(business, async (s) => {
    await removeAutomation(s, id, version);
    return `${LIST}?done=removed`;
  });
}
export async function restore(business: string, { id, version }: Known, round: number) {
  return shopWork(business, async (s) => {
    await restoreVersion(s, { id, version, round });
    return `${LIST}/${id}?done=saved`;
  });
}
export async function tryIt(business: string, id: string) {
  return shopWork(business, async (s) => {
    const run = await testRun(s, id);
    return `${LIST}/${id}?run=${run.id}#runs`;
  });
}
