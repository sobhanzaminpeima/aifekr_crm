import { spawn, type ChildProcess } from 'node:child_process';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import { createBusiness } from '@/lib/business/create';
import { openPlatform, type PlatformRole, type PlatformScope } from '@/lib/db';
import { askApproval, decideApproval } from '@/lib/platform/approvals';
import { massPreview, readMass, startMass } from '@/lib/platform/business/mass';
import { askToClose, closeBusiness } from '@/lib/platform/business/status';
import { setAccount } from '@/lib/platform/business/accounts';
import { changeStaffRole, disableStaff, enableStaff } from '@/lib/platform/people/staff';
import { createPlan } from '@/lib/platform/product/plans';
import { platformProofOf } from '@/lib/platform/proof';
import { askSupport } from '@/lib/platform/support';
import { acceptSupport, openNow } from '@/lib/support/access';
import { connect, newUser, testDatabase, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff, removeTestPlans } from '../support/platform';
import { newPhone, startAt } from '../support/sign-in';
import { redisUrl } from '../support/worker';

// What the independent check of /admin tried on the services and on the real worker program.

const platform = openPlatform(urls.platform, 4);
const db = testDatabase(4);
let owner: Client;
let staff: Record<PlatformRole, string>;

beforeAll(async () => {
  startAt(1500);
  owner = await connect('owner');
});
beforeEach(async () => {
  await emptyPlatform(owner);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
afterAll(async () => {
  await emptyPlatform(owner);
  await removeTestPlans(owner);
  for (const one of [platform, db]) await one.close();
  await owner.end();
});

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proofOf = (role: PlatformRole) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow: true,
  });

async function newPlace(name = 'کلینیک') {
  const boss = await newUser(owner);
  const { businessId } = await createBusiness(db, {
    userId: boss,
    name,
    region: 'iran',
    industry: 'clinic',
    branch: 'یک',
  });
  return { businessId, boss };
}
const statusOf = (id: string) =>
  inBusiness(owner, id, async () => {
    const { rows } = await owner.query('select "status"::text from "Business" where "id" = $1', [
      id,
    ]);
    return rows[0]?.status as string | undefined;
  });

describe('the second person', () => {
  const REASON = 'پایان همکاری';
  async function approvedClosing() {
    const { businessId } = await newPlace('بستنی');
    await as('owner', (scope) =>
      askToClose(scope, { id: businessId, reason: REASON }, proofOf('owner')),
    );
    const { rows } = await owner.query('select "id"::text from "PlatformApproval"');
    const id = rows[0].id as string;
    await as('support', (scope) => decideApproval(scope, { id, yes: true }, proofOf('support')));
    return businessId;
  }
  const close = (id: string) =>
    as('owner', (scope) =>
      closeBusiness(scope, { id, reason: REASON, typed: 'بستنی' }, proofOf('owner')),
    );

  it('a yes counts no more when the person who gave it was closed meanwhile', async () => {
    const id = await approvedClosing();
    await as('owner', (scope) => disableStaff(scope, staff.support, proofOf('owner')));
    await expect(close(id)).rejects.toThrow('approval.needed');
  });

  it('a yes for one business does not close another one', async () => {
    await approvedClosing();
    const { businessId } = await newPlace('بستنی');
    await expect(close(businessId)).rejects.toThrow('approval.needed');
  });

  it('nobody asks for what needs no second person, or with a strange target', async () => {
    await expect(
      as('owner', (scope) =>
        askApproval(
          scope,
          { action: 'business.suspend', targetType: 'Business', targetId: 'x' },
          REASON,
          proofOf('owner'),
        ),
      ),
    ).rejects.toThrow('approval.not_needed');
  });
});

describe('support access of a colleague who may no longer help', () => {
  async function openAccess() {
    const { businessId, boss } = await newPlace();
    const id = await as('support', (scope) =>
      askSupport(scope, { businessId, scope: 'read', hours: 72, reason: 'کمک لازم است' }),
    );
    const byBoss = <T>(fn: Parameters<typeof db.withTenant<T>>[1]) =>
      db.withTenant({ businessId, actor: { type: 'user', id: boss } }, fn);
    const proof = requireProof({
      sessionId: 's',
      userId: boss,
      name: null,
      businessId: null,
      provedNow: true,
    });
    await byBoss((scope) => acceptSupport(scope, { id, hours: 72, scope: 'read', proof }));
    return { shown: async () => (await byBoss((scope) => openNow(scope))).rows };
  }

  it('ends when the account is closed, and does not come back with it', async () => {
    const { shown } = await openAccess();
    expect(await shown()).toHaveLength(1);
    await as('owner', (scope) => disableStaff(scope, staff.support, proofOf('owner')));
    const closed = await shown();
    await as('owner', (scope) => enableStaff(scope, staff.support, proofOf('owner')));
    expect({ closed, again: await shown() }).toEqual({ closed: [], again: [] });
  });

  it('ends when the person gets a role that does not help customers', async () => {
    const { shown } = await openAccess();
    await as('owner', (scope) =>
      changeStaffRole(scope, { id: staff.support, role: 'finance' }, proofOf('owner')),
    );
    expect(await shown()).toEqual([]);
  });
});

