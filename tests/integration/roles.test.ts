import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  adminRole,
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
} from '../support/database';

let owner: Client;
let app: Client;
let platform: Client;

beforeAll(async () => {
  [owner, app, platform] = [
    await connect('owner'),
    await connect('app'),
    await connect('platform'),
  ];
});
afterAll(async () => {
  for (const client of [owner, app, platform]) await client?.end();
});

const list = async (sql: string) => (await owner.query(sql)).rows.map((row) => row.item);

it('no sign-in role except the administrator is a superuser or passes row-level security', async () => {
  const strong = await list(
    'select rolname as item from pg_roles where rolcanlogin and (rolsuper or rolbypassrls)',
  );
  expect(strong.filter((role) => role !== adminRole)).toEqual([]);
});

it('the roles have exactly the attributes and memberships they need', async () => {
  const { rows } = await owner.query(`
    select rolname as role, rolcanlogin as login, rolbypassrls as bypass,
           rolsuper or rolcreatedb or rolcreaterole or rolreplication as power
    from pg_roles where rolname ~ '^crm_' order by 1`);
  expect(rows).toEqual([
    { role: 'crm_app', login: true, bypass: false, power: false },
    // It may copy the whole server, which is its only work. Without an address it cannot sign in.
    { role: 'crm_backup', login: false, bypass: false, power: true },
    { role: 'crm_definer', login: false, bypass: true, power: false },
    { role: 'crm_owner', login: true, bypass: false, power: false },
    { role: 'crm_partner', login: true, bypass: false, power: false },
    { role: 'crm_platform', login: true, bypass: false, power: false },
  ]);
  expect(
    await list(`
      select format('%s in %s inherit=%s admin=%s', member::regrole, roleid::regrole,
                    inherit_option, admin_option) as item
      from pg_auth_members where member::regrole::text ~ '^crm_' or roleid::regrole::text ~ '^crm_'`),
  ).toEqual(['crm_owner in crm_definer inherit=f admin=f']);
});

it('crm_owner owns every table, and nobody else can create one', async () => {
  expect(
    await list(`
      select distinct relowner::regrole::text as item from pg_class
      where relnamespace = 'public'::regnamespace`),
  ).toEqual(['crm_owner']);
  expect(
    await list(`
      select rolname as item from pg_roles
      where rolname ~ '^crm_' and has_schema_privilege(rolname, 'public', 'CREATE')`),
  ).toEqual(['crm_owner']);
});

it('crm_definer owns only the listed functions, and they are closed and fixed', async () => {
  const { rows } = await owner.query(`
    select p.proname as name, p.proowner::regrole::text as owner, p.proconfig as config,
           (select array_agg(r.rolname::text order by r.rolname) from pg_roles r
            where r.rolname ~ '^crm_' and has_function_privilege(r.rolname, p.oid, 'EXECUTE')) as may
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.prosecdef or p.proowner = 'crm_definer'::regrole)
    order by 1`);
  const app = [
    'store_host',
    'store_confirm',
    'accept_invitation',
    'active_businesses',
    'alert_co_owners',
    'apply_phone_change',
    'businesses_to_rewrap',
    'claim_outbox_events',
    'create_business',
    'dead_outbox_events',
    'delete_expired_idempotency_keys',
    'delete_finished_outbox_events',
    'delete_old_platform_rows',
    'delete_old_security_rows',
    'delete_old_sign_in_rows',
    'due_phone_changes',
    'invitations_of',
    'raise_alert',
    'sign_in_user',
    'user_with_passkey',
    'user_with_phone',
    'api_key_of',
    'billing_day',
    'billing_refund',
    'start_trial',
    'swap_seat',
    'wallet_month',
    'apply_reseller',
    'brand_of',
    'claim_referral',
    'coupon_of',
    'coupon_percent',
    'decide_move',
    'leave_reseller',
    'move_name',
    'open_partner',
    'partner_domains',
    'partnership_of',
    'referral_day',
    'reseller_renew',
  ];
  // They look who is there themselves, by the session in the transaction.
  const partner = [
    'partner_account',
    'partner_agree',
    'partner_businesses',
    'partner_create_business',
    'partner_has',
    'partner_here',
    'partner_item',
    'partner_leave',
    'partner_log',
    'partner_member',
    'partner_next',
    'partner_refund',
    'partner_seen',
    'partner_sell',
    'partner_staff',
    'partner_trial',
  ];
  const platform = [
    'acting_staff',
    'alert_owners',
    'business_owners',
    'end_support',
    'enter_support',
    'platform_account',
    'platform_costs',
    'platform_businesses',
    'platform_create_business',
    'request_support',
    'second_person_exists',
    'set_account_status',
    'operation_counts',
    'support_open',
    'take_support',
    'waiting_outbox_events',
    'close_reseller_month',
    'correct_reseller',
    'decide_reseller_payment',
    'give_credit',
    'platform_agents',
    'platform_resellers',
    'platform_add_partner',
  ];
  // Triggers, and parts of the others: nobody calls them.
  const inner = [
    'account_closes',
    'billing_note',
    'billing_tenant',
    'end_plan',
    'monthly_worth',
    'take_number',
    'use_plan_invoice',
    'copy_totals',
    'add_business',
    'business_opens',
    'owns_a_business',
    'platform_approval_rules',
    'platform_staff_rules',
    'require_active_owner',
    'staff_loses_work',
    'store_guard',
    'support_access_opened',
    'support_access_rules',
    'waits_for_owner',
    'move_business',
    'partner_note',
    'partner_works',
    'plan_worth',
    'reseller_balance',
    'reseller_paying',
    'reseller_settled',
    'may_leave',
    'free_people',
    'reseller_percent',
    'reseller_sell',
    'reseller_terms',
    'same_people',
  ];
  const copies = ['copy_report', 'copy_tick'];
  const expected = [
    ...app.map((name) => ({ name, may: ['crm_app', 'crm_definer'] })),
    ...['billing_settle', 'care_rule', 'fit_plan', 'record_error'].map((name) => ({
      name,
      may: ['crm_app', 'crm_definer', 'crm_platform'],
    })),
    ...platform.map((name) => ({ name, may: ['crm_definer', 'crm_platform'] })),
    ...partner.map((name) => ({ name, may: ['crm_definer', 'crm_partner'] })),
    ...inner.map((name) => ({ name, may: ['crm_definer'] })),
    ...copies.map((name) => ({ name, may: ['crm_backup', 'crm_definer'] })),
  ].map(({ name, may }) => ({
    name,
    owner: 'crm_definer',
    config: ['search_path=pg_catalog, pg_temp'],
    may,
  }));
  expect(rows).toEqual(expected.toSorted((a, b) => (a.name < b.name ? -1 : 1)));
});

