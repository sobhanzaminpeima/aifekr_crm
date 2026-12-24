import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';

const name = z.string().max(1000).transform(cleanLine).pipe(z.string().min(1).max(100));

/** The name of a business or of a branch, ready to be saved. Throws "business.name", or `code`. */
export function cleanName(typed: unknown, code = 'business.name'): string {
  const result = name.safeParse(typed);
  if (!result.success) throw new AppError(code);
  return result.data;
}
