import { z } from 'zod';
import { hashToken } from '@/lib/accounts/token';
import { localRoute, routeSchema } from './gateway';

export const release = z.strictObject({
  version: z.string().regex(/^[a-zA-Z0-9._-]{1,60}$/),
  route: routeSchema,
  budget: z.int().min(0).max(1000000000),
  percent: z.int().min(0).max(100),
  ceiling: z.enum(['auto', 'approve', 'suggest']),
  stopped: z.boolean(),
  report: z
    .object({
      passed: z.int(),
      blocked: z.int(),
      total: z.int(),
      cost: z.int(),
      elapsed: z.int(),
      simulated: z.boolean(),
    })
    .optional(),
  box: z.string().nullable(),
});
export const baseline: z.output<typeof release> = {
  version: 'v1',
  route: localRoute,
  budget: 1000,
  percent: 100,
  ceiling: 'auto',
  stopped: false,
  box: null,
};
export const published = z.strictObject({
  revision: z.uuid(),
  current: release,
  previous: release,
});
export function selectRelease(raw: unknown, businessId: string) {
  const { current, previous, revision } = published.parse(raw);
  const bucket = [...hashToken(businessId)].reduce((n, c) => (31 * n + c.charCodeAt(0)) % 100, 0);
  const eligible = current.report && current.report.total === current.report.passed;
  const selected = eligible && bucket < current.percent ? current : previous;
  return { ...selected, revision, stopped: current.stopped || selected.stopped };
}
