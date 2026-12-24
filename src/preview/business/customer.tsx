'use client';

import { CalendarPlus, ChevronLeft, MessageSquare, NotebookPen, PackagePlus } from 'lucide-react';
import NextLink from 'next/link';
import { useState } from 'react';
import { WaitingDot } from '@/components/agents/waiting';
import { CustomerHeader } from '@/components/customer/customer-header';
import { Timeline } from '@/components/customer/timeline';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Ltr, MixedText } from '@/components/ui/values';
import { formatPhone } from '@/lib/phone';
import { business } from '@/messages/preview';
import { NOW, ZONE } from '../data';
import { fill } from '../parts/text';
import { fa, stages } from './data';
import { AddMeeting, AddNote } from './forms';
import { Missing, Page } from './gate';
import { useBusiness } from './store';

const text = business.person;
const NEWEST = 3;

export function Customer({ id }: { id: string }) {
  const shop = useBusiness();
  const { words, to, trade, talks, turnOf, state } = shop;
  const [noting, setNoting] = useState(false);
  const [older, setOlder] = useState(false);
  const person = shop.personOf(id);
  if (!person) {
    if (state === 'normal' || state === 'busy' || state === 'empty') {
      return <Missing back={to('customers')} label={words.many} />;
    }
    return <Page title={words.one}>{null}</Page>;
  }
  const talk = talks.find((one) => one.id === id);
  const waits = talk && turnOf(talk) === 'you';
  const slip = shop.waitingSlips.find((one) => one.person === id);
  const deal = shop.deals.find((one) => one.person === id);
  const { next } = person;
  const entries = shop.timelineOf(person);
  // The newest things answer most questions. A button for one more entry would not be worth it.
  const short = !older && entries.length > NEWEST + 1;

  // One filled button, for what this moment asks for: an answer, or the next sale.
  const second = waits ? 'secondary' : 'primary';
  const make =
    trade === 'shop' ? (
      <ButtonLink variant={second} href={to('orders', 'new', { person: id })}>
        <PackagePlus aria-hidden />
        {words.make}
      </ButtonLink>
    ) : (
      <AddMeeting
        person={person}
        trigger={
          <Button variant={second}>
            <CalendarPlus aria-hidden />
            {words.make}
          </Button>
        }
      />
    );
  return (
    <Page title={words.one} ownTitle>
      <CustomerHeader
        name={person.name}
        tags={[
          ...(person.tag ? [{ label: person.tag }] : []),
          ...(person.unhappy ? [{ label: business.talks.mood, tone: 'warning' as const }] : []),
        ]}
        facts={[
          ...(person.phone
            ? [{ label: text.phone, value: <Ltr>{formatPhone(person.phone, 'fa')}</Ltr> }]
            : []),
          { label: text.city, value: person.city },
          { label: text.channel, value: person.channel },
        ]}
        next={next}
        actions={
          <>
            {waits && (
              <ButtonLink variant="primary" href={to('messages', id)}>
                <MessageSquare aria-hidden />
                {text.answer}
              </ButtonLink>
            )}
            {make}
          </>
        }
        menu={[
          ...(talk && !waits
            ? [
                {
                  label: text.write,
                  icon: <MessageSquare aria-hidden />,
                  href: to('messages', id),
                },
              ]
            : []),
          { label: text.note, icon: <NotebookPen aria-hidden />, onSelect: () => setNoting(true) },
        ]}
      />
      <AddNote person={person} open={noting} onOpenChange={setNoting} />
      <div className="grid gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="grid content-start gap-8">
          {slip && (
            <NextLink
              href={to('approvals', slip.id)}
              className="flex min-h-14 items-center gap-3 rounded-md border border-field-border px-4 py-2 hover:bg-surface-2"
            >
              <WaitingDot />
              <span className="min-w-0 grow">
                <span className="block text-sm text-secondary">
                  {fill(text.waiting, fa, { one: words.one })}
                </span>
                <span className="block font-medium">{slip.topic}</span>
              </span>
              <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
            </NextLink>
          )}
          <section>
            <h2 className="sr-only">{fa('ui.timeline.label')}</h2>
            <Timeline
              entries={short ? entries.slice(0, NEWEST) : entries}
              zone={ZONE}
              now={NOW}
              onMore={short ? async () => setOlder(true) : undefined}
            />
          </section>
        </div>
        {(person.details.length > 0 || deal) && (
          <section className="grid content-start gap-4 max-lg:order-first">
            <h2 className="text-md max-lg:sr-only">{fill(text.details, fa, { one: words.one })}</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm lg:grid-cols-1">
              {person.details.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-secondary">{label}</dt>
                  <dd className="font-medium">
                    <MixedText>{value}</MixedText>
                  </dd>
                </div>
              ))}
              {deal && (
                <div className="min-w-0">
                  <dt className="text-secondary">{text.deal}</dt>
                  <dd>
                    <TextLink href={to('pipeline')} className="inline-flex min-h-6 items-center">
                      {stages.find((one) => one.id === deal.stage)!.name}
                    </TextLink>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}
      </div>
    </Page>
  );
}
