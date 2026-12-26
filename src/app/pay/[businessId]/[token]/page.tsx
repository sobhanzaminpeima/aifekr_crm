import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyText, NumberText } from '@/components/ui/values';
import { translator } from '@/lib/i18n/translator';
import { onlineProvider } from '@/lib/payment';
import { EXPIRED } from '@/lib/shop/orders';
import { mayAsk, readPayment, runFor, type PayAddress } from '@/lib/shop/pay-page';
import { checkPayment } from '@/lib/shop/payments';
import { formatTime } from '@/lib/time';
import { zoneOfRegion } from '../../../app/support-access/work';
import { PayFrame } from '../../frame';
import { pay } from './actions';

/** What the buyer pays, the way to the bank, and what the bank has said. */
export default async function PayPage({ params }: { params: Promise<PayAddress> }) {
  const address = await params;
  let payment = await readPayment(address);
  if (!payment) notFound();
  const run = runFor(address.businessId);
  const provider = onlineProvider(run);
  const wasAtBank = payment.status === 'started' && payment.reference !== null;
  // Back from the bank. What the browser brings back is not believed; our server asks the bank.
  if (wasAtBank && provider?.name === payment.provider && (await mayAsk())) {
    await checkPayment(run, provider, payment.id);
    payment = (await readPayment(address))!;
  }
  const t = translator(payment.locale);
  const { order, currency, status } = payment;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const say = (title: string, text: string, more?: ReactNode) => (
    <div role="status" className="grid gap-2">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-secondary">{text}</p>
      {more}
    </div>
  );
  const codes = (
    <div className="grid gap-1 pt-2">
      <p>{t('shop.pay.tracking', { code: order.trackingCode })}</p>
      {payment.receipt && <p>{t('shop.pay.receipt', { code: payment.receipt })}</p>}
    </div>
  );
  const isOpen = status === 'started' && order.status === 'waiting' && !payment.isOver;
  const canPay = isOpen && provider?.name === payment.provider;
  let content: ReactNode;
  if (status === 'verified') {
    if (order.status !== 'cancelled')
      content = say(t('shop.pay.paid'), t('shop.pay.paidText'), codes);
    else if (order.cancelReason === EXPIRED)
      content = say(t('shop.pay.late'), t('shop.pay.lateText'), codes);
    else content = say(t('shop.pay.cancelled'), t('shop.pay.cancelledText'), codes);
  } else if (status === 'failed') content = say(t('shop.pay.failed'), t('shop.pay.failedText'));
  else if (!isOpen) content = say(t('shop.pay.over'), t('shop.pay.overText'));
  else if (!canPay) content = say(t('shop.pay.off'), t('shop.pay.offText'));
  else
    content = (
      <div className="grid gap-6">
        <h1 className="text-xl font-bold">
          {t('shop.pay.title', { number: payment.order.number })}
        </h1>
        {wasAtBank && (
          <div role="status" className="grid gap-1 rounded-md bg-warning-soft px-4 py-3">
            <p className="font-medium">{t('shop.pay.pending')}</p>
            <p className="text-sm">{t('shop.pay.pendingText')}</p>
          </div>
        )}
        <ul className="divide-y divide-border border-y border-border">
          {order.lines.map((line) => (
            <li key={line.id} className="flex justify-between gap-4 py-3">
              <span className="min-w-0 wrap-anywhere">
                {line.title} × <NumberText value={line.quantity} t={t} />
              </span>
              <span className="shrink-0">{money(line.unitPrice * BigInt(line.quantity))}</span>
            </li>
          ))}
        </ul>
        <dl className="grid gap-2">
          {order.discountTotal > 0n && (
            <div className="flex justify-between gap-4">
              <dt>{t('shop.orders.discount')}</dt>
              <dd>{money(-order.discountTotal)}</dd>
            </div>
          )}
          {payment.taxAdded > 0n && (
            <div className="flex justify-between gap-4">
              <dt>{t('shop.orders.tax')}</dt>
              <dd>{money(payment.taxAdded)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt>{t('shop.orders.shipping')}</dt>
            <dd>{order.shipping === 0n ? t('shop.orders.free') : money(order.shipping)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-field-border pt-3 text-lg font-bold">
            <dt>{t('shop.pay.total')}</dt>
            <dd>{money(payment.amount)}</dd>
          </div>
        </dl>
        <Form action={pay.bind(null, address)} className="gap-3">
          <SubmitButton large>{t('shop.pay.go')}</SubmitButton>
          {payment.expiresAt && (
            <p className="text-center text-sm text-secondary">
              {t('shop.pay.until', {
                time: formatTime(payment.expiresAt, t.locale, zoneOfRegion(payment.region)),
              })}
            </p>
          )}
        </Form>
        {wasAtBank && (
          <ButtonLink href={`/pay/${address.businessId}/${address.token}`}>
            {t('shop.pay.again')}
          </ButtonLink>
        )}
      </div>
    );
  return (
    <PayFrame shop={payment.shop} locale={payment.locale}>
      {content}
    </PayFrame>
  );
}
