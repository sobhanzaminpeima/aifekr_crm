import { describe, expect, it } from 'vitest';
import { grantOf, type Access, type Action } from '@/lib/access';
import { ACTIONS } from '@/lib/access/actions';
import { canGive, customRoleActions } from '@/lib/access/giving';
import { covers, limitTo, onlyAllowed } from '@/lib/access/records';
import { ROLE_ACTIONS, type FixedRole } from '@/lib/access/roles';
import { COLUMNS, expected, LOST_WITH_A_LIMIT } from '../support/role-table';

const access = (role: FixedRole | 'custom', more: Partial<Access> = {}): Access => ({
  userId: 'me',
  membershipId: 'm',
  role,
  actions: new Set(role === 'custom' ? [] : ROLE_ACTIONS[role]),
  branches: role === 'branch_manager' ? ['b1'] : 'all',
  ownOnly: role === 'seller',
  ...more,
});
const only = (actions: Action[], more: Partial<Access> = {}) =>
  access('custom', { actions: new Set(actions), ...more });

describe('the table of roles, written by hand from the specification', () => {
  const table = expected();

  it('has a line for every action and a column for every role', () => {
    expect([...table.keys()].toSorted()).toEqual(Object.keys(ACTIONS).toSorted());
    expect([...COLUMNS].toSorted()).toEqual(Object.keys(ROLE_ACTIONS).toSorted());
  });

  it.each(COLUMNS)('%s may do exactly what the table says', (role) => {
    for (const [action, row] of table) {
      expect(grantOf(access(role), action) !== null, action).toBe(row[role]);
    }
  });
});

describe('a custom role with everything that a manager may do', () => {
  const all = Object.keys(ACTIONS) as Action[];
  const manager = all.filter((action) => expected().get(action)!.manager);

  it.each([
    ['without a limit', {}, []],
    ['with own records', { ownOnly: true }, LOST_WITH_A_LIMIT],
    ['with one branch', { branches: ['b1'] }, LOST_WITH_A_LIMIT],
    ['with both', { ownOnly: true, branches: ['b1'] }, LOST_WITH_A_LIMIT],
  ])('%s loses exactly what the list says', (_name, limits, lost) => {
    const member = only(manager, limits);
    const refused = manager.filter((action) => grantOf(member, action) === null);
    expect(refused.toSorted()).toEqual(lost.toSorted());
  });
});

describe('the decision', () => {
  it('refuses what it does not know', () => {
    for (const name of ['', 'customer', 'customer.*', 'Customer.view', 'toString', '__proto__']) {
      expect(grantOf(access('owner'), name), name).toBeNull();
    }
    expect(grantOf(null, 'customer.view')).toBeNull();
    // Even when a wrong name has reached the set.
    expect(grantOf(only(['nothing.known' as Action]), 'nothing.known')).toBeNull();
  });

  it('somebody with some branches cannot touch what belongs to the whole business', () => {
    const limited = only(['price.change', 'audit.view', 'product.view'], { branches: ['b1'] });
    expect(grantOf(limited, 'price.change')).toBeNull();
    expect(grantOf(limited, 'audit.view')).toBeNull();
    expect(grantOf(limited, 'product.view')).toMatchObject({ branches: 'all', owner: null });
    expect(grantOf(only(['price.change']), 'price.change')).not.toBeNull();
  });

  it('somebody with own records only cannot either', () => {
    const limited = only(['data.export', 'audit.view', 'product.view'], { ownOnly: true });
    expect(grantOf(limited, 'data.export')).toBeNull();
    expect(grantOf(limited, 'audit.view')).toBeNull();
    expect(grantOf(limited, 'product.view')).toMatchObject({ branches: 'all', owner: null });
  });

  it('carries the limits of branch and person', () => {
    expect(grantOf(access('seller', { branches: ['b1'] }), 'order.view')).toEqual({
      action: 'order.view',
      branches: ['b1'],
      owner: 'me',
    });
    expect(grantOf(access('branch_manager'), 'stock.view')).toMatchObject({ branches: ['b1'] });
    expect(grantOf(access('manager'), 'order.view')).toMatchObject({
      branches: 'all',
      owner: null,
    });
  });
});

