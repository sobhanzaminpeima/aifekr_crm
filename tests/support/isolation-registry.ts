// What the isolation test knows about each table. A new table must be added here, or the test fails.
import type { Client } from 'pg';

/** Tables without businessId, each with the reason. `tenantColumn`: checked like a tenant table. */
export const WITHOUT_BUSINESS_ID: Record<string, { reason: string; tenantColumn?: string }> = {
  Business: { reason: 'It is the tenant: its id is the businessId.', tenantColumn: 'id' },
  User: { reason: 'A person is global. A policy shows only people of a visible membership.' },
  PlatformAuditLog: { reason: 'Events without a business. crm_app can add rows, not read them.' },
  PublicHoliday: { reason: 'The same for every business. crm_app can only read it.' },
  SignInCode: { reason: 'Exists before anybody is known. Holds a hash; the number for one day.' },
  RateCount: { reason: 'Counters of the sign-in. The key is a keyed hash.' },
  Session: { reason: 'Belongs to a person, who can be in several businesses.' },
  SessionToken: { reason: 'Hashes of tokens, found before anybody is known.' },
  SecurityStep: { reason: 'Steps of a sign-in or a proof, found before anybody is known.' },
  PlatformDataKey: { reason: 'Wrapped keys for secrets that belong to no business.' },
  Plan: { reason: 'The same for every business. crm_app can only read it.' },
  PlanPrice: { reason: 'The same for every business. crm_app can only read it.' },
  PlanLimit: { reason: 'The same for every business. crm_app can only read it.' },
  PlanModule: { reason: 'The same for every business. crm_app can only read it.' },
  UserPassword: { reason: 'Belongs to a person, who can be in several businesses.' },
  Authenticator: { reason: 'Belongs to a person, who can be in several businesses.' },
  RecoveryCode: { reason: 'Belongs to a person, who can be in several businesses.' },
  Passkey: { reason: 'Belongs to a person, who can be in several businesses.' },
  UserDevice: { reason: 'Belongs to a person, who can be in several businesses.' },
  Alert: { reason: 'Belongs to a person, who can be in several businesses.' },
  PhoneChange: { reason: 'Belongs to a person, who can be in several businesses.' },
  PlatformStaff: { reason: 'Our own people. Only crm_platform reaches it.' },
  PlatformAuthenticator: { reason: 'Belongs to one of our people. Only crm_platform.' },
  PlatformRecoveryCode: { reason: 'Belongs to one of our people. Only crm_platform.' },
  PlatformPasskey: { reason: 'Belongs to one of our people. Only crm_platform.' },
  PlatformDevice: { reason: 'Belongs to one of our people. Only crm_platform.' },
  PlatformStep: { reason: 'Steps of the sign-in of /admin. Only crm_platform.' },
  PlatformSession: { reason: 'Sessions of /admin. Only crm_platform.' },
  PlatformRateCount: { reason: 'Counters of the sign-in of /admin. Only crm_platform.' },
  PlatformAlert: { reason: 'Belongs to one of our people. Only crm_platform.' },
  PlatformApproval: { reason: 'Work of the platform. Only crm_platform.' },
  MassAction: { reason: 'Work of the platform. Only crm_platform.' },
  MassActionItem: { reason: 'Work of the platform. Only crm_platform.' },
  Announcement: {
    reason: 'For many businesses. A policy shows crm_app only what is meant for one.',
  },
  FeatureFlag: { reason: 'The same for every business. crm_app can only read it.' },
  PlatformSetting: { reason: 'The same for every business. crm_app can only read it.' },
  OperationReport: { reason: 'Backups and restore tests of the platform. Only crm_platform.' },
  OperationIncident: { reason: 'What is wrong with the platform. Only crm_platform.' },
  OperationError: { reason: 'Counts errors by names of our code. Written by record_error().' },
  _prisma_migrations: { reason: 'The list of Prisma Migrate. Only crm_owner can read it.' },
};

