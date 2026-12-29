import { aifekrProblem } from './aifekr-guard';
import { developmentSmsProblem } from './development-sms';
import type { z } from 'zod';
import { copiesEnvSchema } from './copies';
import { envSchema, type Env } from './schema';
import { setupEnvSchema } from './setup';

type Source = Record<string, string | undefined>;

export class EnvError extends Error {
  override name = 'EnvError';
}

/** The settings of the application. The error names each wrong variable and never shows a value. */
export const parseEnv = (source: Source): Env => parse(envSchema, source);

/** The settings of the database tools. Never for the application. */
export const parseSetupEnv = (source: Source) => parse(setupEnvSchema, source);

/** The settings of the program that copies the whole platform. */
export const parseCopiesEnv = (source: Source) => parse(copiesEnvSchema, source);

function parse<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>, source: Source) {
  const names = Object.keys(schema.shape);
  // An empty line in .env counts as missing.
  const values = Object.fromEntries(names.map((name) => [name, source[name]?.trim() || undefined]));
  const problems = new Map<string, string>();

  for (const name of names) {
    const value = values[name];
    const problem =
      value && (aifekrProblem(name, value, source) ?? developmentSmsProblem(name, value, source));
    if (problem) problems.set(name, problem);
  }

  const result = schema.safeParse(values);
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
