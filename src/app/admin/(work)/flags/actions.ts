'use server';

import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { saveFlag } from '@/lib/platform/product/flags';
import { readCount } from '../businesses/parts/fields';
import { PROBLEMS } from '../businesses/parts/problems';

const HERE = '/admin/flags';
const text = z.string().max(200);

const newForm = z.strictObject({ name: text, percent: text });
export async function addFlag(data: FormData): Promise<FormResult> {
  const { name, percent } = readForm(newForm, data);
  return change(
    HERE,
    (scope, proof) =>
      saveFlag(scope, { name, percent: readCount(percent) ?? NaN, isNew: true }, proof),
    PROBLEMS,
  );
}

const shareForm = z.strictObject({ percent: text });
export async function saveShare(name: string, data: FormData): Promise<FormResult> {
  const { percent } = readForm(shareForm, data);
  return change(
    HERE,
    (scope, proof) =>
      saveFlag(
        scope,
        { name: String(name), percent: readCount(percent) ?? NaN, isNew: false },
        proof,
      ),
    PROBLEMS,
  );
}