describe('the log of a customer', () => {
  it('says that we closed the account of its manager', async () => {
    const { businessId } = await newPlace();
    const boss = await newMember(owner, businessId, { role: 'manager' });
    const phone = newPhone();
    await owner.query('update "User" set "phone" = $2 where "id" = $1', [boss, phone]);
    const before = await count(businessId);
    await as('support', (scope) =>
      setAccount(scope, { phone, isOpen: false, reason: 'شماره گم شده' }, proofOf('support')),
    );
    expect(await count(businessId)).toBe(before + 1);
  });
  const count = (businessId: string) =>
    inBusiness(owner, businessId, async () =>
      Number((await owner.query('select count(*) from "AuditLog"')).rows[0].count),
    );
});

describe('a mass action in the real worker program', () => {
  /** Its own part of Redis, so it never meets the work of development. */
  const redis = new URL(redisUrl);
  redis.pathname = '/9';
  const running: ChildProcess[] = [];
  const startProgram = () => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/worker/index.ts'], {
      env: {
        ...process.env,
        CRM_DATABASE_URL: urls.app,
        CRM_ADMIN: 'on',
        CRM_ADMIN_DATABASE_URL: urls.platform,
        CRM_ADMIN_ADDRESSES: '127.0.0.1',
        CRM_REDIS_URL: redis.href,
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    running.push(child);
    return child;
  };
  const kill = (child: ChildProcess) =>
    new Promise<void>((done) => {
      if (child.exitCode !== null || child.signalCode !== null) return done();
      child.once('exit', () => done());
      child.kill('SIGKILL');
    });
  afterAll(async () => {
    for (const child of running) await kill(child);
  });

  it('goes on after a crash and touches every business once', { timeout: 240_000 }, async () => {
    const planId = await as('finance', (scope) =>
      createPlan(
        scope,
        {
          code: 'crash_plan',
          nameFa: 'گروهی',
          nameEn: 'Mass',
          position: 951,
          limits: { users: 9 },
          modules: [],
        },
        proofOf('finance'),
      ),
    );
    const places: string[] = [];
    for (let i = 0; i < 60; i++) {
      const { businessId } = await newPlace(`گروه ${i}`);
      await inBusiness(owner, businessId, () =>
        owner.query('update "Subscription" set "planId" = $1', [planId]),
      );
      places.push(businessId);
    }
    const preview = await as('owner', (scope) => massPreview(scope, { planId }));
    expect(preview.total).toBe(60);
    const mass = await as('owner', (scope) =>
      startMass(
        scope,
        {
          filter: { planId },
          change: { kind: 'business.suspend' },
          reason: 'پایان قرارداد',
          typed: '60',
        },
        proofOf('owner'),
      ),
    );
    const done = async () =>
      (
        await owner.query(
          `select count(*)::int as n from "MassActionItem"
           where "massActionId" = $1 and "status" = 'done'`,
          [mass],
        )
      ).rows[0].n as number;

    const first = startProgram();
    await expect.poll(done, { timeout: 60_000, interval: 5 }).toBeGreaterThan(0);
    await kill(first);
    const atCrash = await done();
    console.info(`the program was killed after ${atCrash} of 60`);
    startProgram();
    await expect.poll(done, { timeout: 120_000, interval: 200 }).toBe(60);

    for (const id of places) expect(await statusOf(id)).toBe('suspended');
    const { rows } = await owner.query(
      `select "targetId", count(*)::int as n from "PlatformAuditLog"
       where "action" = 'business.suspend' group by 1 having count(*) <> 1`,
    );
    expect(rows).toEqual([]);
    await expect
      .poll(async () => (await as('owner', (scope) => readMass(scope, { id: mass })))?.status)
      .toBe('done');
  });
});
