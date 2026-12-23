'use client';

import { Ruler } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { OptionPicker } from '@/components/products/option-picker';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Dialog } from '@/components/ui/overlay';
import { Skeleton } from '@/components/ui/skeleton';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { formatNumber } from '@/lib/text/digits';
import { store } from '@/messages/preview';
import { fa, type ColourId, type KnownId } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { swatches } from '../../samples';
import { hrefOf } from '../names';
import { usePlace } from '../use-place';
import { colourName, longName, pieceName, priceOf, productOf, sizeName, stockOf } from './goods';
import { Picture } from './picture';
import { useCart } from './store';

const text = store.product;
/** From here on the number is worth saying. */
const FEW = 3;

export function StoreProduct({ id }: { id: KnownId }) {
  const { state, load } = usePlace();
  const product = productOf(id);
  return (
    <PageBody
      state={load}
      title={product.name}
      ownTitle
      loading={
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-12">
          <Skeleton className="aspect-square w-full lg:aspect-4/5" />
          <div className="grid content-start gap-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-28 w-full" />
          </div>
        </div>
      }
    >
      <Choose key={state} id={id} name={state === 'busy' ? longName(id) : product.name} />
    </PageBody>
  );
}

function Choose({ id, name }: { id: KnownId; name: string }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const sold = usePlace().state === 'sold';
  const { leftOf, countOf, setCount } = useCart();
  const { rows, columns } = productOf(id);
  const [colour, setColour] = useState<ColourId>(rows[0]!);
  const [size, setSize] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const choice = useRef<HTMLDivElement>(null);

  const inStock = (column: string, row = colour) =>
    sold ? 0 : stockOf({ product: id, row, column });
  const noneOf = (row: ColourId) => columns.every((column) => inStock(column, row) === 0);
  const piece = size === undefined ? undefined : { product: id, row: colour, column: size };
  const stock = size === undefined ? undefined : inStock(size);

  function add() {
    if (!piece) {
      setProblem(text.sizeProblem);
      choice.current?.querySelector<HTMLElement>('input:not(:disabled)')?.focus();
      return;
    }
    if (leftOf(piece) <= 0) return setProblem(text.limit);
    setProblem(undefined);
    setCount(piece, countOf(piece) + 1);
    toast({
      text: fill(text.added, fa, { name: pieceName(piece) }),
      action: { label: text.seeCart, onSelect: () => router.push(hrefOf('cart')) },
    });
  }

  return (
    <div className="grid gap-4 max-lg:-mt-2 lg:grid-cols-2 lg:gap-12">
      <div className="grid h-40 place-items-center rounded-lg bg-surface-2 lg:h-auto lg:min-h-136">
        <Picture
          product={id}
          colour={colour}
          label={fill(text.picture, fa, { name: productOf(id).name, colour: colourName(colour) })}
          className="h-36 w-full lg:h-120"
        />
      </div>
      <div className="grid min-w-0 content-start gap-4 lg:gap-6">
        <header className="grid gap-1 max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-baseline max-lg:gap-x-4">
          <h1 className="text-xl lg:text-2xl">{name}</h1>
          <p className="text-lg font-bold">
            <MoneyText value={priceOf(id)} t={t} />
          </p>
        </header>
        {sold && (
          <div className="rounded-md bg-surface-2 p-4">
            <p className="font-bold">{text.allSold}</p>
            <p className="text-sm">{text.allSoldText}</p>
          </div>
        )}
        <OptionPicker
          label={text.colour}
          value={colour}
          options={rows.map((row) => ({
            value: row,
            name: colourName(row),
            colour: swatches[row],
            none: noneOf(row),
          }))}
          onChange={(next) => {
            const row = next as ColourId;
            setColour(row);
            setProblem(undefined);
            // The size stays, if this colour has it too.
            if (size !== undefined && inStock(size, row) === 0) setSize(undefined);
          }}
        />
        <div ref={choice} className="grid justify-items-start gap-2">
          <OptionPicker
            label={text.size}
            value={size}
            error={problem}
            options={columns.map((column) => ({
              value: column,
              name: sizeName(column),
              none: inStock(column) === 0,
            }))}
            onChange={(next) => {
              setSize(next);
              setProblem(undefined);
            }}
          />
          <div className="flex min-h-control w-full flex-wrap items-center justify-between gap-x-4">
            <p role="status" className="text-sm text-secondary">
              {stock !== undefined &&
                (stock <= FEW ? fill(text.left, fa, { count: stock }) : text.ready)}
            </p>
            <SizeGuide columns={columns} />
          </div>
        </div>
        {/* Always in reach of the thumb on a phone. */}
        <div className="tall:sticky bottom-0 -mx-4 border-t border-border bg-surface-1 px-4 py-3 lg:static lg:mx-0 lg:border-0 lg:p-0">
          {sold ? (
            <ButtonLink href={hrefOf('shop')} className="w-full">
              {text.others}
            </ButtonLink>
          ) : (
            <Button variant="primary" onClick={add} className="w-full">
              {text.add}
            </Button>
          )}
        </div>
        <section className="grid gap-2 border-t border-border pt-6 text-sm">
          <h2 className="text-md">{text.about}</h2>
          <p>{text.details[id]}</p>
          <p>
            <TextLink href="#rules" className="inline-flex min-h-control items-center">
              {store.rules}
            </TextLink>
          </p>
        </section>
      </div>
    </div>
  );
}

function SizeGuide({ columns }: { columns: readonly string[] }) {
  const { guideColumns } = text;
  const number = (value: number) => formatNumber(value, 'fa');
  return (
    <Dialog
      title={text.guide}
      description={text.guideText}
      trigger={
        <Button variant="quiet" className="-me-4 lg:-ms-4">
          <Ruler aria-hidden />
          {text.guide}
        </Button>
      }
    >
      <Table
        caption={text.guide}
        rows={columns.map((size, index) => ({ size, index }))}
        rowKey={({ size }) => size}
        columns={[
          { key: 'size', header: guideColumns.size, cell: ({ size }) => sizeName(size) },
          { key: 'chest', header: guideColumns.chest, cell: ({ index }) => number(88 + index * 4) },
          { key: 'waist', header: guideColumns.waist, cell: ({ index }) => number(70 + index * 4) },
          {
            key: 'length',
            header: guideColumns.length,
            cell: ({ index }) => number(102 + index),
          },
        ]}
      />
    </Dialog>
  );
}
