import { randomInt } from 'node:crypto';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { FIRST_TRIAL_CHAT } from '@/lib/channels/receipts';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { look as lookAtShop } from '@/lib/shop/common';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { writeToShop } from './actions';

const said = z.object({
  body: z.string().default(''),
  buttons: z.array(z.object({ text: z.string(), value: z.string() })).default([]),
});
const newChat = () => FIRST_TRIAL_CHAT + randomInt(2 ** 40);

/** For developers: the shop of a bot without Telegram. Whatever the buyer does here is written down. */
export default async function TryShop({
  searchParams,
}: {
  searchParams: Promise<{ bot?: string; chat?: string }>;
}) {
  if (!isForDevelopers()) notFound();
  const query = await searchParams;
  const chat = Number(query.chat);
  const isChat = Number.isSafeInteger(chat) && chat >= FIRST_TRIAL_CHAT;
  const { why, found } = await look(async (scope) => {
    await lookAtShop(scope, 'channel.connect');
    const bots = await scope.tx.channelConnection.findMany({
      where: { medium: 'telegram', deletedAt: null, enabled: true, shopOn: true },
      orderBy: { id: 'asc' },
      select: { id: true, label: true },
    });
    const bot = bots.find(({ id }) => id === query.bot) ?? bots[0];
    const thread =
      bot && isChat
        ? await scope.tx.conversation.findFirst({
            where: { connectionId: bot.id, sender: String(chat) },
            select: {
              messages: {
                where: { direction: { in: ['in', 'out'] } },
                orderBy: { position: 'desc' },
                take: 40,
                select: { id: true, direction: true, content: true },
              },
            },
          })
        : null;
    return { business: scope.businessId, bots, bot, messages: thread?.messages.reverse() ?? [] };
  });
  if (why) return <Blocked why={why} />;
  const { bots, bot, messages, business } = found;
  if (bot && !isChat) redirect(`/app/orders/try?bot=${bot.id}&chat=${newChat()}`);
  const t = await getT();
  const act = bot && writeToShop.bind(null, business, { bot: bot.id, chat });
  return (
    <div className="grid max-w-xl gap-6">
      <Head
        title={t('shop.try.title')}
        back={{ href: '/app/settings/shop', label: t('shop.setting.title') }}
      />
      <p className="text-sm text-secondary">{t('shop.try.text')}</p>
      {!bot || !act ? (
        <p>{t('shop.try.none')}</p>
      ) : (
        <>
          <nav aria-label={t('shop.try.bot')} className="flex flex-wrap items-center gap-3">
            {bots.map(({ id, label }) => (
              <TextLink
                key={id}
                href={`/app/orders/try?bot=${id}&chat=${chat}`}
                aria-current={id === bot.id ? 'page' : undefined}
                className="inline-flex min-h-control items-center aria-[current]:no-underline"
              >
                {label}
              </TextLink>
            ))}
            <ButtonLink href={`/app/orders/try?bot=${bot.id}&chat=${newChat()}`}>
              {t('shop.try.fresh')}
            </ButtonLink>
          </nav>
          <section aria-label={t('shop.try.chat')} className="grid gap-3">
            {messages.length === 0 && (
              <>
                <p className="text-secondary">{t('shop.try.empty')}</p>
                <Form action={act}>
                  <input type="hidden" name="text" value="/start" />
                  <div>
                    <SubmitButton>{t('shop.try.start')}</SubmitButton>
                  </div>
                </Form>
              </>
            )}
            {messages.map(({ id, direction, content }) => {
              const { body, buttons } = said.parse(content);
              const isBuyer = direction === 'in';
              return (
                <div
                  key={id}
                  className={cx(
                    'grid w-fit max-w-[90%] gap-3 rounded-lg px-4 py-3',
                    isBuyer ? 'ms-auto bg-accent-soft' : 'bg-surface-2',
                  )}
                >
                  <span className="sr-only">{t(isBuyer ? 'shop.try.you' : 'shop.try.shop')}:</span>
                  <p dir="auto" className="whitespace-pre-line wrap-anywhere">
                    {body}
                  </p>
                  {buttons.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {buttons.map((button) => (
                        <Form key={button.value} action={act}>
                          <input type="hidden" name="button" value={button.value} />
                          <SubmitButton variant="secondary">{button.text}</SubmitButton>
                        </Form>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
          {messages.length > 0 && (
            <Form key={messages.length} action={act} className="gap-3 border-t border-border pt-4">
              <TextField
                name="text"
                label={t('shop.try.write')}
                maxLength={1000}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('shop.try.send')}</SubmitButton>
              </div>
            </Form>
          )}
        </>
      )}
    </div>
  );
}