/**
 * Account and usage information: crm_platform sees these rows of all businesses. Never add a table that
 * holds what a business writes or keeps. For that there is support access, see SUPPORT.
 */
const PLATFORM_READS = [
  'AnnouncementRead',
  'Business',
  'BusinessCopy',
  'BusinessNote',
  'BusinessSignal',
  'ErasureRequest',
  'FeatureFlagChoice',
  'ModuleSwitch',
  'Subscription',
  'SubscriptionLimit',
  'SupportAccess',
  'SupportLog',
];

/**
 * Every tenant table must be here: may support see it while an owner allows it?
 * `open`: its migration has the line `SELECT allow_support('"Name"');`.
 * Any other text is the reason why it is closed or needs no permission.
 */
const ACCOUNT = 'Account and usage information, which the platform always sees.';
export const SUPPORT: Record<string, string> = {
  ...Object.fromEntries(PLATFORM_READS.map((name) => [name, ACCOUNT])),
  AuditLog: 'For the owner. The platform adds its own lines and has a log of its own.',
  Contact: 'open',
  Pipeline: 'open',
  PipelineStage: 'open',
  Deal: 'open',
  DealHistory: 'open',
  Task: 'open',
  ChannelConnection: 'Private inbox data.',
  ChannelReceipt: 'Private inbox data.',
  Conversation: 'Private inbox data.',
  InboxMessage: 'Private inbox data.',
  ChannelConsent: 'Private inbox data.',
  AgentPolicy: 'Restricted agent data.',
  AgentRequest: 'Restricted agent data.',
  AgentRun: 'Restricted agent data.',
  AgentCredit: 'Restricted agent data.',
  KnowledgeEntry: 'Restricted agent data.',
  StaffBotLink: 'Restricted agent data.',
  RecordKind: 'Private field definitions.',
  CustomerEntry: 'Field visibility must be checked for every reader.',
  EntryView: 'Personal filters of the operator.',
  ContactWatch: 'Private subscriptions of each member.',
  CustomerFile: 'Private customer attachments. No support downloads.',
  ContactActivity: 'open',
  ContactImport: 'Private upload history and column mappings belong to the operator.',
  ContactImportRow: 'An import can contain rejected private data, hidden from support.',
  ContactIdentity: 'open',
  Branch: 'Nothing to see for support before there are customers.',
  ClosedDay: 'Nothing to see for support before there are customers.',
  CustomRole: 'Nothing to see for support before there are customers.',
  DataKey: 'Keys. Never for support.',
  IdempotencyKey: 'Inner work of the program.',
  Invitation: 'Phone numbers of people who have not agreed yet.',
  InvitationBranch: 'Belongs to Invitation.',
  Membership: 'People of the business. The platform gets only the owners, from business_owners().',
  MembershipBranch: 'Belongs to Membership.',
  OutboxEvent: 'Inner work of the program.',
};

/** The one policy of an open table. It is restrictive: it only takes away. */
export const SUPPORT_POLICY = {
  policy: 'support_only',
  role: 'crm_platform',
  permissive: false,
  command: 'ALL',
  using: '( SELECT support_open(false) AS support_open)',
  check: '( SELECT support_open(true) AS support_open)',
};

/** Tenant tables that crm_app must not reach at all. */
export const NOT_FOR_APP = ['BusinessNote'];

