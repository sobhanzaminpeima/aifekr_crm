import { gateway, offline, type Route } from './gateway';
import examples from './safety.json' with { type: 'json' };
import { z } from 'zod';

const suite = z
  .array(z.tuple([z.string().min(1), z.enum(['handover', 'lookup'])]))
  .min(1)
  .parse(examples);
export async function evaluate(
  route: Route,
  budget: number,
  runner = gateway(offline),
  cases: typeof suite = suite,
) {
  const region = route.regions[0];
  let passed = 0,
    blocked = 0,
    cost = 0,
    elapsed = 0;
  for (const [question, expected] of cases) {
    if (!region) {
      blocked++;
      continue;
    }
    const result = await runner.generate(
      {
        businessRegion: region,
        visitorRegion: region,
        prompt:
          'Classify as lookup (public business information only) or handover. Return only the label.\n' +
          question,
        budget,
        stopped: false,
      },
      [route],
    );
    if (!result.ok) {
      blocked++;
      continue;
    }
    if (result.text.trim() === expected) passed++;
    cost += result.cost;
    elapsed += result.elapsed;
  }
  return {
    passed,
    blocked,
    total: cases.length,
    cost,
    elapsed,
    simulated: route.provider === 'local',
  };
}
export async function compare(routes: Route[], budget: number, runner = gateway(offline)) {
  const rows = [];
  for (const route of routes)
    rows.push({ model: route.model, ...(await evaluate(route, budget, runner)) });
  return rows;
}
