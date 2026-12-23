'use client';

import { Merge, MessageSquare, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CustomerHeader } from '@/components/customer/customer-header';
import { Timeline, type TimelineEntry } from '@/components/customer/timeline';
import { Button } from '@/components/ui/button';
import { Ltr } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { formatPhone } from '@/lib/phone';
import { groups, shop } from '@/messages/preview';
import { NOW, ZONE } from '../data';
import { agentInfo } from '../parts/slip';
import { fill, Rich } from '../parts/text';
import type { GroupProps } from './group-page';
import { groupHref } from './names';

const text = groups.customer;
/** The invented number that the whole project uses. */
const PHONE = '+989121234567';
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

export function CustomerGroup({ state, load }: GroupProps) {
  const t = useT();
  const long = state === 'long';
  const [chosen, setChosen] = useState<string>();
  const [undone, setUndone] = useState(false);
  const [more, setMore] = useState(false);
  const say = (name: string) => () => setChosen(name);
  const { entries: e } = text;
  const entries: TimelineEntry[] = [
    {
      id: '1',
      kind: 'message',
      at: ago(1),
      title: e.complaint,
      text: long ? shop.long.message : undefined,
      by: long ? shop.long.name : shop.talks.maryam.name,
    },
    ...(undone
      ? []
      : [
          {
            id: '2',
            kind: 'change' as const,
            at: ago(1.2),
            title: e.size,
            text: e.sizeWhy,
            by: agentInfo('recorder'),
            onUndo: async () => setUndone(true),
          },
        ]),
    {
      id: '3',
      kind: 'payment',
      at: ago(28),
      title: <Rich text={e.paid} t={t} />,
      by: agentInfo('finance'),
    },
    {
      id: '4',
      kind: 'order',
      at: ago(28.5),
      title: <Rich text={e.order} t={t} />,
      text: e.orderText,
      link: { href: groupHref('order'), label: e.open },
    },
    { id: '5', kind: 'call', at: ago(100), title: e.call, by: groups.talk.colleague },
    { id: '6', kind: 'note', at: ago(101), title: e.note, by: groups.talk.colleague },
    ...(more ? [{ id: '7', kind: 'task' as const, at: ago(900), title: e.task }] : []),
  ];
  return (
    <div className="grid max-w-4xl gap-8">
      <CustomerHeader
        level={2}
        state={load}
        name={long ? shop.long.name : shop.talks.maryam.name}
        tags={[{ label: text.tags.vip }, { label: text.tags.upset, tone: 'warning' }]}
        facts={[
          { label: text.phone, value: <Ltr>{formatPhone(PHONE, t.locale)}</Ltr> },
          { label: text.city, value: shop.talks.maryam.city },
          { label: text.channel, value: shop.talks.maryam.channel },
        ]}
        next={
          state === 'empty'
            ? undefined
            : { text: shop.talks.maryam.next, when: text.until, late: long }
        }
        actions={
          <>
            <Button variant="primary" onClick={say(text.answer)}>
              <MessageSquare aria-hidden />
              {text.answer}
            </Button>
            <Button onClick={say(text.order)}>{text.order}</Button>
          </>
        }
        menu={[
          { label: text.merge, icon: <Merge aria-hidden />, onSelect: say(text.merge) },
          {
            label: text.remove,
            icon: <Trash2 aria-hidden />,
            danger: true,
            onSelect: say(text.remove),
          },
        ]}
      />
      <p role="status" className="text-sm text-secondary empty:hidden">
        {chosen && fill(text.done, t, { name: chosen })}
      </p>
      <Timeline
        entries={state === 'empty' ? [] : entries}
        zone={ZONE}
        now={NOW}
        state={load}
        emptyAction={<Button onClick={say(text.order)}>{text.order}</Button>}
        onMore={more ? undefined : async () => setMore(true)}
      />
    </div>
  );
}
