'use server';

import type { FormResult } from '@/components/ui/form';
import { change } from '@/app/admin/run';
import { AppError } from '@/lib/errors';
import { decideApproval, withdrawApproval } from '@/lib/platform/approvals';

const PAGE = '/admin/approvals';

export async function answerApproval(id: string, yes: boolean): Promise<FormResult> {
  return change(PAGE, (scope, proof) => decideApproval(scope, { id, yes: yes === true }, proof));
}

export async function takeBackApproval(id: string): Promise<FormResult> {
  return change(PAGE, async (scope) => {
    if (!(await withdrawApproval(scope, id))) throw new AppError('approval.over');
  });
}
