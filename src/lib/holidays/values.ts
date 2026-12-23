import { z } from 'zod';
import { cleanLine } from '@/lib/text/normalize';
import { isDay, type Day } from '@/lib/time';

/** PostgreSQL has a type for a day without time. Prisma shows it as midnight in UTC. */
export const toDate = (day: Day) => new Date(`${day}T00:00:00Z`);
export const toDay = (date: Date) => date.toISOString().slice(0, 10) as Day;

export const daySchema = z.custom<Day>(isDay, { error: 'must be a day such as 2026-12-23' });
export const nameSchema = z.string().transform(cleanLine).pipe(z.string().min(1).max(120));
