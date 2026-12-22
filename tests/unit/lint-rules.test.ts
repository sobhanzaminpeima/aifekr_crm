import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

const eslint = new ESLint();

/** Messages of our own rules for a line of code in a file. */
async function problems(code: string, filePath = 'src/lib/contacts/index.ts') {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((message) => message.fatal || /^no-(restricted-|console)/.test(message.ruleId ?? ''))
    .map((message) => message.message);
}

it.each([
  `import { createClient } from '@/lib/db/client';`,
  `import { PrismaClient } from '@/lib/db/generated/client';`,
  `import { createDatabase } from '../db/database';`,
  `import { PrismaPg } from '@prisma/adapter-pg';`,
  `import pg from 'pg';`,
  `export * from '@prisma/client';`,
  `const db = await import('@/lib/db/client');`,
  `const pg = require('pg');`,
])('feature code cannot reach the raw database: %s', async (code) => {
  expect(await problems(code)).toEqual([
    expect.stringContaining('Use withTenant() of "@/lib/db".'),
  ]);
});

it.each([
  "await tx.$executeRaw`select set_config('x', ${id}, true)`;",
  "await tx.$executeRaw`set local app.tenant_id = 'x'`;",
])('feature code cannot change the context: %s', async (code) => {
  expect(await problems(code)).toEqual(['Only src/lib/db sets the database context.']);
});

it('allows the public entry, and the raw client inside src/lib/db', async () => {
  expect(await problems(`import { withTenant } from '@/lib/db';`)).toEqual([]);
  expect(
    await problems(`import { PrismaPg } from '@prisma/adapter-pg';`, 'src/lib/db/x.ts'),
  ).toEqual([]);
});

it('only the startup check may use console in src, because the log hides personal data', async () => {
  const code = `console.log('x');`;
  expect(await problems(code)).toEqual([expect.stringContaining('Unexpected console')]);
  expect(await problems(code, 'src/worker/x.ts')).toHaveLength(1);
  expect(await problems(code, 'src/lib/env/startup.ts')).toEqual([]);
});
