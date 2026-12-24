'use client';

import { useState } from 'react';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Segments } from '@/components/shell/segments';
import { areas, business, compare, words } from '@/messages/preview';
import { hrefOf as areaHref, PLACE_NAMES } from './areas/names';
import { BrandTry } from './brand';
import { hrefOf as businessHref } from './business/names';
import { Mock } from './prototype';
import { ThemeButton } from './theme';
import { DIRECTIONS, hrefOf, SCREENS, type Direction, type Screen, type View } from './view';
import { ViewProvider } from './view-context';

/** Opens the same conversation and the same slip in every direction, so the comparison is fair. */
const SAMPLE = { talk: 'maryam', slip: 'coupon' };
type Size = 'phone' | 'desktop';

export function Compare() {
  const [screen, setScreen] = useState<Screen>('home');
  const [size, setSize] = useState<Size>('phone');
  return (
    <main className="mx-auto grid max-w-7xl gap-8 px-4 pt-6 pb-16 lg:px-8 lg:pt-10">
      <header className="grid gap-4">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-xl lg:text-2xl">{compare.title}</h1>
          <ThemeButton className="grid size-control shrink-0 place-items-center rounded-md border border-field-border" />
        </div>
        <section className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-md bg-surface-2 p-4">
          <div className="grid gap-1">
            <h2 className="text-lg">{business.title}</h2>
            <p className="max-w-2xl text-secondary">{business.intro}</p>
          </div>
          <ButtonLink href={businessHref({ screen: 'home' })}>{business.open}</ButtonLink>
        </section>
        <section className="grid gap-3 rounded-md bg-surface-2 p-4">
          <div className="grid gap-1">
            <h2 className="text-lg">{areas.title}</h2>
            <p className="max-w-2xl text-secondary">{areas.intro}</p>
          </div>
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {PLACE_NAMES.map((place) => (
              <li key={place} className="flex min-h-control items-center">
                <TextLink href={areaHref(place)}>{areas.places[place]}</TextLink>
              </li>
            ))}
          </ul>
        </section>
        <p className="max-w-2xl text-secondary">{compare.text}</p>
        <div className="flex flex-wrap gap-3">
          <Segments
            label={compare.screen}
            value={screen}
            options={SCREENS.map((value) => ({ value, label: words.screens[value] }))}
            onChange={setScreen}
          />
          <Segments
            label={compare.size}
            value={size}
            options={[
              { value: 'phone', label: words.bar.phone },
              { value: 'desktop', label: words.bar.desktop },
            ]}
            onChange={setSize}
          />
        </div>
      </header>
      <div className="grid gap-10 lg:grid-cols-3 lg:gap-8">
        {DIRECTIONS.map((direction) => (
          <Choice key={direction} {...{ direction, screen, size }} />
        ))}
      </div>
      <BrandTry />
    </main>
  );
}

function Choice({ direction, screen, size }: { direction: Direction; screen: Screen; size: Size }) {
  const { letter, name, text, best, weak } = compare.directions[direction];
  const view: View = { direction, screen, state: 'normal', size: 'window', ...SAMPLE };
  return (
    <section className="grid content-start gap-4 border-t border-border pt-6 lg:border-t-0 lg:pt-0">
      <h2 className="text-lg">
        {letter}: {name}
      </h2>
      <Picture view={view} size={size} />
      <p className="lg:min-h-12">{text}</p>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="inline font-medium">{compare.best}: </dt>
          <dd className="inline text-secondary">{best}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{compare.weak}: </dt>
          <dd className="inline text-secondary">{weak}</dd>
        </div>
      </dl>
      <ButtonLink variant="primary" href={hrefOf(view)} className="w-fit">
        {compare.open.replace('{name}', name)}
      </ButtonLink>
    </section>
  );
}

/** The real prototype, smaller. Nothing inside it can be reached; the button below opens it. */
function Picture({ view, size }: { view: View; size: Size }) {
  const phone = size === 'phone';
  return (
    <div
      aria-hidden
      inert
      className={cx(
        'relative overflow-hidden rounded-lg border border-field-border',
        phone ? 'h-130 w-63' : 'h-52 w-82 lg:h-56 lg:w-90',
      )}
    >
      <div
        className={cx(
          'absolute start-0 top-0 origin-top-left rtl:origin-top-right',
          phone ? 'h-185 w-90 scale-70' : 'h-225 w-360 scale-23 lg:scale-25',
        )}
      >
        <ViewProvider view={view}>
          <Mock picture />
        </ViewProvider>
      </div>
    </div>
  );
}
