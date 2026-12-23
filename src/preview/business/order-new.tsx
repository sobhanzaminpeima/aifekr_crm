'use client';

import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { VariantGrid } from '@/components/products/variant-grid';
import { addressOf, type VariantChange } from '@/components/products/variants';
import { Button, TextLink } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { MixedText } from '@/components/ui/values';
import { add, money } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import {
  BEST_SELLER,
  fa,
  moneyText,
  wants,
  type OrderLine,
  type Person,
  type ProductId,
} from './data';
import { AddPerson } from './forms';
import { Page } from './gate';
import { gridOf } from './products';
import { useBusiness } from './store';

const text = business.orders;
const SHOWN = 6;

/** Two short steps: for whom, then how many of each. What a message has said is already filled in. */
export function NewOrder() {
  const { personOf, query } = useBusiness();
  const person = personOf(query.get('person') ?? '');
  return (
    <Page title={text.make} text={person ? <ForWhom person={person} /> : undefined}>
      {person ? <Pieces key={person.id} person={person} /> : <Who />}
    </Page>
  );
}

function ForWhom({ person }: { person: Person }) {
  const { to } = useBusiness();
  return (
    <span className="flex flex-wrap items-center gap-x-4">
      {fill(text.forWhom, fa, { name: person.name })}
      <TextLink
        href={to('orders', 'new')}
        className="inline-flex min-h-control items-center text-sm"
      >
        {text.change}
      </TextLink>
    </span>
  );
}

function Who() {
  const { persons, words, to, pieceText } = useBusiness();
  const [search, setSearch] = useState('');
  const found = persons
    .filter(({ name }) => searchText(name).includes(searchText(search)))
    // Who has asked for something comes first.
    .sort((one, other) => Number(!wants[one.id]) - Number(!wants[other.id]));
  return (
    <div className="grid max-w-xl gap-4">
      {persons.length > 0 && (
        <TextField
          name="who"
          required
          label={text.who}
          placeholder={text.whoHint}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
        />
      )}
      {found.length > 0 ? (
        <ul className="divide-y divide-border">
          {found.slice(0, SHOWN).map((person) => {
            const want = wants[person.id];
            return (
              <li key={person.id}>
                <NextLink
                  href={to('orders', 'new', { person: person.id })}
                  className="flex min-h-14 items-center gap-3 py-2 hover:text-accent"
                >
                  <span className="min-w-0 grow">
                    <span className="block font-medium">{person.name}</span>
                    <span className="block text-sm text-secondary">
                      <MixedText>
                        {want ? fill(text.wants, fa, { what: pieceText(want) }) : person.city}
                      </MixedText>
                    </span>
                  </span>
                  <ChevronLeft
                    aria-hidden
                    className="size-4 shrink-0 text-muted ltr:-scale-x-100"
                  />
                </NextLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-secondary">
          {persons.length > 0
            ? text.whoNone
            : fill(business.people.emptyTitle, fa, { one: words.one })}
        </p>
      )}
      <div>
        <AddPerson trigger={<Button>{words.add}</Button>} />
      </div>
    </div>
  );
}

function Pieces({ person }: { person: Person }) {
  const router = useRouter();
  const toast = useToast();
  const { stock, products, pieceText, addOrder, to } = useBusiness();
  const want = wants[person.id];
  const [chosen, setChosen] = useState<ProductId>(want?.product ?? BEST_SELLER);
  const product = products.find(({ id }) => id === chosen)!;
  const cells = stock[chosen]!;
  const linesOf = (changes: readonly VariantChange[]): OrderLine[] =>
    changes.map(({ row, column, value }) => ({
      product: chosen,
      row: row as OrderLine['row'],
      column,
      count: value as number,
    }));
  const totalOf = (lines: readonly OrderLine[]) =>
    lines.reduce(
      (sum, { row, column, count }) => {
        const { price } = cells[row]![column]!;
        return add(sum, money(price.amount * BigInt(count), price.currency));
      },
      money(0n, 'IRR'),
    );
  const left = want && stock[want.product]![want.row]![want.column]!.stock;
  const known = want?.product === chosen && left! >= want.count ? want : undefined;
  return (
    <div className="grid gap-5">
      <div className="max-w-sm">
        <SelectField
          name="product"
          required
          label={text.product}
          value={chosen}
          options={products.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={(event) => setChosen(event.target.value as ProductId)}
        />
      </div>
      <p className="max-w-prose text-sm text-secondary">
        <MixedText>
          {known ? fill(text.asked, fa, { what: pieceText(known) }) : text.howMany}
        </MixedText>
      </p>
      <VariantGrid
        key={chosen}
        {...gridOf(product)}
        cells={cells}
        fields={['count']}
        initial={
          known && {
            [addressOf('count', known.row, known.column)]: formatNumber(known.count, 'fa'),
          }
        }
        docked
        saveLabel={text.save}
        summary={(changes) => {
          const lines = linesOf(changes);
          return fill(text.summary, fa, {
            count: lines.reduce((sum, { count }) => sum + count, 0),
            amount: moneyText(totalOf(lines)),
          });
        }}
        onSave={async (changes) => {
          const lines = linesOf(changes);
          const code = addOrder(person.id, lines, totalOf(lines));
          toast({ text: fill(text.saved, fa, { code, name: person.name }) });
          router.push(to('orders', code));
        }}
      />
    </div>
  );
}
