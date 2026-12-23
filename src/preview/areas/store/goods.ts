import { compare, money, type Money } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { business, shop, store } from '@/messages/preview';
import {
  fa,
  products,
  startStock,
  toman,
  type ColourId,
  type Product,
  type ProductId,
} from '../../business/data';
import { fill } from '../../parts/text';

export type Piece = { product: ProductId; row: ColourId; column: string };
export type Line = Piece & { count: number };

export const SHOP_NAME = shop.name;
export const colourName = (row: ColourId): string => business.products.colours[row];
export const productOf = (id: ProductId): Product => products.find((one) => one.id === id)!;
export const samePiece = (one: Piece, other: Piece): boolean =>
  one.product === other.product && one.row === other.row && one.column === other.column;
export const pieceKey = ({ product, row, column }: Piece): string => `${product}-${row}-${column}`;
export const pieceName = ({ product, row, column }: Piece): string =>
  fill(business.products.piece, fa, {
    product: productOf(product).name,
    colour: colourName(row),
    size: sizeName(column),
  });
/** ۴۰, but XL stays XL. */
export const sizeName = (column: string): string => localDigits(column, 'fa');

export const stockOf = ({ product, row, column }: Piece): number =>
  startStock[product][row]?.[column]?.stock ?? 0;
/** Every piece of a product has the same price here. */
export function priceOf(id: ProductId): Money {
  const { rows, columns } = productOf(id);
  return startStock[id][rows[0]!]![columns[0]!]!.price;
}

export const times = ({ amount }: Money, count: number): Money =>
  money(amount * BigInt(count), 'IRR');
export const totalOf = (lines: readonly Line[]): Money =>
  money(
    lines.reduce((sum, { product, count }) => sum + times(priceOf(product), count).amount, 0n),
    'IRR',
  );
const FREE_FROM = toman(3_000_000);
export const sendingFor = (goods: Money): Money =>
  compare(goods, FREE_FROM) >= 0 ? toman(0) : toman(90_000);

export const longName = (id: ProductId): string =>
  fill(store.list.long, fa, { name: productOf(id).name });

/** The number on the label: product, colour and size, each from 1. */
export const pieces: readonly (Piece & { code: string })[] = products.flatMap(
  ({ id, rows, columns }, p) =>
    rows.flatMap((row, r) =>
      columns
        .map((column, c) => ({ product: id, row, column, code: `${p + 1}${r + 1}${c + 1}0` }))
        .filter(({ column }) => startStock[id][row]?.[column]),
    ),
);
