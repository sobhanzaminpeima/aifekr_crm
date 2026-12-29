import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { dropSlot, isSlotActive, makeSlot, slotState } from '@/copies/changes';
import { parseSetupEnv } from '@/lib/env';

// What the program of the copies asks the server about its place in the row of changes. The unit
// tests use stand-ins for the programs of PostgreSQL, so these questions are asked of a real one.

it('keeps the changes from the first moment, and knows its own new place again', async () => {
  const { CRM_DATABASE_ADMIN_URL } = parseSetupEnv(process.env);
  if (!CRM_DATABASE_ADMIN_URL) throw new Error('CRM_DATABASE_ADMIN_URL is missing.');
  const admin = new Client({ connectionString: CRM_DATABASE_ADMIN_URL });
  await admin.connect();
  const slot = `crm_test_${randomBytes(6).toString('hex')}`;
  const ask = async (sql: string) =>
    Object.values((await admin.query(sql)).rows[0] as Record<string, unknown>)[0];
  try {
    expect(await ask(slotState(slot))).toBe('none');
    expect(await ask(isSlotActive(slot))).toBe(false);
    await ask(makeSlot(slot));
    expect(await ask(slotState(slot))).toBe('reserved');
    await ask(dropSlot(slot));
    expect(await ask(slotState(slot))).toBe('none');

    // Made by another program: it is there and keeps nothing.
    await ask(`select pg_create_physical_replication_slot('${slot}')::text`);
    expect(await ask(slotState(slot))).toBe('new');
  } finally {
    if ((await ask(slotState(slot))) !== 'none') await ask(dropSlot(slot));
    await admin.end();
  }
});
