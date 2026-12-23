'use client';

import { Minus, Plus } from 'lucide-react';
import {
  startTransition,
  useCallback,
  memo,
  useMemo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { TillFrame } from '@/components/shell/till-frame';
import { useOnline } from '@/components/shell/offline-line';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Dialog } from '@/components/ui/overlay';
import { Skeleton } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { MoneyText, NumberText } from '@/components/ui/values';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { formatNumber, toLatinDigits } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { till } from '@/messages/preview';
import { fa, type ColourId } from '../../business/data';
import { fill } from '../../parts/text';
import { swatches } from '../../samples';
import {
  catalogue,
  colourName,
  pieceKey,
  pieceName,
  pieces,
  priceOf,
  productOf,
  samePiece,
  SHOP_NAME,
  sizeName,
  stockOf,
  times,
  totalOf,
  type GroupId,
  type Line,
  type Piece,
} from '../store/goods';
import { Picture } from '../store/picture';
import { AreaTools } from '../tools';
import { usePlace } from '../use-place';
import { Pay } from './pay';

const SEARCH_KEY = 'F2';
const KEYS = [
  { key: SEARCH_KEY, does: till.keys.search },
  { key: 'F9', does: till.keys.pay },
  { key: 'Esc', does: till.keys.clear },
  { key: '+ −', does: till.keys.count },
];
/** Sales that wait already when the page opens without a connection. */
const WAITING = 2;
const FIRST_RECEIPT = 4821;
const GROUPS = Object.keys(till.groups) as ('all' | GroupId)[];
const gridClass = 'grid gap-2 @2xs:grid-cols-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4';

const manyLines: readonly Line[] = pieces
  .filter((piece) => stockOf(piece) > 2)
  .filter((_, index) => index % 9 === 0)
  .slice(0, 14)
  .map(({ product, row, column }, index) => ({ product, row, column, count: 1 + (index % 2) }));

export function Till() {
  const { state } = usePlace();
  // Another state is another till, so nothing of the last one stays in the basket.
  return <Counter key={state} />;
}

