'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { addBranch, closeBranch, renameBranch } from '@/lib/business/branches';
import { readForm } from '@/lib/http/read-form';
import { change } from '../work';

const PAGE = '/app/settings/branches';
const form = z.strictObject({ name: z.string().max(1000) });

export async function saveNewBranch(data: FormData): Promise<FormResult> {
  return change(PAGE, (scope) => addBranch(scope, readForm(form, data)));
}

export async function saveBranchName(branchId: string, data: FormData): Promise<FormResult> {
  return change(PAGE, (scope) => renameBranch(scope, { branchId, ...readForm(form, data) }));
}

/** Without a fresh proof it leads to the page that asks for one, and back to the list. */
export async function closeThisBranch(branchId: string): Promise<string | void> {
  const { message } = await change(PAGE, (scope, { person }) =>
    closeBranch(scope, { branchId }, requireProof(person)),
  );
  return message;
}
