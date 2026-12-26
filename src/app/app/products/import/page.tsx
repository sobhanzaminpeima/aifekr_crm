import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink, FrameLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { Table } from '@/components/ui/table';
import { DateText, Ltr, NumberText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { productImport, productImports } from '@/lib/shop/import';
import { readSetting } from '@/lib/shop/setting';
import { zoneFor } from '../../deals/work';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { Pictures } from '../images/upload';
import { Head } from '../parts';
import { startGoods } from './actions';
import { reasonText } from './reasons';
import { GoodsUpload } from './upload';

const status = z.enum(['preview', 'queued', 'done']);
const TONES: Record<z.output<typeof status>, BadgeTone> = {
  preview: 'warning',
  queued: 'info',
  done: 'success',
};

export default async function ImportGoods({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await searchParams).id).data;
  const { why, found } = await look(async (scope, { access }) => {
    try {
      return {
        business: scope.businessId,
        recent: await productImports(scope),
        one: id ? await productImport(scope, id) : null,
        zone: await zoneFor(scope),
        currency: (await readSetting(scope)).currency,
        download: allows(access, 'data.export'),
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { business, recent, one, zone, currency } = found;
  const count = (state: string) => one?.count.get(state) ?? 0;
  const outcome = (state: string, will: 'add' | 'change' | 'refuse' | null) => {
    if (will) return t(`shop.import.${will}`);
    if (state === 'added') return t('shop.import.added');
    if (state === 'changed' || state === 'same') return t('shop.import.changed');
    return t('shop.import.refused');
  };
  return (
    <div className="grid min-w-0 max-w-4xl gap-8">
      <Head
        title={t('shop.import.title')}
        back={
          one
            ? { href: '/app/products/import', label: t('shop.import.title') }
            : { href: '/app/products', label: t('shop.products') }
        }
      />
      {one ? (
        <>
          <section className="-mt-4 grid gap-3">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Badge tone={TONES[status.parse(one.status)]}>
                {t(`shop.import.status.${status.parse(one.status)}`)}
              </Badge>
              <span>{t('shop.import.rows', { count: one.total })}</span>
              {one.unclear > 0 && (
                <span className="text-warning">
                  {t('shop.import.unclear', { count: one.unclear })}
                </span>
              )}
            </p>
            {one.stopped && (
              <p role="alert" className="text-danger">
                {t('shop.import.stopped')}
              </p>
            )}
            {one.status !== 'preview' && (
              <ul role="status" className="grid gap-1">
                <li>{t('shop.import.doneAdd', { count: one.added })}</li>
                <li>{t('shop.import.doneChange', { count: one.changed + count('same') })}</li>
                {count('ready') > 0 && (
                  <li>{t('shop.import.donePending', { count: count('ready') })}</li>
                )}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {one.status === 'preview' && count('ready') > 0 && (
                <Form action={startGoods.bind(null, business)}>
                  <input type="hidden" name="id" value={one.id} />
                  <input type="hidden" name="version" value={one.version} />
                  <div>
                    <SubmitButton>{t('shop.import.start')}</SubmitButton>
                  </div>
                  <p className="text-sm text-secondary">{t('shop.import.startNote')}</p>
                </Form>
              )}
              {one.status === 'queued' && (
                // A plain link asks the server again.
                <a
                  className="inline-flex min-h-control items-center font-medium text-accent underline underline-offset-4"
                  href={'/app/products/import?id=' + one.id}
                >
                  {t('shop.import.refresh')}
                </a>
              )}
              {one.status === 'done' && (
                <ButtonLink variant="primary" href="/app/products">
                  {t('shop.import.toProducts')}
                </ButtonLink>
              )}
              {found.download && one.unclear > 0 && (
                <a
                  className="inline-flex min-h-control items-center font-medium text-accent underline underline-offset-4"
                  href={`/app/products/import/download?id=${one.id}&business=${business}`}
                >
                  {t('shop.import.errors')}
                </a>
              )}
            </div>
          </section>
          {one.rows.length > 0 && (
            <Table
              caption={t('shop.import.title')}
              rows={one.rows}
              rowKey={({ row }) => String(row)}
              columns={[
                {
                  key: 'name',
                  header: t('shop.name'),
                  cell: ({ data, row }) => (
                    <span className="wrap-anywhere">
                      <span className="text-secondary">
                        <NumberText value={row} t={t} />
                        {' · '}
                      </span>
                      {[data?.name, ...(data?.options.map(({ value }) => value) ?? [])]
                        .filter(Boolean)
                        .join('، ')}
                    </span>
                  ),
                },
                {
                  key: 'sku',
                  header: t('shop.sku'),
                  cell: ({ data }) => data?.sku && <Ltr>{data.sku}</Ltr>,
                },
                {
                  key: 'price',
                  header: t('shop.price'),
                  numeric: true,
                  cell: ({ data }) =>
                    data?.price && formatMoney({ amount: BigInt(data.price), currency }, t),
                },
                {
                  key: 'stock',
                  header: t('shop.stock'),
                  numeric: true,
                  cell: ({ data }) =>
                    data?.stock !== undefined && <NumberText value={data.stock} t={t} />,
                },
                {
                  key: 'result',
                  header: t('shop.import.result'),
                  cell: ({ state, will, problems }) => (
                    <span className="grid gap-0.5">
                      <span>{outcome(state, will)}</span>
                      {problems.map(({ reason }, index) => (
                        <span key={index} className="text-xs text-warning">
                          {reasonText(reason, t)}
                        </span>
                      ))}
                    </span>
                  ),
                },
              ]}
            />
          )}
          {one.status === 'done' && (
            <div className="max-w-xl">
              <Section title={t('shop.import.pictures')} text={t('shop.import.picturesText')}>
                <p className="text-sm text-secondary">{t('shop.imagesLocked')}</p>
                <Pictures business={business} importId={one.id} max={50} />
              </Section>
            </div>
          )}
        </>
      ) : (
        <div className="-mt-4 grid max-w-xl gap-6">
          <div className="grid gap-2">
            <p className="text-secondary">{t('shop.import.text')}</p>
            <FrameLink className="justify-self-start" href="/app/products/import/sample" download>
              {t('shop.import.sample')}
            </FrameLink>
          </div>
          <GoodsUpload business={business} />
        </div>
      )}
      {!one && recent.length > 0 && (
        <Section title={t('shop.import.before')}>
          <ul className="max-w-xl divide-y divide-border border-y border-border">
            {recent.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-x-3 py-1">
                <TextLink
                  href={'/app/products/import?id=' + row.id}
                  className="inline-flex min-h-control items-center"
                >
                  <DateText value={row.createdAt} zone={zone} t={t} withTime />
                </TextLink>
                <span>{t('shop.import.rows', { count: row.total })}</span>
                <Badge tone={TONES[status.parse(row.status)]}>
                  {t(`shop.import.status.${status.parse(row.status)}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
