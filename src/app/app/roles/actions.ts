'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { changeRole, deleteRole, makeRole } from '@/lib/staff/custom-roles';
import { changeInside, problemOf } from '../staff/server';

/** The names of the actions, with a comma between them. */
const roleForm = z.strictObject({ name: z.string().max(300), actions: z.string().max(5000) });

const wantedFrom = (data: FormData) => {
  const { name, actions } = readForm(roleForm, data);
  return { name, actions: actions.split(',').filter(Boolean) };
};
const pageOf = (id: unknown) =>
  z.uuid().safeParse(id).success ? `/app/roles/${String(id)}` : '/app/roles';

/** Without an id: a new role. */
export async function saveRole(roleId: string | null, data: FormData): Promise<FormResult> {
  const wanted = wantedFrom(data);
  if (roleId === null) {
    return changeInside('/app/roles/new', (scope, proof) => makeRole(scope, { ...wanted, proof }));
  }
  return changeInside(pageOf(roleId), (scope, proof) =>
    changeRole(scope, { roleId, ...wanted, proof }),
  );
}

export async function removeRole(roleId: string): Promise<string | void> {
  return problemOf(await changeInside(pageOf(roleId), (scope) => deleteRole(scope, { roleId })));
}
