import type { PlatformRole } from '@/lib/db';

/**
 * Everything our own people can do in /admin. An action that is not in this list is refused for
 * everybody. A new section adds its actions here, and to the table in tests/support/platform-table.ts.
 *
 * - `roles`: who may do it.
 * - `proof`: only within some minutes after the person showed again who it is.
 * - `second`: needs the yes of a second person as soon as there is one.
 */
type Info = { roles: readonly PlatformRole[]; proof?: true; second?: true };

const ALL = ['owner', 'support', 'finance', 'technical'] as const;

export const PLATFORM_ACTIONS = {
  // Our staff
  'staff.view': { roles: ['owner', 'technical'] },
  'staff.edit': { roles: ['owner'], proof: true },
  'staff.make_owner': { roles: ['owner'], proof: true, second: true },
  'staff.emergency': { roles: ['owner'], proof: true },
  'approval.view': { roles: ALL },
  'approval.decide': { roles: ALL, proof: true },

  // Businesses
  'business.view': { roles: ALL },
  'business.create': { roles: ['owner', 'support'] },
  'business.suspend': { roles: ['owner', 'support'], proof: true },
  'business.close': { roles: ['owner'], proof: true, second: true },
  'business.plan': { roles: ['owner', 'finance'], proof: true },
  'business.limits': { roles: ['owner', 'finance'], proof: true },
  'business.modules': { roles: ['owner', 'support', 'technical'] },
  'business.note': { roles: ['owner', 'support', 'finance'] },
  'erasure.view': { roles: ['owner'] },
  /** Agrees to the wish of an owner. The deletion comes later and from another place. */
  'business.erase': { roles: ['owner'], proof: true, second: true },
  'retention.view': { roles: ['owner', 'support', 'finance'] },
  'account.view': { roles: ['owner', 'support'] },
  'account.close': { roles: ['owner', 'support'], proof: true },
  'mass.run': { roles: ['owner'], proof: true },
  /** Stopping must be easy. */
  'mass.stop': { roles: ALL },

  // Resellers
  'reseller.view': { roles: ['owner', 'support', 'finance'] },
  /** Accepts, stops and ends a reseller, and offers terms. */
  'reseller.edit': { roles: ['owner'], proof: true },
  /** A line of ours in the account of a reseller. Its payments ask for money.confirm. */
  'reseller.correct': { roles: ['owner'], proof: true },
  /** Asks the owner of a business to go to another reseller or to us. */
  'business.move': { roles: ['owner', 'support'], proof: true },

  // Messages
  'message.view': { roles: ['owner', 'support', 'finance'] },
  'message.send': { roles: ['owner', 'support'] },
  'mailing.send': { roles: ['owner', 'support'], proof: true },

  // Keeping customers
  'care.decide': { roles: ['owner', 'support'] },
  'care.gift': { roles: ['owner', 'support'], proof: true },
  'care.edit': { roles: ['owner'], proof: true },
  'adviser.view': { roles: ['owner'] },
  'coupon.edit': { roles: ['owner', 'finance'], proof: true },

  // Money
  'money.view': { roles: ['owner', 'finance'] },
  /** Says that a transfer has arrived, or that it has not. */
  'money.confirm': { roles: ['owner', 'finance'], proof: true },
  'money.refund': { roles: ['owner', 'finance'], proof: true },
  'money.refund_large': { roles: ['owner', 'finance'], proof: true, second: true },
  'dispute.view': { roles: ['owner', 'support', 'finance'] },
  'dispute.decide': { roles: ['owner', 'support', 'finance'], proof: true },
  /** Things for sale and the promises about grace, trial and refund. */
  'money.rules': { roles: ['owner'], proof: true },

  // Product
  'plan.view': { roles: ALL },
  'plan.edit': { roles: ['owner', 'finance'], proof: true },
  'flag.view': { roles: ['owner', 'support', 'technical'] },
  'flag.edit': { roles: ['owner', 'technical'], proof: true },
  'announcement.view': { roles: ALL },
  'announcement.edit': { roles: ['owner', 'support'] },
  /** A message to many. Taking it back, too: it disappears for everybody at once. */
  'announcement.publish': { roles: ['owner', 'support'], proof: true },
  'setting.view': { roles: ['owner', 'technical'] },
  'setting.edit': { roles: ['owner', 'technical'], proof: true },
  'health.view': { roles: ['owner', 'support', 'technical'] },
  /** Closes /app, /partner and the API for a while. */
  'maintenance.switch': { roles: ['owner', 'technical'], proof: true },
  'agent.view': { roles: ['owner', 'support', 'technical'] },
  /** Stops and starts assistants, and lowers their highest level. */
  'agent.stop': { roles: ['owner', 'technical'], proof: true },
  'backup.view': { roles: ['owner', 'technical'] },
  'jobs.retry': { roles: ['owner', 'technical'], proof: true },

  // Support access and security
  'support.view': { roles: ['owner', 'support', 'technical'] },
  'support.request': { roles: ['owner', 'support', 'technical'] },
  'support.enter': { roles: ['owner', 'support', 'technical'] },
  /** The access of a colleague. Everybody ends the own one. */
  'support.end_other': { roles: ['owner'] },
  'security.view': { roles: ['owner', 'technical'] },
  'audit.view': { roles: ['owner', 'technical'] },
  /** Ends the sessions of a colleague. */
  'security.end_session': { roles: ['owner'], proof: true },
} as const satisfies Record<string, Info>;

export type PlatformAction = keyof typeof PLATFORM_ACTIONS;

export const isPlatformAction = (name: string): name is PlatformAction =>
  Object.hasOwn(PLATFORM_ACTIONS, name);
export const infoOfPlatform = (action: PlatformAction): Info => PLATFORM_ACTIONS[action];

/** The one place that decides. For menus and buttons too; the service asks authorizePlatform(). */
export const mayPlatform = (role: string, action: string): boolean =>
  isPlatformAction(action) && (infoOfPlatform(action).roles as readonly string[]).includes(role);
