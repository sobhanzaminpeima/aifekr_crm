import { Plus } from 'lucide-react';
import { PageHead, planName } from '@/app/admin/(work)/businesses/parts/shared';
import { one, wayOf, type Query } from '@/app/admin/(work)/businesses/pages';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPartner } from '@/lib/resellers/roles';
import { listClients, partnerNow } from '@/lib/resellers/sales';
import { asPartner } from '@/lib/resellers/server';
import { PlanState, whenOf } from './parts';

const TONES: Record<string, BadgeTone> = { green: 'success', yellow: 'warning', red: 'danger' };
const WEEK = 7 * 86_400_000;

export default async function PartnerHome({ searchParams }: { searchParams: Query }) {
  const params = await searchParams;
  const q = one(params.q);
  const way = wayOf('/partner', { q }, one(params.way));
  const { rows, next, now, region, mayAdd } = await asPartner(async (s) => ({
    ...(await listClients(s, { search: q, before: way.cursor })),
    now: await partnerNow(s),
    region: s.house.region,
    mayAdd: mayPartner(s.me.role, 'business.create') && s.house.status === 'active',
  }));
  const t = await getT();
  const when = whenOf(region, t);
  const near = rows.filter(
    ({ endsAt, subscription }) =>
      endsAt &&
      (subscription === 'active' || subscription === 'trial') &&
      endsAt.getTime() - now.getTime() < WEEK,
  ).length;
  const add = mayAdd && (
    <ButtonLink href="/partner/businesses/new" variant="primary">
      <Plus aria-hidden />
      {t('partner.home.add')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-6">
      <PageHead title={t('partner.nav.businesses')} text={t('partner.home.text')} actions={add} />
      {(rows.length > 0 || q) && (
        <form role="search" className="flex max-w-xl flex-wrap items-end gap-3">
          <div className="min-w-0 grow">
            <TextField name="q" label={t('partner.home.search')} defaultValue={q} />
          </div>
          <Button type="submit">{t('partner.home.find')}</Button>
        </form>
      )}
      {near > 0 && <p>{t('partner.home.near', { count: near })}</p>}
      {rows.length === 0 ? (
        <EmptyState
          title={t(q ? 'partner.home.noneFound' : 'partner.home.none')}
          text={t(q ? 'partner.home.noneFoundText' : 'partner.home.noneText')}
          action={q ? <ButtonLink href="/partner">{t('partner.home.all')}</ButtonLink> : add}
        />
      ) : (
        <Table
          caption={t('partner.nav.businesses')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'name',
              header: t('partner.home.name'),
              cell: ({ id, name }) => (
                <TextLink href={`/partner/businesses/${id}`} className="wrap-anywhere">
                  {name}
                </TextLink>
              ),
            },
            {
              key: 'state',
              header: t('partner.home.state'),
              cell: (row) => <PlanState row={row} t={t} />,
            },
            {
              key: 'plan',
              header: t('partner.home.plan'),
              cell: ({ planFa, planEn }) =>
                planFa && planEn
                  ? planName(t, { nameFa: planFa, nameEn: planEn })
                  : t('partner.home.noPlan'),
            },
            {
              key: 'ends',
              header: t('partner.home.ends'),
              cell: ({ endsAt }) => (endsAt ? when(endsAt) : '—'),
            },
            {
              key: 'health',
              header: t('partner.home.health'),
              cell: ({ health }) => {
                const colour = (health as { colour?: string } | null)?.colour;
                return colour && colour in TONES ? (
                  <Badge tone={TONES[colour]}>
                    {t(`partner.home.healths.${colour as 'green'}`)}
                  </Badge>
                ) : (
                  '—'
                );
              },
            },
            {
              key: 'members',
              header: t('partner.home.members'),
              numeric: true,
              wideOnly: true,
              cell: ({ members }) => <NumberText value={members} t={t} />,
            },
            {
              key: 'seen',
              header: t('partner.home.seen'),
              wideOnly: true,
              cell: ({ lastSeenAt }) => (lastSeenAt ? when(lastSeenAt) : t('partner.home.never')),
            },
          ]}
        />
      )}
      {(way.previous || next) && (
        <CursorNav t={t} previous={way.previous} next={next ? way.next(next) : undefined} />
      )}
    </div>
  );
}
