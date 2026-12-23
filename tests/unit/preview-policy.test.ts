import { expect, it } from 'vitest';
import { startModels, startProviders, startRoutes, TASKS } from '@/preview/areas/admin/data';
import {
  isAnthropic,
  permits,
  refusalOf,
  regionOf,
  resultOf,
  type Provider,
} from '@/preview/areas/admin/policy';

const provider = (more: Partial<Provider>): Provider => ({
  id: 'x',
  name: 'x',
  kind: 'compatible',
  address: 'https://ai.example.com',
  regions: { iran: 'a letter', abroad: 'a letter' },
  condition: 'on',
  ...more,
});

it('never permits Anthropic for Iran, however it is written down', () => {
  for (const hidden of [
    provider({ kind: 'anthropic' }),
    provider({ address: 'https://gateway.example.com/anthropic/v1' }),
    provider({ name: 'My Claude' }),
  ]) {
    expect(permits(hidden, 'iran')).toBe(false);
    expect(permits(hidden, 'abroad')).toBe(true);
  }
  const model = { id: 'm', provider: 'x', name: 'claude-by-proxy', stage: 'all' } as const;
  expect(permits(provider({}), 'iran', model)).toBe(false);
});

it('permits nothing without a recorded source', () => {
  expect(permits(provider({ regions: {} }), 'iran')).toBe(false);
  expect(permits(provider({ regions: {} }), 'abroad')).toBe(false);
});

it('takes the strict route as soon as one side is in Iran or unknown', () => {
  expect(regionOf('abroad', 'abroad')).toBe('abroad');
  for (const [one, other] of [
    ['iran', 'abroad'],
    ['abroad', 'iran'],
    ['abroad', 'unknown'],
    ['unknown', 'abroad'],
  ] as const) {
    expect(regionOf(one, other)).toBe('iran');
  }
});

it('no route for Iran reaches Anthropic, whichever models are chosen and whatever is broken', () => {
  for (const broken of [undefined, ...startProviders.map(({ id }) => id)]) {
    const providers = startProviders.map((one) =>
      one.id === broken ? { ...one, condition: 'broken' as const } : one,
    );
    for (const { id: main } of startModels) {
      for (const { id: spare } of startModels) {
        const result = resultOf({ main, spare }, 'iran', providers, startModels);
        if (result.way === 'off') continue;
        const model = startModels.find(({ id }) => id === result.model)!;
        const used = providers.find(({ id }) => id === model.provider)!;
        expect(isAnthropic(used, model)).toBe(false);
        expect(used.id).not.toBe(broken);
      }
    }
  }
});

it('works at the start, and is off for Iran when the only permitted provider is', () => {
  const stopped = startProviders.map((one) =>
    one.kind === 'own' ? { ...one, condition: 'stopped' as const } : one,
  );
  for (const task of TASKS) {
    expect(resultOf(startRoutes.iran[task], 'iran', startProviders, startModels).way).toBe('main');
    expect(resultOf(startRoutes.iran[task], 'iran', stopped, startModels)).toEqual({ way: 'off' });
    expect(resultOf(startRoutes.abroad[task], 'abroad', stopped, startModels).way).toBe('main');
  }
  expect(refusalOf('nothing', 'iran', startProviders, startModels)).toBe('missing');
});