/** All rights on tables and columns, as "Table RIGHT" or "Table.column RIGHT". */
const rightsOf = (role: string) =>
  list(`
    select distinct format('%s %s', c.relname, x.privilege_type) as item
    from pg_class c, aclexplode(c.relacl) x
    where c.relnamespace = 'public'::regnamespace and x.grantee in (0, '${role}'::regrole)
    union
    select format('%s.%s %s', c.relname, a.attname, x.privilege_type)
    from pg_class c join pg_attribute a on a.attrelid = c.oid, aclexplode(a.attacl) x
    where c.relnamespace = 'public'::regnamespace and x.grantee in (0, '${role}'::regrole)
    order by 1`);

it('crm_backup has no right on any table and calls only its two functions', async () => {
  expect(await rightsOf('crm_backup')).toEqual([]);
  expect(
    await list(`
      select p.proname as item from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and has_function_privilege('crm_backup', p.oid, 'EXECUTE') and p.prosecdef order by 1`),
  ).toEqual(['copy_report', 'copy_tick']);
});

it('crm_definer has only the table rights its functions need', async () => {
  expect((await rightsOf('crm_definer')).toSorted()).toEqual([
    'AgentCredit SELECT',
    'AgentCredit.id SELECT',
    'AgentCredit.units SELECT',
    'AgentRequest.agent SELECT',
    'AgentRequest.createdAt SELECT',
    'AgentRequest.state SELECT',
    'AgentRun.agent SELECT',
    'AgentRun.businessId SELECT',
    'AgentRun.cost SELECT',
    'AgentRun.createdAt SELECT',
    'AgentRun.outcome SELECT',
    'Alert DELETE',
    'Alert.createdAt SELECT',
    'Alert.data INSERT',
    'Alert.id SELECT',
    'Alert.kind INSERT',
    'Alert.userId INSERT',
    'ApiKey SELECT',
    'AuditLog.action INSERT',
    'AuditLog.action SELECT',
    'AuditLog.actorId INSERT',
    'AuditLog.actorType INSERT',
    'AuditLog.after INSERT',
    // end_plan() takes the reason that an owner chose from our list.
    'AuditLog.after SELECT',
    'AuditLog.businessId INSERT',
    'AuditLog.businessId SELECT',
    'AuditLog.createdAt SELECT',
    'AuditLog.id SELECT',
    'AuditLog.targetId INSERT',
    'AuditLog.targetType INSERT',
    'Automation SELECT',
    'Automation.status UPDATE',
    'Automation.stopReason UPDATE',
    'Automation.stoppedAt UPDATE',
    'Automation.updatedAt UPDATE',
    'Automation.version UPDATE',
    'Branch.businessId INSERT',
    'Branch.businessId SELECT',
    'Branch.createdById INSERT',
    'Branch.createdByType INSERT',
    'Branch.deletedAt SELECT',
    'Branch.id SELECT',
    'Branch.name INSERT',
    'Business.createdAt SELECT',
    'Business.id INSERT',
    'Business.id SELECT',
    'Business.industry INSERT',
    'Business.industry SELECT',
    'Business.name INSERT',
    'Business.name SELECT',
    'Business.region INSERT',
    'Business.region SELECT',
    'Business.resellerId SELECT',
    'Business.resellerId UPDATE',
    'Business.status SELECT',
    'Business.updatedAt UPDATE',
    'BusinessMove INSERT',
    'BusinessMove SELECT',
    'BusinessMove.decidedAt UPDATE',
    'BusinessMove.decidedById UPDATE',
    'BusinessMove.state UPDATE',
    'BusinessSignal SELECT',
    'CareTouch SELECT',
    'CareTouch.reason UPDATE',
    'CareTouch.state UPDATE',
    'ChannelReceipt.createdAt SELECT',
    'ChannelReceipt.deletedAt SELECT',
    'ChannelReceipt.processedAt SELECT',
    'Contact.businessId SELECT',
    'Contact.deletedAt SELECT',
    'Contact.id SELECT',
    'Contact.mergedIntoId SELECT',
    'Coupon SELECT',
    'Coupon.retiredAt UPDATE',
    'CustomRole.businessId SELECT',
    'CustomRole.deletedAt SELECT',
    'CustomRole.id SELECT',
    'DataKey.businessId SELECT',
    'DataKey.masterKeyId SELECT',
    'Deal.id SELECT',
    'IdempotencyKey DELETE',
    'IdempotencyKey.expiresAt SELECT',
    'IdempotencyKey.id SELECT',
    'InboxMessage.createdAt SELECT',
    'InboxMessage.deletedAt SELECT',
    'InboxMessage.direction SELECT',
    'InboxMessage.id SELECT',
    'InboxMessage.status SELECT',
    'Invitation SELECT',
    'Invitation.endedAt UPDATE',
    'Invitation.status UPDATE',
    'Invitation.updatedAt UPDATE',
    'InvitationBranch SELECT',
    'Membership.branchScope INSERT',
    'Membership.branchScope UPDATE',
    'Membership.businessId INSERT',
    'Membership.businessId SELECT',
    'Membership.createdAt SELECT',
    'Membership.customRoleId INSERT',
    'Membership.customRoleId UPDATE',
    'Membership.deactivatedAt UPDATE',
    'Membership.id SELECT',
    'Membership.recordScope INSERT',
    'Membership.recordScope UPDATE',
    'Membership.recordsToId UPDATE',
    'Membership.role INSERT',
    'Membership.role SELECT',
    'Membership.role UPDATE',
    'Membership.status SELECT',
    'Membership.status UPDATE',
    'Membership.updatedAt UPDATE',
    'Membership.userId INSERT',
    'Membership.userId SELECT',
    'Membership.viewOnly SELECT',
    'Membership.viewOnly UPDATE',
    'MembershipBranch DELETE',
    'MembershipBranch.branchId INSERT',
    'MembershipBranch.businessId INSERT',
    'MembershipBranch.businessId SELECT',
    'MembershipBranch.membershipId INSERT',
    'MembershipBranch.membershipId SELECT',
    'OperationError INSERT',
    'OperationError SELECT',
    'OperationError.count UPDATE',
    'OperationReport.data INSERT',
    'OperationReport.kind INSERT',
    'OperationReport.ok INSERT',
    'OperationReport.reason INSERT',
    'OperationReport.scope INSERT',
    'OutboxEvent DELETE',
    'OutboxEvent SELECT',
    'OutboxEvent.attempts UPDATE',
    'OutboxEvent.nextAttemptAt UPDATE',
    'OutboxEvent.status UPDATE',
    'OutboxEvent.updatedAt UPDATE',
    'PartnerSession DELETE',
    'PartnerSession INSERT',
    'PartnerSession SELECT',
    'PartnerSession.endedAt UPDATE',
    'PartnerSession.lastSeenAt UPDATE',
    'PartnerThread SELECT',
    'PartnerThread.status UPDATE',
    'PartnerThread.updatedAt UPDATE',
    'Passkey.credentialId SELECT',
    'Passkey.userId SELECT',
    'PhoneChange DELETE',
    'PhoneChange SELECT',
    'PhoneChange.endedAt UPDATE',
    'PhoneChange.readyAt UPDATE',
    'PhoneChange.status UPDATE',
    'Plan SELECT',
    'Plan.code SELECT',
    'Plan.id SELECT',
    'Plan.isDefault SELECT',
    'PlanLimit SELECT',
    'PlanPrice SELECT',
    'PlatformAlert.data INSERT',
    'PlatformAlert.kind INSERT',
    'PlatformAlert.staffId INSERT',
    'PlatformApproval.decidedById SELECT',
    'PlatformApproval.id SELECT',
    'PlatformApproval.requestedById SELECT',
    'PlatformApproval.status SELECT',
    'PlatformApproval.status UPDATE',
    'PlatformAuditLog INSERT',
    'PlatformAuditLog.id SELECT',
    'PlatformCounter SELECT',
    'PlatformCounter UPDATE',
    'PlatformInvoice INSERT',
    'PlatformInvoice SELECT',
    'PlatformInvoice.endedAt UPDATE',
    'PlatformInvoice.number UPDATE',
    'PlatformInvoice.paidAt UPDATE',
    'PlatformInvoice.periodEnd UPDATE',
    'PlatformInvoice.periodStart UPDATE',
    'PlatformInvoice.status UPDATE',
    'PlatformInvoice.updatedAt UPDATE',
    'PlatformInvoice.version UPDATE',
    'PlatformPayment SELECT',
    'PlatformPayment.receipt UPDATE',
    'PlatformPayment.status UPDATE',
    'PlatformPayment.updatedAt UPDATE',
    'PlatformPayment.verifiedAt UPDATE',
    'PlatformPayment.version UPDATE',
    'PlatformRateCount DELETE',
    'PlatformRateCount.expiresAt SELECT',
    'PlatformRateCount.key SELECT',
    'PlatformSession DELETE',
    'PlatformSession.endedAt SELECT',
    'PlatformSession.expiresAt SELECT',
    'PlatformSession.id SELECT',
    'PlatformSession.lastSeenAt SELECT',
    'PlatformSession.staffId SELECT',
    'PlatformSetting SELECT',
    'PlatformStaff.id SELECT',
    'PlatformStaff.isEmergency SELECT',
    'PlatformStaff.name SELECT',
    'PlatformStaff.role SELECT',
    'PlatformStaff.status SELECT',
    'PlatformStep DELETE',
    'PlatformStep.expiresAt SELECT',
    'PlatformStep.id SELECT',
    'RateCount DELETE',
    'RateCount.expiresAt SELECT',
    'RateCount.key SELECT',
    'Referral INSERT',
    'Referral SELECT',
    'Referral.decidedAt UPDATE',
    'Referral.reason UPDATE',
    'Referral.state UPDATE',
    'Referral.units UPDATE',
    'ReferralCode SELECT',
    'Reseller INSERT',
    'Reseller SELECT',
    'Reseller.updatedAt UPDATE',
    'ResellerBrand SELECT',
    'ResellerEntry INSERT',
    'ResellerEntry SELECT',
    'ResellerInvoice INSERT',
    'ResellerInvoice SELECT',
    'ResellerMember INSERT',
    'ResellerMember SELECT',
    'ResellerMember.name UPDATE',
    'ResellerMember.role UPDATE',
    'ResellerMember.status UPDATE',
    'ResellerMember.updatedAt UPDATE',
    'ResellerPayment SELECT',
    'ResellerPayment.decidedAt UPDATE',
    'ResellerPayment.reason UPDATE',
    'ResellerPayment.staffId UPDATE',
    'ResellerPayment.status UPDATE',
    'ResellerTerms SELECT',
    'ResellerTerms.agreedAt UPDATE',
    'ResellerTerms.agreedById UPDATE',
    'SaleItem SELECT',
    'SecurityStep DELETE',
    'SecurityStep.expiresAt SELECT',
    'SecurityStep.id SELECT',
    'Session DELETE',
    'Session.currentBusinessId SELECT',
    'Session.endReason UPDATE',
    'Session.endedAt SELECT',
    'Session.endedAt UPDATE',
    'Session.expiresAt SELECT',
    'Session.id SELECT',
    'Session.lastSeenAt SELECT',
    'Session.provedAt SELECT',
    'Session.provedWith SELECT',
    'Session.userId SELECT',
    'SignInCode DELETE',
    'SignInCode.expiresAt SELECT',
    'SignInCode.id SELECT',
    'Store.businessId SELECT',
    'Store.domain SELECT',
    'Store.domainProvedAt SELECT',
    'Store.domainProvedAt UPDATE',
    'Store.domainToken SELECT',
    'Store.enabled SELECT',
    'Store.slug SELECT',
    'Subscription SELECT',
    'Subscription.businessId INSERT',
    'Subscription.businessId SELECT',
    'Subscription.cancelledAt UPDATE',
    'Subscription.discount UPDATE',
    'Subscription.endsAt SELECT',
    'Subscription.endsAt UPDATE',
    'Subscription.graceUntil UPDATE',
    'Subscription.lastCustomerId UPDATE',
    'Subscription.nextPriceId UPDATE',
    'Subscription.pauseMonths UPDATE',
    'Subscription.pausedUntil UPDATE',
    'Subscription.periodStart UPDATE',
    'Subscription.planId INSERT',
    'Subscription.planId SELECT',
    'Subscription.planId UPDATE',
    'Subscription.planPriceId UPDATE',
    'Subscription.startedAt UPDATE',
    'Subscription.status SELECT',
    'Subscription.status UPDATE',
    'Subscription.trialUsedAt UPDATE',
    'Subscription.updatedAt UPDATE',
    'SubscriptionEvent INSERT',
    'SubscriptionLimit SELECT',
    'SupportAccess INSERT',
    'SupportAccess SELECT',
    'SupportAccess.endedAt UPDATE',
    'SupportAccess.endedById UPDATE',
    'SupportAccess.endedByType UPDATE',
    'SupportAccess.staffId UPDATE',
    'SupportAccess.staffName UPDATE',
    'SupportAccess.status UPDATE',
    'SupportAccess.updatedAt UPDATE',
    'SupportLog INSERT',
    'SupportLog SELECT',
    'Task.id SELECT',
    'User.createdAt SELECT',
    'User.id SELECT',
    'User.name SELECT',
    'User.name UPDATE',
    'User.phone INSERT',
    'User.phone SELECT',
    'User.phone UPDATE',
    'User.status SELECT',
    'User.status UPDATE',
    'User.updatedAt UPDATE',
    'WalletEntry INSERT',
    'WalletEntry SELECT',
  ]);
});

