import { parseEnv } from '@/lib/env';
import { createClient } from './client';
import { createDatabase, type Database } from './database';

export { Prisma } from './generated/client';
export type {
  Actor,
  Database,
  TenantClient,
  TenantContext,
  TenantScope,
  UserClient,
} from './database';

// Next.js loads modules again during development. One pool per process is enough.
const shared = globalThis as { crmDatabase?: Database };
const database = () =>
  (shared.crmDatabase ??= createDatabase(createClient(parseEnv(process.env).CRM_DATABASE_URL)));

export const withTenant: Database['withTenant'] = (ctx, fn) => database().withTenant(ctx, fn);
export const withUser: Database['withUser'] = (userId, fn) => database().withUser(userId, fn);
export const claimOutboxEvents: Database['claimOutboxEvents'] = (limit, leaseSeconds) =>
  database().claimOutboxEvents(limit, leaseSeconds);
export const newId: Database['newId'] = () => database().newId();

/** For tools and the worker, when they end. */
export const closeDatabase = async () => shared.crmDatabase?.close();
