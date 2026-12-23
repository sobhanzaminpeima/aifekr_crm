import { Badge } from '@/components/ui/badge';
import { Card, Section } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import { DateText, MoneyText } from '@/components/ui/values';
import { MODULES, type ModuleName } from '@/lib/business/modules';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import type { Money } from '@/lib/money/money';
import { planOverview, type PlanOverview } from '@/lib/plans/overview';
import { Blocked } from '../blocked';
import { look } from '../work';

type Plan = PlanOverview['plans'][number];
type Period = 'month' | 'year';

const NAMES = Object.keys(MODULES) as ModuleName[];
const nameOf = (t: Translate, { nameFa, nameEn }: Plan) => (t.locale === 'fa' ? nameFa : nameEn);

function Price({ t, value, period }: { t: Translate; value: Money; period: Period }) {
  return (
    <>
      <MoneyText value={value} t={t} />{' '}
      {t(period === 'month' ? 'business.plan.perMonth' : 'business.plan.perYear')}
    </>
  );
}

function PlanCard({ t, plan }: { t: Translate; plan: Plan }) {
  const { month, year, users, modules } = plan;
  const isFree = month?.amount === 0n;
  // The name of the free plan says it already.
  const saysFree = nameOf(t, plan) === t('business.plan.free');
  const parts = NAMES.filter((name) => modules.includes(name)).map((name) =>
    t(`business.modules.${name}`),
  );
  return (
    <Card className="grid content-start gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-md font-bold">{nameOf(t, plan)}</h3>
        {plan.isCurrent && <Badge>{t('business.plan.yours')}</Badge>}
      </div>
      {!(isFree && saysFree) && (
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
      <p className="text-sm">
        {users === null
          ? t('business.plan.noUserLimit')
          : t('business.plan.userCount', { count: users })}
      </p>
      <ul className="list-disc ps-5 text-sm text-secondary">
        {[t('business.plan.core'), ...parts].map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </Card>
  );
}

export default async function PlanPage() {
  const { why, found } = await look(planOverview);
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { plans, users, status, endsAt, agreed, region } = found;
  const { count, limit } = users;
  const current = plans.find(({ isCurrent }) => isCurrent)!;
  const day = endsAt && (
    <DateText value={endsAt} zone={region === 'iran' ? 'Asia/Tehran' : 'UTC'} t={t} />
  );
  return (
    <div className="grid gap-8">
      <header className="grid max-w-lg gap-3">
        <h1 className="text-xl">{t('business.plan.title')}</h1>
        <p className="text-md font-medium">
          {t('business.plan.current', { plan: nameOf(t, current) })}
        </p>
        {status === 'trial' && <p className="text-sm">{t('business.plan.trial')}</p>}
        {status === 'past_due' && (
          <p className="text-sm text-danger">{t('business.plan.pastDue')}</p>
        )}
        {day && (
          <p className="text-sm">
            {t('business.plan.ends')} {day}
          </p>
        )}
        {agreed && (
          <p className="text-sm">
            {t('business.plan.agreedPrice')}{' '}
            <Price t={t} value={agreed.price} period={agreed.period} />
          </p>
        )}
        <div className="grid gap-1.5 text-sm">
          <p>
            {limit === null
              ? t('business.plan.usedNoLimit', { count })
              : t('business.plan.used', { count, limit })}
          </p>
          {limit !== null && (
            <Meter
              percent={limit === 0 ? 100 : (count * 100) / limit}
              tone={count > limit ? 'danger' : count === limit ? 'warning' : 'neutral'}
            />
          )}
          {limit !== null && count >= limit && (
            <p className="text-secondary">
              {t(count > limit ? 'business.plan.over' : 'business.plan.full')}
            </p>
          )}
        </div>
      </header>
      <Section title={t('business.plan.all')} text={t('business.plan.notBuilt')}>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => (
            <li key={plan.id} className="grid">
              <PlanCard t={t} plan={plan} />
            </li>
          ))}
        </ul>
      </Section>
      <section className="grid max-w-prose gap-1">
        <h2 className="text-lg">{t('business.plan.changeTitle')}</h2>
        <p className="text-secondary">{t('business.plan.changeText')}</p>
      </section>
    </div>
  );
}