it('crm_partner reaches only the tables of resellers and the price list, no table of a business', async () => {
  expect((await rightsOf('crm_partner')).toSorted()).toEqual([
    'Mailing INSERT',
    'Mailing SELECT',
    'Mailing.endedAt UPDATE',
    'Mailing.state UPDATE',
    'Mailing.updatedAt UPDATE',
    'MailingItem INSERT',
    'MailingItem SELECT',
    'MailingItem.reason UPDATE',
    'MailingItem.sentAt UPDATE',
    'MailingItem.state UPDATE',
    'MailingItem.threadId UPDATE',
    'PartnerFile INSERT',
    'PartnerFile SELECT',
    'PartnerMessage INSERT',
    'PartnerMessage SELECT',
    'PartnerMessage.readAt UPDATE',
    'PartnerThread INSERT',
    'PartnerThread SELECT',
    'PartnerThread.lastAt UPDATE',
    'PartnerThread.lastSide UPDATE',
    'PartnerThread.status UPDATE',
    'PartnerThread.updatedAt UPDATE',
    'Plan SELECT',
    'PlanLimit SELECT',
    'PlanPrice SELECT',
    'Reseller.createdAt SELECT',
    'Reseller.id SELECT',
    'Reseller.level SELECT',
    'Reseller.name SELECT',
    'Reseller.reason SELECT',
    'Reseller.region SELECT',
    'Reseller.stage SELECT',
    'Reseller.stageAt SELECT',
    'Reseller.status SELECT',
    'ResellerBrand INSERT',
    'ResellerBrand SELECT',
    'ResellerBrand.careOff UPDATE',
    'ResellerBrand.chatLine UPDATE',
    'ResellerBrand.colour UPDATE',
    'ResellerBrand.domain UPDATE',
    'ResellerBrand.domainProvedAt UPDATE',
    'ResellerBrand.domainToken UPDATE',
    'ResellerBrand.logoId UPDATE',
    'ResellerBrand.name UPDATE',
    'ResellerBrand.senderLine UPDATE',
    'ResellerBrand.supportEmail UPDATE',
    'ResellerBrand.supportPhone UPDATE',
    'ResellerBrand.updatedAt UPDATE',
    'ResellerBrand.version UPDATE',
    'ResellerEntry SELECT',
    'ResellerInvoice SELECT',
    'ResellerMember SELECT',
    'ResellerPayment SELECT',
    'ResellerPayment.amount INSERT',
    'ResellerPayment.currency INSERT',
    'ResellerPayment.reference INSERT',
    'ResellerPayment.reportedById INSERT',
    'ResellerPayment.resellerId INSERT',
    'ResellerTerms SELECT',
    'SaleItem SELECT',
  ]);
});

