import type { MemberRole } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isAction, type Action } from './actions';
import type { Access } from '.';
import { canBeInCustomRole, ROLE_ACTIONS } from './roles';

/**
 * The actions of a role that `maker` makes or changes. Refused as a whole when one is unknown, only
 * for the owner, or not permitted to the maker.
 */
export function customRoleActions(maker: Access, wanted: readonly string[]): Action[] {
  if (!maker.actions.has('role.edit') || maker.branches !== 'all') {
    throw new AppError('access.denied');
  }
  const actions = [...new Set(wanted)];
  if (!actions.every((name) => isAction(name))) throw new AppError('access.unknown_action');
  if (!actions.every((name) => canBeInCustomRole(name) && maker.actions.has(name))) {
    throw new AppError('access.more_than_own');
  }
  return actions;
}

export type Place = {
  role: MemberRole;
  /** Only for a custom role: what it holds. */
  customActions?: readonly string[];
  branches: 'all' | readonly string[];
  ownOnly: boolean;
};

/** Whether `giver` may put somebody in this place: never with more than the giver has. */
export function canGive(giver: Access, place: Place): boolean {
  if (!giver.actions.has('staff.edit')) return false;
  const given = place.role === 'custom' ? place.customActions : ROLE_ACTIONS[place.role];
  if (!given?.every((name) => isAction(name) && giver.actions.has(name))) return false;
  // A custom role can hold less than its text says, never more.
  if (place.role === 'custom' && !given.every((name) => isAction(name) && canBeInCustomRole(name)))
    return false;
  if (giver.ownOnly && !place.ownOnly) return false;
  if (giver.branches === 'all') return true;
  const own = giver.branches;
  return (
    place.branches !== 'all' &&
    place.branches.length > 0 &&
    place.branches.every((branch) => own.includes(branch))
  );
}
