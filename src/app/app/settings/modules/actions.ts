'use server';

import { z } from 'zod';
import { switchModule } from '@/lib/business/modules';
import { AppError } from '@/lib/errors';
import { change } from '../work';

const wanted = z.strictObject({ module: z.string().max(40), isOn: z.boolean() });

export async function saveModule(input: z.input<typeof wanted>): Promise<string | void> {
  const { message } = await change('/app/settings/modules', async (scope) => {
    const read = wanted.safeParse(input);
    if (!read.success) throw new AppError('not_found');
    await switchModule(scope, read.data);
  });
  return message;
}
