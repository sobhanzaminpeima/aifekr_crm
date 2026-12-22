import { aifekrProblem } from './aifekr-guard';
import { envSchema, type Env, type EnvName } from './schema';

export class EnvError extends Error {
  override name = 'EnvError';
}

/** Checks the environment. The error names each wrong variable and never shows a value. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const names = Object.keys(envSchema.shape) as EnvName[];
  // An empty line in .env counts as missing.
  const values = Object.fromEntries(names.map((name) => [name, source[name]?.trim() || undefined]));
  const problems = new Map<string, string>();

  for (const name of names) {
    const value = values[name];
    const problem = value && aifekrProblem(name, value, source);
    if (problem) problems.set(name, problem);
  }

  const result = envSchema.safeParse(values);
  for (const issue of result.error?.issues ?? []) {
    const name = String(issue.path[0]);
    if (!problems.has(name)) problems.set(name, issue.message);
  }

  if (!result.success || problems.size > 0) {
    const lines = [...problems].map(([name, problem]) => `- ${name} ${problem}.`);
    throw new EnvError(`The environment is not correct. See .env.example.\n${lines.join('\n')}`);
  }
  return result.data;
}
