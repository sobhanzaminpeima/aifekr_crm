'use client';

import { useState } from 'react';
import { VariantGrid } from '@/components/products/variant-grid';
import type { VariantCells, VariantChange } from '@/components/products/variants';
import { FileDrop } from '@/components/ui/file-drop';
import { MoneyField } from '@/components/ui/money-field';
import { useT } from '@/lib/i18n/client';
import { money, type Money } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { groups, shop } from '@/messages/preview';
import { amounts } from '../data';
import { fill } from '../parts/text';
import { swatches } from '../samples';
import type { GroupProps } from './group-page';

const text = groups.order;
const SIZES = ['36', '38', '40', '42', '44'];
const LARGE = money(987_654_321_098_765n, 'IRR');
const MB = 1024 * 1024;

const start: VariantCells = Object.fromEntries(
  Object.keys(text.rows).map((row, r) => [
    row,
    Object.fromEntries(
      SIZES.map((size, c) => [
        size,
        row === 'navy' && size === '44'
          ? undefined
          : {
              stock: (r * 7 + c * 3) % 11,
              price: money(18_900_000n + BigInt(r) * 500_000n, 'IRR'),
            },
      ]),
    ),
  ]),
);

const applied = (cells: VariantCells, changes: readonly VariantChange[]): VariantCells =>
  changes.reduce<VariantCells>((now, { row, column, field, value }) => {
    const cell = now[row]?.[column];
    return cell ? { ...now, [row]: { ...now[row], [column]: { ...cell, [field]: value } } } : now;
  }, cells);

export function OrderGroup({ state, load }: GroupProps) {
  const t = useT();
  const long = state === 'long';
  const [cells, setCells] = useState(start);
  const [amount, setAmount] = useState<Money | null>(long ? LARGE : amounts.debt);
  const [photos, setPhotos] = useState<File[]>([]);
  const [sheet, setSheet] = useState<File[]>([]);
  return (
    <>
      <section className="grid gap-4">
        <h2 className="text-lg">{text.grid}</h2>
        <VariantGrid
          rows={
            state === 'empty'
              ? []
              : (Object.keys(text.rows) as (keyof typeof text.rows)[]).map((id) => ({
                  id,
                  name: long && id === 'olive' ? shop.long.name : text.rows[id],
                  colour: swatches[id],
                }))
          }
          columns={SIZES.map((id) => ({ id, name: formatNumber(Number(id), t.locale) }))}
          cells={cells}
          state={load}
          onSave={async (changes) => {
            if (long) return text.refused;
            setCells((now) => applied(now, changes));
          }}
        />
      </section>
      <section className="grid items-start gap-6 md:grid-cols-3">
        <div className="grid gap-1">
          <MoneyField
            name="amount"
            required
            label={text.amount}
            defaultValue={amount ?? undefined}
            onChange={setAmount}
          />
          <p data-part="rials" className="text-sm text-secondary">
            {amount && fill(text.read, t, { rials: formatNumber(amount.amount, t.locale) })}
          </p>
        </div>
        <FileDrop
          name="photos"
          label={text.photo}
          kinds={['image']}
          maxBytes={5 * MB}
          max={3}
          files={photos}
          onChange={setPhotos}
        />
        <FileDrop
          name="sheet"
          required
          label={text.sheet}
          kinds={['sheet']}
          maxBytes={MB}
          files={sheet}
          onChange={setSheet}
          disabled={state === 'forbidden'}
        />
      </section>
    </>
  );
}
