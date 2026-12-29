import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { payWay } from '@/lib/payment';
import { formatMoney } from '@/lib/money';
import { tracking } from '@/lib/shop/parcels';
import { parcelState } from '@/lib/shop/carrier';
import { EXPIRED, orderById } from '@/lib/shop/orders';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { zoneFor } from '../../deals/work';
import { createOrderLink, fromOrder } from '../../invoices/actions';
import { PayLink } from '../../invoices/pay-link';
import { PaperTexts } from '../../invoices/texts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { moveOrder, saveDelivery, stopOrder, takeBack, writeMoney } from '../actions';
import { OrderStep } from '../status';
import { Totals } from './parts';

const EVENTS = [
  'created',
  'edited',
  'placed',
  'confirmed',
  'sent',
  'delivered',
  'cancelled',
  'paid',
  'payment_failed',
  'refunded',
  'returned',
  'link',
] as const;
const PAYMENT = ['started', 'verified', 'failed', 'expired'] as const;
const PAYMENT_TONES: Record<(typeof PAYMENT)[number], BadgeTone> = {
  started: 'warning',
  verified: 'success',
  failed: 'danger',
  expired: 'neutral',
};
const DONE = {
  saved: 'shop.saved',
  placed: 'shop.orders.placed',
  price: 'shop.orders.changedPrice',
  copied: 'shop.orders.copied',
  cancelled: 'shop.orders.cancelDone',
} as const;
const isDone = (text: string | undefined): text is keyof typeof DONE =>
  !!text && Object.hasOwn(DONE, text);
