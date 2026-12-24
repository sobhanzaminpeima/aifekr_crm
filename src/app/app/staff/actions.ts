'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { database } from '@/lib/db';
import { readForm } from '@/lib/http/read-form';
import { cancelInvitation, invite, inviteAgain } from '@/lib/staff/invitations';
import { changePlace, closeAccess, openAccess, transferOwnership } from '@/lib/staff/members';
import { change, changeInside, contextOf, problemOf, proofOf } from './server';

const short = z.string().max(300);
const placeFields = {
  role: short.optional(),
  branchScope: z.enum(['all', 'chosen']).optional(),
  /** Ids with a comma between them. */
  branches: z.string().max(40_000),
  recordScope: z.enum(['all', 'own']).optional(),
};
const inviteForm = z.strictObject({ name: short, phone: short, ...placeFields });
const placeForm = z.strictObject(placeFields);
const closeForm = z.strictObject({ receiver: short });

type PlaceFields = z.output<typeof placeForm>;
const placeFrom = ({ role = '', branchScope, branches, recordScope }: PlaceFields) => ({
  role,
  branches: branchScope === 'all' ? ('all' as const) : branches.split(',').filter(Boolean),
  // The smaller one when nothing was chosen.
  ownOnly: recordScope !== 'all',
});

/** The ids come from the browser. They are used in an address only as text of an id. */
const pageOf = (id: unknown) =>
  z.uuid().safeParse(id).success ? `/app/staff/${String(id)}` : '/app/staff';

export async function sendInvitation(data: FormData): Promise<FormResult> {
  const { name, phone, ...place } = readForm(inviteForm, data);
  return changeInside('/app/staff/invite', (scope, proof) =>
    invite(scope, { name, phone, place: placeFrom(place), proof }),
  );
}

export async function sendAgain(invitationId: string): Promise<string | void> {
  return problemOf(
    await changeInside('/app/staff', (scope, proof) => inviteAgain(scope, { invitationId, proof })),
  );
}

export async function takeBack(invitationId: string): Promise<string | void> {
  return problemOf(
    await changeInside('/app/staff', (scope) => cancelInvitation(scope, { invitationId })),
  );
}

export async function savePlace(memberId: string, data: FormData): Promise<FormResult> {
  const place = placeFrom(readForm(placeForm, data));
  return changeInside(pageOf(memberId), (scope, proof) =>
    changePlace(scope, { memberId, place, proof }),
  );
}

export async function closeMember(memberId: string, data: FormData): Promise<string | void> {
  const { receiver } = readForm(closeForm, data);
  return problemOf(
    await change(pageOf(memberId), (member) =>
      closeAccess({ db: database(), signOutOf: accounts().signOutOf }, contextOf(member), {
        memberId,
        receiverId: receiver,
        proof: proofOf(member),
      }),
    ),
  );
}

export async function openMember(memberId: string): Promise<string | void> {
  return problemOf(
    await changeInside(pageOf(memberId), (scope, proof) => openAccess(scope, { memberId, proof })),
  );
}

export async function giveOwnership(memberId: string): Promise<string | void> {
  return problemOf(
    await changeInside(pageOf(memberId), (scope, proof) =>
      transferOwnership(scope, { memberId, proof }),
    ),
  );
}
