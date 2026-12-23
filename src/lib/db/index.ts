import { parseEnv } from '@/lib/env';
import { createClient } from './client';
import { createDatabase, type Database } from './database';

export { Prisma } from './generated/client';
export { openPlatform, type PlatformScope } from './platform';
export type {
  CodePurpose,
  MemberRole,
  PhoneChangeStatus,
  ProofMeans,
  Region,
  StepPurpose,
} from './generated/enums';
export type {
  AccountsScope,
  Actor,
  Database,
  EventRef,
  OwnClient,
  PersonClient,
  TenantClient,
  TenantContext,
  TenantScope,
  UserClient,
} from './database';

// Next.js loads modules again during development. One pool per process is enough.
const shared = globalThis as { crmDatabase?: Database };
/** For the worker and the tools. It gives business data only through withTenant(), like the rest. */
export const database = () =>
  (shared.crmDatabase ??= createDatabase(createClient(parseEnv(process.env).CRM_DATABASE_URL)));

export const withTenant: Database['withTenant'] = (ctx, fn) => database().withTenant(ctx, fn);
export const withUser: Database['withUser'] = (userId, fn) => database().withUser(userId, fn);
export const newId: Database['newId'] = () => database().newId();

/** For tools and the worker, when they end. */
export const closeDatabase = async () => shared.crmDatabase?.close();
