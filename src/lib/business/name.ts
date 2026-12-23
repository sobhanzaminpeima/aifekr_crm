import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';

const name = z.string().max(1000).transform(cleanLine).pipe(z.string().min(1).max(100));

/** The name of a business or of a branch, ready to be saved. Throws "business.name". */
export function cleanName(typed: unknown): string {
  const result = name.safeParse(typed);
  if (!result.success) throw new AppError('business.name');
  return result.data;
}
