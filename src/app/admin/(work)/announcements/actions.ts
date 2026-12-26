'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import {
  ANNOUNCEMENT_KINDS,
  publishAnnouncement,
  saveAnnouncement,
  withdrawAnnouncement,
  type AnnouncementInput,
} from '@/lib/platform/product/announcements';
import { instantOf } from '@/lib/time';
import { readDayField, readTime, reading } from '../businesses/parts/fields';
import { PROBLEMS } from '../businesses/parts/problems';
import { ADMIN_ZONE } from '../businesses/parts/shared';

const LIST = '/admin/announcements';
const placeOf = (announcement: string) => `${LIST}/${z.uuid().parse(announcement)}` as const;

const text = z.string().max(2000);
const form = z.strictObject({
  kind: z.enum(ANNOUNCEMENT_KINDS),
  titleFa: text,
  titleEn: text,
  textFa: text,
  textEn: text,
  regions: text,
  planIds: text,
  ownersOnly: z.literal('on').optional(),
  toResellers: z.literal('on').optional(),
  startDay: text,
  startTime: text,
  endDay: text,
  endTime: text,
});

async function inputOf(data: FormData): Promise<AnnouncementInput> {
  const read = readForm(form, data);
  const {
    startDay,
    startTime,
    endDay,
    endTime,
    regions,
    planIds,
    ownersOnly,
    toResellers,
    ...rest
  } = read;
  const from = await readDayField('startDay', startDay);
  const to = await readDayField('endDay', endDay);
  const begins = await readTime('startTime', startTime, '00:00');
  const ends = await readTime('endTime', endTime, '23:59');
  return {
    ...rest,
    regions: regions.split(',').filter(Boolean) as AnnouncementInput['regions'],
    planIds: planIds.split(',').filter(Boolean),
    ownersOnly: ownersOnly === 'on',
    toResellers: toResellers === 'on',
    // Empty: as soon as it is published.
    startsAt: from ? instantOf(from, begins, ADMIN_ZONE) : new Date(),
    endsAt: to && instantOf(to, ends, ADMIN_ZONE),
  };
}

export async function create(data: FormData): Promise<FormResult> {
  let id = '';
  const answer = await reading(async () => {
    const input = await inputOf(data);
    return change(
      `${LIST}/new`,
      async (scope) => {
        id = await saveAnnouncement(scope, null, input);
      },
      PROBLEMS,
    );
  });
  if (answer.errors || answer.message) return answer;
  redirect(placeOf(id));
}

export async function save(announcement: string, data: FormData): Promise<FormResult> {
  return reading(async () => {
    const input = await inputOf(data);
    return change(
      placeOf(announcement),
      (scope) => saveAnnouncement(scope, announcement, input),
      PROBLEMS,
    );
  });
}

export async function publish(announcement: string): Promise<FormResult> {
  return change(
    placeOf(announcement),
    (scope, proof) => publishAnnouncement(scope, announcement, proof),
    PROBLEMS,
  );
}
export async function withdraw(announcement: string): Promise<FormResult> {
  return change(
    placeOf(announcement),
    (scope, proof) => withdrawAnnouncement(scope, announcement, proof),
    PROBLEMS,
  );
}
