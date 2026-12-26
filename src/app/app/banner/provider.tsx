import { MessagesSquare } from 'lucide-react';
import { TextLink } from '@/components/ui/button';
import { withTenant } from '@/lib/db';
import { newsForOwner } from '@/lib/resellers/inbox';
import { MESSAGES, PROVIDER } from '../settings/provider/work';
import { contextOf } from '../staff/server';
import type { Banner } from '.';

/** For an owner: unread messages of the provider, and a move that waits for an answer. */
const news: Banner = async (member, t) => {
  const found = await withTenant(contextOf(member), newsForOwner);
  if (!found || (!found.move && found.unread === 0)) return null;
  const lines = [
    ...(found.move
      ? [{ text: t('provider.banner.move'), href: PROVIDER, go: t('provider.banner.see') }]
      : []),
    ...(found.unread > 0
      ? [
          {
            text: t('provider.banner.unread', { count: found.unread }),
            href: MESSAGES,
            go: t('provider.banner.read'),
          },
        ]
      : []),
  ];
  return (
    <section aria-label={t('provider.banner.label')}>
      {lines.map(({ text, href, go }) => (
        <div
          key={href}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-info-soft px-4 py-1 text-sm lg:px-12"
        >
          <MessagesSquare aria-hidden className="size-5 shrink-0 text-info" />
          <p className="min-w-0 py-1">{text}</p>
          <TextLink href={href} className="inline-flex min-h-control items-center">
            {go}
          </TextLink>
        </div>
      ))}
    </section>
  );
};
export const PROVIDER_BANNERS: readonly Banner[] = [news];
