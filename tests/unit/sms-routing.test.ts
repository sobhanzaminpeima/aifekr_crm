import { it, expect } from 'vitest';
import { createSmsRouter, type SmsRoute, type Report } from '@/lib/sms/router';
import type { SmsMessage } from '@/lib/sms';
const make = (id: string, priority: number): SmsRoute => ({
  id,
  priority,
  line: 'line',
  template: 'otp',
  types: ['login', 'campaign'],
  approved: true,
  price: 1n,
  credit: 100000n,
  limit: 50000,
});
const code = {
  kind: 'sign_in_code',
  to: '+989121234567',
  code: '123456',
  locale: 'fa',
} as SmsMessage;
it('uses a second provider for login while a 50,000 message campaign is blocked', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tried: string[] = [];
  let accepted = 0;
  const router = createSmsRouter(
    [make('second', 2), make('first', 1)],
    async (r) => {
      tried.push(r.id);
      return r.id === 'first' ? 'rejected' : 'accepted';
    },
    async () => {
      await gate;
      accepted++;
      return 'accepted';
    },
    () => {},
  );
  const jobs = Array.from({ length: 50000 }, (_, i) => ({
    type: 'campaign' as const,
    businessId: 'test',
    to: String(i),
    text: 'test',
    consent: true,
  }));
  const done = router.campaign(jobs);
  await router.sender.send(code);
  expect(tried).toEqual(['first', 'second']);
  expect(accepted).toBe(0);
  release();
  expect(await done).toEqual({ processed: 50000, sent: 50000 });
});
it('does not retry uncertain sends, expose secrets, or use unapproved templates or depleted credit', async () => {
  const reports: Report[] = [];
  const routes = [
    { ...make('empty', 1), credit: 0n },
    { ...make('draft', 2), approved: false },
    { ...make('uncertain', 3), credit: 1n },
    make('last', 4),
  ];
  const router = createSmsRouter(
    routes,
    async (r) => {
      if (r.id === 'uncertain') throw Error(code.code);
      return 'accepted';
    },
    async () => 'accepted',
    (r) => reports.push(r),
  );
  await expect(router.sender.send(code)).rejects.toThrow('sms.unavailable');
  expect(reports).toEqual([
    { provider: 'uncertain', businessId: null, state: 'unknown', cost: 0n, low: true },
  ]);
  await router.sender.send(code);
  expect(reports[1]?.provider).toBe('last');
  expect(
    await router.campaign([
      { type: 'campaign', businessId: 'b', to: 'test', text: 'test', consent: false },
    ]),
  ).toEqual({ sent: 0, processed: 1 });
});
