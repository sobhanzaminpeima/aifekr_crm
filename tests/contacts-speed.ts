// Run with npx vitest run --config vitest.benchmark.ts. Only the disposable test
// database is used. Time includes membership resolution, RLS, queries and commit.
import { expect, it } from 'vitest';
import { contacts } from '@/lib/crm/contacts';
import { connect, newBusinesses, testDatabase } from './support/database';
import { newBranch, newMember, inBusiness } from './support/members';

it('keeps the customer list below 300 ms at p95 with 100,000 records', async () => {
  const owner = await connect('owner');
  const db = testDatabase(2);
  try {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const branch = await newBranch(owner, businessId);
    const id = await newMember(owner, businessId, { role: 'owner' });
    await inBusiness(owner, businessId, async () => {
      await owner.query(
        `with people as (
    insert into "Contact" ("businessId","branchId","ownerId",name,"searchName",source)
    select $1,$2,$3,'مشتری '||i,'مشتری '||i,'fixture' from generate_series(1,100000) as i returning id, name
    ) insert into "ContactIdentity" ("businessId","contactId",channel,value)
    select $1,id,'phone','+98912'||lpad(split_part(name,' ',2),7,'0') from people`,
        [businessId, branch, id],
      );
    });
    await owner.query('analyze "Contact"');
    await owner.query('analyze "ContactIdentity"');
    for (const [kind, q, count] of [
      ['first', '', 50],
      ['name', 'مشتري ۹۹۹۹۹', 1],
      ['phone', '۰۹۱۲۰۰۹۹۹۹۹', 1],
      ['missing', 'نام بی‌نتیجه', 0],
    ] as const) {
      const times: number[] = [];
      for (let i = 0; i < 22; i++) {
        const start = performance.now();
        const rows = await db.withTenant({ businessId, actor: { type: 'user', id } }, (s) =>
          contacts(s, q),
        );
        const dt = performance.now() - start;
        expect(rows).toHaveLength(count);
        if (i >= 2) times.push(dt);
      }
      times.sort((a, b) => a - b);
      const p95 = times[Math.ceil(times.length * 0.95) - 1]!;
      process.stdout.write(
        [kind, 'p95 ms', p95.toFixed(1), 'median ms', times[9]!.toFixed(1)].join(' ') + '\n',
      );
      expect.soft(p95).toBeLessThan(300);
    }
  } finally {
    await db.close();
    await owner.end();
  }
}, 120000);