it('crm_platform reaches only its tables and account information, never what a business keeps', async () => {
  expect((await rightsOf('crm_platform')).toSorted()).toEqual([
    'Announcement INSERT',
    'Announcement SELECT',
    'Announcement.endsAt UPDATE',
    'Announcement.kind UPDATE',
    'Announcement.ownersOnly UPDATE',
    'Announcement.planIds UPDATE',
    'Announcement.publishedAt UPDATE',
    'Announcement.regions UPDATE',
    'Announcement.startsAt UPDATE',
    'Announcement.textEn UPDATE',
    'Announcement.textFa UPDATE',
    'Announcement.titleEn UPDATE',
    'Announcement.titleFa UPDATE',
    'Announcement.toResellers INSERT',
    'Announcement.toResellers UPDATE',
    'Announcement.updatedAt UPDATE',
    'Announcement.withdrawnAt UPDATE',
    'AnnouncementRead SELECT',
    'AuditLog INSERT',
    'Business SELECT',
    'Business.status UPDATE',
    'Business.updatedAt UPDATE',
    'BusinessCopy SELECT',
    'BusinessMove INSERT',
    'BusinessMove SELECT',
    'BusinessMove.decidedAt UPDATE',
    'BusinessMove.decidedById UPDATE',
    'BusinessMove.state UPDATE',
    'BusinessNote INSERT',
    'BusinessNote SELECT',
    'BusinessNote.deletedAt UPDATE',
    'BusinessNote.deletedById UPDATE',
    'BusinessSignal SELECT',
    'CareJourney SELECT',
    'CareJourney.holdout UPDATE',
    'CareJourney.isOn UPDATE',
    'CareJourney.needsYes UPDATE',
    'CareJourney.textEn UPDATE',
    'CareJourney.textFa UPDATE',
    'CareJourney.updatedAt UPDATE',
    'CareJourney.updatedById UPDATE',
    'CareTouch INSERT',
    'CareTouch SELECT',
    'CareTouch.credit UPDATE',
    'CareTouch.decidedAt UPDATE',
    'CareTouch.decidedById UPDATE',
    'CareTouch.dueAt UPDATE',
    'CareTouch.reason UPDATE',
    'CareTouch.state UPDATE',
    'CareTouch.text UPDATE',
    'Contact SELECT',
    'ContactActivity SELECT',
    'ContactIdentity SELECT',
    'Coupon INSERT',
    'Coupon SELECT',
    'Coupon.retiredAt UPDATE',
    'CreditDispute SELECT',
    'CreditDispute.answer UPDATE',
    'CreditDispute.decidedAt UPDATE',
    'CreditDispute.staffId UPDATE',
    'CreditDispute.status UPDATE',
    'CreditDispute.updatedAt UPDATE',
    'CreditDispute.version UPDATE',
    'Deal SELECT',
    'DealHistory SELECT',
    'Discount SELECT',
    'ErasureRequest SELECT',
    'ErasureRequest.approvedAt UPDATE',
    'ErasureRequest.approvedById UPDATE',
    'ErasureRequest.status UPDATE',
    'FeatureFlag INSERT',
    'FeatureFlag SELECT',
    'FeatureFlag.percent UPDATE',
    'FeatureFlag.updatedAt UPDATE',
    'FeatureFlag.updatedById UPDATE',
    'FeatureFlagChoice DELETE',
    'FeatureFlagChoice INSERT',
    'FeatureFlagChoice SELECT',
    'FeatureFlagChoice.isOn UPDATE',
    'FeatureFlagChoice.updatedAt UPDATE',
    'Mailing INSERT',
    'Mailing SELECT',
    'Mailing.endedAt UPDATE',
    'Mailing.state UPDATE',
    'Mailing.updatedAt UPDATE',
    'MailingItem INSERT',
    'MailingItem SELECT',
    'MailingItem.reason UPDATE',
    'MailingItem.sentAt UPDATE',
    'MailingItem.state UPDATE',
    'MailingItem.threadId UPDATE',
    'MassAction INSERT',
    'MassAction SELECT',
    'MassAction.endedAt UPDATE',
    'MassAction.status UPDATE',
    'MassAction.stoppedById UPDATE',
    'MassAction.updatedAt UPDATE',
    'MassActionItem INSERT',
    'MassActionItem SELECT',
    'MassActionItem.endedAt UPDATE',
    'MassActionItem.problem UPDATE',
    'MassActionItem.status UPDATE',
    'ModuleSwitch INSERT',
    'ModuleSwitch SELECT',
    'ModuleSwitch.isOn UPDATE',
    'ModuleSwitch.updatedAt UPDATE',
    'OperationError DELETE',
    'OperationError SELECT',
    'OperationIncident INSERT',
    'OperationIncident SELECT',
    'OperationIncident.data UPDATE',
    'OperationIncident.insideAt UPDATE',
    'OperationIncident.lastSeenAt UPDATE',
    'OperationIncident.outsideAt UPDATE',
    'OperationIncident.outsideTries UPDATE',
    'OperationIncident.resolvedAt UPDATE',
    'OperationReport INSERT',
    'OperationReport SELECT',
    'Order SELECT',
    'OrderEvent SELECT',
    'OrderLine SELECT',
    'OrderReturn SELECT',
    'OrderReturnLine SELECT',
    'PartnerFile INSERT',
    'PartnerFile SELECT',
    'PartnerMessage INSERT',
    'PartnerMessage SELECT',
    'PartnerMessage.readAt UPDATE',
    'PartnerThread INSERT',
    'PartnerThread SELECT',
    'PartnerThread.lastAt UPDATE',
    'PartnerThread.lastSide UPDATE',
    'PartnerThread.status UPDATE',
    'PartnerThread.updatedAt UPDATE',
    'Pipeline SELECT',
    'PipelineStage SELECT',
    'Plan INSERT',
    'Plan SELECT',
    'Plan.isDefault UPDATE',
    'Plan.nameEn UPDATE',
    'Plan.nameFa UPDATE',
    'Plan.position UPDATE',
    'Plan.retiredAt UPDATE',
    'Plan.updatedAt UPDATE',
    'PlanLimit DELETE',
    'PlanLimit INSERT',
    'PlanLimit SELECT',
    'PlanLimit.value UPDATE',
    'PlanModule DELETE',
    'PlanModule INSERT',
    'PlanModule SELECT',
    'PlanPrice INSERT',
    'PlanPrice SELECT',
    'PlatformAlert INSERT',
    'PlatformAlert SELECT',
    'PlatformAlert.readAt UPDATE',
    'PlatformApproval INSERT',
    'PlatformApproval SELECT',
    'PlatformApproval.decidedAt UPDATE',
    'PlatformApproval.decidedById UPDATE',
    'PlatformApproval.status UPDATE',
    'PlatformApproval.usedAt UPDATE',
    'PlatformAuditLog INSERT',
    'PlatformAuditLog SELECT',
    'PlatformAuthenticator DELETE',
    'PlatformAuthenticator INSERT',
    'PlatformAuthenticator SELECT',
    'PlatformAuthenticator.confirmedAt UPDATE',
    'PlatformAuthenticator.lastUsedStep UPDATE',
    'PlatformBrief INSERT',
    'PlatformBrief SELECT',
    'PlatformDataKey INSERT',
    'PlatformDataKey SELECT',
    'PlatformDevice INSERT',
    'PlatformDevice SELECT',
    'PlatformDevice.lastSeenAt UPDATE',
    'PlatformDevice.name UPDATE',
    'PlatformInvoice SELECT',
    'PlatformInvoice.note UPDATE',
    'PlatformInvoice.status UPDATE',
    'PlatformInvoice.updatedAt UPDATE',
    'PlatformInvoice.version UPDATE',
    'PlatformPasskey DELETE',
    'PlatformPasskey INSERT',
    'PlatformPasskey SELECT',
    'PlatformPasskey.backedUp UPDATE',
    'PlatformPasskey.counter UPDATE',
    'PlatformPasskey.lastUsedAt UPDATE',
    'PlatformPasskey.name UPDATE',
    'PlatformPayment SELECT',
    'PlatformPayment.note UPDATE',
    'PlatformPayment.staffId UPDATE',
    'PlatformPayment.status UPDATE',
    'PlatformPayment.updatedAt UPDATE',
    'PlatformPayment.version UPDATE',
    'PlatformRateCount INSERT',
    'PlatformRateCount SELECT',
    'PlatformRateCount.count UPDATE',
    'PlatformRateCount.expiresAt UPDATE',
    'PlatformRecoveryCode DELETE',
    'PlatformRecoveryCode INSERT',
    'PlatformRecoveryCode SELECT',
    'PlatformRecoveryCode.usedAt UPDATE',
    'PlatformSession INSERT',
    'PlatformSession SELECT',
    'PlatformSession.endReason UPDATE',
    'PlatformSession.endedAt UPDATE',
    'PlatformSession.lastSeenAt UPDATE',
    'PlatformSession.provedAt UPDATE',
    'PlatformSession.provedWith UPDATE',
    'PlatformSession.tokenHash UPDATE',
    'PlatformSetting INSERT',
    'PlatformSetting SELECT',
    'PlatformSetting.updatedAt UPDATE',
    'PlatformSetting.updatedById UPDATE',
    'PlatformSetting.value UPDATE',
    'PlatformStaff INSERT',
    'PlatformStaff SELECT',
    'PlatformStaff.disabledAt UPDATE',
    'PlatformStaff.name UPDATE',
    'PlatformStaff.passwordHash UPDATE',
    'PlatformStaff.phone UPDATE',
    'PlatformStaff.role UPDATE',
    'PlatformStaff.status UPDATE',
    'PlatformStaff.updatedAt UPDATE',
    'PlatformStep INSERT',
    'PlatformStep SELECT',
    'PlatformStep.attempts UPDATE',
    'PlatformStep.endedAt UPDATE',
    'PlatformStep.staffId UPDATE',
    'Product SELECT',
    'ProductCategory SELECT',
    'ProductOption SELECT',
    'ProductVariant SELECT',
    'PublicHoliday DELETE',
    'PublicHoliday INSERT',
    'PublicHoliday SELECT',
    'PublicHoliday.day UPDATE',
    'PublicHoliday.nameEn UPDATE',
    'PublicHoliday.nameFa UPDATE',
    'PublicHoliday.updatedAt UPDATE',
    'Referral SELECT',
    'Reseller INSERT',
    'Reseller SELECT',
    'Reseller.contactName UPDATE',
    'Reseller.contactPhone UPDATE',
    'Reseller.level UPDATE',
    'Reseller.name UPDATE',
    'Reseller.note UPDATE',
    'Reseller.reason UPDATE',
    'Reseller.stage UPDATE',
    'Reseller.stageAt UPDATE',
    'Reseller.status UPDATE',
    'Reseller.updatedAt UPDATE',
    'Reseller.version UPDATE',
    'ResellerBrand SELECT',
    'ResellerEntry SELECT',
    'ResellerInvoice SELECT',
    'ResellerMember SELECT',
    'ResellerPayment SELECT',
    'ResellerTerms INSERT',
    'ResellerTerms SELECT',
    'SaleItem INSERT',
    'SaleItem SELECT',
    'SaleItem.retiredAt UPDATE',
    'ShopSetting SELECT',
    'StockHold SELECT',
    'StockItem SELECT',
    'StockMovement SELECT',
    'Subscription SELECT',
    'Subscription.cancelledAt UPDATE',
    'Subscription.endsAt UPDATE',
    'Subscription.graceUntil UPDATE',
    'Subscription.nextPriceId UPDATE',
    'Subscription.pauseMonths UPDATE',
    'Subscription.pausedUntil UPDATE',
    'Subscription.periodStart UPDATE',
    'Subscription.planId UPDATE',
    'Subscription.planPriceId UPDATE',
    'Subscription.startedAt UPDATE',
    'Subscription.status UPDATE',
    'Subscription.updatedAt UPDATE',
    'SubscriptionEvent INSERT',
    'SubscriptionEvent SELECT',
    'SubscriptionLimit DELETE',
    'SubscriptionLimit INSERT',
    'SubscriptionLimit SELECT',
    'SubscriptionLimit.updatedAt UPDATE',
    'SubscriptionLimit.value UPDATE',
    'SupportAccess SELECT',
    'SupportLog SELECT',
    'Task SELECT',
    'TaxRate SELECT',
    'WalletEntry INSERT',
    'WalletEntry SELECT',
    'Warehouse SELECT',
  ]);
  await rolledBack(platform, async () => {
    for (const table of [
      'User',
      'Membership',
      'AuditLog',
      'OutboxEvent',
      'DataKey',
      'ClosedDay',
      'Branch',
      'MembershipBranch',
      'CustomRole',
      'SignInCode',
      'RateCount',
      'Session',
      'SessionToken',
      'Invitation',
      'InvitationBranch',
      'SecurityStep',
      'UserPassword',
      'Authenticator',
      'RecoveryCode',
      'Passkey',
      'UserDevice',
      'Alert',
      'PhoneChange',
      'Payment',
      'PaymentTry',
      'PaymentAccount',
      'Refund',
      'Quote',
      'QuoteVersion',
      'Invoice',
      'InvoiceLine',
      'Cheque',
      'Contract',
      'ContractVersion',
      'Deposit',
      'MoneyEvent',
      'Cart',
      'CartLine',
      'ProductImport',
      'ProductImportRow',
      'ProductImage',
    ]) {
      expect(await attempt(platform, `select from "${table}"`)).toEqual({ code: '42501' });
    }
    for (const call of [
      'claim_outbox_events(1, 60, null, null)',
      'dead_outbox_events(1)',
      "businesses_to_rewrap('x', null, 1)",
      'delete_finished_outbox_events(1)',
      'delete_expired_idempotency_keys(1)',
      'delete_old_sign_in_rows(1)',
      "sign_in_user('+12025550100')",
      "create_business(uuidv7(), 'x', 'iran', null, 'x')",
      'invitations_of(uuidv7())',
      'accept_invitation(uuidv7(), uuidv7())',
      "user_with_phone('+12025550100')",
      "user_with_passkey('x')",
      "raise_alert(uuidv7(), 'x', '{}')",
      'due_phone_changes(1)',
      'apply_phone_change(uuidv7())',
      'delete_old_security_rows(1)',
      'delete_old_platform_rows(1)',
      "alert_co_owners('x')",
      'require_active_owner(uuidv7())',
      'owns_a_business(uuidv7())',
      "add_business(uuidv7(), 'x', 'iran', null, 'x', 'support', 'x')",
      `allow_support('"Business"')`,
    ]) {
      expect(await attempt(platform, `select ${call}`)).toEqual({ code: '42501' });
    }
    // The rows open only during a visit that the owner of the business has permitted.
    for (const table of ['Order', 'Product', 'StockItem'])
      expect(await attempt(platform, `select from "${table}"`), table).toEqual({ rows: 0 });
  });
});

