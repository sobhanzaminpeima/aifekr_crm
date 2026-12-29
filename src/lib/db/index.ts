import { parseEnv } from '@/lib/env';
import { createClient } from './client';
import { createDatabase, type Database } from './database';
import { openPartnerDatabase, type PartnerDatabase } from './partner';
import { openPlatform, type Platform } from './platform';

export { databaseNow } from './clock';
export { Prisma } from './generated/client';
export {
  openPlatform,
  type AccountRow,
  type BusinessClient,
  type BusinessRow,
  type BusinessSearch,
  type OperationCounts,
  type OwnerRow,
  type Platform,
  type PlatformScope,
  type SupportVisit,
} from './platform';
export {
  openPartnerDatabase,
  PARTNER_ROLES,
  type PartnerBusiness,
  type PartnerDatabase,
  type PartnerHouse,
  type PartnerPerson,
  type PartnerRole,
  type PartnerScope,
  type Sold,
} from './partner';
export type {
  AnnouncementKind,
  ApprovalStatus,
  BusinessStatus,
  CodePurpose,
  MemberRole,
  PhoneChangeStatus,
  PlatformRole,
  PlatformStaffStatus,
  PlatformStepPurpose,
  ProofMeans,
  Region,
  StepPurpose,
  SupportScope,
  SupportStatus,
  UserStatus,
} from './generated/enums';
export type {
  AccountsScope,
  PublicClient,
  Actor,
  Database,
  EventRef,
  OwnClient,
  PersonClient,
  TenantClient,
  TenantContext,
  TenantScope,
  Need,
  UserClient,
} from './database';

// Next.js loads modules again during development. One pool per process is enough.
const shared = globalThis as {
  crmDatabase?: Database;
  crmPlatform?: Platform;
  crmPartner?: PartnerDatabase;
};
/** For the worker and the tools. It gives business data only through withTenant(), like the rest. */
export const database = () =>
  (shared.crmDatabase ??= createDatabase(createClient(parseEnv(process.env).CRM_DATABASE_URL)));

/** Another database with the same tables: the restored copy that src/copies/drill.ts looks at. */
export const openDatabase = (url: string): Database => createDatabase(createClient(url, 2));

/**
 * For /admin and nothing else: the role crm_platform, which reads no content of a business. It exists
 * only where CRM_ADMIN is on.
 */
export function platformDatabase(): Platform {
  if (shared.crmPlatform) return shared.crmPlatform;
  const { CRM_ADMIN_DATABASE_URL: url } = parseEnv(process.env);
  if (!url) throw new Error('/admin is off on this server.');
  return (shared.crmPlatform = openPlatform(url, 5));
}

/** For /partner and nothing else: the role crm_partner. null: there is no /partner on this server. */
export function partnerDatabase(): PartnerDatabase | null {
  if (shared.crmPartner) return shared.crmPartner;
  const { CRM_PARTNER_DATABASE_URL: url } = parseEnv(process.env);
  return url ? (shared.crmPartner = openPartnerDatabase(url)) : null;
}

export const withTenant: Database['withTenant'] = (...args) => database().withTenant(...args);
export const withUser: Database['withUser'] = (userId, fn) => database().withUser(userId, fn);
export const newId: Database['newId'] = () => database().newId();

/** For tools and the worker, when they end. */
export const closeDatabase = async () => shared.crmDatabase?.close();
