import { expect, it } from 'vitest';
import { inGroups } from '@/app/app/roles/groups';
import { ACTIONS, type Action } from '@/lib/access/actions';
import { canBeInCustomRole } from '@/lib/access/roles';
import { isPowerful, placeOf, samePlace, type FullPlace, type PlaceRow } from '@/lib/staff/place';
import { messagesOf } from '@/messages';

const offered = (Object.keys(ACTIONS) as Action[]).filter(canBeInCustomRole);

it('every action of an own role stands in exactly one group and has a text', () => {
  const shown = inGroups(offered).flatMap(({ actions }) => actions);
  expect(shown.toSorted()).toEqual(offered.toSorted());
  for (const { staff } of Object.values(messagesOf)) {
    const texts = Object.entries(staff.actions).flatMap(([group, names]) =>
      Object.keys(names).map((name) => `${group}.${name}`),
    );
    expect(texts.toSorted()).toEqual(offered.toSorted());
  }
  expect(inGroups(['stock.view'])).toEqual([{ group: 'stock', actions: ['stock.view'] }]);
});

it('a place with power over others asks for a proof', () => {
  const place = (role: FullPlace['role'], customActions?: string[]) =>
    isPowerful({ role, customActions, branches: 'all', ownOnly: false });
  for (const role of ['owner', 'manager', 'branch_manager'] as const) {
    expect(place(role), role).toBe(true);
  }
  for (const role of ['seller', 'support', 'cashier', 'accountant', 'storekeeper'] as const) {
    expect(place(role), role).toBe(false);
  }
  expect(place('custom', ['customer.view', 'product.view', 'staff.view'])).toBe(false);
  expect(place('custom', ['staff.edit'])).toBe(true);
  expect(place('custom', ['data.export'])).toBe(true);
  expect(place('custom')).toBe(false);
});

it('a closed branch and a deleted role count for nothing', () => {
  const gone = new Date();
  const row: PlaceRow = {
    role: 'custom',
    customRoleId: 'r',
    branchScope: 'chosen',
    recordScope: 'own',
    customRole: {
      name: 'x',
      actions: ['stock.view', 'backup.export', 'unknown'],
      deletedAt: null,
    },
    branches: [
      { branch: { id: 'a', name: 'A', deletedAt: null } },
      { branch: { id: 'b', name: 'B', deletedAt: gone } },
    ],
  };
  const place = placeOf(row);
  expect(place).toMatchObject({ branches: ['a'], ownOnly: true, customActions: ['stock.view'] });
  const deleted = { ...row, customRole: { ...row.customRole!, deletedAt: gone } };
  expect(placeOf(deleted).customActions).toEqual([]);
});

it('compares places without the order of the branches', () => {
  const place: FullPlace = {
    role: 'seller',
    customRoleId: null,
    branches: ['a', 'b'],
    ownOnly: true,
  };
  expect(samePlace(place, { ...place, branches: ['b', 'a'] })).toBe(true);
  expect(samePlace(place, { ...place, branches: ['a'] })).toBe(false);
  expect(samePlace(place, { ...place, branches: 'all' })).toBe(false);
  expect(samePlace(place, { ...place, ownOnly: false })).toBe(false);
});
