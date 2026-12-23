// What the isolation test knows about each table. A new table must be added here, or the test fails.
import type { Client } from 'pg';

/** Tables without businessId, each with the reason. `tenantColumn`: checked like a tenant table. */
export const WITHOUT_BUSINESS_ID: Record<string, { reason: string; tenantColumn?: string }> = {
  Business: { reason: 'It is the tenant: its id is the businessId.', tenantColumn: 'id' },
  User: { reason: 'A person is global. A policy shows only people of a visible membership.' },
  PlatformAuditLog: { reason: 'Events without a business. crm_app can add rows, not read them.' },
  PublicHoliday: { reason: 'The same for every business. crm_app can only read it.' },
  _prisma_migrations: { reason: 'The list of Prisma Migrate. Only crm_owner can read it.' },
};

/** Policies besides tenant_isolation. The condition must stay exactly this. */
export const EXTRA_POLICIES = [
  {
    // Own memberships, before a business is chosen.
    table: 'Membership',
    policy: 'own_memberships',
    command: 'SELECT',
    using:
      `(("userId" = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND ` +
      `(NULLIF(current_setting('app.tenant_id'::text, true), ''::text) IS NULL))`,
  },
];

/** Indexes of tenant tables that do not start with businessId. Primary keys need no entry. */
export const OTHER_INDEXES = [
  'Membership_userId_idx', // own memberships, before a business is chosen
  'OutboxEvent_status_nextAttemptAt_idx', // claim_outbox_events looks over all businesses
  'IdempotencyKey_expiresAt_idx', // delete_expired_idempotency_keys looks over all businesses
];

/** Adds one row of `businessId`. Called with several roles, so use only values, no lookups. */
export type Fixture = (client: Client, businessId: string, userId: string) => Promise<unknown>;

export const FIXTURES: Record<string, Fixture> = {
  Business: (client, businessId) =>
    client.query('insert into "Business" ("id", "name", "region") values ($1, $2, $3)', [
      businessId,
      'Test',
      'iran',
    ]),
  Membership: (client, businessId, userId) =>
    client.query('insert into "Membership" ("businessId", "userId") values ($1, $2)', [
      businessId,
      userId,
    ]),
  AuditLog: (client, businessId) =>
    client.query(
      `insert into "AuditLog"
         ("businessId", "actorType", "actorId", "action", "targetType", "targetId")
       values ($1, 'system', 'test', 'test.create', 'Test', '1')`,
      [businessId],
    ),
  OutboxEvent: (client, businessId) =>
    client.query(
      `insert into "OutboxEvent" ("businessId", "topic", "payload", "idempotencyKey", "status")
       values ($1, 'test', '{}', gen_random_uuid(), 'done')`,
      [businessId],
    ),
  IdempotencyKey: (client, businessId) =>
    client.query(
      `insert into "IdempotencyKey" ("businessId", "scope", "key", "requestHash", "expiresAt")
       values ($1, 'test', gen_random_uuid(), 'hash', now() + interval '1 hour')`,
      [businessId],
    ),
  DataKey: (client, businessId) =>
    client.query(
      `insert into "DataKey" ("businessId", "version", "wrappedKey", "masterKeyId")
       values ($1, 1 + floor(random() * 1000000000)::int, 'not a key', 'test')`,
      [businessId],
    ),
  ClosedDay: (client, businessId) =>
    client.query(
      `insert into "ClosedDay" ("businessId", "day", "name", "createdByType", "createdById")
       values ($1, date '2026-01-01' + floor(random() * 30000)::int, 'Test', 'system', 'test')`,
      [businessId],
    ),
};
