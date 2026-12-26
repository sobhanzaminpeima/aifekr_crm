'use server';

import { answerAdvice } from '@/lib/outreach/adviser';
import { OUTREACH, setOutreach, settingsOf } from '@/lib/outreach/settings';
import { AppError } from '@/lib/errors';
import { reader, shopWork } from '../products/work';

export async function decideAdvice(business: string, id: string, version: number, yes: boolean) {
  return shopWork(business, async (s) => void (await answerAdvice(s, id, version, yes === true)));
}

export async function saveHelper(business: string, name: string, data: FormData) {
  const { count, text, has } = reader(data);
  return shopWork(business, async (s) => {
    const which = OUTREACH.find((one) => one === name);
    if (!which) throw new AppError('outreach.content');
    const { silentDays, quietFrom, quietUntil, perWeek, text: words } = await settingsOf(s, which);
    await setOutreach(s, {
      silentDays,
      quietFrom,
      quietUntil,
      perWeek,
      text: words,
      name: which,
      on: has('on'),
      // Only the follow-up writes to customers, so only it has these.
      ...(which === 'followup'
        ? {
            silentDays: count('silentDays'),
            quietFrom: count('quietFrom'),
            quietUntil: count('quietUntil'),
            perWeek: count('perWeek'),
            text: text('text'),
          }
        : {}),
    });
  });
}
