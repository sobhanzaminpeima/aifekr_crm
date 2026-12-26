import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// The adviser suggests and cannot act. What it does not import, it cannot call.
it('the adviser has no tool that changes anything but its own brief', () => {
  const text = readFileSync('src/lib/platform/adviser.ts', 'utf8');
  const imports = [...text.matchAll(/from '([^']+)'/g)].map(([, name]) => name).toSorted();
  expect(imports).toEqual([
    './authorize',
    './operations/retention',
    '@/lib/db',
    '@/lib/time',
    'zod',
  ]);
  const writes = [
    ...text.matchAll(
      /\.(create|update|upsert|delete|settle|forBusiness|alertOwners|requestSupport|fitPlan)\w*\(/g,
    ),
  ];
  expect(writes.map(([all]) => all)).toEqual(['.createMany(']);
  expect(text).toContain('platformBrief.createMany(');
  expect(text).not.toMatch(/executeRaw|insert into|update "|delete from/i);
});
