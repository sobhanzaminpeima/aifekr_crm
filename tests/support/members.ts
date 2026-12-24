import type { Client } from 'pg';
import type { MemberRole } from '@/lib/db';
import { newUser, setTenant } from './database';

export type NewMember = {
  userId?: string;
  role: MemberRole;
  customActions?: string[];
  branches?: string[];
  own?: boolean;
  status?: 'active' | 'inactive';
};

/** Runs statements inside one business as crm_owner, which has every right on the tables. */
export async function inBusiness<T>(owner: Client, businessId: string, fn: () => Promise<T>) {
  await owner.query('begin');
  try {
    await setTenant(owner, businessId);
    const result = await fn();
    await owner.query('commit');
    return result;
  } catch (error) {
    await owner.query('rollback');
    throw error;
  }
}

const idOf = async (owner: Client, sql: string, values: unknown[]): Promise<string> =>
  (await owner.query(`${sql} returning "id"::text`, values)).rows[0].id;

export const newBranch = (owner: Client, businessId: string) =>
  inBusiness(owner, businessId, () =>
    idOf(
      owner,
      `insert into "Branch" ("businessId", "name", "createdByType", "createdById")
       values ($1, 'Test', 'system', 'test')`,
      [businessId],
    ),
  );

export const newCustomRole = (owner: Client, businessId: string, actions: string[]) =>
  inBusiness(owner, businessId, () =>
    idOf(
      owner,
      `insert into "CustomRole" ("businessId", "name", "actions", "createdByType", "createdById")
       values ($1, 'Test', $2, 'system', 'test')`,
      [businessId, actions],
    ),
  );

/** Returns the id of the person. */
export async function newMember(owner: Client, businessId: string, member: NewMember) {
  const { role, branches, own = role === 'seller', status = 'active' } = member;
  const userId = member.userId ?? (await newUser(owner));
  const customRoleId =
    role === 'custom' ? await newCustomRole(owner, businessId, member.customActions ?? []) : null;
  await inBusiness(owner, businessId, async () => {
    const id = await idOf(
      owner,
      `insert into "Membership" ("businessId", "userId", "role", "customRoleId", "status",
         "branchScope", "recordScope") values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        businessId,
        userId,
        role,
        customRoleId,
        status,
        branches || role === 'branch_manager' ? 'chosen' : 'all',
        own ? 'own' : 'all',
      ],
    );
    for (const branchId of branches ?? []) {
      await owner.query(
        `insert into "MembershipBranch" ("businessId", "membershipId", "branchId")
         values ($1, $2, $3)`,
        [businessId, id, branchId],
      );
    }
  });
  return userId;
}
