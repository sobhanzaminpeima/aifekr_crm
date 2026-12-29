'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnline } from '@/components/shell/offline-line';
import { useShopT } from '@/components/shell/shop-texts';
import { Button } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { useT } from '@/lib/i18n/client';
import { formatMoney } from '@/lib/money';
import { offlineQuote, type OfflineSale } from '@/lib/shop/offline-pricing';
import { searchText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import { finish, send, start } from './actions';
import { change, enqueue, acknowledge, type Queue } from './queue';

type Props = {
  business: string;
  shiftId: string;
  storageKey: string;
  active: boolean;
  url: string;
};
type Catalog = Awaited<ReturnType<typeof start>>;
type Problem = 'notSaved' | 'failed' | 'unavailable';

export function OfflineCounter({ business, shiftId, storageKey, active, url }: Props) {
  const t = useShopT();
  const ui = useT();
  const online = useOnline();
  const [catalog, setCatalog] = useState<Catalog>();
  const [queue, setQueue] = useState<Queue>();
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<OfflineSale['lines']>([]);
  const [problem, setProblem] = useState<Problem>();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const saving = useRef(false);
  const draining = useRef(false);
  const num = (n: number) => n.toLocaleString(t.locale);
  const pending = queue?.pending.length ?? 0;

  // Read the head anew after each committed acknowledgement. If a connection
  // breaks after commit the same position goes back to the same server session.
  const drain = useCallback(async () => {
    if (draining.current || !navigator.onLine) return;
    draining.current = true;
    setSending(true);
    try {
      let state = await change(storageKey, () => {});
      while (state.id && state.pending.length && navigator.onLine) {
        const sale = state.pending[0]!;
        const ack = await send(business, { shiftId, id: state.id, device: state.device }, sale);
        if (
          ack.position !== sale.position ||
          ack.id !== state.id ||
          !Number.isSafeInteger(ack.number)
        )
          throw new Error();
        state = await acknowledge(storageKey, ack);
        setQueue(state);
        setProblem((p) => (p === 'failed' ? undefined : p));
      }
    } catch {
      setProblem('failed');
    } finally {
      draining.current = false;
      setSending(false);
    }
  }, [storageKey, business, shiftId]);
  useEffect(() => {
    if (!online || !pending || !catalog) return;
    const timer = setTimeout(() => void drain(), 0);
    return () => clearTimeout(timer);
  }, [online, pending, catalog, drain]);

  async function release(state: Queue) {
    if (!state.id || !state.sealed || state.pending.length) throw new Error();
    const done = await finish(
      business,
      { shiftId, device: state.device, id: state.id },
      state.next,
    );
    if (done !== state.id) throw new Error();
    await change(storageKey, (q) => {
      if (q.id !== done || q.pending.length) throw new Error();
      q.id = null;
      q.next = 1;
      q.sealed = false;
      delete q.lastReceipt;
    });
    window.location.assign(url);
  }
  async function prepare() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      const local = await change(storageKey, () => {});
      if (local.sealed) {
        await release(local);
        return;
      }
      const loaded = await start(business, { shiftId, device: local.device });
      const state = await change(storageKey, (q) => {
        if (q.sealed || q.device !== local.device || (q.id && loaded.id !== q.id))
          throw new Error();
        q.id = loaded.id;
      });
      setQueue(state);
      setCatalog(loaded);
    } catch {
      setProblem('unavailable');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function close() {
    if (!catalog || saving.current || draining.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const sealed = await change(storageKey, (q) => {
        if (q.id !== catalog.id || q.pending.length) throw new Error();
        q.sealed = true;
      });
      setQueue(sealed);
      await release(sealed);
    } catch {
      setProblem('unavailable');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const alert = problem && <p role="alert">{t(`shop.offline.${problem}`)}</p>;
  if (!catalog || !queue)
    return (
      <Card>
        <div className="grid max-w-2xl gap-4">
          <p>{t('shop.offline.safety')}</p>
          {alert}
          <Button variant="primary" disabled={!online || busy} busy={busy} onClick={prepare}>
            {active ? t('shop.offline.resume') : t('shop.offline.prepare')}
          </Button>
        </div>
      </Card>
    );
  const { items, currency, id } = catalog;
  const money = (amount: bigint) => formatMoney({ amount, currency }, ui);
  const basket = (() => {
    try {
      return offlineQuote(items, lines, currency);
    } catch {
      return null;
    }
  })();
  const term = searchText(query);
  const code = toLatinDigits(query.trim()).toUpperCase();
  const scan = code && items.find((v) => v.barcode === code);
  const results = scan
    ? [scan]
    : items
        .filter((v) => !term || searchText(v.title).includes(term) || v.sku.startsWith(code))
        .slice(0, 12);
  function adjust(variantId: string, delta: number) {
    if (saving.current) return;
    setLines((prev) => {
      if (!prev.some((l) => l.variantId === variantId))
        return prev.length >= 20 || delta < 0 ? prev : [...prev, { variantId, quantity: 1 }];
      return prev
        .map((l) =>
          l.variantId === variantId ? { variantId, quantity: Math.min(99, l.quantity + delta) } : l,
        )
        .filter((l) => l.quantity > 0);
    });
  }
  async function pay() {
    if (saving.current || !basket?.total) return;
    saving.current = true;
    setBusy(true);
    try {
      const state = await enqueue(storageKey, id, { currency, total: String(basket.total), lines });
      setQueue(state);
      setLines([]);
      setProblem((p) => (p === 'notSaved' ? undefined : p));
    } catch {
      setProblem('notSaved');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <div className="grid gap-3">
          <p>{online ? t('shop.offline.connected') : t('shop.offline.disconnected')}</p>
          <div role="status" className="flex flex-wrap gap-4">
            <strong>
              {t('shop.offline.waiting')} <bdi>{num(pending)}</bdi>
            </strong>
            {queue.next > 1 && (
              <span>
                {t('shop.offline.saved')} <bdi>{num(queue.next - 1)}</bdi>
              </span>
            )}
            {queue.lastReceipt && (
              <span>
                {t('shop.till.receipt')} <bdi>{num(queue.lastReceipt)}</bdi>
              </span>
            )}
          </div>
          {alert}
          <div className="flex flex-wrap gap-3">
            {pending > 0 && (
              <Button disabled={!online || sending} busy={sending} onClick={drain}>
                {sending ? t('shop.offline.sending') : t('shop.offline.sync')}
              </Button>
            )}
            <Button
              disabled={!online || busy || sending || pending > 0 || !!lines.length}
              onClick={close}
            >
              {t('shop.offline.finish')}
            </Button>
          </div>
        </div>
      </Card>
      {!queue.sealed && (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
          <Section title={t('shop.till.items')}>
            <TextField
              name="search"
              label={t('shop.till.search')}
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && scan) {
                  e.preventDefault();
                  adjust(scan.variantId, 1);
                  setQuery('');
                }
              }}
            />
            {!results.length && <p>{t('shop.till.none')}</p>}
            {results.map((v) => (
              <div
                key={v.variantId}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3"
              >
                <div>
                  <strong>{v.title}</strong>
                  <p>
                    <bdi>{v.sku}</bdi> · {money(BigInt(v.unitPrice))}
                  </p>
                </div>
                <Button
                  large
                  disabled={
                    busy ||
                    (lines.find((l) => l.variantId === v.variantId)?.quantity ?? 0) >= 99 ||
                    (lines.length === 20 && !lines.some((l) => l.variantId === v.variantId))
                  }
                  onClick={() => adjust(v.variantId, 1)}
                >
                  {t('shop.till.add')}
                </Button>
              </div>
            ))}
          </Section>
          <Card>
            <Section title={t('shop.till.basket')}>
              {!lines.length && <p>{t('shop.till.empty')}</p>}
              {lines.map((l) => (
                <div
                  key={l.variantId}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    {items.find((v) => v.variantId === l.variantId)?.title} × {num(l.quantity)}
                  </span>
                  <Button disabled={busy} onClick={() => adjust(l.variantId, -1)}>
                    {t('shop.till.remove')}
                  </Button>
                </div>
              ))}
              {basket ? (
                <strong>
                  {t('shop.till.total')} · {money(basket.total)}
                </strong>
              ) : (
                <p role="alert">{t('shop.problems.amount')}</p>
              )}
              <Button
                large
                variant="primary"
                onClick={pay}
                disabled={busy || !basket?.total}
                busy={busy}
              >
                {t('shop.offline.confirm')}
              </Button>
            </Section>
          </Card>
        </div>
      )}
      <p className="text-sm text-secondary">{t('shop.offline.safety')}</p>
    </>
  );
}
