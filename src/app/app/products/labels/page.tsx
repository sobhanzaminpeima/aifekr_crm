import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PrintButton } from '@/components/shell/print-button';
import { Button, ButtonLink } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { productById } from '@/lib/shop/catalog';
import { labels, MAX_LABELS } from '@/lib/shop/labels';
import { formatNumber, toLatinDigits } from '@/lib/text/digits';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { Head } from '../parts';

/** How many labels of which variant, and then the sheet for the printer. The address has all of it. */
export default async function Labels({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const productId = z.uuid().safeParse(query.product).data;
  if (!productId) notFound();
  const wanted = Object.entries(query).flatMap(([key, value]) => {
    const variantId = z.uuid().safeParse(/^n-(.+)$/.exec(key)?.[1]).data;
    const copies = Number(toLatinDigits(typeof value === 'string' ? value.trim() : ''));
    return variantId && Number.isInteger(copies) && copies > 0 ? [{ variantId, copies }] : [];
  });
  const asked = Object.keys(query).some((key) => key.startsWith('n-'));
  const isTooMany =
    wanted.reduce((sum, { copies }) => sum + copies, 0) > MAX_LABELS ||
    wanted.some(({ copies }) => copies > 100);
  const { why, found } = await look(async (scope) => {
    try {
      return {
        product: await productById(scope, productId),
        sheet: wanted.length && !isTooMany ? await labels(scope, wanted) : [],
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { product, sheet } = found;
  const back = { href: '/app/products/' + product.id, label: product.name };
  if (sheet.length > 0 && query.change === undefined) {
    const again = new URLSearchParams({ product: productId, change: '1' });
    for (const { variantId, copies } of wanted) again.set('n-' + variantId, String(copies));
    return (
      <div className="grid gap-6">
        <div className="grid gap-4 print:hidden">
          <Head title={t('shop.labels.title')} back={back}>
            <ButtonLink href={'/app/products/labels?' + again.toString()}>
              {t('shop.labels.change')}
            </ButtonLink>
            <PrintButton>{t('shop.labels.print')}</PrintButton>
          </Head>
          <p className="text-sm text-secondary">{t('shop.labels.printHint')}</p>
        </div>
        {/* Black on white in both themes: a scanner needs it, and paper is white. */}
        <ul data-theme="light" className="flex flex-wrap gap-[2mm] text-primary">
          {sheet.map(({ key, title, price, code, width, path }) => (
            <li
              key={key}
              className="grid w-[50mm] break-inside-avoid justify-items-center gap-1 rounded-sm border border-dashed border-field-border bg-surface-1 p-[2mm] text-center"
            >
              <span className="line-clamp-2 min-h-[2.6em] text-xs leading-title">{title}</span>
              <svg
                viewBox={`0 0 ${width} 1`}
                preserveAspectRatio="none"
                shapeRendering="crispEdges"
                role="img"
                aria-label={code}
                className="h-[12mm] w-full"
              >
                <path d={path} fill="black" />
              </svg>
              <bdi dir="ltr" className="text-xs leading-title">
                {code}
              </bdi>
              <strong className="text-sm leading-title">{formatMoney(price, t)}</strong>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const copiesOf = new Map(wanted.map(({ variantId, copies }) => [variantId, copies]));
  const usual = (free: number) => (asked ? 0 : product.trackStock ? Math.min(free, 100) : 1);
  return (
    <div className="grid max-w-xl gap-6">
      <Head title={t('shop.labels.title')} back={back} />
      <p className="-mt-3 text-sm text-secondary">{t('shop.labels.text')}</p>
      {asked && (
        <p
          role="alert"
          hidden={query.change !== undefined}
          className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {t(isTooMany ? 'shop.labels.many' : 'shop.labels.none')}
        </p>
      )}
      <form action="/app/products/labels" className="grid gap-5">
        <input type="hidden" name="product" value={product.id} />
        {product.variants
          .filter(({ enabled }) => enabled)
          .map(({ id, values, onHand }) => (
            <TextField
              key={id}
              name={'n-' + id}
              kind="number"
              label={values.join('، ') || product.name}
              defaultValue={formatNumber(copiesOf.get(id) ?? usual(onHand), t.locale)}
              autoComplete="off"
              required
            />
          ))}
        <div>
          <Button type="submit" variant="primary">
            {t('shop.labels.show')}
          </Button>
        </div>
      </form>
    </div>
  );
}
