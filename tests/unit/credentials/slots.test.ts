import { expect, it } from 'vitest';
import { createSlots } from '@/lib/credentials/slots';

function work() {
  const state: { started: boolean; resolve: (value: string) => void } = {
    started: false,
    resolve: () => {},
  };
  const promise = new Promise<string>((resolve) => (state.resolve = resolve));
  const run = () => {
    state.started = true;
    return promise;
  };
  return { run, state };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

it('runs two, lets one wait and refuses the next one at once', async () => {
  const slots = createSlots(2, 1);
  const [a, b, c, d] = [work(), work(), work(), work()] as const;
  const results = [slots(a.run), slots(b.run), slots(c.run)];
  expect(await slots(d.run)).toEqual({ kind: 'busy' });
  expect([a, b, c, d].map(({ state }) => state.started)).toEqual([true, true, false, false]);

  a.state.resolve('a');
  await settle();
  expect(c.state.started).toBe(true);
  b.state.resolve('b');
  c.state.resolve('c');
  expect(await Promise.all(results)).toEqual(
    ['a', 'b', 'c'].map((value) => ({ kind: 'done', value })),
  );
});

it('gives the place back after a failure', async () => {
  const slots = createSlots(1, 0);
  for (let i = 0; i < 3; i += 1) {
    await expect(slots(() => Promise.reject(new Error('no memory')))).rejects.toThrow('no memory');
  }
  expect(await slots(async () => 1)).toEqual({ kind: 'done', value: 1 });
  expect(await slots(async () => 2)).toEqual({ kind: 'done', value: 2 });
});
