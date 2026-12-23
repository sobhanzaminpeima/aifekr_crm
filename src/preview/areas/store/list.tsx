'use client';

import NextLink from 'next/link';
import { Skeleton } from '@/components/ui/skeleton';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { store } from '@/messages/preview';
import { fa, products } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { usePlace } from '../use-place';
import { longName, priceOf } from './goods';
import { Picture } from './picture';

const text = store.list;
const gridClass = 'grid gap-x-4 @2xs:grid-cols-2 gap-y-8 lg:grid-cols-4 lg:gap-x-6';

export function StoreList() {
  const t = useT();
  const { state, load } = usePlace();
  const busy = state === 'busy';
  const shown = products.flatMap((product) =>
    (busy ? product.rows : product.rows.slice(0, 1)).map((colour) => ({ ...product, colour })),
  );
  return (
    <PageBody
      state={load}
      title={text.title}
      text={text.text}
      empty={state === 'empty' && { title: text.emptyTitle, text: text.emptyText }}
      loading={
        <div className="@container">
          <div className={gridClass}>
            {products.map(({ id }) => (
              <div key={id} className="grid gap-2">
                <Skeleton className="aspect-3/4 w-full" />
                <Skeleton className="h-5 w-3/4" />
              </div>
            ))}
          </div>
        </div>
      }
    >
      <div className="@container">
        <ul className={gridClass}>
          {shown.map(({ id, name, rows, colour }) => (
            <li key={`${id}-${colour}`}>
              <NextLink href={`/preview/shop/${id}`} className="group grid gap-2 rounded-md">
                <span className="grid aspect-3/4 place-items-center rounded-md bg-surface-2">
                  <Picture product={id} colour={colour} className="h-5/6 w-full" />
                </span>
                <span className="font-medium group-hover:text-accent">
                  {busy ? longName(id) : name}
                </span>
                <span className="flex flex-wrap justify-between gap-x-3 text-sm">
                  <MoneyText value={priceOf(id)} t={t} />
                  <span className="text-secondary">
                    {fill(text.colours, fa, { count: rows.length })}
                  </span>
                </span>
              </NextLink>
            </li>
          ))}
        </ul>
      </div>
    </PageBody>
  );
}
