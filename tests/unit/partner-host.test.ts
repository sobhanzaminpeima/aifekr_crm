import { describe, expect, it } from 'vitest';
import type { Database } from '@/lib/db';
import { createPartnerHosts, isPageOfPartner } from '@/lib/resellers/host';

const fake = (answers: (string[] | Error)[]) => {
  let asked = 0;
  const db = {
    withAccounts: async () => {
      const answer = answers[Math.min(asked++, answers.length - 1)]!;
      if (answer instanceof Error) throw answer;
      return answer.map((domain) => ({ domain }));
    },
  } as unknown as Pick<Database, 'withAccounts'>;
  return { db, count: () => asked };
};

describe('the domain of a reseller', () => {
  it('counts only when it is proved, whatever the letters and the port', async () => {
    const hosts = createPartnerHosts(fake([['crm.sunny.ir']]).db);
    const find = (host: string | null) => hosts.find(host, 'crm.aifekr.com');
    expect(await find('CRM.sunny.ir')).toBe('crm.sunny.ir');
    expect(await find('crm.sunny.ir:3110')).toBe('crm.sunny.ir:3110');
    for (const host of [null, 'crm.aifekr.com', 'sunny.ir', 'x.crm.sunny.ir', 'crm.sunny.ir/a', ''])
      expect(await find(host)).toBeNull();
  });

  it('is asked once a minute, and an error keeps the last answer', async () => {
    let now = 0;
    const { db, count } = fake([['a.ir'], new Error('down'), ['b.ir']]);
    const hosts = createPartnerHosts(db, () => now);
    const find = (host: string) => hosts.find(host, 'x');
    await Promise.all([find('a.ir'), find('b.ir'), find('a.ir')]);
    expect(count()).toBe(1);
    now = 60_001;
    expect(await find('a.ir')).toBe('a.ir');
    now = 120_002;
    expect([await find('a.ir'), await find('b.ir')]).toEqual([null, 'b.ir']);
  });

  it('is the same name with a dot at its end, and is asked again soon after an error', async () => {
    let now = 0;
    const hosts = createPartnerHosts(fake([new Error('down'), ['a.ir']]).db, () => now);
    expect(await hosts.find('a.ir', 'x')).toBeNull();
    now = 2_001;
    expect(await hosts.find('a.ir.', 'x')).toBe('a.ir');
    expect(await hosts.find('a.ir.:3110', 'x')).toBe('a.ir:3110');
  });

  it('has only the way in, the business area and what these need', () => {
    for (const path of ['/signin', '/app', '/app/customers', '/pay/a/b', '/api/v1/me'])
      expect(isPageOfPartner(path)).toBe(true);
    for (const path of ['/', '/admin', '/partner', '/pricing', '/showcase', '/preview/shop'])
      expect(isPageOfPartner(path)).toBe(false);
  });
});
