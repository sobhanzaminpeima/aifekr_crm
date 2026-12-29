import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { controls, decide, execute, propose, setPolicy } from '@/lib/agents/actions';
import { publish } from '@/lib/agents/publish';
import { createContact } from '@/lib/crm/contacts';
import {
  openDatabase,
  openPlatform,
  type Database,
  type PlatformRole,
  type PlatformScope,
  type TenantScope,
} from '@/lib/db';
import { maintenanceNow, readMaintenance } from '@/lib/maintenance';
import { readAgents, saveCeiling, stopAgents } from '@/lib/platform/agents';
import { switchMaintenance } from '@/lib/platform/product/settings';
import { platformProofOf } from '@/lib/platform/proof';
import { connect, newBusinesses, urls } from '../support/database';
import { inBusiness, newBranch, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';

const platform = openPlatform(urls.platform, 3);
let owner: Client;
let db: Database;
let staff: Record<PlatformRole, string>;
const clear = () =>
  owner.query(`delete from "PlatformSetting" where name like 'agents.%' or name = 'maintenance'`);

beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
  await emptyPlatform(owner);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
beforeEach(clear);
afterAll(async () => {
  await clear();
  await emptyPlatform(owner);
  await platform.close();
  await db.close();
  await owner.end();
});

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proof = (role: PlatformRole, provedNow = true) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow,
  });
type Kind = 'agent' | 'provider' | 'business';
const stop = (kind: Kind, name: string, isStopped = true) =>
  as('owner', (s) => stopAgents(s, { kind, name }, isStopped, proof('owner')));

async function shop() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const run = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id: boss } }, fn);
  const { id: contactId } = await run((s) => createContact(s, { branchId, name: 'person' }));
  const suggest = () =>
    run((s) =>
      propose(s, {
        agent: 'recorder',
        eventKey: newToken(),
        reason: 'follow up',
        source: 'owner',
        payload: { tool: 'task', contactId, title: 'call', dueAt: new Date().toISOString() },
      }),
    );
  const isStopped = (agent = 'recorder') => run(async (s) => (await controls(s, agent)).stopped);
  return { businessId, run, suggest, isStopped };
}

it('each stop button stops exactly its own part, and also work that was approved and waits', async () => {
  const [one, other] = [await shop(), await shop()];
  const row = await one.suggest();
  await one.run((s) => decide(s, row.id, row.digest, true));

  for (const [kind, name] of [
    ['agent', 'recorder'],
    ['agent', 'all'],
    ['business', one.businessId],
    ['provider', 'local'],
  ] as const) {
    await stop(kind, name);
    expect(await one.isStopped(), kind).toBe(true);
    await expect(one.run((s) => execute(s, row.id, row.digest))).rejects.toThrow('agent.stopped');
    expect(await other.isStopped(), kind).toBe(kind !== 'business');
    expect(await one.isStopped('sales'), kind).toBe(name !== 'recorder');
    await expect(stop(kind, name)).rejects.toThrow('agent.already');
    await stop(kind, name, false);
    expect(await one.isStopped(), kind).toBe(false);
  }
  // The yes that was given before still counts.
  await one.run((s) => execute(s, row.id, row.digest));
  expect(await one.run((s) => s.tx.task.count())).toBe(1);

  const { rows } = await owner.query(
    `select action, count(*)::int as n from "PlatformAuditLog"
     where action like 'agent.%' and "actorId" = $1 group by 1 order by 1`,
    [staff.owner],
  );
  expect(rows).toEqual([
    { action: 'agent.start', n: 4 },
    { action: 'agent.stop', n: 4 },
  ]);
});

it('starts a version that was stopped in its editor, and keeps the version', async () => {
  const one = await shop();
  const form = { target: 'recorder', revision: '', op: 'save', version: 'v7', model: 'local' };
  const rest = { provider: 'local', region: 'iran', source: 'own', price: '0', budget: '500' };
  await as('owner', (s) =>
    publish(
      s,
      { ...form, ...rest, percent: '100', ceiling: 'approve', state: 'stop', key: '' },
      proof('owner'),
    ),
  );
  expect(await one.isStopped()).toBe(true);
  await stop('agent', 'recorder', false);
  expect(await one.isStopped()).toBe(false);
  expect(await one.run(async (s) => (await controls(s, 'recorder')).budget)).toBe(500);
});

