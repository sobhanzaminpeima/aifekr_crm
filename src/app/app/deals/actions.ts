'use server';
import { z } from 'zod';
import { notFound, redirect } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { problemText } from '@/app/app/products/work';

import { readForm } from '@/lib/http/read-form';
import { toLatinDigits } from '@/lib/text/digits';
import { calendarOf, instantOf, readDay } from '@/lib/time';
import { createPipeline, createDeal, moveDeal } from '@/lib/crm/sales';
import { completeTask, createTask } from '@/lib/crm/tasks';
import { zoneFor } from './work';

const rev = { id: z.uuid(), version: z.coerce.number().int().positive() };
const text = z.string().max(200);
const identifier = z
  .union([z.literal(''), z.uuid()])
  .optional()
  .transform((v) => v || undefined);
const number = z
  .string()
  .max(6)
  .transform(toLatinDigits)
  .pipe(z.string().regex(/^\d*$/))
  .transform((v) => (v ? Number(v) : undefined));
const time = text.transform(toLatinDigits).pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/));
const link = { title: text, contactId: z.uuid() };
const pipeline = z.strictObject({ name: text, open: z.string().max(4200), won: text, lost: text });
const deal = z.strictObject({
  ...link,
  amount: text,
  currency: text,
  expected: text,
  pipelineId: z.uuid(),
});
const task = z.strictObject({
  ...link,
  due: text,
  time,
  lead: number,
  repeatDays: number,
  ownerId: identifier,
  dealId: identifier,
});
const move = z.strictObject({
  ...rev,
  stageId: z.uuid(),
  reason: text.optional(),
  pipelineId: z.uuid(),
});

export async function saveWork(
  business: string,
  mode: 'pipeline' | 'deal' | 'move' | 'task' | 'complete',
  data: FormData,
) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  const t = await getT();
  if (member.businessId !== business) return { message: t('ui.noPermission.title') };
  const day = (input: string) => {
    const value = readDay(input, calendarOf(t.locale));
    if (!value.ok) throw new AppError('crm.invalid');
    return value.day;
  };
  let target: string;
  try {
    target = await withTenant(
      { businessId: business, actor: { type: 'user', id: member.person.userId } },
      async (scope) => {
        if (mode === 'pipeline') {
          const { open, ...fields } = readForm(pipeline, data);
          const id = await createPipeline(scope, { ...fields, open: open.split(/[,،]/u) });
          return '/app/deals?pipeline=' + id;
        }
        if (mode === 'deal') {
          const { expected, ...fields } = readForm(deal, data);
          await createDeal(scope, { ...fields, expectedOn: day(expected) ?? undefined });
          return '/app/deals?pipeline=' + fields.pipelineId;
        }
        if (mode === 'move') {
          const { reason, pipelineId, ...fields } = readForm(move, data);
          await moveDeal(scope, { ...fields, reason: reason?.trim() || undefined });
          return '/app/deals?pipeline=' + pipelineId + '&moved=' + fields.id;
        }
        if (mode === 'task') {
          const { due, time, lead, ...fields } = readForm(task, data);
          const date = day(due);
          if (!date || (lead !== undefined && lead > 43200)) throw new AppError('crm.invalid');
          const dueAt = instantOf(date, time, await zoneFor(scope));
          await createTask(scope, {
            ...fields,
            dueAt,
            remindAt: lead === undefined ? undefined : new Date(dueAt.getTime() - lead * 60000),
          });
          return '/app/tasks?day=' + date;
        }
        if (mode !== 'complete') throw new AppError('access.denied');
        const { id, version } = readForm(z.strictObject(rev), data);
        await completeTask(scope, id, version);
        return '/app/tasks?done=1';
      },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return { message: t('crm.workInvalid') };
    if (!(e instanceof AppError)) throw e;
    if (e.code === 'access.denied') return { message: t('ui.noPermission.title') };
    if (e.code === 'not_found') return { message: t('business.problems.not_found') };
    if (e.code === 'crm.conflict') return { message: t('crm.conflict') };
    if (e.code === 'crm.loss_reason') return { errors: { reason: t('crm.lossRequired') } };
    if (['form.malformed', 'crm.invalid'].includes(e.code))
      return { message: t('crm.workInvalid') };
    const known = problemText(e, t);
    if (known) return { message: known };
    throw e;
  }
  redirect(target);
}
