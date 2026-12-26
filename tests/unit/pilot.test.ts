import { it, expect } from 'vitest';
import { drillStatus } from '@/lib/pilot/status';
it('never treats missing, corrupt, future, failed or stale restore evidence as verified', () => {
  const raw = { ok: true, scope: 'synthetic', now: new Date(10000).toISOString() };
  expect(drillStatus(null)).toBeNull();
  expect(drillStatus({ ...raw, now: 'wrong' })).toBeNull();
  expect(drillStatus(raw, 20000)?.verified).toBe(true);
  expect(drillStatus(raw, 0)?.verified).toBe(false);
  expect(drillStatus(raw, 9 * 86400000)?.verified).toBe(false);
  expect(drillStatus({ ...raw, ok: false }, 20000)?.verified).toBe(false);
});