function Counter() {
  const t = useT();
  const { state, load } = usePlace();
  const online = useOnline();
  const offline = state === 'offline' || !online;
  const [lines, setLines] = useState<readonly Line[]>(state === 'busy' ? manyLines : []);
  const [sold, setSold] = useState<readonly Line[]>([]);
  const [waiting, setWaiting] = useState(state === 'offline' ? WAITING : 0);
  const [sales, setSales] = useState(0);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('all');
  const [notice, setNotice] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [paying, setPaying] = useState(false);
  // The touched card changes at once; the drawer is drawn after that, which takes a slow phone longer.
  const openSizes = useCallback((id: string) => startTransition(() => setOpen(id)), []);
  const field = useRef<HTMLDivElement>(null);
  const focusField = () => field.current?.querySelector('input')?.focus();

  // What waited has left as soon as the connection is back.
  const [wasOffline, setWasOffline] = useState(offline);
  if (wasOffline !== offline) {
    setWasOffline(offline);
    if (!offline && waiting > 0) {
      setNotice(fill(till.sent, fa, { count: waiting }));
      setWaiting(0);
    }
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement;
      if (document.querySelector('[role="dialog"]')) return;
      // A barcode reader types digits, wherever the focus is. They belong to the field.
      const isDigit = /^[0-9۰-۹]$/.test(event.key) && !typing && !event.ctrlKey && !event.altKey;
      if (event.key === SEARCH_KEY) event.preventDefault();
      if (event.key === SEARCH_KEY || isDigit) focusField();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const inBasket = (piece: Piece) => lines.find((one) => samePiece(one, piece))?.count ?? 0;
  const leftOf = (piece: Piece) =>
    stockOf(piece) -
    inBasket(piece) -
    sold.reduce((sum, one) => sum + (samePiece(one, piece) ? one.count : 0), 0);

  /** Adds or takes one. The last touched line is at the top, where the eye is. */
  function change(piece: Piece, step: 1 | -1) {
    const name = pieceName(piece);
    const before = inBasket(piece);
    if (step === 1 && leftOf(piece) <= 0) {
      setNotice(fill(before > 0 ? till.noMore : till.soldOut, fa, { name }));
      return;
    }
    const count = before + step;
    const line = { product: piece.product, row: piece.row, column: piece.column, count };
    setLines(
      before === 0
        ? [line, ...lines]
        : lines.flatMap((one) => (samePiece(one, piece) ? (count > 0 ? [line] : []) : [one])),
    );
    setNotice(step === 1 ? fill(till.added, fa, { name }) : undefined);
  }

  const typed = searchText(search);
  // Words look in everything, also when a group was open before.
  const found = useMemo(
    () =>
      catalogue.filter((one) =>
        typed ? searchText(one.name).includes(typed) : group === 'all' || one.group === group,
      ),
    [typed, group],
  );
  const code = pieces.find((one) => one.code === toLatinDigits(search.trim()));

  function onFieldKey(event: KeyboardEvent) {
    const last = lines[0];
    if (event.key === 'Escape') {
      setSearch('');
      setNotice(undefined);
    } else if (event.key === 'Enter' && search.trim()) {
      event.preventDefault();
      if (code) {
        change(code, 1);
        setSearch('');
      } else if (found[0]) {
        setOpen(found[0].id);
      } else {
        setNotice(fill(till.none, fa, { text: search.trim() }));
      }
    } else if (!search && last && (event.key === '+' || event.key === '-')) {
      event.preventDefault();
      change(last, event.key === '+' ? 1 : -1);
    }
  }

  const count = lines.reduce((sum, line) => sum + line.count, 0);
  const total = totalOf(lines);
  const shown = found.length > 0 ? found : code ? [productOf(code.product)] : [];
  return (
    <>
      <TillFrame
        banner={<AreaTools theme />}
        place={{ name: SHOP_NAME, detail: till.branch }}
        cashier={till.cashier}
        leave="/preview"
        count={count}
        total={total}
        offline={offline ? { waiting } : undefined}
        onPay={async () => setPaying(true)}
        basket={
          <ul className="divide-y divide-border">
            {lines.map((line) => (
              <BasketLine key={pieceKey(line)} line={line} change={change} />
            ))}
          </ul>
        }
      >
        <WithState
          t={t}
          state={load}
          forbidden={till.forbidden}
          empty={state === 'empty' && { title: till.emptyTitle, text: till.emptyText }}
          loading={
            <>
              <Skeleton className="h-11 w-full" />
              <div className={gridClass}>
                {[1, 2, 3, 4].map((one) => (
                  <Skeleton key={one} className="h-32 w-full" />
                ))}
              </div>
            </>
          }
        >
          <div className="@container grid gap-2 lg:gap-4">
            <div ref={field} onKeyDown={onFieldKey}>
              <TextField
                name="search"
                label={till.search}
                hint={till.searchHint}
                required
                autoFocus
                autoComplete="off"
                enterKeyHint="done"
                aria-keyshortcuts={SEARCH_KEY}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <p role="status" className="min-h-6 text-sm font-medium">
              {notice}
            </p>
            {!typed && (
              <div
                role="group"
                aria-label={till.group}
                className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-2"
              >
                {GROUPS.map((one) => (
                  <Button
                    key={one}
                    aria-pressed={group === one}
                    onClick={() => setGroup(one)}
                    className="shrink-0 px-3 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
                  >
                    {till.groups[one]}
                  </Button>
                ))}
              </div>
            )}
            <Goods shown={shown} onOpen={openSizes} />
            {offline && (
              <p className="max-w-prose text-sm">
                <strong className="font-bold">{till.offline.title}.</strong> {till.offline.text}
              </p>
            )}
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-secondary not-pointer-fine:hidden">
              {KEYS.map(({ key, does }) => (
                <li key={key} className="flex items-center gap-1.5">
                  <kbd dir="ltr" className="rounded-sm bg-surface-2 px-1.5">
                    {key}
                  </kbd>
                  {does}
                </li>
              ))}
            </ul>
          </div>
        </WithState>
      </TillFrame>
      <Sizes
        product={open}
        leftOf={leftOf}
        onClose={() => setOpen(undefined)}
        onChoose={(piece) => {
          change(piece, 1);
          setSearch('');
          setOpen(undefined);
        }}
      />
      {paying && (
        <Pay
          total={total}
          offline={offline}
          receipt={String(FIRST_RECEIPT + sales)}
          onPaid={() => {
            setSold([...sold, ...lines]);
            setLines([]);
            setNotice(undefined);
            setSales(sales + 1);
            if (offline) setWaiting(waiting + 1);
          }}
          onClose={() => {
            setPaying(false);
            // The dialog gives the focus back first; the next sale starts in the field.
            setTimeout(focusField);
          }}
        />
      )}
    </>
  );
}

/** Drawn again only when other goods are shown, or a slow phone answers every touch late. */
const Goods = memo(function Goods(props: {
  shown: readonly (typeof catalogue)[number][];
  onOpen: (id: string) => void;
}) {
  const t = useT();
  return (
    <ul className={gridClass}>
      {props.shown.map(({ id, name, rows }) => (
        <li key={id}>
          <button
            type="button"
            onClick={() => props.onOpen(id)}
            className="flex min-h-24 w-full items-center gap-3 rounded-md border border-border bg-surface-1 p-3 text-start hover:border-field-border active:bg-surface-2 sm:min-h-28"
          >
            <Picture product={id} colour={rows[0]!} className="h-20 w-14 shrink-0 max-sm:hidden" />
            <span className="grid gap-1">
              <span className="text-md font-medium">{name}</span>
              <span className="text-secondary">
                <MoneyText value={priceOf(id)} t={t} />
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
});

function BasketLine({
  line,
  change,
}: {
  line: Line;
  change: (piece: Piece, step: 1 | -1) => void;
}) {
  const t = useT();
  const name = pieceName(line);
  return (
    <li className="flex items-center gap-1 py-2">
      <span className="min-w-0 grow">
        <span className="block font-medium">{name}</span>
        <span className="text-sm text-secondary">
          <MoneyText value={times(priceOf(line.product), line.count)} t={t} />
        </span>
      </span>
      <IconButton
        label={fill(till.less, fa, { name })}
        icon={<Minus aria-hidden />}
        onClick={() => change(line, -1)}
      />
      <span className="min-w-6 text-center text-md">
        <NumberText value={line.count} t={t} />
      </span>
      <IconButton
        label={fill(till.more, fa, { name })}
        icon={<Plus aria-hidden />}
        onClick={() => change(line, 1)}
      />
    </li>
  );
}

type SizesProps = {
  product?: string;
  leftOf: (piece: Piece) => number;
  onChoose: (piece: Piece) => void;
  onClose: () => void;
};

/** One tap for colour and size together. What is gone stays in its place, so the hand learns it. */
function Sizes({ product, leftOf, onChoose, onClose }: SizesProps) {
  const shown = product === undefined ? undefined : productOf(product);
  const first = useRef<HTMLButtonElement>(null);
  const pieceOf = (row: ColourId, column: string) => ({ product: shown!.id, row, column });
  const firstPiece = shown?.rows
    .flatMap((row) => shown.columns.map((column) => pieceOf(row, column)))
    .find((piece) => leftOf(piece) > 0);
  return (
    <Dialog
      title={shown ? fill(till.choose, fa, { name: shown.name }) : ''}
      description={till.chooseText}
      initialFocus={first}
      open={product !== undefined}
      onOpenChange={(open) => !open && onClose()}
    >
      {shown?.rows.map((row) => (
        <section key={row} className="grid gap-2">
          <h3 className="flex items-center gap-2 text-sm">
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 stroke-field-border">
              <circle cx="10" cy="10" r="9" fill={swatches[row]} />
            </svg>
            {colourName(row)}
          </h3>
          <ul className="grid grid-cols-5 gap-2">
            {shown.columns.map((column) => {
              const piece = pieceOf(row, column);
              const left = leftOf(piece);
              return (
                <li key={column}>
                  <Button
                    ref={firstPiece && samePiece(piece, firstPiece) ? first : undefined}
                    disabled={left <= 0}
                    onClick={() => onChoose(piece)}
                    className="min-h-14 w-full flex-col gap-0 px-1"
                  >
                    <span className="sr-only">{colourName(row)} </span>
                    <bdi className="text-md">{sizeName(column)}</bdi>
                    <span className="text-xs font-normal">
                      <span className="sr-only"> {till.left} </span>
                      {formatNumber(left, 'fa')}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Dialog>
  );
}
