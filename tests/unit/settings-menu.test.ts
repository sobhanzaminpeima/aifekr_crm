import { expect, it } from 'vitest';
import { menuOf } from '@/app/app/menu';
import { SETTINGS_MENU } from '@/app/app/settings/menu';
import type { Access } from '@/lib/access';
import { ROLE_ACTIONS, type FixedRole } from '@/lib/access/roles';
import { cleanName } from '@/lib/business/name';
import type { ModuleName } from '@/lib/business/modules';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { messagesOf } from '@/messages';

const t = createTranslate<MessageKey>('fa', messagesOf.fa);
const seen = (role: FixedRole, modules: ModuleName[]) => {
  const access = {
    userId: 'u',
    membershipId: 'm',
    role,
    actions: new Set(ROLE_ACTIONS[role]),
    branches: role === 'branch_manager' ? ['b'] : 'all',
    ownOnly: role === 'seller',
  } as Access;
  return menuOf(t, { access, modules: new Set(modules) }, SETTINGS_MENU)
    .flatMap(({ items }) => items.map(({ href }) => href.replace('/app/settings/', '')))
    .slice(1);
};

it('each role sees only the settings that it may open, and no branches while they are off', () => {
  expect(seen('owner', ['branches'])).toEqual([
    'business',
    'branches',
    'modules',
    'plan',
    'provider',
    'messages',
  ]);
  expect(seen('owner', [])).toEqual(['business', 'modules', 'plan', 'provider', 'messages']);
  expect(seen('owner', ['branches', 'shop'])).toEqual([
    'business',
    'branches',
    'shop',
    'modules',
    'plan',
    'provider',
    'messages',
  ]);
  expect(seen('manager', ['branches'])).toEqual(['business', 'branches', 'modules']);
  expect(seen('branch_manager', ['branches'])).toEqual(['branches']);
  for (const role of ['seller', 'support', 'cashier', 'accountant', 'storekeeper'] as const) {
    expect(seen(role, ['branches']), role).toEqual([]);
  }
});

it('a name is one clean line of 1 to 100 letters', () => {
  expect(cleanName('  كافه   نمونه ')).toBe('کافه نمونه');
  expect(cleanName('x'.repeat(100))).toHaveLength(100);
  for (const wrong of ['', ' \u200c ', 'x'.repeat(101), 'x'.repeat(2000), 5, null]) {
    expect(() => cleanName(wrong)).toThrow('business.name');
  }
});
