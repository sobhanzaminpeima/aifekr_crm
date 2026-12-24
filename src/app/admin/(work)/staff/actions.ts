'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { change, type Problems } from '@/app/admin/run';
import { parseEnv } from '@/lib/env';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import {
  askForOwner,
  changeStaffRole,
  disableStaff,
  enableStaff,
  inviteStaff,
  newSetupLink,
  OWNER_KINDS,
  PLAIN_ROLES,
  type OwnerKind,
} from '@/lib/platform/people/staff';
import { changeOwn } from '../me/work';

const PROBLEMS: Problems = {
  'staff.login': { text: (t) => t('platformPeople.staff.problems.login'), field: 'login' },
  'staff.login_taken': {
    text: (t) => t('platformPeople.staff.problems.login_taken'),
    field: 'login',
  },
  'staff.name': { text: (t) => t('platformPeople.staff.problems.name'), field: 'name' },
  'staff.phone': { text: (t) => t('platformPeople.staff.problems.phone'), field: 'phone' },
  'staff.self': { text: (t) => t('platformPeople.staff.problems.self') },
  'staff.disabled': { text: (t) => t('platformPeople.staff.problems.disabled') },
  'staff.not_ready': { text: (t) => t('platformPeople.staff.problems.not_ready') },
  'platform_staff.last_owner': { text: (t) => t('platformPeople.staff.problems.last_owner') },
};

const inviteForm = z.strictObject({
  login: z.string().max(200),
  name: z.string().max(500),
  phone: z.string().max(100),
  role: z.enum(PLAIN_ROLES),
});
const roleForm = z.strictObject({ role: z.enum(PLAIN_ROLES) });
const reasonForm = z.strictObject({ reason: z.string().max(2000) });
const emergencyForm = z.strictObject({ login: z.string().max(200) });
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const pageOf = (id: string): `/admin/${string}` =>
  isId(id) ? `/admin/staff/${id}` : '/admin/staff';

/** Behind the #, so that the value never reaches a server or a log. */
const linkFor = (token: string) =>
  `${new URL('/admin/signin/setup', parseEnv(process.env).CRM_APP_URL).href}#${token}`;

type WithLink = FormResult & { link?: string };

export async function inviteColleague(data: FormData): Promise<WithLink> {
  const input = readForm(inviteForm, data);
  let link: string | undefined;
  const answer = await change(
    '/admin/staff/invite',
    async (scope, proof) => {
      link = linkFor((await inviteStaff(scope, input, proof)).token);
    },
    PROBLEMS,
  );
  // The link only after the transaction was saved.
  return answer.message || answer.errors ? answer : { link };
}

export async function makeNewLink(id: string): Promise<WithLink> {
  let link: string | undefined;
  const answer = await change(
    pageOf(id),
    async (scope, proof) => {
      link = linkFor(await newSetupLink(scope, id, proof));
    },
    PROBLEMS,
  );
  return answer.message || answer.errors ? answer : { link };
}

export async function saveRole(id: string, data: FormData): Promise<FormResult> {
  const { role } = readForm(roleForm, data);
  return change(
    pageOf(id),
    (scope, proof) => changeStaffRole(scope, { id, role }, proof),
    PROBLEMS,
  );
}

export async function makeOwner(id: string): Promise<FormResult> {
  return change(
    pageOf(id),
    (scope, proof) => changeStaffRole(scope, { id, role: 'owner' }, proof),
    PROBLEMS,
  );
}

export async function closeAccount(id: string): Promise<FormResult> {
  return change(pageOf(id), (scope, proof) => disableStaff(scope, id, proof), PROBLEMS);
}

export async function openAccount(id: string): Promise<FormResult> {
  return change(pageOf(id), (scope, proof) => enableStaff(scope, id, proof), PROBLEMS);
}

export async function askSecondPerson(
  id: string,
  kind: OwnerKind,
  data: FormData,
): Promise<FormResult> {
  const wanted = z.enum(OWNER_KINDS).parse(kind);
  const { reason } = readForm(reasonForm, data);
  return change(
    pageOf(id),
    (scope, proof) => askForOwner(scope, { id, kind: wanted, reason }, proof),
    PROBLEMS,
  );
}

type WithCodes = FormResult & { login?: string; codes?: string[] };
const EMERGENCY = '/admin/staff/emergency';

/** The answer is the only place where the codes can be read. */
export async function makeEmergency(data: FormData): Promise<WithCodes> {
  const { login } = readForm(emergencyForm, data);
  let made: WithCodes = {};
  const answer = await changeOwn(
    EMERGENCY,
    async (staff) => {
      const t = await getT();
      const name = t('platformPeople.emergency.name');
      const result = await people().emergency.create(staff, { login, name });
      if (result.kind === 'busy') return { message: t('security.busy') };
      made = { login: result.login, codes: result.codes };
    },
    { stay: true },
  );
  return { ...answer, ...made };
}

export async function replaceEmergencyCodes(): Promise<WithCodes> {
  let codes: string[] = [];
  const answer = await changeOwn(
    EMERGENCY,
    async (staff) => {
      const result = await people().emergency.replaceCodes(staff);
      if (result.kind === 'busy') return { message: (await getT())('security.busy') };
      codes = result.codes;
    },
    { stay: true },
  );
  return { ...answer, codes };
}

export async function closeEmergency(): Promise<FormResult> {
  return changeOwn(EMERGENCY, (staff) => people().emergency.close(staff));
}