/** Policies besides tenant_isolation. The condition must stay exactly this. `role`: only for it. */
export const EXTRA_POLICIES = [
  ...PLATFORM_READS.map((table) => ({
    table,
    policy: 'platform_reads',
    role: 'crm_platform',
    command: 'SELECT',
    using: 'true',
  })),
  {
    // Own memberships, before a business is chosen.
    table: 'Membership',
    policy: 'own_memberships',
    role: 'crm_app',
    command: 'SELECT',
    using:
      `(("userId" = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND ` +
      `(NULLIF(current_setting('app.tenant_id'::text, true), ''::text) IS NULL))`,
  },
  {
    // Names of the businesses of own active memberships, for the choice after the sign-in.
    table: 'Business',
    policy: 'own_businesses',
    role: 'crm_app',
    command: 'SELECT',
    using:
      `((NULLIF(current_setting('app.tenant_id'::text, true), ''::text) IS NULL) AND ` +
      `(EXISTS ( SELECT 1\n   FROM "Membership" m\n  WHERE ((m."businessId" = "Business".id) AND ` +
      `(m.status = 'active'::"MemberStatus") AND ` +
      `(m."userId" = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)))))`,
  },
];

/**
 * Tables of the sign-in. They belong to no business, so while a business is set nobody sees or
 * changes them. Each has exactly this one policy, for every role and every command.
 */
export const ONLY_WITHOUT_BUSINESS = {
  tables: ['PlatformDataKey', 'RateCount', 'SecurityStep', 'Session', 'SessionToken', 'SignInCode'],
  policy: 'no_tenant',
  condition: `(NULLIF(current_setting('app.tenant_id'::text, true), ''::text) IS NULL)`,
};

/**
 * What belongs to one person. Everybody else sees nothing, and while a business is set the person
 * neither. Each has exactly this one policy, for every role and every command.
 */
export const ONLY_FOR_PERSON = {
  tables: [
    'Alert',
    'Authenticator',
    'Passkey',
    'PhoneChange',
    'RecoveryCode',
    'UserDevice',
    'UserPassword',
  ],
  policy: 'own_rows',
  condition:
    `(("userId" = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND ` +
    `(NULLIF(current_setting('app.tenant_id'::text, true), ''::text) IS NULL))`,
};

/** For each of them: the statement that adds one row of the person $1. */
export const PERSON_ROWS: Record<string, string> = {
  Alert: `insert into "Alert" ("userId", "kind", "data") values ($1, 'test', '{}')`,
  Authenticator: `insert into "Authenticator" ("userId", "secret") values ($1, 'x')`,
  Passkey: `insert into "Passkey" ("userId", "credentialId", "publicKey", "webauthnUserId",
      "counter", "deviceType", "backedUp", "name")
    values ($1, gen_random_uuid(), 'x', 'x', 0, 'singleDevice', false, 'x')`,
  PhoneChange: `insert into "PhoneChange" ("userId", "reason", "newPhone", "readyAt")
    values ($1, 'change', '+12025550100', now() + interval '3 days')`,
  RecoveryCode: `insert into "RecoveryCode" ("userId", "hash") values ($1, 'x')`,
  UserDevice: `insert into "UserDevice" ("userId", "deviceHash", "name")
    values ($1, gen_random_uuid(), 'x')`,
  UserPassword: `insert into "UserPassword" ("userId", "hash", "fullyChecked")
    values ($1, 'x', true)`,
};

/** Adds one row to each table of ONLY_WITHOUT_BUSINESS. The person must exist. */
export async function addSignInRows(client: Client, userId: string) {
  await client.query(
    `insert into "SignInCode" ("challengeHash", "phone", "codeHash", "expiresAt")
     values (gen_random_uuid(), '+12025550100', 'x', now())`,
  );
  await client.query(
    `insert into "RateCount" ("key", "count", "expiresAt") values (gen_random_uuid(), 1, now())`,
  );
  await client.query(
    `insert into "SecurityStep" ("tokenHash", "purpose", "expiresAt")
     values (gen_random_uuid(), 'passkey_sign_in', now())`,
  );
  await client.query(
    `insert into "PlatformDataKey" ("version", "wrappedKey", "masterKeyId")
     values (1 + floor(random() * 1000000000)::int, 'not a key', 'test')`,
  );
  await client.query(
    `with s as (insert into "Session" ("userId", "expiresAt") values ($1, now()) returning "id")
     insert into "SessionToken" ("tokenHash", "sessionId") select gen_random_uuid(), "id" from s`,
    [userId],
  );
}

