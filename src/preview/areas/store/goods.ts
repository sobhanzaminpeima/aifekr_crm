import { compare, money, type Money } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { business, shop, store, till } from '@/messages/preview';
import { fa, products, startStock, toman, type ColourId, type KnownId } from '../../business/data';
import { fill } from '../../parts/text';

export type GroupId = Exclude<keyof typeof till.groups, 'all'>;
export type Shape = 'coat' | 'shirt' | 'hoodie' | 'jeans' | 'tee' | 'skirt' | 'scarf' | 'bag';
export type Good = {
  id: string;
  name: string;
  group: GroupId;
  shape: Shape;
  rows: readonly ColourId[];
  columns: readonly string[];
  price: Money;
  stockOf: (row: string, column: string) => number | undefined;
};

/** The four products of the online shop; the business area counts their stock. */
const first: Record<KnownId, [GroupId, Shape]> = {
  ava: ['coats', 'coat'],
  satin: ['tops', 'shirt'],
  hoodie: ['knits', 'hoodie'],
  jeans: ['bottoms', 'jeans'],
};
const online: readonly Good[] = products.map(({ id, name, rows, columns }) => {
  const [group, shape] = first[id];
  const cells = startStock[id];
  return {
    id,
    name,
    group,
    shape,
    rows,
    columns,
    // Every piece of a product has the same price here.
    price: cells[rows[0]!]![columns[0]!]!.price,
    stockOf: (row, column) => cells[row]?.[column]?.stock,
  };
});

const SIZES = ['36', '38', '40', '42', '44'] as const;
const ONE = ['one'] as const;
type Rest = [GroupId, Shape, readonly ColourId[], price: number];
const shelf: Record<keyof typeof till.goods, Rest> = {
  nila: ['coats', 'coat', ['olive', 'cream'], 1_690_000],
  crepe: ['coats', 'coat', ['black', 'navy'], 1_980_000],
  wool: ['coats', 'coat', ['grey', 'black'], 3_450_000],
  rain: ['coats', 'coat', ['cream', 'navy'], 2_760_000],
  blazer: ['coats', 'coat', ['navy', 'black'], 2_390_000],
  stripe: ['tops', 'shirt', ['white', 'navy'], 890_000],
  silk: ['tops', 'shirt', ['cream', 'green'], 1_540_000],
  linenTop: ['tops', 'tee', ['olive', 'white'], 620_000],
  tee: ['tops', 'tee', ['white', 'black', 'grey'], 480_000],
  check: ['tops', 'shirt', ['green', 'navy'], 980_000],
  flare: ['bottoms', 'jeans', ['black', 'cream'], 1_180_000],
  easy: ['bottoms', 'jeans', ['olive', 'cream'], 940_000],
  pleat: ['bottoms', 'skirt', ['green', 'black'], 1_120_000],
  denim: ['bottoms', 'skirt', ['navy'], 860_000],
  home: ['bottoms', 'jeans', ['grey', 'navy'], 540_000],
  polo: ['knits', 'hoodie', ['cream', 'black'], 1_260_000],
  cardigan: ['knits', 'coat', ['grey', 'olive'], 1_480_000],
  sweat: ['knits', 'hoodie', ['navy', 'grey'], 1_090_000],
  vest: ['knits', 'tee', ['olive', 'cream'], 790_000],
  scarf: ['small', 'scarf', ['cream', 'olive', 'black'], 320_000],
  square: ['small', 'scarf', ['green', 'navy'], 890_000],
  hat: ['small', 'bag', ['grey', 'black'], 260_000],
  tote: ['small', 'bag', ['cream', 'black'], 450_000],
  belt: ['small', 'scarf', ['black'], 380_000],
};
/** Looks like a real shelf and is the same at every load. */
const someStock = (good: number, row: number, column: number) =>
  (good * 5 + row * 7 + column * 3) % 11;
const others: readonly Good[] = (Object.keys(shelf) as (keyof typeof shelf)[]).map((id, index) => {
  const [group, shape, rows, price] = shelf[id];
  const columns = group === 'small' ? ONE : SIZES;
  return {
    id,
    name: till.goods[id],
    group,
    shape,
    rows,
    columns,
    price: toman(price),
    stockOf: (row, column) =>
      someStock(
        index,
        rows.indexOf(row as ColourId),
        (columns as readonly string[]).indexOf(column),
      ),
  };
});
/** Everything that the shop sells at the counter. */
export const catalogue: readonly Good[] = [...online, ...others];

export type Piece = { product: string; row: ColourId; column: string };
export type Line = Piece & { count: number };

export const SHOP_NAME = shop.name;
export const colourName = (row: ColourId): string => business.products.colours[row];
export const productOf = (id: string): Good => catalogue.find((one) => one.id === id)!;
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
export const sizeName = (column: string): string =>
  column === ONE[0] ? till.oneSize : localDigits(column, 'fa');

export const stockOf = ({ product, row, column }: Piece): number =>
  productOf(product).stockOf(row, column) ?? 0;
export const priceOf = (id: string): Money => productOf(id).price;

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

export const longName = (id: string): string =>
  fill(store.list.long, fa, { name: productOf(id).name });

/** The number on the label: product, colour and size, each from 1. */
export const pieces: readonly (Piece & { code: string })[] = catalogue.flatMap(
  ({ id, rows, columns, stockOf: has }, p) =>
    rows.flatMap((row, r) =>
      columns
        .map((column, c) => ({ product: id, row, column, code: `${p + 1}${r + 1}${c + 1}0` }))
        .filter(({ column }) => has(row, column) !== undefined),
    ),
);
