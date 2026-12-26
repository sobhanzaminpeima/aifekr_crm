import { Form, SubmitButton } from '@/components/ui/form';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { spend } from '@/lib/accounts/heavy';
import { requireMember } from '@/lib/accounts/server';
import { authorize } from '@/lib/access';
import { preview } from '@/lib/billing/plan';
import { usesOf } from '@/lib/billing/usage';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatNumber } from '@/lib/text/digits';
import { dayIn, formatDay } from '@/lib/time';
import { problemText } from '../../../../products/work';
import { Head } from '../../../../products/parts';
import { orNothing } from '../../../../invoices/parts';
import { Blocked } from '../../../blocked';
import { look } from '../../../work';
import { order, useCode } from '../../actions';
import { Sum } from '../../parts';
import { PLAN } from '../../work';

/** What a plan costs now and what changes with it, before anybody presses anything. */
async function mayTry() {
  const { person } = await requireMember();
  return spend(person.userId, 'code').then(
    () => true,
    () => false,
  );
}
type Props = {
  params: Promise<{ price: string }>;
  searchParams: Promise<{ code?: string | string[] }>;
};
export default async function Choose({ params, searchParams }: Props) {
  const id = (await params).price;
  const typed = (await searchParams).code;
  const code = typeof typed === 'string' && (await mayTry()) ? typed : '';
  const t = await getT();
  const back = { href: PLAN, label: t('billing.choose.back') };
  const { why, found } = await look(async (s) => {
    await authorize(s, 'subscription.change');
    try {
      const wanted = await orNothing(async () => {
        try {
          return await preview(s, id, code);
        } catch (error) {
          // An old address with a code that does not count any more: the page shows the full price.
          if (!(error instanceof AppError) || error.code !== 'billing.coupon') throw error;
          return preview(s, id);
        }
      });
      const limits = await s.tx.planLimit.findMany({ where: { planId: wanted.price.planId } });
      return { business: s.businessId, wanted, limits, uses: await usesOf(s), problem: null };
    } catch (error) {
      if (error instanceof AppError && error.code !== 'access.denied')
        return { problem: problemText(error, t) ?? t('ui.form.failed') };
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (found.problem !== null)
    return (
      <ErrorState
        level={1}
        title={t('business.plan.title')}
        text={found.problem}
        action={<ButtonLink href={PLAN}>{t('billing.choose.back')}</ButtonLink>}
      />
    );
  const { wanted, uses, limits, business } = found;
  const { price, place, atOnce, cut } = wanted;
  const day = (at: Date) => formatDay(dayIn(at, place.zone), t.locale, undefined, place.calendar);
  const less = (['users', 'customers', 'automations'] as const).flatMap((name) => {
    const limit = limits.find((one) => one.name === name)?.value;
    const { count } = uses.find((one) => one.name === name)!;
    if (limit === null || limit === undefined || count <= limit) return [];
    const said = { limit: formatNumber(limit, t.locale), count: formatNumber(count, t.locale) };
    if (name === 'users') return [t('billing.choose.lessUsers', said)];
    if (name === 'customers') return [t('billing.choose.lessCustomers', said)];
    return [t('billing.choose.lessAutomations', said)];
  });
  const sum = (amount: bigint) => <Sum amount={amount} currency={price.currency} t={t} />;
  const row = 'flex flex-wrap justify-between gap-3 py-2';
  return (
    <div className="grid max-w-lg min-w-0 gap-6">
      <Head
        back={back}
        title={t('billing.choose.title', {
          plan: t.locale === 'fa' ? price.plan.nameFa : price.plan.nameEn,
          period: t(price.period === 'month' ? 'billing.plans.monthly' : 'billing.plans.yearly'),
        })}
      />
      <Card>
        <dl className="divide-y divide-border">
          <div className={row}>
            <dt>{t('billing.choose.price')}</dt>
            <dd>{sum(price.amount)}</dd>
          </div>
          {cut && (
            <div className={row}>
              <dt>{t('billing.choose.cut', { count: cut.percent })}</dt>
              <dd>{sum((price.amount * BigInt(-cut.percent)) / 100n)}</dd>
            </div>
          )}
          {atOnce && wanted.credit > 0n && (
            <div className={row}>
              <dt>{t('billing.choose.credit')}</dt>
              <dd>{sum(-wanted.credit)}</dd>
            </div>
          )}
          {atOnce && !wanted.tooMuchLeft && (
            <>
              <div className={row + ' text-md font-bold'}>
                <dt>{t('billing.choose.total')}</dt>
                <dd>{sum(wanted.total)}</dd>
              </div>
              <div className={row}>
                <dt>{t('billing.choose.until')}</dt>
                <dd>{day(wanted.end)}</dd>
              </div>
            </>
          )}
        </dl>
      </Card>
      <p>
        {atOnce
          ? t('billing.choose.atOnce')
          : t('billing.choose.later', { day: day(wanted.start) })}
      </p>
      {cut && (
        <p>
          {t('billing.choose.cutOnce')}{' '}
          <TextLink href={`${PLAN}/choose/${price.id}`}>{t('billing.choose.cutOff')}</TextLink>
        </p>
      )}
      {atOnce && !cut && !wanted.sub.price?.amount && (
        <Form action={useCode.bind(null, business, price.id)}>
          <TextField
            name="code"
            kind="code"
            label={t('billing.choose.code')}
            maxLength={40}
            autoComplete="off"
            required
          />
          <div>
            <SubmitButton variant="secondary">{t('billing.choose.codeUse')}</SubmitButton>
          </div>
        </Form>
      )}
      {less.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-lg">{t('billing.choose.lessTitle')}</h2>
          <ul className="grid list-disc gap-2 ps-5">
            {less.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
          <p>{t('billing.choose.nothingLost')}</p>
        </section>
      )}
      <Form action={order.bind(null, business, price.id, cut ? code : '')}>
        <div>
          <SubmitButton>
            {atOnce
              ? t('billing.choose.order')
              : t('billing.choose.plan', { day: day(wanted.start) })}
          </SubmitButton>
        </div>
      </Form>
    </div>
  );
}
