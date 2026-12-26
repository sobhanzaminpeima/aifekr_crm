import type { TenantClient } from '@/lib/db';

type Table = Extract<keyof TenantClient, string>;
type Rule = {
  /** Columns that stay out: keys, hashes of keys, and fields only for searching. */
  without?: readonly string[];
  /** Tables without an id are small and come in one piece. */
  small?: true;
};

/** What a copy of a business holds. A test compares both lists with all tables of a business. */
export const COPIED = {
  contact: { without: ['searchName'] },
  contactIdentity: {},
  contactActivity: {},
  contactWatch: {},
  customerFile: {},
  recordKind: {},
  customerEntry: { without: ['search'] },
  entryView: {},
  pipeline: {},
  pipelineStage: {},
  deal: {},
  dealHistory: {},
  task: {},
  conversation: {},
  inboxMessage: {},
  channelConnection: { without: ['tokenBox', 'secretHash'] },
  channelConsent: {},
  knowledgeEntry: { without: ['search'] },
  agentPolicy: {},
  agentRequest: { without: ['buttonHash'] },
  agentRun: {},
  agentCredit: {},
  contactImport: {},
  contactImportRow: {},
  productCategory: {},
  taxRate: {},
  product: { without: ['searchName'] },
  productOption: {},
  productVariant: { without: ['key'] },
  productImage: {},
  discount: {},
  warehouse: {},
  stockItem: {},
  stockMovement: {},
  shopSetting: {},
  order: {},
  orderLine: {},
  orderEvent: {},
  orderReturn: {},
  orderReturnLine: {},
  payment: { without: ['tokenHash', 'testState'] },
  refund: {},
  productImport: {},
  productImportRow: {},
  business: {},
  branch: {},
  membership: {},
  membershipBranch: { small: true },
  customRole: {},
  invitation: {},
  invitationBranch: { small: true },
  closedDay: {},
  moduleSwitch: { small: true },
  subscription: {},
  subscriptionLimit: { small: true },
  supportAccess: {},
  auditLog: {},
  erasureRequest: {},
} as const satisfies Partial<Record<Table, Rule>>;

/** Tables of a business that are in no copy, each with the reason. */
export const NOT_COPIED: Readonly<Record<string, string>> = {
  dataKey: 'The keys themselves.',
  outboxEvent: 'Work in progress. A copy must never start it again.',
  idempotencyKey: 'Lives for a day.',
  channelReceipt: 'The raw form of messages that are in inboxMessage.',
  staffBotLink: 'A secret link of one person.',
  cart: 'What a buyer is just choosing. It becomes an order or is forgotten.',
  cartLine: 'Belongs to cart.',
  stockHold: 'Pieces promised to an open order. The order itself is copied.',
  supportLog: 'What our support did. The business reads it in auditLog.',
  businessCopy: 'The list of the copies.',
  businessSignal: 'Numbers counted from the other tables.',
  featureFlagChoice: 'A setting of the platform.',
  businessNote: 'What our support wrote for itself.',
  announcementRead: 'Belongs to a person.',
};
