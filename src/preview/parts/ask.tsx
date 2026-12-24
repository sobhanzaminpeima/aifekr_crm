'use client';

import { ArrowLeft, Search } from 'lucide-react';
import NextLink from 'next/link';
import { useId, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { cleanLine } from '@/lib/text/normalize';
import { shop, words } from '@/messages/preview';
import { useShop } from '../use-shop';
import { SCREENS } from '../view';
import { useView } from '../view-context';

/** «چه کاری انجام بدهم؟»: finds the conversation, decision or page that the words are about. */
export function Ask({ className, above }: { className?: string; above?: boolean }) {
  const id = useId();
  const { to } = useView();
  const { talks, waitingSlips } = useShop();
  const [text, setText] = useState('');

  const wanted = cleanLine(text)
    .split(/[\s\u200c]+/)
    .filter((word) => word.length > 2);
  const all = [
    ...talks.map((talk) => ({
      href: to('messages', { talk: talk.id }),
      label: words.ask.talk.replace('{name}', talk.name),
    })),
    ...waitingSlips.map((slip) => ({
      href: to('approval', { slip: slip.id }),
      label: words.ask.slip.replace('{topic}', shop.slips[slip.kind].topic),
    })),
    ...SCREENS.map((screen) => ({
      href: to(screen),
      label: words.ask.screen.replace('{name}', words.screens[screen]),
    })),
  ];
  const found = all
    .map((one) => ({ ...one, hits: wanted.filter((word) => one.label.includes(word)).length }))
    .filter(({ hits }) => hits > 0)
    .sort((one, other) => other.hits - one.hits)
    .slice(0, 4);

  return (
    <form
      role="search"
      className={cx('relative', className)}
      onSubmit={(event) => {
        event.preventDefault();
        document.getElementById(`${id}-first`)?.focus();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {words.ask.label}
      </label>
      <Search
        aria-hidden
        className="pointer-events-none absolute start-3 top-3 size-5 text-secondary"
      />
      <input
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={words.ask.label}
        autoComplete="off"
        className="h-control w-full rounded-md border border-field-border bg-surface-1 ps-11 pe-3 text-md placeholder:text-secondary"
      />
      {wanted.length > 0 && (
        <div
          className={cx(
            'absolute inset-x-0 z-20 rounded-md border border-border bg-surface-1 p-1 shadow-float',
            above ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          <p role="status" className={found.length ? 'sr-only' : 'p-3 text-sm'}>
            {found.length ? words.ask.results : words.ask.none}
          </p>
          <ul>
            {found.map(({ href, label }, index) => (
              <li key={href}>
                <NextLink
                  href={href}
                  id={index === 0 ? `${id}-first` : undefined}
                  className="flex min-h-control items-center gap-2 rounded-sm px-3 text-sm hover:bg-surface-2"
                >
                  <span className="grow">{label}</span>
                  <ArrowLeft aria-hidden className="size-4 text-muted ltr:-scale-x-100" />
                </NextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
