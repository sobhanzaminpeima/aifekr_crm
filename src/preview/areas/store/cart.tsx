'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import NextLink from 'next/link';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { useToast } from '@/components/ui/toast';
import { MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { add } from '@/lib/money';
import { store } from '@/messages/preview';
import { fa } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { hrefOf } from '../names';
import { usePlace } from '../use-place';
import { pieceKey, pieceName, priceOf, sendingFor, times, totalOf, type Line } from './goods';
import { Picture } from './picture';
import { useCart } from './store';

const text = store.cart;

export function StoreCart() {
  const t = useT();
  const { load } = usePlace();
  const { lines } = useCart();
  const [told, setTold] = useState(false);
  const goods = totalOf(lines);
  const sending = sendingFor(goods);
  return (
    <PageBody
      state={load}
      title={text.title}
      empty={
        lines.length === 0 && {
          title: text.emptyTitle,
          text: text.emptyText,
          action: (
            <ButtonLink variant="primary" href={hrefOf('shop')}>
              {text.look}
            </ButtonLink>
          ),
        }
      }
    >
      <div className="grid grid-cols-1 gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ul className="divide-y divide-border border-y border-border">
          {lines.map((line) => (
            <CartLine key={pieceKey(line)} line={line} />
          ))}
        </ul>
        <section className="grid content-start gap-4">
          <dl className="grid gap-2">
            <div className="flex flex-wrap justify-between gap-x-4">
              <dt className="text-secondary">{text.goods}</dt>
              <dd>
                <MoneyText value={goods} t={t} />
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4">
              <dt className="text-secondary">{text.sending}</dt>
              <dd>{sending.amount === 0n ? text.free : <MoneyText value={sending} t={t} />}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 border-t border-border pt-3 text-md font-bold">
              <dt>{text.total}</dt>
              <dd>
                <MoneyText value={add(goods, sending)} t={t} />
              </dd>
            </div>
          </dl>
          <Button variant="primary" onClick={() => setTold(true)} className="w-full">
            {text.next}
          </Button>
          <p role="status" className="text-sm">
            {told ? text.nextText : text.noAccount}
          </p>
        </section>
      </div>
    </PageBody>
  );
}

function CartLine({ line }: { line: Line }) {
  const t = useT();
  const toast = useToast();
  const { leftOf, setCount } = useCart();
  const { product, row, count } = line;
  const name = pieceName(line);
  const last = count === 1;
  return (
    <li className="flex flex-wrap gap-4 py-4">
      <NextLink
        href={`/preview/shop/${product}`}
        aria-hidden
        tabIndex={-1}
        className="grid h-24 w-18 shrink-0 place-items-center rounded-md bg-surface-2"
      >
        <Picture product={product} colour={row} className="h-20" />
      </NextLink>
      <div className="grid min-w-0 grow basis-40 content-between gap-2">
        <div className="flex flex-wrap justify-between gap-x-4">
          <NextLink href={`/preview/shop/${product}`} className="font-medium hover:text-accent">
            {name}
          </NextLink>
          <MoneyText value={times(priceOf(product), count)} t={t} />
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            label={fill(last ? text.remove : text.less, fa, { name })}
            icon={last ? <Trash2 aria-hidden /> : <Minus aria-hidden />}
            onClick={() => {
              setCount(line, count - 1);
              if (!last) return;
              toast({
                text: fill(text.removed, fa, { name }),
                action: { label: fa('ui.undo'), onSelect: () => setCount(line, 1) },
              });
            }}
          />
          <span className="min-w-8 text-center">
            <NumberText value={count} t={t} />
          </span>
          <IconButton
            label={fill(text.more, fa, { name })}
            icon={<Plus aria-hidden />}
            disabled={leftOf(line) <= 0}
            onClick={() => setCount(line, count + 1)}
          />
        </div>
        {leftOf(line) <= 0 && <p className="text-sm text-secondary">{store.product.limit}</p>}
      </div>
    </li>
  );
}
