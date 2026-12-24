import { ESLint } from 'eslint';
import { beforeAll, expect, it } from 'vitest';

const eslint = new ESLint();
// The first call loads the configuration and all plugins, which is slow on a busy computer.
beforeAll(() => eslint.lintText('', { filePath: 'src/lib/warm-up.ts' }), 60_000);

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
  "await tx.$executeRaw`set local app.staff_id = 'x'`;",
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

it.each([
  `const x = parseFloat(value);`,
  `const x = Number.parseFloat(value);`,
  `const x = price.toFixed(2);`,
  `const x = Number(price.amount);`,
  `const x = +price.amount;`,
])('money cannot become a float: %s', async (code) => {
  expect(await problems(code)).toEqual([expect.stringMatching(/@\/lib\/money/)]);
});

it.each([
  `const x = <p>Hello</p>;`,
  `const x = <p>سلام</p>;`,
  `const x = <p>{'Hello'}</p>;`,
  `const x = <p>{ok && 'Hello'}</p>;`,
  'const x = <p>{`Hello ${name}`}</p>;',
  `const x = <img alt="Photo" />;`,
  `const x = <button aria-label={ok ? 'Close' : other} />;`,
  `const x = <Field label="Name" />;`,
  `const message = 'سفارش ثبت شد';`,
])('texts cannot be written in the code: %s', async (code) => {
  const found = await problems(code, 'src/components/ui/x.tsx');
  expect(found.length).toBeGreaterThan(0);
  expect(new Set(found)).toEqual(new Set(['Put the text in src/messages and use t().']));
});

it('allows texts from message files, class names, symbols and names of things', async () => {
  const code = `const x = <Field label={t('ui.close')} name="phone" className="p-2">{t('ui.close')}: 1</Field>;`;
  expect(await problems(code, 'src/components/ui/x.tsx')).toEqual([]);
});