it('crm_app reaches nothing of the people of the platform', async () => {
  await rolledBack(app, async () => {
    for (const table of [
      'PlatformStaff',
      'PlatformAuthenticator',
      'PlatformRecoveryCode',
      'PlatformPasskey',
      'PlatformDevice',
      'PlatformStep',
      'PlatformSession',
      'PlatformRateCount',
      'PlatformAlert',
      'PlatformApproval',
      'BusinessNote',
      'MassAction',
      'MassActionItem',
    ]) {
      for (const sql of [
        `select from "${table}"`,
        `insert into "${table}" default values`,
        `delete from "${table}"`,
      ]) {
        expect(await attempt(app, sql), sql).toEqual({ code: '42501' });
      }
    }
    for (const call of [
      'acting_staff()',
      'second_person_exists()',
      `set_account_status(uuidv7(), 'disabled'::"UserStatus")`,
      'platform_businesses(null, null, null, null, 1)',
      'business_owners(uuidv7())',
      "platform_account('+12025550100')",
      "platform_create_business('+12025550100', 'x', 'x', 'iran', null, 'x')",
      "alert_owners(uuidv7(), 'plan_changed', '{}')",
      "request_support(uuidv7(), 'read', 1, 'test')",
      'take_support(uuidv7())',
      'end_support(uuidv7())',
      "enter_support(uuidv7(), uuidv7(), 'x')",
      'support_open(false)',
    ]) {
      expect(await attempt(app, `select ${call}`), call).toEqual({ code: '42501' });
    }
  });
});

