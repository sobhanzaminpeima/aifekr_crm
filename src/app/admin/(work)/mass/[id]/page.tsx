import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { Meter } from '@/components/ui/meter';
import { Table } from '@/components/ui/table';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { readMass, type MassPage as Mass } from '@/lib/platform/business/mass';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { one, wayOf, type Query } from '../../businesses/pages';
import { PROBLEMS } from '../../businesses/parts/problems';
import { Facts, Missing, When } from '../../businesses/parts/shared';
import { WorkDialog } from '../../businesses/parts/work-dialog';
import { stop } from '../actions';
import { kindName, MassBadge, resultWords } from '../words';

type Item = Mass['items'][number];
const TONES: Record<Item['status'], BadgeTone> = {
  waiting: 'neutral',
  done: 'success',
  failed: 'danger',
  skipped: 'neutral',
};

/** Why it did not work for this business, in words when we have them. */
const why = (t: Translate, problem: string | null) =>
  problem && (PROBLEMS[problem]?.text(t) ?? t('platformBusiness.mass.otherProblem'));

type Props = { params: Promise<{ id: string }>; searchParams: Query };

export default async function MassActionPage({ params, searchParams }: Props) {
  const staff = await requirePlatform('mass.stop');
  const { id } = await params;
  const query = await searchParams;
  const only = one(query.only);
  const here = `/admin/mass/${id}`;
  const way = wayOf(here, { only }, one(query.way));
  const { found } = await read(staff, (scope) => readMass(scope, { id, only, after: way.cursor }));
  if (!found) return <Missing />;
  const t = await getT();
  const { status, total, counts, items, next, details } = found;
  return (
    <div className="grid max-w-3xl gap-10">
      <header className="grid gap-4">
        <BackLink href="/admin/mass">{t('platformBusiness.mass.title')}</BackLink>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl">{kindName(t, found.action)}</h1>
          <MassBadge status={status} t={t} />
        </div>
        <div className="grid gap-1.5 text-sm">
          <p>{resultWords(t, found)}</p>
          <Meter percent={((total - counts.waiting) * 100) / total} />
        </div>
        <Facts
          rows={[
            [t('platformBusiness.reason.label'), details.reason],
            [t('platformBusiness.mass.by'), found.by],
            [t('platformBusiness.mass.at'), <When key="a" at={found.createdAt} t={t} />],
            ...(found.endedAt
              ? [
                  [
                    t('platformBusiness.mass.ended'),
                    <When key="e" at={found.endedAt} t={t} />,
                  ] as const,
                ]
              : []),
            ...(found.stoppedBy
              ? [[t('platformBusiness.mass.stoppedBy'), found.stoppedBy] as const]
              : []),
          ]}
        />
        {status === 'running' && (
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={here} prefetch={false}>
              {t('platformBusiness.mass.refresh')}
            </ButtonLink>
            <WorkDialog
              trigger={<Button>{t('platformBusiness.mass.stop')}</Button>}
              title={t('platformBusiness.mass.stopTitle')}
              text={t('platformBusiness.mass.stopText')}
              submit={t('platformBusiness.mass.stop')}
              isDanger
              done={t('platformBusiness.mass.stopDone')}
              action={stop.bind(null, found.id)}
            />
          </div>
        )}
      </header>
      <Section title={t('platformBusiness.mass.each')}>
        <nav aria-label={t('platformBusiness.mass.filter')} className="flex flex-wrap gap-3">
          {(['', 'done', 'failed', 'skipped', 'waiting'] as const).map((name) => (
            <TextLink
              key={name}
              href={name ? `${here}?only=${name}` : here}
              aria-current={only === name ? 'page' : undefined}
              className="inline-flex min-h-control items-center text-sm aria-[current=page]:font-bold aria-[current=page]:no-underline"
            >
              {name ? t(`platformBusiness.mass.items.${name}`) : t('platformBusiness.all')} (
              {formatNumber(name ? counts[name] : total, t.locale)})
            </TextLink>
          ))}
        </nav>
        {items.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformBusiness.mass.noItems')}</p>
        ) : (
          <Table<Item>
            caption={t('platformBusiness.mass.each')}
            rows={items}
            rowKey={(item) => item.targetId}
            columns={[
              {
                key: 'name',
                header: t('platformBusiness.list.name'),
                cell: (item) => (
                  <TextLink href={`/admin/businesses/${item.targetId}`} className="wrap-anywhere">
                    {item.name}
                  </TextLink>
                ),
              },
              {
                key: 'status',
                header: t('platformBusiness.mass.result'),
                cell: (item) => (
                  <>
                    <Badge tone={TONES[item.status]}>
                      {t(`platformBusiness.mass.items.${item.status}`)}
                    </Badge>
                    {item.problem && <span className="block">{why(t, item.problem)}</span>}
                  </>
                ),
              },
            ]}
          />
        )}
        {(way.previous || next !== null) && (
          <CursorNav
            t={t}
            previous={way.previous}
            next={next === null ? undefined : way.next(String(next))}
          />
        )}
      </Section>
    </div>
  );
}
