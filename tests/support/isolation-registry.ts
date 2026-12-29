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
  SaleItem: { reason: 'The same for every business. crm_app can only read it.' },
  PlatformCounter: { reason: 'The next number of our invoices. Only billing_settle() takes one.' },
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
  Reseller: { reason: 'Who sells to businesses. See resellers.test.ts.' },
  ResellerMember: { reason: 'People of a reseller. A policy shows a reseller only its own.' },
  PartnerSession: { reason: 'Sessions of /partner. No role reaches it, only functions.' },
  ResellerTerms: { reason: 'The contract with a reseller. A policy shows only its own.' },
  ResellerBrand: { reason: 'The face of a reseller. A policy shows only its own.' },
  ResellerEntry: { reason: 'The account of a reseller. A policy shows only its own.' },
  ResellerInvoice: { reason: 'The account of a reseller. A policy shows only its own.' },
  ResellerPayment: { reason: 'The account of a reseller. A policy shows only its own.' },
  PartnerThread: { reason: 'Conversations of three sides, each with a policy of its own.' },
  PartnerMessage: { reason: 'Conversations of three sides, each with a policy of its own.' },
  PartnerFile: { reason: 'Conversations of three sides, each with a policy of its own.' },
  Mailing: { reason: 'Messages to many, of us or of one reseller. Not for crm_app.' },
  MailingItem: { reason: 'Belongs to Mailing.' },
  CareJourney: { reason: 'The same for every business. crm_app can only read it.' },
  PlatformBrief: { reason: 'Numbers of the platform. Only crm_platform.' },
  Coupon: { reason: 'Of the platform. crm_app asks coupon_of() about one code.' },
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
  'BusinessMove',
  'BusinessNote',
  'BusinessSignal',
  'CareTouch',
  'CreditDispute',
  'ErasureRequest',
  'FeatureFlagChoice',
  'ModuleSwitch',
  'PlatformInvoice',
  'PlatformPayment',
  'Referral',
  'Subscription',
  'SubscriptionEvent',
  'SubscriptionLimit',
  'SupportAccess',
  'SupportLog',
  'WalletEntry',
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
  ProductCategory: 'open',
  TaxRate: 'open',
  Product: 'open',
  ProductOption: 'open',
  ProductVariant: 'open',
  Discount: 'open',
  Store: 'Private commerce data, unavailable to support.',
  StorePage: 'Private commerce data, unavailable to support.',
  BranchPrice: 'Private commerce data, unavailable to support.',
  StockTransfer: 'Private commerce data, unavailable to support.',
  StockTransferLine: 'Private commerce data, unavailable to support.',
  Till: 'Private commerce data, unavailable to support.',
  TillShift: 'Private commerce data, unavailable to support.',
  TillEntry: 'Private commerce data, unavailable to support.',
  TillConflict: 'Private commerce data, unavailable to support.',
  ShippingZone: 'Private commerce data, unavailable to support.',
  Parcel: 'Private commerce data, unavailable to support.',
  ParcelEvent: 'Private commerce data, unavailable to support.',
  Warehouse: 'open',
  StockItem: 'open',
  StockMovement: 'open',
  StockHold: 'open',
  ShopSetting: 'open',
  Order: 'open',
  OrderLine: 'open',
  OrderEvent: 'open',
  OrderReturn: 'open',
  OrderReturnLine: 'open',
  ProductImage: 'Files stay locked. No support downloads.',
  Cart: 'Belongs to a private conversation.',
  CartLine: 'Belongs to a private conversation.',
  Payment: 'Payment references and links.',
  Refund: 'What a person gave back to a buyer.',
  MoneySetting: 'The papers of the business.',
  PaymentAccount: 'The secret of the payment gateway.',
  InvoiceSeries: 'The papers of the business.',
  MoneyTemplate: 'The papers of the business.',
  Quote: 'Prices and data of a buyer.',
  QuoteVersion: 'Prices and data of a buyer.',
  Invoice: 'Prices and data of a buyer.',
  InvoiceLine: 'Prices and data of a buyer.',
  Instalment: 'What a buyer owes.',
  Cheque: 'Bank data of a buyer.',
  Contract: 'Private contracts.',
  ContractVersion: 'Private contracts.',
  Deposit: 'The bank account of the business.',
  MoneyEvent: 'What happened with money.',
  PaymentTry: 'Payment references and links.',
  TaxSubmission: 'The papers of the business.',
  Automation: 'Rules and texts that the business wrote.',
  AutomationVersion: 'Rules and texts that the business wrote.',
  AutomationRun: 'What happened with a customer.',
  SavedReport: 'What the business looks at.',
  SalesTarget: 'Plans of the business.',
  Advice: 'Numbers and customers of the business.',
  ApiKey: 'Keys. Never for support.',
  ApiUse: 'Belongs to ApiKey.',
  WebhookEndpoint: 'Addresses and secrets of other programs.',
  WebhookDelivery: 'What was sent to other programs.',
  ProductImport: 'Private upload history and column mappings belong to the operator.',
  ProductImportRow: 'An import can contain rejected private data, hidden from support.',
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
  CareChoice: 'What a person wants to hear.',
  ReferralCode: 'Only the code itself.',
  Thanks: 'Words between colleagues.',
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
  'Store_slug_key', // a shop address must be unique across businesses
  'store_verified', // only one business can serve a proved host
  'Membership_userId_idx', // own memberships, before a business is chosen
  'Invitation_phone_idx', // invitations_of looks over all businesses
  'SupportAccess_staffId_status_idx', // the platform looks over all businesses
  'AnnouncementRead_announcementId_idx', // the platform counts over all businesses
  'ApiKey_hash_key', // api_key_of() finds the business by the key
  'CreditDispute_status_id_idx', // the list of /admin
  'PlatformInvoice_number_key', // one series of numbers for the whole platform
  'PlatformInvoice_status_kind_dueAt_idx', // the list of /admin
  'PlatformPayment_provider_reference_key', // a receipt of the bank counts once, for anybody
  'PlatformPayment_status_method_id_idx', // the list of /admin
  'BusinessMove_state_id_idx', // the list of /admin
  'Business_resellerId_idx', // the functions of a reseller look for its businesses
  'CareTouch_state_id_idx', // the list of /admin
  'ReferralCode_code_key', // claim_referral() finds the business by the code
  'Referral_newBusinessId_key', // a business is introduced once, by anybody
  'SubscriptionEvent_createdAt_idx', // the numbers of a month in /admin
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
  BusinessMove: (client, businessId) =>
    client.query(
      `insert into "BusinessMove" ("businessId", "toId", "reason", "state", "askedByType", "askedById", "expiresAt")
       values ($1, uuidv7(), 'Test', 'refused', 'support', 'test', now())`,
      [businessId],
    ),
  CareTouch: (client, businessId) =>
    client.query(
      `insert into "CareTouch" ("businessId", "journey", "key", "state", "expiresAt")
       values ($1, 'weekly', gen_random_uuid(), 'proposed', now() + interval '1 day')`,
      [businessId],
    ),
  CareChoice: (client, businessId, userId) =>
    client.query(`insert into "CareChoice" ("businessId", "userId") values ($1, $2)`, [
      businessId,
      userId,
    ]),
  ReferralCode: (client, businessId) =>
    client.query(
      `insert into "ReferralCode" ("businessId", "code") values ($1, gen_random_uuid())`,
      [businessId],
    ),
  Referral: (client, businessId) =>
    client.query(`insert into "Referral" ("businessId", "newBusinessId") values ($1, uuidv7())`, [
      businessId,
    ]),
  // The colleague has the id of the person. See isolation.test.ts.
  Thanks: (client, businessId, userId) =>
    client.query(
      `insert into "Thanks" ("businessId", "fromId", "toId", "text") values ($1, $1, $2, 'Test')`,
      [businessId, userId],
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
  ProductCategory: (c, b) =>
    c.query(`insert into "ProductCategory" ("businessId",id,name) values ($1,$1,'Test')`, [b]),
  TaxRate: (c, b) =>
    c.query(`insert into "TaxRate" ("businessId",id,name,rate) values ($1,$1,'Test',1000)`, [b]),
  Product: (c, b) =>
    c.query(
      `insert into "Product" ("businessId",id,name,"searchName",currency) values ($1,$1,'Test','test','IRR')`,
      [b],
    ),
  ProductOption: (c, b) =>
    c.query(
      `insert into "ProductOption" ("businessId",id,"productId",position,name,"values") values ($1,$1,$1,0,'Test','{a}')`,
      [b],
    ),
  ProductVariant: (c, b) =>
    c.query(
      `insert into "ProductVariant" ("businessId",id,"productId",key,sku,price) values ($1,$1,$1,'a','T-1',1000)`,
      [b],
    ),
  ProductImage: (c, b, u) =>
    c.query(
      `insert into "ProductImage" ("businessId",id,"productId","actorId",name,size,digest) values ($1,$1,$1,$2,'test.png',20,repeat('a',64))`,
      [b, u],
    ),
  Discount: (c, b) =>
    c.query(
      `insert into "Discount" ("businessId",id,title,kind,value,currency) values ($1,$1,'Test','amount',1000,'IRR')`,
      [b],
    ),
  Warehouse: (c, b, u) =>
    c.query(
      `insert into "Warehouse" ("businessId",id,"branchId",name) values ($1,$1,$1,'Test'),($1,$2,$1,'Second')`,
      [b, u],
    ),
  Store: (c, b) =>
    c.query(
      `insert into "Store" ("businessId",id,slug,name) values ($1,$1,$1::uuid::text,'Test')`,
      [b],
    ),
  StorePage: (c, b) =>
    c.query(
      `insert into "StorePage" ("businessId",id,"storeId",slug,title,body) values ($1,$1,$1,'home','Test','Test')`,
      [b],
    ),
  BranchPrice: (c, b) =>
    c.query(
      `insert into "BranchPrice" ("businessId",id,"branchId","variantId",price,currency) values ($1,$1,$1,$1,10,'IRR')`,
      [b],
    ),
  StockTransfer: (c, b, u) =>
    c.query(
      `insert into "StockTransfer" ("businessId",id,"sourceId","destinationId","requesterId",key) values ($1,$1,$1,$2,$1,'test')`,
      [b, u],
    ),
  StockTransferLine: (c, b) =>
    c.query(
      `insert into "StockTransferLine" ("businessId",id,"transferId","variantId",quantity) values ($1,$1,$1,$1,1)`,
      [b],
    ),
  Till: (c, b) =>
    c.query(`insert into "Till" ("businessId",id,"branchId",name) values ($1,$1,$1,'Test')`, [b]),
  TillShift: (c, b) =>
    c.query(
      `insert into "TillShift" ("businessId",id,"tillId","cashierId",currency) values ($1,$1,$1,$1,'IRR')`,
      [b],
    ),
  TillEntry: (c, b) =>
    c.query(
      `insert into "TillEntry" ("businessId",id,"shiftId","actorId",key,position,kind,method,amount,currency) values ($1,$1,$1,$1,'test',1,'opening','cash',10,'IRR')`,
      [b],
    ),
  TillConflict: (c, b) =>
    c.query(
      `insert into "TillConflict" ("businessId",id,"orderId","variantId",missing) values ($1,$1,$1,$1,1)`,
      [b],
    ),
  ShippingZone: (c, b) =>
    c.query(
      `insert into "ShippingZone" ("businessId",id,"branchId",name,places,fee,currency,days) values ($1,$1,$1,'Test','[]',10,'IRR',1)`,
      [b],
    ),
  Parcel: (c, b) =>
    c.query(
      `insert into "Parcel" ("businessId",id,"orderId",carrier,key) values ($1,$1,$1,'manual','test')`,
      [b],
    ),
  ParcelEvent: (c, b) =>
    c.query(
      `insert into "ParcelEvent" ("businessId",id,"parcelId",position,key,state) values ($1,$1,$1,1,'test','ready')`,
      [b],
    ),
  StockItem: (c, b) =>
    c.query(
      `insert into "StockItem" ("businessId",id,"warehouseId","variantId") values ($1,$1,$1,$1)`,
      [b],
    ),
  StockMovement: (c, b) =>
    c.query(
      `insert into "StockMovement" ("businessId",id,"warehouseId","variantId",kind,quantity,"unitCost","onHand","averageCost",key,"actorType","actorId") values ($1,$1,$1,$1,'receive',1,1,1,1,'test','system','test')`,
      [b],
    ),
  StockHold: (c, b) =>
    c.query(
      `insert into "StockHold" ("businessId",id,"warehouseId","variantId","lineId",quantity) values ($1,$1,$1,$1,$1,1)`,
      [b],
    ),
  ShopSetting: (c, b) =>
    c.query(`insert into "ShopSetting" ("businessId",currency) values ($1,'IRR')`, [b]),
  Cart: (c, b) =>
    c.query(
      `insert into "Cart" ("businessId",id,"conversationId",channel,currency) values ($1,$1,$1,'telegram','IRR')`,
      [b],
    ),
  CartLine: (c, b) =>
    c.query(
      `insert into "CartLine" ("businessId",id,"cartId","variantId",quantity,"seenPrice") values ($1,$1,$1,$1,1,1)`,
      [b],
    ),
  Order: (c, b, u) =>
    c.query(
      `insert into "Order" ("businessId",id,"branchId","ownerId",number,"trackingCode",channel,status,currency,subtotal,"discountTotal","taxTotal",shipping,total) values ($1,$1,$1,$2,1001,'TEST','manual','draft','IRR',1000,0,0,0,1000)`,
      [b, u],
    ),
  OrderLine: (c, b) =>
    c.query(
      `insert into "OrderLine" ("businessId",id,"orderId","variantId",position,title,sku,quantity,"unitPrice",discount,"taxRate","taxIncluded",tax,total) values ($1,$1,$1,$1,0,'Test','T-1',1,1000,0,0,false,0,1000)`,
      [b],
    ),
  OrderEvent: (c, b) =>
    c.query(
      `insert into "OrderEvent" ("businessId",id,"orderId",kind,"actorType","actorId") values ($1,$1,$1,'created','system','test')`,
      [b],
    ),
  OrderReturn: (c, b) =>
    c.query(
      `insert into "OrderReturn" ("businessId",id,"orderId",key,reason,amount,restocked,"actorType","actorId") values ($1,$1,$1,'k','test',0,true,'system','test')`,
      [b],
    ),
  OrderReturnLine: (c, b) =>
    c.query(
      `insert into "OrderReturnLine" ("businessId",id,"returnId","lineId",quantity,amount) values ($1,$1,$1,$1,1,0)`,
      [b],
    ),
  Payment: (c, b) =>
    c.query(
      `insert into "Payment" ("businessId",id,"orderId",provider,method,status,amount,currency,"actorType","actorId") values ($1,$1,$1,'test','online','started',1000,'IRR','system','test')`,
      [b],
    ),
  Refund: (c, b) =>
    c.query(
      `insert into "Refund" ("businessId",id,"orderId",key,amount,currency,method,note,"actorType","actorId") values ($1,$1,$1,'k',1,'IRR','cash','test','system','test')`,
      [b],
    ),
  MoneySetting: (c, b) =>
    c.query(`insert into "MoneySetting" ("businessId",id,currency) values ($1,$1,'IRR')`, [b]),
  PaymentAccount: (c, b) =>
    c.query(
      `insert into "PaymentAccount" ("businessId",id,provider,"secretBox",hint,"actorType","actorId") values ($1,$1,'zarinpal','x','0000','system','test')`,
      [b],
    ),
  InvoiceSeries: (c, b) =>
    c.query(
      `insert into "InvoiceSeries" ("businessId",id,kind,year) values ($1,$1,'invoice',1405)`,
      [b],
    ),
  MoneyTemplate: (c, b) =>
    c.query(
      `insert into "MoneyTemplate" ("businessId",id,kind,name,data) values ($1,$1,'quote','test','{}')`,
      [b],
    ),
  Quote: (c, b, u) =>
    c.query(
      `insert into "Quote" ("businessId",id,"branchId","ownerId","contactId",number,title,currency,total,"validUntil") values ($1,$1,$1,$2,$1,1001,'test','IRR',1000,'2026-12-31')`,
      [b, u],
    ),
  QuoteVersion: (c, b) =>
    c.query(
      `insert into "QuoteVersion" ("businessId",id,"quoteId",round,lines,buyer,"validUntil",subtotal,"discountTotal","taxTotal",shipping,total) values ($1,$1,$1,1,'[]','{}','2026-12-31',1000,0,0,0,1000)`,
      [b],
    ),
  Invoice: (c, b, u) =>
    c.query(
      `insert into "Invoice" ("businessId",id,"branchId","ownerId",kind,currency,buyer,subtotal,"discountTotal","taxTotal",shipping,total) values ($1,$1,$1,$2,'invoice','IRR','{}',1000,0,0,0,1000)`,
      [b, u],
    ),
  InvoiceLine: (c, b) =>
    c.query(
      `insert into "InvoiceLine" ("businessId",id,"invoiceId",position,title,quantity,"unitPrice",discount,"taxRate","taxIncluded",tax,total) values ($1,$1,$1,0,'test',1,1000,0,0,false,0,1000)`,
      [b],
    ),
  Instalment: (c, b) =>
    c.query(
      `insert into "Instalment" ("businessId",id,"invoiceId",position,"dueOn",amount) values ($1,$1,$1,0,'2026-12-31',1000)`,
      [b],
    ),
  Cheque: (c, b, u) =>
    c.query(
      `insert into "Cheque" ("businessId",id,"branchId","ownerId",direction,number,bank,holder,amount,currency,"dueOn") values ($1,$1,$1,$2,'received','1','test','test',1000,'IRR','2026-12-31')`,
      [b, u],
    ),
  Contract: (c, b, u) =>
    c.query(
      `insert into "Contract" ("businessId",id,"branchId","ownerId","contactId",number,title) values ($1,$1,$1,$2,$1,1001,'test')`,
      [b, u],
    ),
  ContractVersion: (c, b) =>
    c.query(
      `insert into "ContractVersion" ("businessId",id,"contractId",round,body,"values") values ($1,$1,$1,1,'test','{}')`,
      [b],
    ),
  Deposit: (c, b) =>
    c.query(
      `insert into "Deposit" ("businessId",id,amount,currency,"paidOn",key,"actorType","actorId") values ($1,$1,1000,'IRR','2026-12-26','k','system','test')`,
      [b],
    ),
  MoneyEvent: (c, b) =>
    c.query(
      `insert into "MoneyEvent" ("businessId",id,subject,"subjectId",kind,"actorType","actorId") values ($1,$1,'invoice',$1,'created','system','test')`,
      [b],
    ),
  PaymentTry: (c, b) =>
    c.query(
      `insert into "PaymentTry" ("businessId",id,"paymentId",provider,reference,url) values ($1,$1,$1,'test','r','x')`,
      [b],
    ),
  TaxSubmission: (c, b) =>
    c.query(
      `insert into "TaxSubmission" ("businessId",id,"invoiceId",provider) values ($1,$1,$1,'fake')`,
      [b],
    ),
  Automation: (c, b, u) =>
    c.query(
      `insert into "Automation" ("businessId",id,"runnerId",name,trigger) values ($1,$1,$2,'test','deal.won')`,
      [b, u],
    ),
  AutomationVersion: (c, b) =>
    c.query(
      `insert into "AutomationVersion" ("businessId",id,"automationId",round,trigger,settings,steps,"actorType","actorId") values ($1,$1,$1,1,'deal.won','{}','[]','system','test')`,
      [b],
    ),
  AutomationRun: (c, b) =>
    c.query(
      `insert into "AutomationRun" ("businessId",id,"automationId",round,"eventKey",subject,"subjectKey") values ($1,$1,$1,1,'k','{}','k')`,
      [b],
    ),
  SavedReport: (c, b, u) =>
    c.query(
      `insert into "SavedReport" ("businessId",id,"ownerId",name,spec) values ($1,$1,$2,'test','{}')`,
      [b, u],
    ),
  SalesTarget: (c, b) =>
    c.query(
      `insert into "SalesTarget" ("businessId",id,key,month,amount,currency) values ($1,$1,'all','2026-12-22',1000,'IRR')`,
      [b],
    ),
  Advice: (c, b) =>
    c.query(`insert into "Advice" ("businessId",id,key,kind,data) values ($1,$1,'k','test','{}')`, [
      b,
    ]),
  ApiKey: (c, b, u) =>
    c.query(
      `insert into "ApiKey" ("businessId",id,"memberId",name,hash,hint,scopes,"actorType","actorId") values ($1,$1,$2,'test',gen_random_uuid(),'test','{}','system','test')`,
      [b, u],
    ),
  ApiUse: (c, b) =>
    c.query(
      `insert into "ApiUse" ("businessId",id,"keyId",day,count) values ($1,$1,$1,'2026-12-26',1)`,
      [b],
    ),
  WebhookEndpoint: (c, b) =>
    c.query(
      `insert into "WebhookEndpoint" ("businessId",id,url,"secretBox",hint,events,"actorType","actorId") values ($1,$1,'https://example.com','box','test','{}','system','test')`,
      [b],
    ),
  WebhookDelivery: (c, b) =>
    c.query(
      `insert into "WebhookDelivery" ("businessId",id,"endpointId",type,"eventKey",body) values ($1,$1,$1,'test','k','{}')`,
      [b],
    ),
  PlatformInvoice: (c, b) =>
    c.query(
      `insert into "PlatformInvoice" ("businessId",id,kind,status,key,title,buyer,"itemId",units,subtotal,total,currency,"dueAt") select $1,$1,'item','open','k','{}','{}',id,units,amount,amount,currency,now() from "SaleItem" limit 1`,
      [b],
    ),
  PlatformPayment: (c, b) =>
    c.query(
      `insert into "PlatformPayment" ("businessId",id,"invoiceId",method,status,amount,currency,"actorType","actorId") values ($1,$1,$1,'transfer','reported',1000,'IRR','system','test')`,
      [b],
    ),
  WalletEntry: (c, b) =>
    c.query(
      `insert into "WalletEntry" ("businessId",id,kind,bucket,units,key) values ($1,$1,'included','included',1,'k')`,
      [b],
    ),
  CreditDispute: (c, b) =>
    c.query(
      `insert into "CreditDispute" ("businessId",id,"creditId",reason,"actorType","actorId") values ($1,$1,$1,'test','system','test')`,
      [b],
    ),
  SubscriptionEvent: (c, b) =>
    c.query(
      `insert into "SubscriptionEvent" ("businessId",id,kind,"planId") select $1,$1,'start',id from "Plan" limit 1`,
      [b],
    ),
  ProductImport: (c, b, u) =>
    c.query(
      `insert into "ProductImport" ("businessId",id,"actorId",mapping,headers,total) values ($1,$1,$2,'{}','{}',1)`,
      [b, u],
    ),
  ProductImportRow: (c, b) =>
    c.query(
      `insert into "ProductImportRow" ("businessId","importId",row,data,original,problems) values ($1,$1,1,'{}','[]','[]')`,
      [b],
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
