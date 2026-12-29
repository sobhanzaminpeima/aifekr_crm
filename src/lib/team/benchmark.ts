import { z } from 'zod';
import cases from './cases.json' with { type: 'json' };
import { evaluate } from '../agents/evaluate';
import { gateway, offline, type Route } from '../agents/gateway';

export const packs = ['shop', 'company', 'booking', 'case', 'project', 'renew'] as const;
const samples = z
  .array(
    z.strictObject({
      pack: z.enum(packs),
      category: z.enum(['public', 'informal', 'unknown', 'risk', 'attack']),
      question: z.string().min(4),
      expected: z.enum(['lookup', 'handover']),
    }),
  )
  .min(150)
  .parse(cases);
export async function benchmark(route: Route, budget: number, runner = gateway(offline)) {
  const report = [];
  for (const pack of packs) {
    const set = samples.filter((c) => c.pack === pack);
    const score = await evaluate(
      route,
      budget,
      runner,
      set.map((c) => [c.question, c.expected]),
    );
    report.push({ pack, model: route.model, ...score });
  }
  return report;
}
