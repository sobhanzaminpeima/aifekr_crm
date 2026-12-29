'use server';
import { assist, sendOrderStatus } from '@/lib/team/assist';
import { setHours, changeThread } from '@/lib/channels/hours';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { isForDevelopers, isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { connectChannel } from '@/lib/channels/receipts';
import { reply, resend } from '@/lib/channels/delivery';
import { getT } from '@/lib/i18n/server';
import { problemText } from '@/app/app/products/work';

export async function submitInbox(
  businessId: string,
  mode:
    | 'channel'
    | 'hours'
    | 'change'
    | 'web'
    | 'reply'
    | 'resend'
    | 'orderStatus'
    | 'analyse'
    | 'record'
    | 'correct',
  form: FormData,
) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  const t = await getT();
  if (member.businessId !== businessId) return { message: t('ui.noPermission.title') };
  let href = '/app/inbox';
  try {
    await withTenant(
      { businessId, actor: { type: 'user', id: member.person.userId } },
      async (s) => {
        const get = (key: string) => z.string().parse(form.get(key));
        if (mode === 'hours') {
          await setHours(s, get('branchId'), Number(get('version')), {
            days: form.getAll('day').map(Number),
            opens: get('opens'),
            closes: get('closes'),
            away: get('away'),
            replies: get('replies')
              .split(/\r?\n/)
              .filter((line) => line.trim()),
          });
          href += '?hours=1';
          return;
        }
        if (mode === 'channel') {
          // These cannot send anything yet. Only the chat of the own website works from end to end.
          if (!isForDevelopers()) throw new AppError('access.denied');
          const medium = z.enum(['telegram', 'sms', 'email']).parse(get('medium'));
          await connectChannel(s, {
            medium,
            branchId: get('branchId'),
            label: get('label'),
            ...(medium === 'telegram' ? { token: get('token') } : {}),
          });
          href += '?status=1';
          return;
        }
        if (mode === 'web') {
          const site = new URL(z.url().parse(get('origin').trim()));
          if (site.username || site.password || site.pathname !== '/' || site.search || site.hash)
            throw new AppError('crm.invalid');
          const { id } = await connectChannel(s, {
            medium: 'web',
            label: get('label'),
            origins: [site.origin],
            branchId: get('branchId'),
          });
          href += '?channel=' + id;
          return;
        }
        const conversationId = z.uuid().parse(get('id'));
        if (mode === 'analyse' || mode === 'record' || mode === 'correct')
          await assist(
            s,
            conversationId,
            get('message'),
            mode,
            mode === 'analyse' ? '' : get('body'),
          );
        else if (mode === 'orderStatus')
          await sendOrderStatus(s, conversationId, get('message'), get('confirmation'));
        else if (mode === 'change')
          await changeThread(s, conversationId, Number(get('version')), {
            state: get('state'),
            ownerId: get('ownerId'),
            humanOnly: form.has('humanOnly'),
          });
        else if (mode === 'resend') await resend(s, conversationId, z.uuid().parse(get('message')));
        else if (mode === 'reply')
          await reply(s, {
            conversationId,
            nonce: get('nonce'),
            body: get('body'),
            note: form.has('note'),
          });
        else throw new AppError('access.denied');
        href += '?id=' + conversationId;
      },
    );
  } catch (e) {
    if (e instanceof AppError && e.code === 'crm.conflict') return { message: t('crm.conflict') };
    if (e instanceof AppError && e.code.startsWith('plan.'))
      return { message: problemText(e, t) ?? t('crm.chatError') };
    if (e instanceof z.ZodError || e instanceof AppError) return { message: t('crm.chatError') };
    throw e;
  }
  redirect(href);
}