it('a highest level only lowers, for its own plan or industry, and takes back older approvals', async () => {
  const [one, other] = [await shop(), await shop()];
  await inBusiness(owner, one.businessId, () =>
    owner.query(`update "Business" set industry = 'insurance' where id = $1`, [one.businessId]),
  );
  const row = await one.suggest();
  const save = (level: 'suggest' | 'approve' | 'auto') =>
    as('owner', (s) =>
      saveCeiling(s, { kind: 'industries', id: 'insurance', level }, proof('owner')),
    );
  await save('suggest');
  const levels = ({ run }: typeof one) =>
    run(async (s) => (await controls(s, 'recorder')).levels as string[]);
  expect(await levels(one)).toContain('suggest');
  expect(await levels(other)).not.toContain('suggest');
  await expect(one.run((s) => decide(s, row.id, row.digest, true))).rejects.toThrow();
  // "Highest: automatic" gives a business nothing that its owner did not choose.
  await one.run((s) =>
    setPolicy(s, { name: 'all', level: 'suggest', monthlyCap: 20, stopped: false }),
  );
  await save('auto');
  expect(await levels(one)).toContain('suggest');

  for (const id of ['nothing', crypto.randomUUID()])
    for (const kind of ['plans', 'industries'] as const)
      await expect(
        as('owner', (s) => saveCeiling(s, { kind, id, level: 'suggest' }, proof('owner'))),
      ).rejects.toThrow('not_found');
});

it('counts what the assistants did like an independent query, without any text', async () => {
  const one = await shop();
  const row = await one.suggest();
  await one.run((s) => decide(s, row.id, row.digest, false));
  await one.suggest();
  const { rows, days } = await as('support', (s) => readAgents(s));
  const { rows: own } = await owner
    .query('begin; set local row_security = off')
    .then(() =>
      owner.query(
        `select count(*)::int as asked, count(*) filter (where state = 'rejected')::int as refused
         from "AgentRequest" where agent = 'recorder' and "createdAt" > now() - interval '30 days'`,
      ),
    )
    .catch(() => ({ rows: null as null | unknown[] }))
    .finally(() => owner.query('rollback'));
  const found = rows.find(({ name }) => name === 'recorder')!;
  expect(days).toBe(30);
  expect(found.asked).toBeGreaterThanOrEqual(2);
  expect(found.refused).toBeGreaterThanOrEqual(1);
  if (own) expect([{ asked: found.asked, refused: found.refused }]).toEqual(own);
  expect(Object.keys(found).toSorted()).toEqual(
    [
      'name',
      'agent',
      'runs',
      'helped',
      'handed',
      'cost',
      'asked',
      'refused',
      'isStopped',
    ].toSorted(),
  );
});

it('needs the right role and a new proof for every button', async () => {
  const all = { kind: 'agent', name: 'all' } as const;
  for (const role of ['support', 'finance'] as const) {
    await expect(as(role, (s) => stopAgents(s, all, true, proof(role)))).rejects.toThrow('denied');
    await expect(
      as(role, (s) => switchMaintenance(s, { isOn: true, minutes: 30 }, proof(role))),
    ).rejects.toThrow('denied');
  }
  await expect(as('finance', (s) => readAgents(s))).rejects.toThrow('denied');
  await expect(
    as('owner', (s) => stopAgents(s, all, true, proof('owner', false))),
  ).rejects.toThrow();
  await expect(
    as('owner', (s) => switchMaintenance(s, { isOn: true, minutes: 30 }, proof('owner', false))),
  ).rejects.toThrow();
  await expect(stop('business', crypto.randomUUID())).rejects.toThrow('not_found');
  await expect(stop('provider', 'nobody')).rejects.toThrow('not_found');
  await expect(stop('agent', 'nobody')).rejects.toThrow('not_found');
});

it('maintenance is seen everywhere at once, and ends only when somebody ends it', async () => {
  const one = await shop();
  const set = (isOn: boolean, minutes = 30) =>
    as('technical', (s) => switchMaintenance(s, { isOn, minutes }, proof('technical')));
  expect(await maintenanceNow(db)).toEqual({ isOn: false, until: null });
  for (const minutes of [4, 1441, 7.5, Number.NaN])
    await expect(set(true, minutes)).rejects.toThrow('setting.minutes');
  await set(true);
  const now = await maintenanceNow(db);
  expect(now.isOn).toBe(true);
  expect(now.until!.getTime() - Date.now()).toBeGreaterThan(28 * 60_000);
  expect(await one.run(readMaintenance)).toEqual(now);
  await owner.query(
    `update "PlatformSetting" set value = jsonb_set(value, '{until}', '"2020-01-01T00:00:00.000Z"') where name = 'maintenance'`,
  );
  expect((await maintenanceNow(db)).isOn).toBe(true);
  await set(false);
  expect((await maintenanceNow(db)).isOn).toBe(false);
});