describe('records', () => {
  const grant = (branches: 'all' | string[], owner: string | null) => ({
    action: 'order.view' as const,
    branches,
    owner,
  });

  it.each([
    ['all', null, { branchId: 'b2', ownerId: 'other' }, true],
    ['all', null, {}, true],
    [['b1'], null, { branchId: 'b1', ownerId: 'other' }, true],
    [['b1'], null, { branchId: 'b2', ownerId: 'me' }, false],
    [['b1'], null, { branchId: null, ownerId: 'me' }, false],
    [[], null, { branchId: 'b1' }, false],
    ['all', 'me', { branchId: 'b2', ownerId: 'me' }, true],
    ['all', 'me', { branchId: 'b2', ownerId: 'other' }, false],
    ['all', 'me', { branchId: 'b2', ownerId: null }, false],
    ['all', 'me', {}, false],
    [['b1'], 'me', { branchId: 'b1', ownerId: 'other' }, false],
    [['b1'], 'me', { branchId: 'b1', ownerId: 'me' }, true],
  ] as const)('branches %j and person %j: %j gives %s', (branches, owner, record, good) => {
    const given = grant(branches === 'all' ? 'all' : [...branches], owner);
    expect(covers(given, record)).toBe(good);
    if (good) expect(onlyAllowed(given, record)).toBe(record);
    else expect(() => onlyAllowed(given, record)).toThrow('not_found');
  });

  it('a record that is not there gives the same error as one that is not permitted', () => {
    const errorOf = (record: { ownerId: string } | null) => {
      try {
        return onlyAllowed(grant('all', 'me'), record);
      } catch (error) {
        return { ...(error as Error), message: (error as Error).message };
      }
    };
    expect(errorOf(null)).toEqual(errorOf({ ownerId: 'other' }));
  });

  it('gives the condition for a query', () => {
    expect(limitTo(grant('all', null))).toEqual({ AND: [] });
    expect(limitTo(grant([], 'me'), { person: 'sellerId' })).toEqual({
      AND: [{ branchId: { in: [] } }, { sellerId: 'me' }],
    });
  });
});

describe('giving rights to others', () => {
  const place = { role: 'seller', branches: 'all', ownOnly: true } as const;

  it('a custom role holds only known actions that the maker has', () => {
    const make = (maker: Access, ...actions: string[]) => customRoleActions(maker, actions);
    expect(make(access('manager'), 'order.view', 'order.view')).toEqual(['order.view']);
    expect(() => make(access('manager'), 'order.view', 'no.such')).toThrow('unknown_action');
    // Only for the owner, also when the owner makes the role.
    expect(() => make(access('owner'), 'subscription.view')).toThrow('more_than_own');
    expect(() => make(only(['role.edit', 'order.view']), 'order.edit')).toThrow('more_than_own');
    expect(() => make(only(['role.edit', 'order.view'], { branches: ['b1'] }))).toThrow('denied');
    expect(() => make(only(['role.edit', 'order.view'], { ownOnly: true }), 'order.view')) //
      .toThrow('denied');
    expect(() => make(access('seller'), 'order.view')).toThrow('denied');
  });

  it('nobody gives more than the own rights', () => {
    expect(canGive(access('owner'), { ...place, role: 'owner', ownOnly: false })).toBe(true);
    expect(canGive(access('manager'), { ...place, role: 'owner', ownOnly: false })).toBe(false);
    expect(canGive(access('manager'), { ...place, role: 'manager', ownOnly: false })).toBe(true);
    expect(canGive(access('seller'), place)).toBe(false);
    const branch = access('branch_manager');
    expect(canGive(branch, place)).toBe(false);
    expect(canGive(branch, { ...place, branches: [] })).toBe(false);
    expect(canGive(branch, { ...place, branches: ['b1', 'b2'] })).toBe(false);
    expect(canGive(branch, { ...place, branches: ['b1'] })).toBe(true);
    expect(canGive(branch, { ...place, role: 'manager', branches: ['b1'] })).toBe(false);
    const own = access('manager', { ownOnly: true });
    expect(canGive(own, { ...place, ownOnly: false })).toBe(false);
    // With the same limit the other person gets no more than the giver.
    expect(canGive(own, { ...place, ownOnly: true })).toBe(true);
  });

  it('a custom role is given only with known actions that the giver has', () => {
    const custom = (customActions?: string[]) =>
      canGive(access('manager'), { ...place, role: 'custom', customActions });
    expect(custom(['order.view'])).toBe(true);
    expect(custom(['backup.export'])).toBe(false);
    expect(custom(['no.such'])).toBe(false);
    expect(custom()).toBe(false);
  });
});
