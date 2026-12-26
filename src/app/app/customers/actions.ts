'use server';
import { isForPilot } from '@/lib/developer';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { problemText } from '@/app/app/products/work';

import { readForm } from '@/lib/http/read-form';
import { toggleWatch } from '@/lib/crm/team';
import { addNote } from '@/lib/crm/history';
import { mergePair } from '@/lib/crm/merge';
import { createContact, editContact, archiveContact } from '@/lib/crm/contacts';

const list = z
  .string()
  .max(6800)
  .transform((text) =>
    text
      .split(/[,،]/u)
      .map((x) => x.trim())
      .filter(Boolean),
  );
const fields = { name: z.string().max(200), tags: list };
const revision = { id: z.uuid(), version: z.coerce.number().int().positive() };
const add = z.strictObject({
  ...fields,
  branchId: z.uuid(),
  kind: z.enum(['company', 'person']),
  phones: list.optional(),
  emails: list.optional(),
});
const update = z.strictObject({ ...revision, ...fields });
const confirm = z.strictObject({ ...revision, confirmed: z.literal('yes') });

export async function saveCustomer(
  business: string,
  mode: 'create' | 'edit' | 'archive' | 'restore' | 'note' | 'merge' | 'unmerge' | 'watch',
  data: FormData,
) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  const t = await getT();
  if (member.businessId !== business) return { message: t('ui.noPermission.title') };
  let path: string;
  try {
    path = await withTenant(
      { businessId: business, actor: { type: 'user', id: member.person.userId } },
      async (scope) => {
        if (mode === 'create') {
          const row = await createContact(scope, readForm(add, data));
          return '/app/customers/' + row.id;
        }
        if (mode === 'edit') {
          const changes = readForm(update, data);
          await editContact(scope, changes);
          return '/app/customers/' + changes.id + '?saved=1';
        }
        if (mode === 'watch') {
          const { id, version } = readForm(
            z.strictObject({ id: z.uuid(), version: z.coerce.number().int().nonnegative() }),
            data,
          );
          await toggleWatch(scope, id, version);
          return '/app/customers/' + id;
        }
        if (mode === 'note') {
          const { id, note, mentionedId, handover } = readForm(
            z.strictObject({
              id: z.uuid(),
              note: z.string().max(4000),
              mentionedId: z.union([z.literal(''), z.uuid()]).optional(),
              handover: z.literal('yes').optional(),
            }),
            data,
          );
          await addNote(scope, id, note, {
            mentionedId: mentionedId || undefined,
            handover: handover === 'yes',
          });
          return '/app/customers/' + id + '?saved=1';
        }
        if (mode === 'merge' || mode === 'unmerge') {
          const pair = readForm(
            confirm.extend({ other: z.uuid(), otherVersion: revision.version }),
            data,
          );
          await mergePair(scope, { ...pair, confirmed: true, undo: mode === 'unmerge' });
          return '/app/customers/' + pair.id;
        }
        if (mode !== 'archive' && mode !== 'restore') throw new AppError('access.denied');
        const { id, version } = readForm(confirm, data);
        await archiveContact(scope, { id, version }, mode === 'archive', true);
        return mode === 'archive' ? '/app/customers?archived=' + id : '/app/customers/' + id;
      },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return { message: t('crm.invalid') };
    if (!(e instanceof AppError)) throw e;
    if (e.code === 'access.denied') return { message: t('ui.noPermission.title') };
    if (e.code === 'not_found') return { message: t('business.problems.not_found') };
    if (e.code === 'contact.conflict') return { message: t('crm.conflict') };
    if (['form.malformed', 'contact.invalid_name', 'contact.invalid_phone'].includes(e.code))
      return { message: t('crm.invalid') };
    const known = problemText(e, t);
    if (known) return { message: known };
    throw e;
  }
  redirect(path);
}
