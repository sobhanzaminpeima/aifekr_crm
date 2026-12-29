'use server';

import { randomInt } from 'node:crypto';
import { refresh } from 'next/cache';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { drain, FIRST_TRIAL_CHAT, receiveTrial } from '@/lib/channels/receipts';
import { withTenant } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { look } from '@/lib/shop/common';
import { shopWork } from '../../products/work';

const place = z.object({
  bot: z.uuid(),
  chat: z.int().min(FIRST_TRIAL_CHAT).max(Number.MAX_SAFE_INTEGER),
});

/** One tap or one text of a made-up buyer. It takes the way of a real update of Telegram. */
export async function writeToShop(
  business: string,
  to: z.input<typeof place>,
  data: FormData,
): Promise<FormResult> {
  if (!isForDevelopers()) notFound();
  const { bot, chat } = place.parse(to);
  let mayTry = false;
  const refused = await shopWork(business, async (scope) => {
    await look(scope, 'channel.connect');
    mayTry = true;
  });
  if (!mayTry) return refused;
  const t = await getT();
  const from = { id: chat, is_bot: false, first_name: t('shop.try.buyer') };
  const where = { id: chat, type: 'private' };
  const own = Date.now() * 1000 + randomInt(1000);
  const button = data.get('button');
  const text = data.get('text');
  const update =
    typeof button === 'string'
      ? { callback_query: { id: String(own), from, message: { chat: where }, data: button } }
      : {
          message: { message_id: own, chat: where, from, text: String(text ?? '').slice(0, 1000) },
        };
  if ('message' in update && !update.message?.text.trim()) return {};
  const ctx = { businessId: business, actor: { type: 'system' as const, id: bot } };
  const receipt = await withTenant(ctx, (s) => receiveTrial(s, bot, { update_id: own, ...update }));
  await withTenant(ctx, (s) => drain(s, bot, receipt));
  refresh();
  return {};
}