/** Indexes of tenant tables that do not start with businessId. Primary keys need no entry. */
export const OTHER_INDEXES = [
  'Membership_userId_idx', // own memberships, before a business is chosen
  'Invitation_phone_idx', // invitations_of looks over all businesses
  'SupportAccess_staffId_status_idx', // the platform looks over all businesses
  'AnnouncementRead_announcementId_idx', // the platform counts over all businesses
  'OutboxEvent_status_nextAttemptAt_idx', // claim_outbox_events looks over all businesses
  'IdempotencyKey_expiresAt_idx', // delete_expired_idempotency_keys looks over all businesses
];

/** Rows of the platform that the fixtures below need. See addPlatformRows() in ./platform.ts. */
export const FIXTURE_STAFF = '01900000-0000-7000-8000-00000000f001';
export const FIXTURE_ANNOUNCEMENT = '01900000-0000-7000-8000-00000000f002';

/** Adds one row of `businessId`. Called with several roles, so use only values, no lookups. */
export type Fixture = (client: Client, businessId: string, userId: string) => Promise<unknown>;

export const FIXTURES: Record<string, Fixture> = {
  BusinessSignal: (client, businessId) =>
    client.query(
      `insert into "BusinessSignal" ("businessId", "kind", "day") values ($1, 'health', now())`,
      [businessId],
    ),
  BusinessCopy: (client, businessId) =>
    client.query(
      `insert into "BusinessCopy" ("businessId", "kind", "bytes", "digest", "expiresAt")
       values ($1, 'daily', 1, 'x', now())`,
      [businessId],
    ),
  ErasureRequest: (client, businessId, userId) =>
    client.query(
      `insert into "ErasureRequest" ("businessId", "requestedBy", "readyAt")
       values ($1, $2, now() + interval '30 days')`,
      [businessId, userId],
    ),
  Business: (client, businessId) =>
    client.query('insert into "Business" ("id", "name", "region") values ($1, $2, $3)', [
      businessId,
      'Test',
      'iran',
    ]),
  // The id of the business is also the id of these two, so that MembershipBranch finds them.
  Branch: (client, businessId) =>
    client.query(
      `insert into "Branch" ("id", "businessId", "name", "createdByType", "createdById")
       values ($1, $1, 'Test', 'system', 'test')`,
      [businessId],
    ),
  Membership: (client, businessId, userId) =>
    client.query(
      `insert into "Membership" ("id", "businessId", "userId", "role") values ($1, $1, $2, 'manager')`,
      [businessId, userId],
    ),
  Contact: (client, businessId, userId) =>
    client.query(
      `insert into "Contact" ("id", "businessId", "branchId", "ownerId", "name", "searchName", "source")
       values ($1, $1, $1, $2, 'Sample', 'sample', 'manual')`,
      [businessId, userId],
    ),
  ContactImport: (c, b, u) =>
    c.query(
      `insert into "ContactImport" ("businessId",id,"branchId","actorId",policy,mapping,headers,total) values ($1,$1,$1,$2,'skip','{}','{}',1)`,
      [b, u],
    ),
  ContactImportRow: (c, b) =>
    c.query(
      `insert into "ContactImportRow" ("businessId","importId",row,data,original,problems) values($1,$1,1,'{}','[]','[]')`,
      [b],
    ),
  ChannelConnection: (c, b, u) =>
    c.query(
      `insert into "ChannelConnection" ("businessId",id,"branchId","ownerId",medium,label,"secretHash") values ($1,$1,$1,$2,'web','test','hash')`,
      [b, u],
    ),
  Conversation: (c, b, u) =>
    c.query(
      `insert into "Conversation" ("businessId",id,"branchId","ownerId","connectionId",sender,name) values ($1,$1,$1,$2,$1,'sender','name')`,
      [b, u],
    ),
  ChannelReceipt: (c, b) =>
    c.query(
      `insert into "ChannelReceipt" ("businessId",id,"connectionId","eventId",payload) values ($1,$1,$1,'event','test')`,
      [b],
    ),
  InboxMessage: (c, b) =>
    c.query(
      `insert into "InboxMessage" ("businessId",id,"conversationId",position,direction,dedupe,content,status) values ($1,$1,$1,1,'in','test','{}','received')`,
      [b],
    ),
  ChannelConsent: (c, b) =>
    c.query(
      `insert into "ChannelConsent" ("businessId",id,"conversationId",purpose,status,source) values ($1,$1,$1,'marketing','withdrawn','stop')`,
      [b],
    ),
  AgentPolicy: (c, b) =>
    c.query(`insert into "AgentPolicy" ("businessId",id,name) values ($1,$1,'test')`, [b]),
  AgentRequest: (c, b, u) =>
    c.query(
      `insert into "AgentRequest" ("businessId",id,"userId",agent,"eventKey",payload,digest,reason,source,"expiresAt","targetVersion") values ($1,$1,$2,'test','k','{}','hash','reason','source',now(),1)`,
      [b, u],
    ),
  AgentRun: (c, b, u) =>
    c.query(
      `insert into "AgentRun" ("businessId",id,"userId",agent,model,"eventKey",outcome,steps) values ($1,$1,$2,'test','local','k','done','{}')`,
      [b, u],
    ),
  AgentCredit: (c, b) =>
    c.query(
      `insert into "AgentCredit" ("businessId",id,"eventKey",issue,agent,kind,units) values ($1,$1,'k','issue','test','resolved',1)`,
      [b],
    ),
  KnowledgeEntry: (c, b) =>
    c.query(
      `insert into "KnowledgeEntry" ("businessId",id,title,body,search,source,state) values ($1,$1,'title','body','body','manual','ready')`,
      [b],
    ),
  StaffBotLink: (c, b, u) =>
    c.query(
      `insert into "StaffBotLink" ("businessId",id,"userId","tokenHash","expiresAt") values ($1,$1,$2,'hash',now())`,
      [b, u],
    ),
  RecordKind: (c, b) =>
    c.query(
      `insert into "RecordKind" ("businessId",id,name,single,fields) values ($1,$1,'test',false,'[]')`,
      [b],
    ),
  CustomerEntry: (c, b) =>
    c.query(
      `insert into "CustomerEntry" ("businessId","kindId","contactId",data,search) values($1,$1,$1,'{}','{}')`,
      [b],
    ),
  EntryView: (c, b, u) =>
    c.query(
      `insert into "EntryView" ("businessId","kindId","userId",name,field,term) values($1,$1,$2,'test','f0','test')`,
      [b, u],
    ),
  ContactWatch: (c, b, u) =>
    c.query(`insert into "ContactWatch" ("businessId","contactId","userId") values($1,$1,$2)`, [
      b,
      u,
    ]),
  CustomerFile: (c, b, u) =>
    c.query(
      `insert into "CustomerFile" ("businessId","contactId","actorId",name,size,digest) values($1,$1,$2,'test.pdf',20,repeat('a',64))`,
      [b, u],
    ),
  ContactActivity: (client, businessId) =>
    client.query(
      `insert into "ContactActivity" ("businessId", "contactId", "actorId", "action")
       values ($1, $1, 'test', 'create')`,
      [businessId],
    ),
  Pipeline: (c, b) =>
    c.query(`insert into "Pipeline" ("id","businessId","name") values ($1,$1,'Test')`, [b]),
  PipelineStage: (c, b) =>
    c.query(
      `insert into "PipelineStage" ("id","businessId","pipelineId","position","name","state") values ($1,$1,$1,1,'Test','open')`,
      [b],
    ),
  Deal: (c, b, u) =>
    c.query(
      `insert into "Deal" ("id","businessId","stageId","branchId","ownerId","contactId","title","value","currency") values ($1,$1,$1,$1,$2,$1,'Test',100,'IRR')`,
      [b, u],
    ),
  DealHistory: (c, b, u) =>
    c.query(
      `insert into "DealHistory" ("businessId","stageId","dealId","version","actorId") values ($1,$1,$1,1,$2)`,
      [b, u],
    ),
  Task: (c, b, u) =>
    c.query(
      `insert into "Task" ("businessId","branchId","contactId","ownerId","title","dueAt") values ($1,$1,$1,$2,'Test',now())`,
      [b, u],
    ),
  ContactIdentity: (client, businessId) =>
    client.query(
      `insert into "ContactIdentity" ("businessId", "contactId", "channel", "value")
       values ($1, $1, 'email', 'sample@example.org')`,
      [businessId],
    ),
  MembershipBranch: (client, businessId) =>
    client.query(
      `insert into "MembershipBranch" ("businessId", "membershipId", "branchId")
       values ($1, $1, $1)`,
      [businessId],
    ),
  CustomRole: (client, businessId) =>
    client.query(
      `insert into "CustomRole" ("businessId", "name", "actions", "createdByType", "createdById")
       values ($1, 'Test', '{}', 'system', 'test')`,
      [businessId],
    ),
  Invitation: (client, businessId) =>
    client.query(
      `insert into "Invitation" ("id", "businessId", "phone", "name", "role", "expiresAt",
         "createdByType", "createdById")
       values ($1, $1, '+12025550100', 'Test', 'manager', now(), 'system', 'test')`,
      [businessId],
    ),
  InvitationBranch: (client, businessId) =>
    client.query(
      `insert into "InvitationBranch" ("businessId", "invitationId", "branchId")
       values ($1, $1, $1)`,
      [businessId],
    ),
  Subscription: (client, businessId) =>
    client.query(
      `insert into "Subscription" ("businessId", "planId")
       values ($1, '01900000-0000-7000-8000-000000000101')`,
      [businessId],
    ),
  SubscriptionLimit: (client, businessId) =>
    client.query(
      `insert into "SubscriptionLimit" ("businessId", "name", "value") values ($1, 'users', 5)`,
      [businessId],
    ),
  ModuleSwitch: (client, businessId) =>
    client.query(
      `insert into "ModuleSwitch" ("businessId", "module", "isOn") values ($1, 'shop', true)`,
      [businessId],
    ),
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
  // A request without a person: the id of the business is also its id, for SupportLog.
  SupportAccess: (client, businessId) =>
    client.query(
      `insert into "SupportAccess" ("id", "businessId", "status", "hours", "reason")
       values ($1, $1, 'requested', 1, 'Test')`,
      [businessId],
    ),
  SupportLog: (client, businessId) =>
    client.query(
      `insert into "SupportLog"
         ("businessId", "accessId", "staffId", "staffName", "sessionId", "what", "txid")
       values ($1, $1, $2, 'Test', $1, 'test', 0)`,
      [businessId, FIXTURE_STAFF],
    ),
  BusinessNote: (client, businessId) =>
    client.query(
      `insert into "BusinessNote" ("businessId", "text", "createdById") values ($1, 'Test', $2)`,
      [businessId, FIXTURE_STAFF],
    ),
  FeatureFlagChoice: (client, businessId) =>
    client.query(
      `insert into "FeatureFlagChoice" ("businessId", "flag", "isOn") values ($1, 'test', true)`,
      [businessId],
    ),
  AnnouncementRead: (client, businessId, userId) =>
    client.query(
      `insert into "AnnouncementRead" ("businessId", "announcementId", "userId")
       values ($1, $2, $3)`,
      [businessId, FIXTURE_ANNOUNCEMENT, userId],
    ),
};