it.each(['AuditLog', 'PlatformAuditLog', 'SupportLog'])(
  '%s is append-only, also for its owner',
  async (table) => {
    for (const client of [owner, app, platform]) {
      await rolledBack(client, async () => {
        for (const sql of [
          `update "${table}" set "id" = uuidv7()`,
          `delete from "${table}"`,
          `truncate "${table}"`,
        ]) {
          expect(await attempt(client, sql)).toEqual({ code: '42501' });
        }
      });
    }
  },
);

it('plans are read by everybody and written only by the platform', async () => {
  const plan = `"Plan" where "code" = 'basic'`;
  await rolledBack(app, async () => {
    for (const table of ['Plan', 'PlanPrice', 'PlanLimit', 'PlanModule']) {
      const found = await attempt(app, `select from "${table}"`);
      expect('rows' in found && found.rows, table).toBeGreaterThan(0);
      expect(await attempt(app, `delete from "${table}"`), table).toEqual({ code: '42501' });
      expect(await attempt(app, `insert into "${table}" default values`), table).toEqual({
        code: '42501',
      });
    }
    expect(await attempt(app, `update "Plan" set "nameEn" = 'x'`)).toEqual({ code: '42501' });
    // A business does not give itself a plan or more of something.
    const [business] = await newBusinesses(owner, 1);
    await setTenant(app, business!);
    for (const sql of [
      `insert into "Subscription" ("businessId", "planId") select '${business}', "id" from ${plan}`,
      `update "Subscription" set "status" = 'active'`,
      `insert into "SubscriptionLimit" ("businessId", "name") values ('${business}', 'users')`,
      `update "SubscriptionLimit" set "value" = null`,
    ]) {
      expect(await attempt(app, sql), sql).toEqual({ code: '42501' });
    }
  });
  await rolledBack(platform, async () => {
    expect(await attempt(platform, `update "Plan" set "nameEn" = 'x'`)).toEqual({ rows: 4 });
    const price = (region: string, amount: number, currency: string) =>
      attempt(
        platform,
        `insert into "PlanPrice" ("planId", "region", "period", "amount", "currency", "validFrom")
         select "id", '${region}', 'month', ${amount}, '${currency}', now() from ${plan}`,
      );
    expect(await price('iran', 1, 'IRR')).toEqual({ rows: 1 });
    expect(await price('iran', 1, 'USD')).toEqual({ code: '23514' });
    expect(await price('international', 1, 'IRR')).toEqual({ code: '23514' });
    expect(await price('iran', -1, 'IRR')).toEqual({ code: '23514' });
  });
  // The history of prices stays, also for the owner of the table.
  for (const client of [owner, platform]) {
    await rolledBack(client, async () => {
      for (const sql of ['update "PlanPrice" set "amount" = 1', 'delete from "PlanPrice"']) {
        expect(await attempt(client, sql)).toEqual({ code: '42501' });
      }
    });
  }
});

