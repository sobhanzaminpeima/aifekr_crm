import { readFileSync } from 'node:fs';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, newBusinesses, newUser, rolledBack } from '../support/database';
import { newBranch, newMember } from '../support/members';
import { newStaff } from '../support/platform';

// The guard of a restore: what had been waiting at the moment of the copy was probably done
// afterwards. One row that waits in every way, and nothing of it may go on by itself.

/** What psql gets, without its own commands. The transaction here is never kept. */
const guard = readFileSync('ops/pilot/after-restore.sql', 'utf8').replace(
  /^(?:\\.*|BEGIN;|COMMIT;)$/gm,
  '',
);

let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(() => owner.end());

describe('a restored server', () => {
  it('does nothing by itself that waited at the moment of the copy', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const branchId = await newBranch(owner, businessId);
    const userId = await newMember(owner, businessId, { role: 'owner' });
    const other = await newUser(owner);
    // Before the transaction below, because it ends one of its own.
    const staffId = await newStaff(owner, { role: 'owner' });

    await rolledBack(owner, async () => {
      const one = async (sql: string, values: unknown[] = []) =>
        (await owner.query(sql, values)).rows[0] as Record<string, unknown>;
      const add = async (sql: string, values: unknown[] = []) =>
        (await one(`insert into ${sql} returning "id"::text`, values)).id as string;
      // Like the superuser of the restore, who sees every business.
      const { rows: tables } = await owner.query(
        `select relname from pg_class where relforcerowsecurity and relnamespace = 'public'::regnamespace`,
      );
      for (const { relname } of tables) {
        await owner.query(`alter table "${relname}" no force row level security`);
      }

      const event = (key: string, topic: string, status: string, attempts: number, due: string) =>
        add(
          `"OutboxEvent" ("businessId", "topic", "payload", "idempotencyKey", "status", "attempts",
             "nextAttemptAt")
           values ($1, $2, '{}', $3, $4::"OutboxStatus", $5, now() + $6::interval)`,
          [businessId, topic, key, status, attempts, due],
        );
      const events = {
        waiting: await event('a', 'x', 'pending', 0, '-1 minute'),
        inWork: await event('b', 'x', 'processing', 1, '1 minute'),
        triedBefore: await event('c', 'x', 'pending', 2, '1 minute'),
        planned: await event('d', 'x', 'pending', 0, '3 hours'),
        done: await event('e', 'x', 'done', 1, '-1 hour'),
        missedMorning: await event('f', 'team.morning', 'pending', 0, '-50 hours'),
      };
      const connection = await add(
        `"ChannelConnection" ("businessId", "medium", "label", "secretHash", "branchId", "ownerId")
         values ($1, 'web', 'x', 'x', $2, $3)`,
        [businessId, branchId, userId],
      );
      const conversation = await add(
        `"Conversation" ("businessId", "connectionId", "sender", "name", "branchId", "ownerId")
         values ($1, $2, 'x', 'x', $3, $4)`,
        [businessId, connection, branchId, userId],
      );
      const message = await add(
        `"InboxMessage" ("businessId", "conversationId", "position", "direction", "dedupe",
           "content", "status") values ($1, $2, 1, 'out', 'x', '{}', 'queued')`,
        [businessId, conversation],
      );
      const mass = await add(
        `"MassAction" ("action", "details", "total", "createdById")
         values ('business.suspend', '{}', 1, $1)`,
        [staffId],
      );
      const phone = await add(
        `"PhoneChange" ("userId", "reason", "newPhone", "readyAt")
         values ($1, 'recovery', '+989120000000', now() + interval '73 hours')`,
        [other],
      );
      const support = await add(
        `"SupportAccess" ("businessId", "status", "hours", "reason", "decidedById")
         values ($1, 'open', 4, 'test', $2)`,
        [businessId, userId],
      );
      const erasure = await add(
        `"ErasureRequest" ("businessId", "requestedBy", "readyAt")
         values ($1, $2, now() + interval '30 days')`,
        [businessId, userId],
      );
      const session = await add(
        `"Session" ("userId", "expiresAt") values ($1, now() + interval '1 day')`,
        [other],
      );
      const key = await add(
        `"ApiKey" ("businessId", "memberId", name, hash, hint, scopes, "actorType", "actorId")
         values ($1, $2, 'x', gen_random_uuid(), 'x', '{}', 'user', 'x')`,
        [businessId, userId],
      );

      await owner.query(guard);

      const status = async (table: string, id: string) =>
        (await one(`select "status"::text from "${table}" where "id" = $1`, [id])).status;
      const after: Record<string, unknown> = {};
      for (const [name, id] of Object.entries(events))
        after[name] = await status('OutboxEvent', id);
      expect(after).toEqual({
        waiting: 'dead',
        inWork: 'dead',
        triedBefore: 'dead',
        planned: 'pending',
        done: 'done',
        missedMorning: 'pending',
      });
      // The reports of the morning go on at their hour. Otherwise none would ever come again.
      const next = await one(
        `select "nextAttemptAt" > now() as later, "nextAttemptAt" <= now() + interval '1 day' as soon,
           extract(epoch from "nextAttemptAt" - (now() - interval '50 hours'))::int % 86400 as moved
         from "OutboxEvent" where "id" = $1`,
        [events.missedMorning],
      );
      expect(next).toEqual({ later: true, soon: true, moved: 0 });
      expect(await status('InboxMessage', message)).toBe('unknown');
      expect(await status('MassAction', mass)).toBe('stopped');
      expect(await status('PhoneChange', phone)).toBe('cancelled');
      expect(await status('SupportAccess', support)).toBe('ended');
      expect(await one(`select "counts" from "ErasureRequest" where "id" = $1`, [erasure])).toEqual(
        {
          counts: { restored: true },
        },
      );
      expect(
        await one(`select "revokedAt" is not null as dead from "ApiKey" where id = $1`, [key]),
      ).toEqual({ dead: true });
      expect(await one(`select "endReason" from "Session" where "id" = $1`, [session])).toEqual({
        endReason: 'restored',
      });
    });
  });
});
