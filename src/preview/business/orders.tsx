'use client';

import { MessageSquare, PackagePlus } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { business } from '@/messages/preview';
import { ZONE } from '../data';
import { fill } from '../parts/text';
import { fa, type Order, type OrderStep } from './data';
import { Missing, Page } from './gate';
import { useBusiness } from './store';

const text = business.orders;
const tones: Record<OrderStep, BadgeTone> = { new: 'warning', paid: 'info', sent: 'success' };
const after: Partial<Record<OrderStep, OrderStep>> = { new: 'paid', paid: 'sent' };

const Step = ({ step }: { step: OrderStep }) => (
  <Badge tone={tones[step]}>{text.steps[step]}</Badge>
);

const NewOrder = () => {
  const { to } = useBusiness();
  return (
    <ButtonLink variant="primary" href={to('orders', 'new')}>
      <PackagePlus aria-hidden />
      {text.make}
    </ButtonLink>
  );
};

export function Orders() {
  const t = useT();
  const { orders, nameOf, to } = useBusiness();
  const { columns } = text;
  return (
    <Page
      title={business.screens.orders}
      actions={<NewOrder />}
      empty={
        orders.length === 0 && {
          title: text.emptyTitle,
          text: text.emptyText,
          action: <NewOrder />,
        }
      }
    >
      <Table
        caption={text.caption}
        rows={orders}
        rowKey={({ code }) => code}
        columns={[
          {
            key: 'code',
            header: columns.code,
            cell: ({ code }) => (
              <TextLink
                href={to('orders', code)}
                className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
              >
                <Ltr>{code}</Ltr>
              </TextLink>
            ),
          },
          { key: 'who', header: columns.who, cell: ({ person }) => nameOf(person) },
          { key: 'step', header: columns.step, cell: ({ step }) => <Step step={step} /> },
          {
            key: 'total',
            header: columns.total,
            numeric: true,
            cell: ({ total }) => <MoneyText value={total} t={t} />,
          },
        ]}
      />
    </Page>
  );
}

export function OrderPage({ code }: { code: string }) {
  const { orders, to, state } = useBusiness();
  const order = orders.find((one) => one.code === code);
  if (!order && state !== 'loading' && state !== 'error' && state !== 'forbidden') {
    return <Missing back={to('orders')} label={text.backToList} />;
  }
  return (
    <Page title={fill(text.title, fa, { code })} ownTitle>
      {order && <OneOrder order={order} />}
    </Page>
  );
}

function OneOrder({ order }: { order: Order }) {
  const t = useT();
  const toast = useToast();
  const { nameOf, to, setStep, talks, products, stock } = useBusiness();
  const { code, person, step, lines, total, at } = order;
  const next = after[step];
  const { line: columns } = text;
  const [before, rest] = text.title.split('{code}');

  function go(to: OrderStep) {
    setStep(code, to);
    toast({
      text: fill(text.moved, fa, { code, step: text.steps[to] }),
      action: { label: t('ui.undo'), onSelect: () => setStep(code, step) },
    });
  }
  return (
    <div className="grid max-w-3xl gap-8">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl lg:text-2xl">
            {before}
            <Ltr>{code}</Ltr>
            {rest}
          </h1>
          <Step step={step} />
        </div>
        <p className="flex flex-wrap items-center gap-x-3 text-secondary">
          <TextLink
            href={to('customers', person)}
            className="inline-flex min-h-control items-center"
          >
            {nameOf(person)}
          </TextLink>
          <DateText value={at} zone={ZONE} t={fa} withTime />
        </p>
      </header>
      <section
        aria-label={text.nextLabel}
        className="flex flex-wrap items-center gap-2 border-y border-border py-4"
      >
        {next ? (
          <Button variant="primary" onClick={() => go(next)}>
            {text.next[step as keyof typeof text.next]}
          </Button>
        ) : (
          <p className="me-auto text-secondary">{text.finished}</p>
        )}
        {talks.some(({ id }) => id === person) && (
          <ButtonLink href={to('messages', person)}>
            <MessageSquare aria-hidden />
            {business.person.write}
          </ButtonLink>
        )}
      </section>
      <section className="grid gap-3">
        <h2 className="text-lg">{text.lines}</h2>
        <Table
          caption={text.lines}
          rows={lines.map((line, index) => ({ ...line, index }))}
          rowKey={({ index }) => String(index)}
          columns={[
            {
              key: 'what',
              header: columns.what,
              cell: ({ product, row }) => (
                <>
                  {products.find(({ id }) => id === product)!.name}،{' '}
                  {business.products.colours[row]}
                </>
              ),
            },
            {
              key: 'size',
              header: columns.size,
              cell: ({ column }) => <bdi>{sizeText(column)}</bdi>,
            },
            {
              key: 'count',
              header: columns.count,
              numeric: true,
              cell: ({ count }) => <NumberText value={count} t={fa} />,
            },
            {
              key: 'price',
              header: columns.price,
              numeric: true,
              cell: ({ product, row, column, count }) => {
                const { price } = stock[product]![row]![column]!;
                return (
                  <MoneyText value={{ ...price, amount: price.amount * BigInt(count) }} t={t} />
                );
              },
            },
          ]}
        />
        <p className="flex justify-between gap-4 px-3 text-md">
          <span>{text.total}</span>
          <strong className="font-bold">
            <MoneyText value={total} t={t} />
          </strong>
        </p>
      </section>
      <p>
        <TextLink href={to('orders')} className="inline-flex min-h-control items-center">
          {text.backToList}
        </TextLink>
      </p>
    </div>
  );
}

const sizeText = (size: string) =>
  Number.isNaN(Number(size)) ? size : new Intl.NumberFormat('fa').format(Number(size));
