'use client';

import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Chart } from '@/components/report/chart';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { formatNumber } from '@/lib/text/digits';
import { addDays, formatDay, weekdayName } from '@/lib/time';
import { admin, areas } from '@/messages/preview';
import { fa, TODAY } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { hrefOf } from '../names';
import { usePlace } from '../use-place';
import { alertsOf, MONTHS, WEEK, type AlertId } from './data';
import { useAdmin } from './store';

const text = admin.home;

/** First what needs somebody, one thing at a time; then health; the numbers come last. */
export function AdminHome() {
  const { state, load } = usePlace();
  const { handled } = useAdmin();
  const alerts = alertsOf(state === 'busy').filter(({ id }) => !handled.includes(id));
  const count = alerts.length;
  return (
    <PageBody
      state={load}
      title={
        load !== 'ready' || state === 'empty'
          ? admin.menu.home
          : count > 0
            ? fill(text.title, fa, { count })
            : text.calm
      }
      text={formatDay(TODAY, 'fa', 'long')}
      forbidden={areas.forbiddenAdmin}
      loading={
        <>
          <Skeleton className="h-44 w-full max-w-3xl" />
          <Skeleton className="h-14 w-full max-w-3xl" />
          <Skeleton className="h-56 w-full max-w-3xl" />
        </>
      }
      empty={
        state === 'empty' && {
          title: text.firstTitle,
          text: text.firstText,
          action: (
            <ButtonLink variant="primary" href={hrefOf('models', 'empty')}>
              {text.toModels}
            </ButtonLink>
          ),
        }
      }
    >
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Attention alerts={alerts} />
        <Health />
        <div className="grid gap-x-12 gap-y-12 lg:col-span-2 xl:grid-cols-2">
          <Usage />
          <Income />
        </div>
      </div>
    </PageBody>
  );
}

function Attention({ alerts }: { alerts: ReturnType<typeof alertsOf> }) {
  const toast = useToast();
  const { handle, reopen } = useAdmin();
  const [wanted, setWanted] = useState<AlertId>();
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const open = alerts.find(({ id }) => id === wanted) ?? alerts[0];
  // The pressed row or button is gone, so the focus goes to what took its place.
  useEffect(() => {
    if (moved.current) title.current?.focus();
    moved.current = false;
  });
  if (!open) return <p className="max-w-prose text-secondary">{text.calmText}</p>;

  const alert = text.alerts[open.id];
  function solve(id: AlertId) {
    moved.current = true;
    handle(id);
    toast({
      text: text.alerts[id].done,
      action: { label: fa('ui.undo'), onSelect: () => reopen(id) },
    });
  }
  const others = alerts.filter(({ id }) => id !== open.id);
  return (
    <section className="grid min-w-0 content-start gap-10">
      <article className="grid gap-5">
        <div className="grid gap-2">
          <p>
            <Badge tone={open.urgent ? 'danger' : 'warning'}>
              {open.urgent ? text.urgent : text.today}
            </Badge>
          </p>
          <h2 ref={title} tabIndex={-1} className="text-lg outline-none lg:text-xl">
            {alert.title}
          </h2>
          <p className="max-w-prose text-md">{alert.text}</p>
        </div>
        <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-[2fr_1fr]">
          <div>
            <dt className="text-secondary">{text.affected}</dt>
            <dd>{alert.who}</dd>
          </div>
          <div>
            <dt className="text-secondary">{text.since}</dt>
            <dd>{alert.since}</dd>
          </div>
        </dl>
        <p className="max-w-prose">
          <strong className="font-medium">{text.advice}:</strong> {alert.advice}
        </p>
        <div className="grid justify-items-start gap-2">
          {open.id === 'budget' ? (
            <ButtonLink variant="primary" href={`${hrefOf('models')}?tab=limits`}>
              {alert.act}
            </ButtonLink>
          ) : (
            <>
              <Button variant="primary" onClick={() => solve(open.id)}>
                {alert.act}
              </Button>
              <p className="text-sm text-secondary">{admin.sensitive}</p>
            </>
          )}
        </div>
      </article>
      {others.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-medium text-secondary">{text.others}</h3>
          <ul className="divide-y divide-border">
            {others.map(({ id, urgent }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    moved.current = true;
                    setWanted(id);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 py-2.5 text-start hover:text-accent"
                >
                  <span className="min-w-0 grow">{text.alerts[id].title}</span>
                  {urgent && <Badge tone="danger">{text.urgent}</Badge>}
                  <ChevronLeft
                    aria-hidden
                    className="size-4 shrink-0 text-muted ltr:-scale-x-100"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

function Health() {
  const { handled } = useAdmin();
  const { items } = text.health;
  const [good, slow, unverified] = [
    { tone: 'success', word: text.health.good },
    { tone: 'warning', word: text.health.slow },
    { tone: 'warning', word: text.health.unverified },
  ] as const satisfies readonly { tone: BadgeTone; word: string }[];
  const smsDone = handled.includes('sms');
  const rows = [
    { ...items.sms, ...(smsDone ? { ...good, text: items.smsSpare } : slow) },
    {
      ...items.copy,
      ...unverified,
      ...(handled.includes('backup') ? { text: items.copyAgain } : {}),
    },
    { ...items.web, ...good },
    { ...items.work, ...good },
    { ...items.ai, ...good },
  ];
  return (
    <section className="grid content-start gap-2">
      <h2 className="text-md">{text.health.title}</h2>
      <ul className="divide-y divide-border text-sm">
        {rows.map(({ name, text: detail, tone, word }) => (
          <li key={name} className="flex items-start justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <strong className="block font-medium">{name}</strong>
              <span className="text-secondary">{detail}</span>
            </span>
            <span className="shrink-0">
              <Badge tone={tone}>{word}</Badge>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Usage() {
  const { usage } = text;
  return (
    <section className="grid content-start gap-3">
      <h2 className="sr-only">{usage.measure}</h2>
      <Chart
        conclusion={usage.conclusion}
        measure={usage.measure}
        how={usage.how}
        points={WEEK.map((count, index) => ({
          label: weekdayName(addDays(TODAY, index + 1 - WEEK.length), 'fa'),
          value: BigInt(count),
          shown: fill(usage.unit, fa, { count }),
          short: fill(usage.thousand, fa, {
            count: formatNumber(Math.round(count / 100) / 10, 'fa'),
          }),
        }))}
      />
      <p className="text-sm text-secondary">{usage.text}</p>
    </section>
  );
}

function Income() {
  const { money } = text;
  return (
    <section className="grid content-start gap-3">
      <h2 className="sr-only">{money.measure}</h2>
      <Chart
        conclusion={money.conclusion}
        measure={money.measure}
        how={money.how}
        points={MONTHS.map((millions, index) => ({
          label: money.months[index]!,
          value: BigInt(millions),
          shown: fa('ui.money.toman', { amount: formatNumber(millions * 1_000_000, 'fa') }),
          short: fill(money.million, fa, { count: millions }),
        }))}
      />
      <dl className="grid gap-2 text-sm">
        {Object.values(money.facts).map(({ label, value }) => (
          <div key={label} className="flex flex-wrap gap-x-2">
            <dt className="text-secondary">{label}:</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
