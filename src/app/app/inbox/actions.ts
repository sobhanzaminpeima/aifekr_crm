'use server';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { isForDevelopers } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { connectChannel } from '@/lib/channels/receipts';
import { reply, resend } from '@/lib/channels/delivery';
import { getT } from '@/lib/i18n/server';
export async function submitInbox(
  businessId: string,
  mode: 'web' | 'reply' | 'resend',
  form: FormData,
) {
  if (!isForDevelopers()) notFound();
  const member = await requireMember();
  const t = await getT();
  if (member.businessId !== businessId) return { message: t('ui.noPermission.title') };
  let href = '/app/inbox';
  try {
    await withTenant(
      { businessId, actor: { type: 'user', id: member.person.userId } },
      async (s) => {
        const get = (key: string) => z.string().parse(form.get(key));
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
        if (mode === 'resend') await resend(s, conversationId, z.uuid().parse(get('message')));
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
    if (e instanceof z.ZodError || e instanceof AppError) return { message: t('crm.chatError') };
    throw e;
  }
  redirect(href);
}
