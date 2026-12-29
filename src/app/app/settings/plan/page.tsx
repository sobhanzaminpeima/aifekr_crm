import { AskFirst } from '@/app/app/account/parts/ask-first';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { SelectField } from '@/components/ui/text-field';
import { MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { billingOverview } from '@/lib/billing/plan';
import { placeOfBusiness } from '@/lib/billing/rules';
import { seatsOf, usesOf } from '@/lib/billing/usage';
import { getT } from '@/lib/i18n/server';
import type { MessageKey, Translate } from '@/lib/i18n/translate';
import type { Money } from '@/lib/money/money';
import { planOverview, type PlanOverview } from '@/lib/plans/overview';
import { providerOf } from '@/lib/resellers/provider';
import { formatNumber } from '@/lib/text/digits';
import { dayIn, formatDay } from '@/lib/time';
import { MESSAGES } from '../provider/work';
import { Blocked } from '../blocked';
import { look } from '../work';
import { keep, moneyBack, swap, tryPlan } from './actions';
import { contentsOf, InvoiceTable, Sum } from './parts';
import { invoicePage, PLAN } from './work';

type Plan = PlanOverview['plans'][number];
type Period = 'month' | 'year';

const nameOf = (t: Translate, { nameFa, nameEn }: { nameFa: string; nameEn: string }) =>
  t.locale === 'fa' ? nameFa : nameEn;
const TONES: Record<string, BadgeTone> = { active: 'success', trial: 'info', past_due: 'warning' };
const DONE: Record<string, MessageKey> = {
  changed: 'invoice.saved',
  cancelled: 'billing.leave.done',
  paused: 'billing.leave.paused',
  seat: 'billing.seats.done',
};

function Price({ t, value, period }: { t: Translate; value: Money; period: Period }) {
  return (
    <>
      <MoneyText value={value} t={t} />{' '}
      {t(period === 'month' ? 'business.plan.perMonth' : 'business.plan.perYear')}
    </>
  );
}

function PlanCard({
  t,
  plan,
  mayChange,
  trial,
  business,
}: {
  t: Translate;
  plan: Plan;
  mayChange: boolean;
  trial: number | null;
  business: string;
}) {
  const { month, year, priceIds } = plan;
  const isFree = month?.amount === 0n;
  const name = nameOf(t, plan);
  const canBuy = mayChange && !isFree && !plan.isRetired;
  return (
    <Card className="grid content-start gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-md font-bold">{name}</h3>
        {plan.isCurrent && <Badge>{t('business.plan.yours')}</Badge>}
      </div>
      {!(isFree && name === t('business.plan.free')) && (
        <div>
          <p className="font-medium">
            {!month && !year && t('business.plan.agreed')}
            {isFree && t('business.plan.free')}
            {month && !isFree && <Price t={t} value={month} period="month" />}
          </p>
          {year && !isFree && (
            <p className="text-sm text-secondary">
              <Price t={t} value={year} period="year" />
            </p>
          )}
        </div>
      )}
      <ul className="list-disc ps-5 text-sm text-secondary">
        {contentsOf(t, plan).map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ul>
      {canBuy && (month || year) && (
        <div className="grid gap-2">
          {trial !== null && (
            <AskFirst
              variant="secondary"
              label={t('billing.plans.try', { count: trial })}
              fullLabel={`${name}: ${t('billing.plans.try', { count: trial })}`}
              title={`${name}: ${t('billing.plans.try', { count: trial })}`}
              text={t('billing.choose.nothingLost')}
              done={t('billing.plans.tried')}
              action={tryPlan.bind(null, business, plan.id)}
            />
          )}
          {(['month', 'year'] as const).map((period) => {
            const id = priceIds[period];
            const word = t(period === 'month' ? 'billing.plans.monthly' : 'billing.plans.yearly');
            return id ? (
              <ButtonLink
                key={period}
                href={`${PLAN}/choose/${id}`}
                aria-label={t('billing.plans.choose', { plan: name, period: word })}
              >
                {word}
              </ButtonLink>
            ) : null;
          })}
        </div>
      )}
      {canBuy && !month && !year && <p className="text-sm">{t('billing.plans.askUs')}</p>}
    </Card>
  );
}

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string | string[] }>;
}) {
  const done = String((await searchParams).done ?? '');
  const { why, found } = await look(async (s, { access }) => {
    // Both ask for the right to see it themselves.
    const [plans, billing] = [await planOverview(s), await billingOverview(s)];
    return {
      business: s.businessId,
      plans,
      billing,
      uses: await usesOf(s),
      seats: await seatsOf(s),
      place: await placeOfBusiness(s),
      provider: await providerOf(s),
      mayChange: allows(access, 'subscription.change'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { plans, billing, uses, seats, place, mayChange, business, provider } = found;
  const { sub } = billing;
  const current = plans.plans.find(({ isCurrent }) => isCurrent)!;
  const day = (at: Date) => formatDay(dayIn(at, place.zone), t.locale, undefined, place.calendar);
  const { status } = plans;
  const isFree = current.month?.amount === 0n;
  const last = billing.lastDay ? day(billing.lastDay) : null;
  const wish = sub?.status !== 'ended' ? sub : null;

  const lines: string[] = [];
  if (isFree) lines.push(t('billing.now.free'));
  else if (status === 'trial' && last) lines.push(t('billing.now.trial', { day: last }));
  else if (status === 'past_due' && sub?.endsAt)
    lines.push(
      t(provider ? 'provider.plan.late' : 'billing.now.pastDue', {
        day: day(sub.endsAt),
        grace: day(sub.graceUntil ?? sub.endsAt),
      }),
    );
  else {
    const paid = provider ? 'provider.plan.until' : 'billing.now.paid';
    lines.push(last ? t(paid, { day: last }) : t('billing.now.open'));
  }
  if (sub?.pausedUntil) lines.push(t('billing.now.paused', { day: day(sub.pausedUntil) }));
  const plannedDay = last ?? '';
  const planned = wish?.cancelledAt
    ? t('billing.now.cancelled', { day: plannedDay })
    : wish?.pauseMonths
      ? t('billing.now.pausing', { count: wish.pauseMonths, day: plannedDay })
      : billing.next
        ? t('billing.now.next', { day: plannedDay, plan: nameOf(t, billing.next.plan) })
        : null;
  const waiting = billing.invoices.find((one) => one.status === 'open' && one.dueAt > billing.now);
  const users = uses.find(({ name }) => name === 'users')!;
  const needsSeats = users.limit !== null && users.count > users.limit;
  const seatName = (one: (typeof seats)[number]) => one.user.name ?? t(`roles.${one.role}`);
  const doneText = Object.hasOwn(DONE, done) ? DONE[done] : null;

  return (
    <div className="grid min-w-0 gap-10">
      <header className="grid max-w-prose gap-3">
        <h1 className="text-xl">{t('business.plan.title')}</h1>
        {doneText && (
          <p role="status" className="rounded-md bg-success-soft px-4 py-3 text-sm text-success">
            {t(doneText as 'invoice.saved')}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-md font-medium">
            {t('business.plan.current', { plan: nameOf(t, current) })}
          </p>
          {!isFree && (
            <Badge tone={TONES[status] ?? 'neutral'}>
              {t(`billing.state.${status as 'active'}`)}
            </Badge>
          )}
        </div>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {provider && (
          <div className="grid justify-items-start gap-3 border-y border-border py-4">
            <p>{t('provider.plan.text', { name: provider.name })}</p>
            <ButtonLink href={`${MESSAGES}/new`}>{t('provider.write')}</ButtonLink>
          </div>
        )}
        {plans.agreed && !isFree && !provider && (
          <p className="text-sm">
            {t('business.plan.agreedPrice')}{' '}
            <Price t={t} value={plans.agreed.price} period={plans.agreed.period} />
          </p>
        )}
        {planned && (
          <div className="grid justify-items-start gap-3 border-y border-border py-4">
            <p>{planned}</p>
            {mayChange && (
              <AskFirst
                variant="secondary"
                label={t('billing.now.keep')}
                title={t('billing.now.keep')}
                text={t('billing.now.kept')}
                done={t('billing.now.kept')}
                action={keep.bind(null, business)}
              />
            )}
          </div>
        )}
        {waiting && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warning-soft px-4 py-3">
            <p className="text-warning">
              {t('billing.invoice.states.open')}:{' '}
              <Sum amount={waiting.total} currency={waiting.currency} t={t} />
            </p>
            <ButtonLink href={invoicePage(waiting.id)} variant="primary">
              {t('billing.invoice.see')}
            </ButtonLink>
          </div>
        )}
      </header>

      <Section
        title={t('billing.uses.title')}
        actions={<TextLink href={`${PLAN}/credits`}>{t('billing.credit.link')}</TextLink>}
      >
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {uses
            .filter(({ name, limit }) => name !== 'api_calls' || limit !== 0)
            .map(({ name, count, limit }) => (
              <li key={name} className="grid gap-1.5 text-sm">
                <p className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-medium">{t(`billing.uses.${name}`)}</span>
                  <span>
                    {limit === null
                      ? t('billing.uses.open', { count: formatNumber(count, t.locale) })
                      : t('billing.uses.of', {
                          count: formatNumber(count, t.locale),
                          limit: formatNumber(limit, t.locale),
                        })}
                  </span>
                </p>
                {limit !== null && (
                  <Meter
                    percent={limit === 0 ? (count ? 100 : 0) : (count * 100) / limit}
                    tone={
                      count > limit ? 'danger' : count * 10 >= limit * 8 ? 'warning' : 'neutral'
                    }
                  />
                )}
              </li>
            ))}
        </ul>
        {!needsSeats && users.limit !== null && users.count === users.limit && (
          <p className="text-sm text-secondary">{t('business.plan.full')}</p>
        )}
      </Section>

      {needsSeats && (
        <Section
          title={t('billing.seats.title')}
          text={t('billing.seats.text', { count: users.limit! })}
        >
          <ul className="divide-y divide-border border-y border-border">
            {seats.map((one) => (
              <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="wrap-anywhere">{seatName(one)}</span>
                <Badge tone={one.viewOnly ? 'neutral' : 'success'}>
                  {t(one.viewOnly ? 'billing.seats.looks' : 'billing.seats.works')}
                </Badge>
              </li>
            ))}
          </ul>
          {mayChange && seats.some(({ viewOnly }) => viewOnly) && (
            <Form action={swap.bind(null, business)} className="max-w-md">
              <SelectField
                name="out"
                label={t('billing.seats.out')}
                options={seats
                  .filter((one) => !one.viewOnly && one.role !== 'owner')
                  .map((one) => ({ value: one.id, label: seatName(one) }))}
              />
              <SelectField
                name="in"
                label={t('billing.seats.in')}
                options={seats
                  .filter((one) => one.viewOnly)
                  .map((one) => ({ value: one.id, label: seatName(one) }))}
              />
              <div>
                <SubmitButton>{t('billing.seats.swap')}</SubmitButton>
              </div>
            </Form>
          )}
        </Section>
      )}

      {!provider && (
        <Section title={t('billing.plans.title')} text={t('billing.plans.text')}>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {plans.plans.map((plan) => (
              <li key={plan.id} className="grid">
                <PlanCard
                  t={t}
                  plan={plan}
                  mayChange={mayChange}
                  trial={billing.canTry ? billing.rules.trialDays : null}
                  business={business}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(!provider || billing.invoices.length > 0) && (
        <Section title={t('billing.invoice.list')}>
          {billing.invoices.length === 0 ? (
            <p className="text-sm text-secondary">{t('billing.invoice.none')}</p>
          ) : (
            <InvoiceTable rows={billing.invoices} place={place} t={t} />
          )}
        </Section>
      )}

      {!provider && mayChange && (
        <Section title={t('billing.referral.title')} text={t('billing.referral.short')}>
          <p>
            <TextLink href={`${PLAN}/referral`}>{t('billing.referral.link')}</TextLink>
          </p>
        </Section>
      )}

      {mayChange && billing.refundable && (
        <Section title={t('billing.refund.title')}>
          <p className="max-w-prose text-sm">
            {t('billing.refund.text', { count: billing.rules.refundDays })}
          </p>
          <p>
            {t('billing.refund.amount')}{' '}
            <Sum amount={billing.refundable.amount} currency={billing.refundable.currency} t={t} />
          </p>
          <div>
            <AskFirst
              variant="secondary"
              label={t('billing.refund.do')}
              title={t(
                billing.refundable.isAhead ? 'billing.refund.askAhead' : 'billing.refund.ask',
              )}
              text={t(
                billing.refundable.isAhead ? 'billing.refund.ahead' : 'billing.leave.textNow',
              )}
              done={t('billing.refund.done')}
              action={moneyBack.bind(null, business, billing.refundable.id)}
            />
          </div>
        </Section>
      )}
      {mayChange && billing.isRunning && !wish?.cancelledAt && (
        <p>
          <TextLink
            href={`${PLAN}/cancel`}
            className="inline-flex min-h-control items-center text-sm"
          >
            {t('billing.leave.link')}
          </TextLink>
        </p>
      )}
    </div>
  );
}
