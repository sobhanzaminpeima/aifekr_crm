'use client';

import { UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Drawer } from '@/components/ui/overlay';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import type { Talk } from '../data';
import type { TalkCard } from './use-talk';
import { Rich } from './text';

const text = words.talks;

/** What matters about the customer while answering. */
export function CustomerFacts({ card, className }: { card: TalkCard; className?: string }) {
  const t = useT();
  const { about, talk } = card;
  const facts = [
    [text.next, about.next],
    [text.order, <Rich key="order" text={about.order} t={t} />],
    [text.bought, <MoneyText key="bought" value={talk.bought.total} t={t} />],
    [text.size, about.size],
    [text.city, about.city],
  ] as const;
  return (
    <dl className={cx('text-sm', className)}>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-secondary">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CustomerDrawer({ card, className }: { card: TalkCard; className?: string }) {
  return (
    <Drawer
      title={card.talk.name}
      trigger={
        <Button variant="quiet" className={cx('shrink-0', className)}>
          <UserRound aria-hidden />
          {text.about}
        </Button>
      }
    >
      <CustomerFacts card={card} className="grid gap-4" />
    </Drawer>
  );
}

/** An unhappy customer is seen in the list, before the conversation is open. */
export const Mood = ({ talk }: { talk: Talk }) =>
  talk.unhappy ? <Badge tone="warning">{shop.talks.maryam.mood}</Badge> : null;