it('the four plans start with the values of SPEC section 7', async () => {
  const { rows } = await owner.query(`
    select p."code", l."value" as users, array_agg(x."amount"::text || ' ' || x."currency"
      order by x."region", x."period") filter (where x."id" is not null) as prices
    from "Plan" p join "PlanLimit" l on l."planId" = p."id" and l."name" = 'users'
    left join "PlanPrice" x on x."planId" = p."id"
    group by p."id", l."value" order by p."position"`);
  expect(rows).toEqual([
    { code: 'free', users: 1, prices: ['0 IRR', '0 IRR', '0 USD', '0 USD'] },
    { code: 'basic', users: 3, prices: ['9900000 IRR', '99000000 IRR', '2900 USD', '29000 USD'] },
    {
      code: 'professional',
      users: 10,
      prices: ['24900000 IRR', '249000000 IRR', '7900 USD', '79000 USD'],
    },
    { code: 'enterprise', users: null, prices: null },
  ]);
});

it('crm_app adds to the platform log but cannot read it', async () => {
  await rolledBack(app, async () => {
    const add = `insert into "PlatformAuditLog"
      ("actorType", "actorId", "action", "targetType", "targetId")
      values ('system', 'test', 'test.create', 'Test', '1')`;
    expect(await attempt(app, add)).toEqual({ rows: 1 });
    expect(await attempt(app, 'select from "PlatformAuditLog"')).toEqual({ code: '42501' });
  });
});

