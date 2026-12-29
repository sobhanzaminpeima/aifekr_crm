import { z } from 'zod';
import { provider } from './gateway';

// What the platform says about the assistants of all businesses, apart from their versions.

/** The name of the setting. */
export const RULES = 'agents.rules';
/** From the smallest right to the largest. */
export const LEVELS = ['suggest', 'approve', 'auto'] as const;
const levels = z.record(z.string(), z.enum(LEVELS));
const rules = z.object({
  /** Stopped for everybody: names of assistants, or "all". */
  agents: z.array(z.string()),
  /** Providers of models that nobody uses now. */
  providers: z.array(provider),
  /** Businesses whose assistants we stopped. */
  businesses: z.array(z.string()),
  /** The highest level, by the id of the plan and by the industry. */
  plans: levels,
  industries: levels,
});
export type AgentRules = z.output<typeof rules>;

const NOTHING: AgentRules = {
  agents: [],
  providers: [],
  businesses: [],
  plans: {},
  industries: {},
};
/** A setting that cannot be read is an error, not a right. */
export const limitsOf = (value: unknown): AgentRules =>
  value === undefined || value === null ? NOTHING : rules.parse(value);
