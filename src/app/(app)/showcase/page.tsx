import { Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingState } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, NoPermissionState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { getMessages, getT } from '@/lib/i18n/server';
import { MAX_AMOUNT, money } from '@/lib/money';
import { formatPhone, maskPhone } from '@/lib/phone';
import { solarHolidays } from '@/lib/holidays/solar';
import { dayIn, partsOf } from '@/lib/time';
import { requireShowcase } from './rule';
import { SampleDates } from './sample-dates';
import { SampleForm } from './sample-form';
import { SampleOverlays } from './sample-overlays';

export async function generateMetadata(): Promise<Metadata> {
  requireShowcase();
  const t = await getT();
  return { title: t('showcase.title'), robots: { index: false } };
}

const zone = 'Asia/Tehran';
const moment = new Date('2026-12-23T11:05:00Z');
const tones: BadgeTone[] = ['neutral', 'success', 'warning', 'danger', 'info', 'waiting'];

export default async function ShowcasePage() {
  requireShowcase();
  const t = await getT();
  const { showcase: texts } = await getMessages();

  const today = dayIn(new Date(), zone);
  const { year } = partsOf(today, 'jalali');
  // Real pages read them from the database with listHolidays().
  const holidays = [year - 1, year, year + 1].flatMap(solarHolidays).map((holiday) => ({
    day: holiday.day,
    name: t.locale === 'fa' ? holiday.nameFa : holiday.nameEn,
  }));

  const orders = [
    { id: 'first', phone: '+989121234567', amount: 12_500_000n, tone: 'success' },
    { id: 'second', phone: '+982188776655', amount: 9_876_543_210n, tone: 'waiting' },
    { id: 'third', phone: '+4930901820', amount: 0n, tone: 'danger' },
  ] as const;

  const values: [label: string, value: ReactNode][] = [
    [texts.values.number, <NumberText key="v" value={1_234_567} t={t} />],
    [texts.values.halfToman, <MoneyText key="v" value={money(125n, 'IRR')} t={t} />],
    [texts.values.negative, <MoneyText key="v" value={money(-2_500_000n, 'IRR')} t={t} />],
    [texts.values.large, <MoneyText key="v" value={money(MAX_AMOUNT, 'IRR')} t={t} />],
    [texts.values.dollar, <MoneyText key="v" value={money(123_450n, 'USD')} t={t} />],
    [texts.values.day, <DateText key="v" value={moment} zone={zone} t={t} style="long" />],
    [
      texts.values.time,
      <DateText key="v" value={moment} zone={zone} t={t} style="short" withTime />,
    ],
    [
      texts.values.gregorian,
      <DateText key="v" value={moment} zone={zone} t={t} calendar="gregorian" />,
    ],
    [texts.values.masked, <Ltr key="v">{maskPhone('+989121234567', t.locale)}</Ltr>],
  ];

  return (
    <div className="grid gap-12">
      <header>
        <h1 className="text-xl">{texts.title}</h1>
        <p className="text-secondary">{texts.text}</p>
      </header>

      <Section title={texts.buttons.title}>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">{texts.buttons.primary}</Button>
          <Button>{texts.buttons.secondary}</Button>
          <Button variant="quiet">{texts.buttons.quiet}</Button>
          <Button variant="danger">{texts.buttons.danger}</Button>
          <Button disabled>{texts.buttons.disabled}</Button>
          <Button variant="primary" busy>
            {texts.buttons.busy}
          </Button>
          <IconButton label={texts.buttons.icon} icon={<Pencil aria-hidden />} />
          <ButtonLink href="/">{texts.buttons.link}</ButtonLink>
          <p>
            <TextLink href="/">{texts.buttons.link}</TextLink>
          </p>
        </div>
      </Section>

      <Section title={texts.badges.title}>
        <div className="flex flex-wrap gap-2">
          {tones.map((tone) => (
            <Badge key={tone} tone={tone}>
              {texts.badges[tone]}
            </Badge>
          ))}
        </div>
      </Section>

      <Section title={texts.fields.title} text={texts.fields.text}>
        <Card>
          <SampleForm texts={texts.fields} />
        </Card>
      </Section>

      <Section title={texts.dates.title} text={texts.dates.text}>
        <Card>
          <SampleDates texts={texts.dates} {...{ today, zone, holidays }} />
        </Card>
      </Section>

      <Section title={texts.overlays.title}>
        <SampleOverlays texts={texts.overlays} fields={texts.fields} />
      </Section>

      <Section title={texts.tabs.title}>
        <Tabs
          label={texts.tabs.title}
          tabs={[
            { value: 'orders', label: texts.tabs.orders, content: texts.tabs.ordersText },
            { value: 'messages', label: texts.tabs.messages, content: texts.tabs.messagesText },
            { value: 'files', label: texts.tabs.files, content: texts.tabs.filesText },
          ]}
        />
      </Section>

      <Section title={texts.table.title} text={texts.table.text}>
        <Table
          caption={texts.table.caption}
          rows={orders}
          rowKey={(order) => order.id}
          columns={[
            {
              key: 'customer',
              header: texts.table.customer,
              cell: (order) => texts.table.names[order.id],
            },
            {
              key: 'phone',
              header: texts.table.phone,
              cell: (order) => <Ltr>{formatPhone(order.phone, t.locale)}</Ltr>,
            },
            {
              key: 'date',
              header: texts.table.date,
              cell: () => <DateText value={moment} zone={zone} t={t} />,
            },
            {
              key: 'state',
              header: texts.table.state,
              cell: (order) => <Badge tone={order.tone}>{texts.badges[order.tone]}</Badge>,
            },
            {
              key: 'amount',
              header: texts.table.amount,
              numeric: true,
              cell: (order) => <MoneyText value={money(order.amount, 'IRR')} t={t} />,
            },
          ]}
        />
        <CursorNav t={t} next="/showcase?after=third" />
      </Section>

      <Section title={texts.values.title}>
        <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {values.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2"
            >
              <dt className="text-secondary">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title={texts.states.title}>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <LoadingState t={t} />
          </Card>
          <Card>
            <EmptyState
              title={texts.states.emptyTitle}
              text={texts.states.emptyText}
              action={<ButtonLink href="/showcase">{texts.states.emptyAction}</ButtonLink>}
            />
          </Card>
          <Card>
            <ErrorState
              title={texts.states.errorTitle}
              text={texts.states.errorText}
              action={<ButtonLink href="/showcase">{t('ui.retry')}</ButtonLink>}
            />
          </Card>
          <Card>
            <NoPermissionState t={t} />
          </Card>
        </div>
      </Section>
    </div>
  );
}