const summary = 'flex min-h-control cursor-pointer items-center font-medium text-accent';

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { done } = await searchParams;
  const { why, found } = await look(async (scope, { access, modules }) => {
    try {
      return {
        business: scope.businessId,
        order: await orderById(scope, id),
        parcel: await tracking(scope, id),
        zone: await zoneFor(scope),
        customers: allows(access, 'customer.view'),
        chats: allows(access, 'conversation.view'),
        canPay: (await payWay(scope)) !== null,
        link: allows(access, 'payment.link'),
        bill: allows(access, 'invoice.edit') && modules.has('invoices'),
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { order, business, zone, parcel } = found;
  const pickup = order.delivery === 'pickup';
  const { status, currency, may, lines } = order;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const revision = (
    <>
      <input type="hidden" name="id" value={order.id} />
      <input type="hidden" name="version" value={order.version} />
    </>
  );
  const nonce = <input type="hidden" name="nonce" value={randomUUID()} />;
  const { open, owed } = order;
  const isOver = status === 'cancelled';
  const kept = order.paid - order.refunded;
  const canReturn =
    may.cancel &&
    (status === 'sent' || status === 'delivered') &&
    lines.some(({ quantity, returned }) => quantity > returned);
  const next = (step: 'place' | 'confirm' | 'deliver', hint?: string) => (
    <Form key={step} action={moveOrder.bind(null, business, step)} className="gap-2">
      {revision}
      <div>
        <SubmitButton variant={step === 'confirm' ? 'secondary' : 'primary'}>
          {step === 'deliver' && pickup ? t('shop.freight.collect') : t(`shop.orders.${step}`)}
        </SubmitButton>
      </div>
      {hint && <p className="text-sm text-secondary">{hint}</p>}
    </Form>
  );
  const methods = (['transfer', 'card', 'cash'] as const).map((value) => ({
    value,
    label: t(`shop.orders.methods.${value}`),
  }));
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('shop.orders.one', { number: order.number })}
        back={{ href: '/app/orders', label: t('shop.orders.title') }}
        done={isDone(done) ? t(DONE[done]) : null}
      >
        {found.bill && ['confirmed', 'sent', 'delivered'].includes(status) && (
          <Form action={fromOrder.bind(null, business, order.id)} className="gap-1">
            <SubmitButton variant="secondary">{t('shop.orders.invoice')}</SubmitButton>
          </Form>
        )}
        <ButtonLink href={`/app/orders/${order.id}/print`}>{t('shop.orders.print')}</ButtonLink>
      </Head>
      <div className="-mt-5 grid gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <OrderStep status={status} t={t} />
          <span>{t(`shop.orders.channels.${order.channel}`)}</span>
          <span className="text-secondary">
            <DateText value={order.createdAt} zone={zone} t={t} withTime />
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-x-4">
          {order.contact && found.customers ? (
            <TextLink
              href={'/app/customers/' + order.contact.id}
              className="inline-flex min-h-control items-center wrap-anywhere"
            >
              {order.contact.name}
            </TextLink>
          ) : (
            <span className="wrap-anywhere">{order.contact?.name ?? order.name}</span>
          )}
          {order.conversationId && found.chats && (
            <TextLink
              href={'/app/inbox?id=' + order.conversationId}
              className="inline-flex min-h-control items-center"
            >
              {t('shop.orders.talk')}
            </TextLink>
          )}
          <span className="text-sm text-secondary">
            {t('shop.orders.tracking')}: <Ltr>{order.trackingCode}</Ltr>
          </span>
        </p>
      </div>

      <section
        aria-label={t('shop.orders.nextLabel')}
        className="grid gap-4 border-y border-border py-5"
      >
        {isOver && (
          <p className="text-secondary">
            {order.cancelReason
              ? t('shop.orders.overWhy', {
                  reason:
                    order.cancelReason === EXPIRED ? t('shop.orders.expired') : order.cancelReason,
                })
              : t('shop.orders.over')}
          </p>
        )}
        {order.isGuess && !isOver && status !== 'delivered' && (
          <p className="rounded-md bg-warning-soft px-4 py-3">{t('shop.orders.guess')}</p>
        )}
        {owed > 0n && (
          <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-danger">
            {t('shop.orders.oweBack', { amount: formatMoney({ amount: owed, currency }, t) })}
          </p>
        )}
        {status === 'delivered' && <p className="text-secondary">{t('shop.orders.finished')}</p>}
        {status === 'waiting' && order.holdUntil && (
          <p>
            {t('shop.orders.holdUntil', {
              time: `${formatDay(dayIn(order.holdUntil, zone), t.locale)}، ${formatTime(order.holdUntil, t.locale, zone)}`,
            })}
          </p>
        )}
        {may.edit && status === 'draft' && next('place', t('shop.orders.placeHint'))}
        {may.edit &&
          status === 'confirmed' &&
          (pickup ? (
            next('deliver')
          ) : parcel ? (
            <Form action={moveOrder.bind(null, business, 'send')}>
              {revision}
              <div>
                <SubmitButton>{t('shop.orders.send')}</SubmitButton>
              </div>
            </Form>
          ) : (
            <div className="grid max-w-md gap-3">
              <h2 className="font-medium">{t('shop.freight.pack')}</h2>
              <Form action={moveOrder.bind(null, business, 'prepare')}>
                {revision}
                <TextField
                  name="shipmentCode"
                  kind="code"
                  label={t('shop.orders.shipmentCode')}
                  hint={t('shop.freight.hint')}
                  maxLength={40}
                  autoComplete="off"
                />
                <div>
                  <SubmitButton>{t('shop.freight.prepare')}</SubmitButton>
                </div>
              </Form>
              <Form action={moveOrder.bind(null, business, 'simulate')}>
                {revision}
                <div>
                  <SubmitButton variant="quiet">{t('shop.freight.simulate')}</SubmitButton>
                </div>
              </Form>
            </div>
          ))}
        {may.edit && status === 'sent' && (
          <>
            {parcel?.state === 'sent' && (
              <Form action={moveOrder.bind(null, business, 'lastLeg')}>
                {revision}
                <div>
                  <SubmitButton variant="secondary">{t('shop.freight.lastLeg')}</SubmitButton>
                </div>
              </Form>
            )}
            {next('deliver')}
          </>
        )}
        {may.pay && open > 0n && !isOver && status !== 'draft' && (
          <details open={status === 'waiting'}>
            <summary className={summary}>{t('shop.orders.recordPayment')}</summary>
            <Form action={writeMoney.bind(null, business, 'payment')} className="max-w-md py-3">
              {revision}
              {nonce}
              <MoneyField
                name="amount"
                label={t('shop.orders.amount')}
                currency={currency}
                defaultValue={{ amount: open, currency }}
                required
              />
              <SelectField
                name="method"
                label={t('shop.orders.method')}
                options={methods}
                required
              />
              <TextField
                name="receipt"
                kind="code"
                label={t('shop.orders.receipt')}
                maxLength={80}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('shop.orders.recordPayment')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        {found.link && found.canPay && open > 0n && !isOver && status !== 'draft' && (
          <details>
            <summary className={summary}>{t('invoice.link.title')}</summary>
            <div className="py-3">
              <PaperTexts>
                <PayLink
                  id={order.id}
                  version={order.version}
                  currency={currency}
                  whole
                  create={createOrderLink.bind(null, business)}
                />
              </PaperTexts>
            </div>
          </details>
        )}
        {may.edit && status === 'waiting' && next('confirm', t('shop.orders.confirmHint'))}
        {!parcel && order.shipmentCode && (
          <p>
            {t('shop.orders.shipmentCode')}: <Ltr>{order.shipmentCode}</Ltr>
          </p>
        )}
      </section>

      <Section
        title={t('shop.orders.lines')}
        actions={
          may.edit &&
          status === 'draft' && (
            <ButtonLink href={`/app/orders/${order.id}/edit`}>{t('shop.orders.change')}</ButtonLink>
          )
        }
      >
        <Table
          caption={t('shop.orders.lines')}
          rows={lines}
          rowKey={(line) => line.id}
          columns={[
            {
              key: 'what',
              header: t('shop.orders.what'),
              cell: ({ title, sku, returned }) => (
                <span className="wrap-anywhere">
                  {title}
                  <span className="block text-xs text-secondary">
                    <Ltr>{sku}</Ltr>
                    {returned > 0 && ` · ${t('shop.orders.returnedOf', { count: returned })}`}
                  </span>
                </span>
              ),
            },
            {
              key: 'count',
              header: t('shop.orders.count'),
              numeric: true,
              cell: ({ quantity }) => <NumberText value={quantity} t={t} />,
            },
            {
              key: 'unit',
              header: t('shop.orders.unit'),
              numeric: true,
              cell: ({ unitPrice }) => money(unitPrice),
            },
            {
              key: 'sum',
              header: t('shop.orders.sum'),
              numeric: true,
              cell: ({ unitPrice, quantity }) => money(unitPrice * BigInt(quantity)),
            },
          ]}
        />
        <Totals order={order} t={t} />
      </Section>

      {parcel && (
        <Section
          title={t('shop.freight.history')}
          actions={
            may.seesContact &&
            !isOver && (
              <ButtonLink href={'/app/orders/' + order.id + '/label'}>
                {t('shop.freight.label')}
              </ButtonLink>
            )
          }
        >
          <p>
            {t(parcel.carrier === 'test' ? 'shop.freight.test' : 'shop.freight.manual')} ·{' '}
            {t('shop.freight.code')} · <Ltr>{parcel.trackingCode}</Ltr>
          </p>
          <ol className="divide-y divide-border">
            {parcel.events.map((event) => (
              <li
                key={event.position}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>{t(`shop.freight.${parcelState.parse(event.state)}`)}</span>
                <span className="text-sm text-secondary">
                  <DateText value={event.createdAt} zone={zone} t={t} withTime />
                </span>
              </li>
            ))}
          </ol>
        </Section>
      )}
      <Section title={t('shop.orders.delivery')}>
        {pickup && (
          <p>
            {t('shop.freight.where')} · {order.branch.name}
          </p>
        )}
        {order.zone && (
          <p>
            {t('shop.freight.destination')} · {order.zone.name}
          </p>
        )}
        <div className="grid gap-1">
          <p className="wrap-anywhere">{order.name}</p>
          {may.seesContact ? (
            <>
              {order.phone && (
                <p>
                  <Ltr>{order.phone}</Ltr>
                </p>
              )}
              {!pickup && (
                <p className="whitespace-pre-line wrap-anywhere">
                  {order.address || (
                    <span className="text-secondary">{t('shop.orders.noAddress')}</span>
                  )}
                </p>
              )}
              {!pickup && order.postalCode && (
                <p>
                  {t('shop.orders.postalCode')}: <Ltr>{order.postalCode}</Ltr>
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-secondary">{t('shop.orders.hidden')}</p>
          )}
          {order.note && (
            <p className="whitespace-pre-line wrap-anywhere">
              {t('shop.orders.note')}: {order.note}
            </p>
          )}
        </div>
        {may.edit && may.seesContact && ['draft', 'waiting', 'confirmed'].includes(status) && (
          <details key={order.version}>
            <summary className={summary}>{t('shop.orders.editDelivery')}</summary>
            <Form action={saveDelivery.bind(null, business)} className="max-w-xl py-3">
              {revision}
              <TextField
                name="name"
                label={t('shop.orders.name')}
                defaultValue={order.name}
                required
                maxLength={120}
                autoComplete="off"
              />
              <TextField
                name="phone"
                kind="phone"
                label={t('shop.orders.phone')}
                defaultValue={order.phone ?? ''}
                autoComplete="off"
              />
              <TextArea
                name="address"
                label={t('shop.orders.address')}
                defaultValue={order.address}
                rows={3}
                maxLength={500}
              />
              <TextField
                name="postalCode"
                kind="code"
                label={t('shop.orders.postalCode')}
                defaultValue={order.postalCode ?? ''}
                maxLength={20}
                autoComplete="off"
              />
              <TextArea
                name="note"
                label={t('shop.orders.note')}
                defaultValue={order.note}
                rows={2}
                maxLength={500}
              />
              <div>
                <SubmitButton>{t('ui.save')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
      </Section>

      {order.payments.length + order.refunds.length > 0 && (
        <Section title={t('shop.orders.payments')}>
          <ul className="divide-y divide-border border-y border-border">
            {order.payments.map((payment) => {
              const state = z.enum(PAYMENT).parse(payment.status);
              const method = z
                .enum(['cash', 'card', 'transfer', 'online', 'cheque'])
                .parse(payment.method);
              return (
                <li key={payment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  <span className="min-w-32">{money(payment.amount)}</span>
                  <span>{t(`shop.orders.methods.${method}`)}</span>
                  <Badge tone={PAYMENT_TONES[state]}>
                    {t(`shop.orders.paymentStatus.${state}`)}
                  </Badge>
                  {payment.receipt && (
                    <span className="text-sm">
                      <Ltr>{payment.receipt}</Ltr>
                    </span>
                  )}
                  <span className="text-sm text-secondary">
                    <DateText value={payment.at} zone={zone} t={t} withTime />
                  </span>
                </li>
              );
            })}
            {order.refunds.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span className="min-w-32">{money(-refund.amount)}</span>
                <span>
                  {t(
                    `shop.orders.methods.${z.enum(['cash', 'card', 'transfer']).parse(refund.method)}`,
                  )}
                </span>
                <Badge>{t('shop.orders.refunded')}</Badge>
                <span className="text-sm wrap-anywhere">{refund.note}</span>
                <span className="text-sm text-secondary">
                  <DateText value={refund.createdAt} zone={zone} t={t} withTime />
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {order.returns.length > 0 && (
        <Section title={t('shop.orders.returns')}>
          <ul className="divide-y divide-border border-y border-border">
            {order.returns.map((back) => (
              <li key={back.id} className="grid gap-1 py-3">
                <p className="flex flex-wrap gap-x-4">
                  <span>{money(back.amount)}</span>
                  <span>{t(back.restocked ? 'shop.orders.restocked' : 'shop.orders.broken')}</span>
                  <span className="text-sm text-secondary">
                    <DateText value={back.createdAt} zone={zone} t={t} withTime />
                  </span>
                </p>
                <p className="text-sm wrap-anywhere">
                  {back.lines
                    .map(
                      (one) =>
                        `${lines.find((line) => line.id === one.lineId)?.title ?? ''} × ${new Intl.NumberFormat(t.locale).format(one.quantity)}`,
                    )
                    .join(' · ')}
                </p>
                <p className="text-sm text-secondary wrap-anywhere">{back.reason}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid">
        {may.refund && kept > 0n && (
          <details open={owed > 0n} className="border-t border-border py-2">
            <summary className={summary}>{t('shop.orders.refund')}</summary>
            <Form action={writeMoney.bind(null, business, 'refund')} className="max-w-md py-3">
              {revision}
              {nonce}
              <p className="text-sm text-secondary">{t('shop.orders.refundText')}</p>
              <MoneyField
                name="amount"
                label={t('shop.orders.amount')}
                currency={currency}
                defaultValue={owed > 0n ? { amount: owed, currency } : undefined}
                required
              />
              <SelectField
                name="method"
                label={t('shop.orders.method')}
                options={methods}
                required
              />
              <TextField
                name="note"
                label={t('shop.orders.refundNote')}
                required
                maxLength={200}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('shop.orders.refund')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        {canReturn && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('shop.orders.return')}</summary>
            <Form action={takeBack.bind(null, business)} className="max-w-md py-3">
              {revision}
              {nonce}
              <p className="text-sm text-secondary">{t('shop.orders.returnText')}</p>
              {lines
                .filter(({ quantity, returned }) => quantity > returned)
                .map((line) => (
                  <TextField
                    key={line.id}
                    name={'back-' + line.id}
                    kind="number"
                    label={t('shop.orders.returnCount', { name: line.title })}
                    autoComplete="off"
                  />
                ))}
              <Checkbox
                name="restock"
                value="yes"
                label={t('shop.orders.restock')}
                defaultChecked
              />
              <TextField
                name="reason"
                label={t('shop.orders.reason')}
                required
                maxLength={200}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('shop.orders.return')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        {((status === 'draft' && may.edit) ||
          (['waiting', 'confirmed'].includes(status) && may.edit && may.cancel)) && (
          <details className="border-t border-border py-2">
            <summary className={summary}>
              {t(status === 'draft' ? 'shop.orders.cancelDraft' : 'shop.orders.cancel')}
            </summary>
            <Form action={stopOrder.bind(null, business)} className="max-w-md py-3">
              {revision}
              {status !== 'draft' && (
                <p className="text-sm text-secondary">{t('shop.orders.cancelText')}</p>
              )}
              <TextField
                name="reason"
                label={t('shop.orders.reason')}
                required
                maxLength={200}
                autoComplete="off"
              />
              <div>
                <SubmitButton variant="danger">
                  {t(status === 'draft' ? 'shop.orders.cancelDraft' : 'shop.orders.cancel')}
                </SubmitButton>
              </div>
            </Form>
          </details>
        )}
        {may.edit && order.contact && status !== 'draft' && (
          <Form
            action={moveOrder.bind(null, business, 'copy')}
            className="gap-1 border-t border-border py-3"
          >
            {revision}
            <div>
              <SubmitButton variant="secondary">{t('shop.orders.copy')}</SubmitButton>
            </div>
          </Form>
        )}
      </div>

      <details className="border-t border-border py-2">
        <summary className={summary}>{t('shop.orders.history')}</summary>
        <ol className="grid gap-2 py-3">
          {order.events.map((event) => (
            <li key={event.id} className="flex flex-wrap gap-x-4 text-sm">
              <span className="text-secondary">
                <DateText value={event.createdAt} zone={zone} t={t} withTime />
              </span>
              <span>{t(`shop.orders.events.${z.enum(EVENTS).parse(event.kind)}`)}</span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
