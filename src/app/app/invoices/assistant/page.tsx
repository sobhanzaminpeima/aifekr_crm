import { notFound } from 'next/navigation';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { controls, moneyRequests } from '@/lib/agents/actions';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { matches, overdueToRemind, summary as numbersOf } from '@/lib/invoices/assistant';
import { todayOf } from '@/lib/invoices/common';
import { numberIn } from '@/lib/invoices/settle';
import { formatMoney, type CurrencyCode } from '@/lib/money';
import { currencyOf } from '@/lib/shop/common';
import { formatNumber } from '@/lib/text/digits';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { DayText, MoneyNav, one, type Query } from '../parts';
import { answer, suggest } from './actions';

const DONE = {
  done: 'invoice.assistant.done',
  proposed: 'invoice.assistant.proposed',
  rejected: 'invoice.assistant.rejected',
} as const;

export default async function Assistant({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope, { access }) => {
    const numbers = await numbersOf(scope);
    const waiting = (await moneyRequests(scope)).filter(({ state }) =>
      ['pending', 'approved'].includes(state),
    );
    const wanted = {
      invoices: waiting.map(({ payload }) => payload.invoiceId),
      deposits: waiting.flatMap(({ payload }) =>
        payload.tool === 'match' ? [payload.depositId] : [],
      ),
    };
    const papers = await scope.tx.invoice.findMany({
      where: { id: { in: wanted.invoices } },
      select: {
        id: true,
        year: true,
        number: true,
        buyer: true,
        currency: true,
        total: true,
        credited: true,
        paid: true,
        refunded: true,
      },
    });
    const money = await scope.tx.deposit.findMany({
      where: { id: { in: wanted.deposits } },
      select: { id: true, amount: true },
    });
    const control = await controls(scope, 'finance');
    return {
      business: scope.businessId,
      access,
      numbers,
      waiting,
      papers: new Map(papers.map((row) => [row.id, row])),
      money: new Map(money.map((row) => [row.id, row.amount])),
      isStopped: control.stopped || !control.cap,
      late: await overdueToRemind(scope),
      fits: await matches(scope),
      place: await todayOf(scope),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, access, numbers, waiting, papers, late, fits, place, isStopped } = found;
  const done = one((await searchParams).done);
  const money = (amount: bigint, currency: CurrencyCode) => (
    <MoneyText value={{ amount, currency }} t={t} />
  );
  const mayMatch = allows(access, 'payment.record');
  const openInvoices = new Set(waiting.map(({ payload }) => payload.invoiceId));
  /** What will happen, in the words of the program and with the amounts of now. */
  const words = ({ payload }: (typeof waiting)[number]) => {
    const row = papers.get(payload.invoiceId);
    if (!row) return null;
    const currency = currencyOf(row.currency);
    const base = {
      number: numberIn(row, t.locale),
      name: String((row.buyer as { name?: unknown }).name ?? ''),
    };
    if (payload.tool === 'match')
      return t('invoice.assistant.willMatch', {
        ...base,
        amount: formatMoney({ amount: found.money.get(payload.depositId) ?? 0n, currency }, t),
      });
    const open = row.total - row.credited - row.paid + row.refunded;
    return t('invoice.assistant.willRemind', {
      ...base,
      amount: formatMoney({ amount: open, currency }, t),
    });
  };
  const facts = [
    ['got', money(numbers.got, numbers.currency)],
    ['overdue', money(numbers.overdue, numbers.currency)],
    ['due', formatNumber(numbers.due, t.locale)],
    ['cheques', formatNumber(numbers.cheques, t.locale)],
  ] as const;
  return (
    <div className="grid min-w-0 max-w-5xl gap-8">
      <Head
        title={t('invoice.assistant.title')}
        done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
      />
      <MoneyNav now="assistant" access={access} t={t} />
      {done === 'old' && (
        <p role="alert" className="rounded-md bg-warning-soft px-4 py-3">
          {t('invoice.assistant.old')}
        </p>
      )}
      <p className="max-w-xl text-secondary">{t('invoice.assistant.text')}</p>
      {isStopped && (
        <p className="rounded-md bg-warning-soft px-4 py-3">{t('invoice.assistant.stopped')}</p>
      )}
      <Section title={t('invoice.assistant.waiting')}>
        {waiting.length === 0 ? (
          <p className="text-secondary">{t('invoice.assistant.nothing')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {waiting.map((row) => (
              <li key={row.id} className="grid gap-2 py-4">
                <p className="wrap-anywhere">{words(row)}</p>
                <div className="flex flex-wrap gap-3">
                  {[true, false].map((approve) => (
                    <Form
                      key={String(approve)}
                      action={answer.bind(null, business, approve)}
                      className="gap-1"
                    >
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="digest" value={row.digest} />
                      <SubmitButton variant={approve ? 'primary' : 'secondary'}>
                        {t(approve ? 'invoice.assistant.approve' : 'invoice.assistant.reject')}
                      </SubmitButton>
                    </Form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t('invoice.assistant.today')}>
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-sm text-secondary">{t(`invoice.assistant.${name}`)}</dt>
              <dd className="text-lg font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title={t('invoice.assistant.remind')} text={t('invoice.assistant.remindText')}>
        {late.length === 0 ? (
          <p className="text-secondary">{t('invoice.assistant.remindNone')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {late.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <TextLink
                  href={'/app/invoices/' + row.id}
                  className="inline-flex min-h-control items-center"
                >
                  {t('invoice.one', { number: numberIn(row, t.locale) })}
                </TextLink>
                <span className="wrap-anywhere">{row.name}</span>
                {money(row.open, row.currency)}
                <span className="text-danger">
                  <DayText day={row.due} t={t} calendar={place.calendar} />
                </span>
                {row.isRecent ? (
                  <span className="text-sm text-secondary">{t('invoice.assistant.recent')}</span>
                ) : !row.conversationId ? (
                  <span className="text-sm text-secondary">{t('invoice.assistant.noChat')}</span>
                ) : (
                  !openInvoices.has(row.id) &&
                  !isStopped &&
                  allows(access, 'payment.link') && (
                    <Form action={suggest.bind(null, business, 'remind')} className="gap-1">
                      <input type="hidden" name="invoiceId" value={row.id} />
                      <input type="hidden" name="conversationId" value={row.conversationId} />
                      <SubmitButton variant="secondary">
                        {t('invoice.assistant.prepareOne', { number: numberIn(row, t.locale) })}
                      </SubmitButton>
                    </Form>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {allows(access, 'payment.view') && (
        <Section title={t('invoice.assistant.matches')}>
          {fits.length === 0 ? (
            <p className="text-secondary">{t('invoice.assistant.matchNone')}</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {fits.map((row) => {
                const best = row.found[0]!;
                return (
                  <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    {money(row.amount, row.currency)}
                    <DayText day={row.paidOn} t={t} calendar={place.calendar} />
                    <span className="wrap-anywhere">
                      {t('invoice.one', { number: numberIn(best, t.locale) })} · {best.name}
                    </span>
                    <span className="text-sm text-secondary">
                      {t(`invoice.deposit.why.${best.why}`)}
                    </span>
                    {mayMatch && !isStopped && !openInvoices.has(best.id) && (
                      <Form action={suggest.bind(null, business, 'match')} className="gap-1">
                        <input type="hidden" name="invoiceId" value={best.id} />
                        <input type="hidden" name="depositId" value={row.id} />
                        <SubmitButton variant="secondary">
                          {t('invoice.assistant.propose')}
                          <span className="sr-only">{numberIn(best, t.locale)}</span>
                        </SubmitButton>
                      </Form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
