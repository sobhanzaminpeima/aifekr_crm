import { Card, Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { PrintButton } from '@/components/shell/print-button';
import { allows } from '@/lib/access';
import { ownAccount, ownBank } from '@/lib/billing/bank';
import { invoiceById } from '@/lib/billing/pay';
import { placeOfBusiness } from '@/lib/billing/rules';
import { databaseNow } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { formatMoney, money } from '@/lib/money';
import { dayIn, formatDay } from '@/lib/time';
import { orNothing } from '../../../../invoices/parts';
import { Head } from '../../../../products/parts';
import { Blocked } from '../../../blocked';
import { look } from '../../../work';
import { askBank, payOnline, takeBack, transfer } from '../../actions';
import { currencyOf, nameOf, StateBadge, Sum, titleOf } from '../../parts';
import { PLAN } from '../../work';

export default async function PlatformInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { why, found } = await look(async (s, { access }) => ({
    business: s.businessId,
    invoice: await orNothing(() => invoiceById(s, id)),
    place: await placeOfBusiness(s),
    now: await databaseNow(s.tx),
    mayPay: allows(access, 'subscription.change'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { invoice, place, business, mayPay, now } = found;
  const day = (at: Date) => formatDay(dayIn(at, place.zone), t.locale, undefined, place.calendar);
  const sum = (amount: bigint) => <Sum amount={amount} currency={invoice.currency} t={t} />;
  const row = 'flex flex-wrap justify-between gap-3 py-2';
  const reported = invoice.payments.find(({ status }) => status === 'reported');
  const asked = invoice.payments.find(({ status, askedAt }) => status === 'started' && askedAt);
  const isOpen = invoice.status === 'open' && invoice.dueAt > now;
  const canPay = mayPay && isOpen && !reported && !asked;
  // Only whether there is a way. The bank itself is asked in the action.
  const online = canPay && ownBank(async () => Promise.reject(new Error('not here'))) !== null;
  const account = canPay ? ownAccount() : null;
  const { percent } = invoice.title as { percent?: number };
  const receipt = invoice.payments.find(({ status }) => status === 'verified')?.receipt;
  return (
    <div className="grid max-w-lg min-w-0 gap-8">
      <Head back={{ href: PLAN, label: t('billing.choose.back') }} title={nameOf(invoice, t)}>
        <StateBadge state={invoice.status} t={t} />
      </Head>
      <Card>
        <dl className="divide-y divide-border">
          <div className={row}>
            <dt>{t('billing.invoice.seller')}</dt>
            <dd>{t('app.name')}</dd>
          </div>
          <div className={row}>
            <dt>{t('billing.invoice.buyer')}</dt>
            <dd className="wrap-anywhere">{(invoice.buyer as { name?: string }).name}</dd>
          </div>
          <div className={row}>
            <dt>{t('billing.invoice.title')}</dt>
            <dd>{titleOf(invoice, t)}</dd>
          </div>
          {invoice.periodStart && invoice.periodEnd && (
            <div className={row}>
              <dt>{t('billing.invoice.day')}</dt>
              <dd>
                {t('billing.invoice.forTime', {
                  from: day(invoice.periodStart),
                  to: day(invoice.periodEnd),
                })}
              </dd>
            </div>
          )}
          {percent !== undefined && (
            <div className={row}>
              <dt>{t('billing.choose.code')}</dt>
              <dd>{t('billing.choose.cut', { count: percent })}</dd>
            </div>
          )}
          {invoice.credit > 0n && (
            <>
              <div className={row}>
                <dt>{t('billing.invoice.subtotal')}</dt>
                <dd>{sum(invoice.subtotal)}</dd>
              </div>
              <div className={row}>
                <dt>{t('billing.invoice.credit')}</dt>
                <dd>{sum(-invoice.credit)}</dd>
              </div>
            </>
          )}
          <div className={row + ' text-md font-bold'}>
            <dt>{t('billing.invoice.total')}</dt>
            <dd>{sum(invoice.total)}</dd>
          </div>
          {isOpen && (
            <div className={row}>
              <dt>{t('billing.invoice.due')}</dt>
              <dd>{day(invoice.dueAt)}</dd>
            </div>
          )}
          {receipt && (
            <div className={row}>
              <dt>{t('billing.pay.code')}</dt>
              <dd>
                <Ltr>{receipt}</Ltr>
              </dd>
            </div>
          )}
        </dl>
      </Card>
      {invoice.status === 'paid' && (
        <div className="print:hidden">
          <PrintButton>{t('billing.invoice.print')}</PrintButton>
        </div>
      )}
      {invoice.kind === 'refund' && <p>{t('billing.invoice.refundText')}</p>}
      {reported && (
        <div className="grid justify-items-start gap-3" role="status">
          <p>{t('billing.pay.reported')}</p>
          {mayPay && (
            <Form action={takeBack.bind(null, business, reported.id)}>
              <SubmitButton variant="secondary">{t('billing.pay.takeBack')}</SubmitButton>
            </Form>
          )}
        </div>
      )}
      {asked && (
        <div className="grid justify-items-start gap-3" role="status">
          <p>{t('billing.pay.waits')}</p>
          {mayPay && (
            <Form action={askBank.bind(null, business, asked.id)}>
              <SubmitButton variant="secondary">{t('billing.pay.look')}</SubmitButton>
            </Form>
          )}
        </div>
      )}
      {invoice.status === 'open' && !isOpen && <p>{t('trouble.billing.too_old')}</p>}
      {canPay && !online && !account && <p>{t('billing.pay.noWay')}</p>}
      {online && (
        <Section title={t('billing.pay.online')} text={t('billing.pay.onlineText')}>
          <Form action={payOnline.bind(null, business, invoice.id)}>
            <div>
              <SubmitButton>
                {t('billing.pay.go', {
                  amount: formatMoney(money(invoice.total, currencyOf(invoice.currency)), t),
                })}
              </SubmitButton>
            </div>
          </Form>
        </Section>
      )}
      {account && (
        <Section title={t('billing.pay.transfer')} text={t('billing.pay.transferText')}>
          <p>
            {t('billing.pay.account')}: <bdi className="font-medium">{account}</bdi>
          </p>
          <Form action={transfer.bind(null, business, invoice.id)}>
            <TextField
              name="code"
              kind="code"
              label={t('billing.pay.code')}
              required
              maxLength={60}
              autoComplete="off"
            />
            <TextField name="note" label={t('billing.pay.note')} maxLength={500} />
            <div>
              <SubmitButton variant={online ? 'secondary' : 'primary'}>
                {t('billing.pay.report')}
              </SubmitButton>
            </div>
          </Form>
        </Section>
      )}
    </div>
  );
}
