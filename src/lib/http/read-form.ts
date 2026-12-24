import type { z } from 'zod';
import { AppError } from '@/lib/errors';

/**
 * Reads the fields of a form for a server action. A field that the form does not have, a field that
 * comes twice, a file, or something that is no form is refused as a whole: nobody can add a role or
 * a businessId and hope that it is used. Give a z.strictObject of texts.
 */
export function readForm<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape, z.core.$strict>,
  data: unknown,
): z.output<z.ZodObject<Shape, z.core.$strict>> {
  if (!(data instanceof FormData)) throw new AppError('form.malformed');
  const entries = [...data.entries()];
  const names = new Set(entries.map(([name]) => name));
  if (names.size !== entries.length) throw new AppError('form.malformed');
  const result = schema.safeParse(Object.fromEntries(entries));
  if (!result.success) throw new AppError('form.malformed');
  return result.data;
}
