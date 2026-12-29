import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/shell/print-button';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField, SelectField } from '@/components/ui/text-field';
import { DateText } from '@/components/ui/values';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { tillView } from '@/lib/shop/till-view';
import { messagesOf } from '@/messages';
import { zoneFor } from '../deals/work';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { register, reviewShortage } from './actions';

const methods = ['cash', 'card', 'transfer'] as const;
const row = 'flex flex-wrap items-center justify-between gap-3 border-b border-border py-3';
export default async function Till({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = Object.fromEntries(
    Object.entries(await searchParams).filter(
      (x): x is [string, string] => typeof x[1] === 'string',
    ),
  );
  const { found, why } = await look(async (s) => ({
    ...(await tillView(s, query)),
    zone: await zoneFor(s),
  })).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'not_found') notFound();
    throw e;
  });
  if (why) return <Blocked why={why} />;
  const { businessId, branch, branches, shifts, currency, desk, canClose, canReturn, zone } = found;
  const t = await getT();
  const w = messagesOf[t.locale].shop.till;
  const money = (amount: bigint) => formatMoney({ amount, currency }, t);
  const num = (value: number) => value.toLocaleString(t.locale);
  const shiftId = desk?.shift.id ?? '';
  const sale = desk?.sale ?? '';
  const command = {
    business: businessId,
    branch: branch.id,
    shiftId,
    sale,
    version: desk?.current?.version ?? 0,
    currency,
  };
  const act = (task: Parameters<typeof register>[1]) =>
    register.bind(null, { ...command, nonce: crypto.randomUUID() }, task);
  const url = '/app/till?branch=' + branch.id + '&shift=' + shiftId;
  const context = (
    <>
      <input type="hidden" name="branch" value={branch.id} />
      <input type="hidden" name="shift" value={shiftId} />
    </>
  );
  const input = (name: string, label: string, required = true) => (
    <TextField
      name={name}
      label={label}
      kind="amount"
      required={required}
      placeholder={money(0n)}
    />
  );
  const amount = (label: string, value: bigint) => (
    <div className={row}>
      <span>{label}</span>
      <strong>
        <bdi>{money(value)}</bdi>
      </strong>
    </div>
  );
  const receipt = desk?.receipt;
  const active = desk && !desk.shift.closedAt;
  const opening = (
    <Form action={act({ kind: 'open' })}>
      <TextField label={w.name} name="name" required maxLength={60} />
      {input('amount', w.opening)}
      <SubmitButton>{w.open}</SubmitButton>
    </Form>
  );
  const edit = (variant: string, delta: number) => (
    <Form action={act({ kind: 'edit', variant, delta })}>
      <SubmitButton variant="secondary">{delta > 0 ? w.add : w.remove}</SubmitButton>
    </Form>
  );
  return (
    <div className="grid min-w-0 gap-6 [overflow-wrap:anywhere]">
      <div className="grid gap-3 print:hidden">
        <Head title={t('shop.orders.channels.pos')} />
        <div className="flex flex-wrap items-center gap-3">
          {branches.map((b) =>
            b.id === branch.id ? (
              <strong key={b.id}>{b.name}</strong>
            ) : (
              <TextLink key={b.id} href={'/app/till?branch=' + b.id}>
                {b.name}
              </TextLink>
            ),
          )}
          {desk && (
            <span>
              {desk.shift.till.name} · {active ? w.active : w.closed}
            </span>
          )}
        </div>
      </div>
      {found.conflicts.length > 0 && (
        <div className="print:hidden">
          <Section title={t('shop.offline.stock')} text={t('shop.offline.explain')}>
            {found.conflicts.map((c) => (
              <Card key={c.id}>
                <div className={row}>
                  <strong>
                    {c.variant.product.name} · <bdi>{c.variant.sku}</bdi>
                  </strong>
                  <span>
                    {w.receipt} {num(c.order.number)}
                  </span>
                  <span>
                    {t('shop.offline.missing')} {num(c.missing)}
                  </span>
                </div>
                <Form action={reviewShortage.bind(null, businessId, c.id)}>
                  <TextField
                    name="reason"
                    label={t('shop.offline.note')}
                    required
                    maxLength={300}
                  />
                  <SubmitButton variant="secondary">{t('shop.offline.resolve')}</SubmitButton>
                </Form>
              </Card>
            ))}
          </Section>
        </div>
      )}
      {active && (
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <ButtonLink href={'/app/till/offline?branch=' + branch.id + '&shift=' + shiftId}>
            {t('shop.offline.title')}
          </ButtonLink>
          {desk.hasQueue && <p>{t('shop.offline.warning')}</p>}
        </div>
      )}
      {!desk && <Card className="max-w-lg">{opening}</Card>}
      {desk && (
        <>
          <div className="print:hidden">
            <form className="flex flex-wrap items-end gap-3">
              {context}
              <TextField label={w.number} name="receipt" required kind="number" />
              <Button type="submit" variant="secondary">
                {w.lookup}
              </Button>
            </form>
            {query.receipt && !receipt && <p>{w.none}</p>}
          </div>
          {receipt && (
            <Card className="max-w-2xl print:border-0">
              <Section
                title={w.receipt + ' ' + num(receipt.number)}
                actions={
                  <div className="print:hidden">
                    <PrintButton>{t('shop.labels.print')}</PrintButton>
                  </div>
                }
              >
                <strong>
                  {receipt.business.name} · {branch.name}
                </strong>
                <DateText value={receipt.createdAt} zone={zone} t={t} withTime />
                {receipt.lines.map((l) => (
                  <div key={l.id}>
                    <div className={row}>
                      <span>
                        {l.title} × {num(l.quantity)}
                      </span>
                      <bdi>{money(l.total)}</bdi>
                    </div>
                    {active && canReturn && l.returned < l.quantity && (
                      <details className="py-2 print:hidden">
                        <summary className="cursor-pointer">{w.back}</summary>
                        <Form
                          action={act({
                            kind: 'return',
                            id: receipt.id,
                            lineId: l.id,
                            version: receipt.version,
                            number: receipt.number,
                          })}
                        >
                          <TextField name="quantity" label={w.qty} kind="number" required />
                          <TextField label={w.why} name="reason" required />
                          <SelectField
                            label={w.method}
                            name="method"
                            options={methods.map((value) => ({ value, label: w[value] }))}
                          />
                          <SelectField
                            label={w.restock}
                            name="restock"
                            options={['no', 'yes'].map((value) => ({
                              value,
                              label: value === 'yes' ? w.yes : w.no,
                            }))}
                          />
                          <SubmitButton variant="danger">{w.back}</SubmitButton>
                        </Form>
                      </details>
                    )}
                  </div>
                ))}
                {amount(w.total, receipt.total)}
                {receipt.payments.map((p) => (
                  <div key={p.method}>
                    {amount(w[p.method as (typeof methods)[number]], p.amount)}
                  </div>
                ))}
                {amount(w.refunded, receipt.refunded)}
                <div className="print:hidden">
                  <ButtonLink href={url}>{w.next}</ButtonLink>
                </div>
              </Section>
            </Card>
          )}
          {active && (
            <div className="grid min-w-0 gap-5 lg:grid-cols-2 print:hidden">
              <Section title={w.items}>
                <form className="flex flex-wrap items-end gap-3">
                  {context}
                  <input type="hidden" name="sale" value={sale} />
                  <TextField label={w.search} name="q" defaultValue={desk.q} />
                  <Button type="submit">{w.find}</Button>
                </form>
                <div>
                  {!desk.matches.length && w.none}
                  {desk.matches.map((v) => (
                    <div key={v.id} className={row}>
                      <div className="grid gap-1">
                        <strong>{v.name}</strong>
                        <span className="text-sm text-secondary">
                          <bdi>{v.sku}</bdi> {v.stock !== null && w.stock + ' ' + num(v.stock)}
                        </span>
                        <bdi>{money(v.price)}</bdi>
                      </div>
                      {v.stock !== 0 && edit(v.id, 1)}
                    </div>
                  ))}
                </div>
              </Section>
              <Card className="self-start">
                <Section title={w.basket}>
                  {!desk.current ? (
                    <p>{w.empty}</p>
                  ) : (
                    <>
                      {desk.basket.lines.map((l) => (
                        <div className={row} key={l.variantId}>
                          <div>
                            <strong>
                              {l.title} × {num(l.quantity)}
                            </strong>
                            <p>{money(l.total)}</p>
                          </div>
                          {edit(l.variantId, -1)}
                        </div>
                      ))}
                      {desk.basket.gone.map((id) => (
                        <div className={row} key={id}>
                          {w.none}
                          {edit(id, -1)}
                        </div>
                      ))}
                      {amount(w.total, desk.basket.total)}
                      <p className="text-sm text-secondary">{w.split}</p>
                      <Form
                        key={sale + ':' + desk.current.version}
                        action={act({ kind: 'sell', total: String(desk.basket.total) })}
                      >
                        {methods.map((m) => (
                          <div key={m}>{input(m, w[m], false)}</div>
                        ))}
                        <SubmitButton>{w.pay}</SubmitButton>
                      </Form>
                      <ButtonLink href={url} variant="secondary">
                        {w.hold}
                      </ButtonLink>
                    </>
                  )}
                </Section>
              </Card>
              {desk.held.length > 0 && (
                <Section title={w.held} text={w.hint}>
                  {desk.held
                    .filter((h) => h.sale !== sale)
                    .map((h) => (
                      <TextLink key={h.sale} href={url + '&sale=' + h.sale}>
                        {w.resume} · <bdi>{h.sale.slice(0, 8)}</bdi> ·{' '}
                        {num(h.lines.reduce((n, l) => n + l.quantity, 0))}
                      </TextLink>
                    ))}
                </Section>
              )}
            </div>
          )}
          <div className={receipt ? 'print:hidden' : ''}>
            <Section title={active ? w.ledger : w.report}>
              {!active && (
                <Card>
                  {amount(w.expected, desk.shift.expected!)}
                  {amount(w.counted, desk.shift.counted!)}
                  {amount(w.diff, desk.shift.counted! - desk.shift.expected!)}
                </Card>
              )}
              <ol>
                {desk.entries.map((e) => (
                  <li key={e.id} className={row}>
                    <span>
                      {num(e.position)} ·{' '}
                      {w[e.kind as 'opening' | 'closing' | 'in' | 'out' | 'sale' | 'return']} ·{' '}
                      {w[e.method as (typeof methods)[number]]}
                    </span>
                    {e.order && (
                      <TextLink href={url + '&receipt=' + e.order.number}>
                        {w.receipt} {num(e.order.number)}
                      </TextLink>
                    )}
                    <bdi>{money(e.amount)}</bdi>
                  </li>
                ))}
              </ol>
              {active && canClose && (
                <div className="grid gap-4 lg:grid-cols-3 print:hidden">
                  {(['in', 'out', 'close'] as const).map((kind) => (
                    <Card key={kind}>
                      <Form action={act({ kind })}>
                        {input('amount', kind === 'close' ? w.counted : w[kind])}
                        <SubmitButton variant={kind === 'close' ? 'primary' : 'secondary'}>
                          {w[kind]}
                        </SubmitButton>
                      </Form>
                    </Card>
                  ))}
                </div>
              )}
            </Section>
          </div>
        </>
      )}
      <div className="grid gap-4 print:hidden">
        {desk && (
          <details>
            <summary className="cursor-pointer">{w.open}</summary>
            {opening}
          </details>
        )}
        {shifts.length > 0 && (
          <Section title={w.shifts}>
            {shifts.map((h) => (
              <TextLink key={h.id} href={'/app/till?branch=' + branch.id + '&shift=' + h.id}>
                {h.till.name} · <DateText value={h.openedAt} zone={zone} withTime t={t} /> ·{' '}
                {h.closedAt ? w.closed : w.active}
              </TextLink>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}
