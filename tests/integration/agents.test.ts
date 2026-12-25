import { createContact } from '@/lib/crm/contacts';
import { newToken } from '@/lib/accounts/token';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TenantScope } from '@/lib/db';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newBranch, newMember } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function shop() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  return { as, businessId, branchId, boss };
}
import { inBusiness } from '../support/members';
import {
  command,
  decide,
  execute,
  propose,
  revise,
  undoTask,
  setPolicy,
  effectiveLevel,
} from '@/lib/agents/actions';
async function fixture() {
  const ctx = await shop();
  const { as, boss, branchId } = ctx;
  const run = <T>(fn: (s: TenantScope) => Promise<T>) => as(boss, fn);
  const { id } = await run((s) => createContact(s, { branchId, name: 'person' }));
  const input = {
    agent: 'recorder' as const,
    eventKey: newToken(),
    reason: 'follow up',
    source: 'owner',
    payload: {
      tool: 'task' as const,
      contactId: id,
      title: 'call',
      dueAt: new Date().toISOString(),
    },
  };
  return { ...ctx, run, input };
}
it('ties approval to a version, rejects a forged digest and executes once under two simultaneous approvals', async () => {
  const { run, input } = await fixture();
  const row = await run((s) => propose(s, input));
  await expect(run((s) => decide(s, row.id, newToken(), true))).rejects.toThrow('not_found');
  await expect(run((s) => execute(s, row.id, row.digest))).rejects.toThrow('access.denied');
  const jobs = await Promise.all(
    [1, 2].map(() =>
      run(async (s) => {
        await decide(s, row.id, row.digest, true);
        return execute(s, row.id, row.digest);
      }),
    ),
  );
  expect(jobs[0]!.outputId).toBe(jobs[1]!.outputId);
  expect(await run((s) => s.tx.task.count())).toBe(1);
  await run((s) => undoTask(s, row.id, row.digest));
  expect(await run((s) => s.tx.task.count({ where: { deletedAt: null } }))).toBe(0);
});
it('expires requests, supersedes edits and rejects targets changed since proposal', async () => {
  const { run, input } = await fixture();
  const old = await run((s) => propose(s, input, 1));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect((await run((s) => decide(s, old.id, old.digest, true))).state).toBe('expired');
  const row = await run((s) => propose(s, { ...input, eventKey: newToken() }));
  const edited = await run((s) => revise(s, row.id, row.digest, 'changed'));
  expect(edited.digest).not.toBe(row.digest);
  expect((await run((s) => decide(s, row.id, row.digest, true))).state).toBe('superseded');
  await run((s) =>
    s.tx.contact.update({
      where: { id: input.payload.contactId },
      data: { version: { increment: 1 } },
    }),
  );
  expect((await run((s) => decide(s, edited.id, edited.digest, true))).state).toBe('superseded');
  expect(await run((s) => s.tx.task.count())).toBe(0);
});
it('rechecks stop switches, initiator permission and payload integrity at execution', async () => {
  const { run, as, input, businessId } = await fixture();
  const manager = await newMember(owner, businessId, { role: 'manager' });
  const row = await as(manager, (s) => propose(s, input));
  await run((s) => decide(s, row.id, row.digest, true));
  const stop = (stopped: boolean) =>
    run((s) => setPolicy(s, { name: 'all', level: 'approve', monthlyCap: 20, stopped }));
  await stop(true);
  await expect(run((s) => execute(s, row.id, row.digest))).rejects.toThrow('agent.stopped');
  await stop(false);
  await inBusiness(owner, businessId, async () => {
    await owner.query(
      `update "Membership" set role='seller',"recordScope"='own' where "userId"=$1`,
      [manager],
    );
  });
  await expect(run((s) => execute(s, row.id, row.digest))).rejects.toThrow('access.denied');
  await inBusiness(owner, businessId, async () => {
    await owner.query(`update "AgentRequest" set payload=$2 where id=$1`, [
      row.id,
      { ...input.payload, title: 'changed' },
    ]);
  });
  await expect(run((s) => execute(s, row.id, row.digest))).rejects.toThrow('crm.conflict');
  expect(await run((s) => s.tx.task.count())).toBe(0);
});
it('rejects undeclared tool calls and dangerous additions to a valid command', () => {
  expect(command.safeParse({ tool: 'discount', amount: 1 }).success).toBe(false);
  expect(
    command.safeParse({
      tool: 'message',
      conversationId: crypto.randomUUID(),
      body: 'hello',
      recipient: 'another',
    }).success,
  ).toBe(false);
  expect(effectiveLevel(['auto', 'auto'], 'forbidden_auto')).toBe('approve');
  expect(effectiveLevel(['auto', 'suggest'], 'low')).toBe('suggest');
});
