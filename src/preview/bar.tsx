'use client';

import { LayoutGrid, Monitor, Smartphone } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { cx } from '@/components/ui/cx';
import { compare, words } from '@/messages/preview';
import { ThemeButton } from './theme';
import { DIRECTIONS, hrefOf, statesOf, type State } from './view';
import { useView } from './view-context';

const text = words.bar;
const place = 'flex min-h-control min-w-control items-center justify-center rounded-sm px-2';

/** The tools of the preview. They look different from the prototype, because they are not part of it. */
export function PreviewBar() {
  const router = useRouter();
  const view = useView();
  const phone = view.size === 'phone';
  return (
    <nav
      aria-label={text.label}
      className="flex shrink-0 items-center gap-1 border-b border-field-border bg-surface-3 px-1 text-sm sm:gap-3 sm:px-3"
    >
      <NextLink href="/preview" aria-label={text.back} title={text.back} className={place}>
        <LayoutGrid aria-hidden className="size-5" />
        <span className="ms-2 hidden lg:inline">{text.back}</span>
      </NextLink>
      <ul className="flex">
        {DIRECTIONS.map((direction) => {
          const { letter, name } = compare.directions[direction];
          const current = direction === view.direction;
          return (
            <li key={direction}>
              <NextLink
                href={hrefOf({ ...view, direction })}
                aria-current={current ? 'page' : undefined}
                aria-label={text.open.replace('{letter}', letter).replace('{name}', name)}
                className={cx(place, current && 'font-bold underline underline-offset-8')}
              >
                {letter}
                <span className="hidden lg:inline">: {name}</span>
              </NextLink>
            </li>
          );
        })}
      </ul>
      <select
        aria-label={text.state}
        value={view.state}
        onChange={(event) =>
          router.replace(hrefOf({ ...view, state: event.target.value as State }))
        }
        className="h-9 min-w-0 grow rounded-sm border border-field-border bg-surface-1 px-2 text-sm sm:grow-0"
      >
        {statesOf(view.screen).map((state) => (
          <option key={state} value={state}>
            {words.states[state]}
          </option>
        ))}
      </select>
      <span className="hidden grow sm:block" />
      <NextLink
        href={hrefOf({ ...view, size: phone ? 'window' : 'phone' })}
        aria-label={`${text.size}: ${phone ? text.desktop : text.phone}`}
        title={phone ? text.desktop : text.phone}
        className={cx(place, 'hidden lg:flex')}
      >
        {phone ? (
          <Monitor aria-hidden className="size-5" />
        ) : (
          <Smartphone aria-hidden className="size-5" />
        )}
      </NextLink>
      <ThemeButton className={place} />
    </nav>
  );
}
