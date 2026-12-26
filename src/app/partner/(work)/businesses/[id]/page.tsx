import { randomUUID } from 'node:crypto';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { currencyOf } from '@/app/app/settings/plan/parts';
import { Facts, PageHead, planName } from '@/app/admin/(work)/businesses/parts/shared';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { formatMoney, money } from '@/lib/money';
import { mayPartner } from '@/lib/resellers/roles';
import { readClient, termsOf } from '@/lib/resellers/sales';
import { placeOf } from '@/lib/billing/rules';
import { dayIn, formatDay } from '@/lib/time';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { read } from '../../../run';
import { buy, refund, renewal, sell, trial } from '../../actions';
import { Ask, Missing, PlanState, Proved, whenOf } from '../../parts';

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await read(async (s) => ({
    ...(await readClient(s, id)),
    region: s.house.region,
    trialDays: (await termsOf(s)).agreed?.trialDays ?? 0,
    maySell: mayPartner(s.me.role, 'business.sell') && s.house.status === 'active',
    mayRefund: mayPartner(s.me.role, 'business.refund'),
    mayWrite: mayPartner(s.me.role, 'message.use'),
  }));
  if (!found) return <Missing />;
  const { row, list, now, region, maySell, mayRefund, mayWrite, trialDays } = found;
  const { provedNow } = await requireSignedIn();
  const t = await getT();
  const when = whenOf(region, t);
  const { zone, calendar } = placeOf(region);
  const dayOf = (at: Date) => formatDay(dayIn(at, zone), t.locale, undefined, calendar);
  const { name, subscription, endsAt } = row;
  const runs = (subscription === 'active' || subscription === 'past_due') && !!endsAt;
  const isOpen = row.status === 'active';
  const price = (amount: bigint, currency: string) =>
    formatMoney(money(amount, currencyOf(currency)), t);
  const plans = [...new Set(list.offers.map(({ planId }) => planId))].map((planId) =>
    list.offers.filter((one) => one.planId === planId),
  );
  const health = row.health as { colour?: string; reasons?: string[] } | null;
  const canTry = maySell && trialDays > 0 && !row.trialUsedAt && !runs && subscription !== 'trial';
  const here = `/partner/businesses/${id}` as const;
  return (
    <div className="grid min-w-0 gap-10">
      <div className="grid gap-4">
        <BackLink href="/partner">{t('partner.client.back')}</BackLink>
        <PageHead
          title={name}
          actions={
            mayWrite && (
              <ButtonLink href={`/partner/messages/new?to=${id}`}>
                {t('partner.client.write')}
              </ButtonLink>
            )
          }
        />
        <div className="max-w-xl">
          <Facts
            rows={[
              [t('partner.home.state'), <PlanState key="s" row={row} t={t} />],
              [
                t('partner.home.plan'),
                row.planFa && row.planEn
                  ? planName(t, { nameFa: row.planFa, nameEn: row.planEn })
                  : t('partner.home.noPlan'),
              ],
              [t('partner.home.ends'), endsAt ? when(endsAt) : '—'],
              [t('partner.home.members'), formatNumber(row.members, t.locale)],
              [
                t('partner.home.seen'),
                row.lastSeenAt ? when(row.lastSeenAt) : t('partner.home.never'),
              ],
              [t('partner.client.since'), when(row.createdAt)],
            ]}
          />
        </div>
        {runs && (
          <div className="grid justify-items-start gap-3">
            <p>
              {t(
                row.cancelledAt
                  ? 'partner.client.stops'
                  : row.nextPriceId
                    ? 'partner.client.renewsTo'
                    : 'partner.client.renews',
              )}{' '}
              {row.discount !== null &&
                t('partner.client.discount', { percent: localDigits(row.discount, t.locale) })}
            </p>
            {row.graceUntil && row.graceUntil > now && subscription === 'past_due' && (
              <p className="text-warning">
                {t('partner.client.grace', { day: dayOf(row.graceUntil) })}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {maySell && (
                <AskFirst
                  variant="secondary"
                  label={t(row.cancelledAt ? 'partner.client.goOn' : 'partner.client.stop')}
                  title={
                    row.cancelledAt
                      ? t('partner.client.goOn')
                      : t('partner.client.stopTitle', { name })
                  }
                  text={t(row.cancelledAt ? 'partner.client.renews' : 'partner.client.stopAsk')}
                  done={t(row.cancelledAt ? 'partner.client.wentOn' : 'partner.client.stopped')}
                  action={renewal.bind(null, id, !row.cancelledAt)}
                />
              )}
              {mayRefund && (
                <Proved
                  provedNow={provedNow}
                  here={here}
                  variant="quiet"
                  label={t('partner.client.refund')}
                  title={t('partner.client.refundTitle', { name })}
                  text={t('partner.client.refundAsk')}
                  submit={t('partner.client.refund')}
                  done={t('partner.client.refunded')}
                  isDanger
                  action={refund.bind(null, id)}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {!!health?.reasons?.length && (
        <Section title={t('partner.client.reasons')}>
          <ul className="list-disc ps-5">
            {health.reasons.map((why) => (
              <li key={why}>{t(`partner.client.why.${why as 'no_channel'}`)}</li>
            ))}
          </ul>
        </Section>
      )}

      {maySell && isOpen && (
        <Section title={t('partner.client.sell')} text={t('partner.client.sellText')}>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {plans.map((offers) => {
              const plan = planName(t, offers[0]!);
              return (
                <li key={offers[0]!.planId} className="grid">
                  <Card className="grid content-start gap-4">
                    <h3 className="text-md font-bold">{plan}</h3>
                    {offers.map((offer) => {
                      const cost = price(offer.cost, offer.currency);
                      const period = t(`partner.client.${offer.period}`);
                      return (
                        <div key={offer.id} className="grid justify-items-start gap-1">
                          <p className="font-medium">
                            {t('partner.client.yours', { price: cost, period })}
                          </p>
                          <p className="text-sm text-secondary">
                            {t('partner.client.full', {
                              price: price(offer.amount, offer.currency),
                            })}
                          </p>
                          <Ask
                            variant="secondary"
                            label={t('partner.client.choose', { plan, period })}
                            title={t('partner.client.sellTitle', { plan, name })}
                            text={t('partner.client.sellAsk', { price: cost })}
                            done={t('partner.client.sold')}
                            submit={t('partner.client.choose', { plan, period })}
                            action={sell.bind(null, id, offer.id, randomUUID())}
                          />
                        </div>
                      );
                    })}
                    {canTry && (
                      <Ask
                        label={t('partner.client.trial')}
                        fullLabel={t('partner.client.trialOf', { plan })}
                        title={t('partner.client.trialOf', { plan })}
                        text={t('partner.client.trialAsk')}
                        done={t('partner.client.trialDone')}
                        submit={t('partner.client.trial')}
                        action={trial.bind(null, id, offers[0]!.planId)}
                      />
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {maySell && isOpen && list.items.length > 0 && (
        <Section title={t('partner.client.credits')}>
          <ul className="max-w-2xl divide-y divide-border border-y border-border">
            {list.items.map((item) => {
              const title = planName(t, item);
              const cost = price(item.cost, item.currency);
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <span className="grid">
                    <span className="font-medium">{title}</span>
                    <span className="text-sm text-secondary">
                      {t('partner.client.itemUnits', { count: item.units })} · {cost}
                    </span>
                  </span>
                  <Ask
                    variant="secondary"
                    label={t('partner.client.buy')}
                    fullLabel={`${t('partner.client.buy')}: ${title}`}
                    title={t('partner.client.buyTitle', { item: title, name })}
                    text={t('partner.client.buyAsk', { price: cost })}
                    done={t('partner.client.bought')}
                    submit={t('partner.client.buy')}
                    action={buy.bind(null, id, item.id, randomUUID())}
                  />
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <p className="max-w-prose text-sm text-secondary">{t('partner.client.support')}</p>
    </div>
  );
}
