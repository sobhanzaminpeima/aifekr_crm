'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { AppError } from '@/lib/errors';
import { privateStore } from '@/lib/files/storage';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { SUBSCRIPTION_STATUSES } from '@/lib/platform/business/plan';
import {
  answerFromUs,
  closeFromUs,
  planOurMailing,
  stopOurMailing,
  writeTo,
} from '@/lib/platform/messages';
import { LEVELS } from '@/lib/platform/resellers';
import { requirePlatform } from '@/lib/platform/server';
import { messageOf } from '@/lib/talk';
import { instantOf } from '@/lib/time';
import { readDayField, readTime, reading } from '../businesses/parts/fields';
import { ADMIN_ZONE } from '../businesses/parts/shared';
import { PROBLEMS } from '../resellers/problems';

const LIST = '/admin/messages';
const text = z.string().max(5000);
const id = z.uuid();
const isGood = (answer: FormResult) => !answer.errors && !answer.message;
const team = async () => (await getT())('platformResellers.messages.team');

/** Checks the message and keeps its file, before the transaction. A refusal is shown as usual. */
async function readMessage(data: FormData) {
  try {
    return { message: await messageOf(data, privateStore) };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { error };
  }
}
const fieldOf = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

export async function start(box: string, data: FormData): Promise<FormResult> {
  await requirePlatform('message.send');
  const side = z.enum(['businesses', 'resellers']).parse(box);
  const read = await readMessage(data);
  const threadId = id.parse(fieldOf(data, 'id'));
  const name = await team();
  const answer = await change(
    `${LIST}/new`,
    async (scope) => {
      if (!read.message) throw read.error;
      await writeTo(scope, {
        id: threadId,
        box: side,
        toId: fieldOf(data, 'toId'),
        subject: fieldOf(data, 'subject'),
        team: name,
        ...read.message,
      });
    },
    PROBLEMS,
  );
  if (isGood(answer)) redirect(`${LIST}/${threadId}`);
  return answer;
}
export async function reply(thread: string, data: FormData): Promise<FormResult> {
  await requirePlatform('message.send');
  const read = await readMessage(data);
  const name = await team();
  return change(
    `${LIST}/${id.parse(thread)}`,
    async (scope) => {
      if (!read.message) throw read.error;
      await answerFromUs(scope, thread, { ...read.message, team: name });
    },
    PROBLEMS,
  );
}
export async function close(thread: string): Promise<FormResult> {
  return change(LIST, (scope) => closeFromUs(scope, thread), PROBLEMS);
}

const mailForm = z.strictObject({
  id,
  target: z.enum(['businesses', 'resellers']),
  region: z.enum(['', 'iran', 'international']),
  plan: text,
  subscription: z.enum(['', ...SUBSCRIPTION_STATUSES]),
  level: z.enum(['', ...LEVELS]),
  subject: text,
  text,
  day: text,
  time: text,
  typed: text,
});
export async function sendMany(data: FormData): Promise<FormResult> {
  const { target, region, plan, subscription, level, subject, day, time, ...rest } = readForm(
    mailForm,
    data,
  );
  const name = await team();
  const answer = await reading(async () => {
    const on = await readDayField('day', day);
    const at = await readTime('time', time, '09:00');
    const place = region ? { region } : {};
    return change(
      `${LIST}/many`,
      (scope, proof) =>
        planOurMailing(
          scope,
          {
            ...rest,
            title: subject,
            filter:
              target === 'resellers'
                ? { target, ...place, ...(level && { level }) }
                : {
                    target,
                    ...place,
                    ...(plan && { planId: plan }),
                    ...(subscription && { subscription }),
                  },
            sendAt: on && instantOf(on, at, ADMIN_ZONE),
            team: name,
          },
          proof,
        ),
      PROBLEMS,
    );
  });
  if (isGood(answer)) redirect(LIST);
  return answer;
}
export async function stopMany(mailing: string): Promise<FormResult> {
  return change(LIST, (scope) => stopOurMailing(scope, mailing), PROBLEMS);
}