it('the region of a business never changes, also for the owner', async () => {
  const [id] = await newBusinesses(owner, 1);
  await rolledBack(owner, async () => {
    await setTenant(owner, id!);
    const update = (set: string) => attempt(owner, `update "Business" set ${set}`);
    expect(await update(`"region" = 'iran'`)).toEqual({ code: '42501' });
    expect(await update(`"name" = 'New name'`)).toEqual({ rows: 1 });
  });
});

it('crm_app sees a person only through a membership it may see', async () => {
  const [a, b] = await newBusinesses(owner, 2);
  const [first, second] = [await newUser(owner), await newUser(owner)];
  for (const [businessId, userId] of [
    [a, first],
    [b, second],
  ]) {
    await owner.query('begin');
    await setTenant(owner, businessId!);
    await owner.query(
      `insert into "Membership" ("businessId", "userId", "role") values ($1, $2, 'manager')`,
      [businessId, userId],
    );
    await owner.query('commit');
  }
  await rolledBack(app, async () => {
    expect(await attempt(app, 'select from "User"')).toEqual({ rows: 0 });
    await setTenant(app, a!);
    expect((await app.query('select "id" from "User"')).rows).toEqual([{ id: first }]);
  });
});

it('ids are UUIDv7 made by the database', async () => {
  const id = await newUser(owner);
  const { rows } = await owner.query('select uuid_extract_version($1::uuid) as version', [id]);
  expect(rows[0].version).toBe(7);
});
