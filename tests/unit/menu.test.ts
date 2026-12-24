import { expect, it } from 'vitest';
import { menuOf, type MenuEntry } from '@/app/app/menu';
import { SETTINGS_MENU } from '@/app/app/settings/menu';
import { STAFF_MENU } from '@/app/app/staff/menu';
import type { Access } from '@/lib/access';
import { ROLE_ACTIONS } from '@/lib/access/roles';
import type { ModuleName } from '@/lib/business/modules';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { messagesOf } from '@/messages';

const t = createTranslate<MessageKey>('fa', messagesOf.fa);
const entry = (name: string, more: Partial<MenuEntry> = {}): MenuEntry => ({
  href: `/app/${name}`,
  label: () => name,
  icon: null,
  group: 'settings',
  action: 'business.edit',
  ...more,
});
const ENTRIES = [
  entry('staff', { group: 'team', action: 'staff.view' }),
  entry('business'),
  entry('branches', { action: 'branch.view', module: 'branches' }),
  entry('plan', { action: 'subscription.view' }),
];
const member = (role: 'owner' | 'manager' | 'seller', modules: ModuleName[] = []) => ({
  access: {
    userId: 'u',
    membershipId: 'm',
    role,
    actions: new Set(ROLE_ACTIONS[role]),
    branches: 'all',
    ownOnly: role === 'seller',
  } as Access,
  modules: new Set(modules),
});
const seen = (...args: Parameters<typeof member>) =>
  menuOf(t, member(...args), ENTRIES).map(({ label, items }) => [
    label,
    ...items.map(({ href }) => href),
  ]);
const today = [undefined, '/app'];

it('shows only what this person may see and what is on, without empty groups', () => {
  expect(seen('owner', ['branches'])).toEqual([
    today,
    ['تیم', '/app/staff'],
    ['تنظیمات', '/app/business', '/app/branches', '/app/plan'],
  ]);
  expect(seen('manager')).toEqual([today, ['تیم', '/app/staff'], ['تنظیمات', '/app/business']]);
  expect(seen('seller')).toEqual([today]);
});

it('the real menu has no address twice', () => {
  const all = [...STAFF_MENU, ...SETTINGS_MENU].map(({ href }) => href);
  expect(new Set(all).size).toBe(all.length);
});
