import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const guard = readFileSync('ops/pilot/after-restore.sql', 'utf8');
const schema = readFileSync('prisma/schema.prisma', 'utf8');

/** Tables with a state that the guard leaves alone, and why nothing starts because of them. */
const NOTHING_STARTS: Record<string, string> = {
  Business: 'a state, no work',
  User: 'a state, no work',
  Membership: 'a state; the runbook says to look at who was removed since',
  Invitation: 'only the invited person accepts; the runbook says to look at them',
  Subscription: 'a state, and nothing is charged',
  PlatformStaff: 'a state; the runbook says to look at who was removed since',
  PlatformApproval: 'only a person uses it, with a fresh proof, and it ends by itself',
  MassActionItem: 'goes on only with its MassAction',
  PipelineStage: 'a setting',
  ContactImport: 'goes on only with its event',
  ContactImportRow: 'goes on only with its event',
  CustomerFile: 'nothing opens a file before a scan',
  Product: 'a state, no work',
  ProductImage: 'nothing opens a file before a scan',
  StockTransfer: 'Historical record, no automatic action.',
  TillConflict: 'Historical record, no automatic action.',
  Parcel: 'Historical record, no automatic action.',
  ParcelEvent: 'Historical record, no automatic action.',
  StockHold: 'follows its order, which is held back',
  Payment: 'only the answer of the provider or a person changes it, and the server asks again',
  Quote: 'a state, no work',
  Invoice: 'a state, no work',
  Cheque: 'a state; only a person moves it',
  Contract: 'a state, no work',
  Deposit: 'a state; only a person matches it',
  PaymentAccount: 'only says where money goes; the switch of the server decides whether any moves',
  PaymentTry: 'goes on only with its event, and the server asks the bank again',
  TaxSubmission: 'goes on only with its event',
  ProductImport: 'goes on only with its event',
  ProductImportRow: 'goes on only with its event',
  Conversation: 'open or closed',
  ChannelConsent: 'a state, no work',
  AgentRequest: 'only a person approves it, within 30 minutes',
  KnowledgeEntry: 'a state, no work',
  Automation: 'starts only with a new event; the runbook says to look at them',
  AutomationRun: 'goes on only with its event',
  Advice: 'only the owner answers it',
  WebhookDelivery: 'goes on only with its event, and its receiver knows its number',
  PlatformInvoice: 'a state; a plan ends only after its days of grace, see the runbook',
  PlatformPayment: 'goes on only with its event, and the server asks the bank again',
  Reseller: 'a state, no work',
  ResellerMember: 'a state; the runbook says to look at who was removed since',
  ResellerPayment: 'only a person of the platform decides',
  BusinessMove: 'only the owner answers it, and it ends by itself',
  PartnerThread: 'open or closed',
  PartnerFile: 'nothing opens a file before a scan',
  MailingItem: 'goes on only with its Mailing',
  Referral: 'gives credit once, by its key, and after money that the bank knows',
  CreditDispute: 'only a person of the platform answers it',
};

describe('the guard after a restore', () => {
  const withState = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
    .filter(([, , body]) => /^ {2}(?:status|state)\s/m.test(body!))
    .map(([, name]) => name!);

  it('knows every table with a state: it is held back, or there is a reason', () => {
    expect(withState).toContain('OutboxEvent');
    const held = withState.filter((name) => guard.includes(`UPDATE "${name}"`));
    const open = withState.filter((name) => !held.includes(name) && !(name in NOTHING_STARTS));
    expect(open).toEqual([]);
    expect(Object.keys(NOTHING_STARTS).filter((name) => !withState.includes(name))).toEqual([]);
    expect(Object.keys(NOTHING_STARTS).filter((name) => held.includes(name))).toEqual([]);
  });
});
