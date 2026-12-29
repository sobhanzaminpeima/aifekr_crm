import type { TenantScope } from '@/lib/db';
import { accessOf, allows } from '@/lib/access';
import { startReading } from '@/lib/staff/work';
import { datasetsFor, daysOf, placeAndDay } from '@/lib/reports';
import { DATASETS, type Spec } from '@/lib/reports/spec';
import type { Translate } from '@/lib/i18n/translate';
import { RANGES } from '@/lib/time';
import { ReportForm } from './report-form';
import { REPORTS } from './work';

/** What the builder offers this person. */
export async function choicesFor(s: TenantScope) {
  const names = await datasetsFor(s);
  const access = await accessOf(s);
  const seesAll = allows(access, 'report.sales');
  const grant = seesAll ? (await startReading(s, 'report.sales')).grant : null;
  const isWhole = grant?.branches === 'all' && grant.owner === null;
  return {
    names,
    place: await placeAndDay(s),
    branches: grant
      ? await s.tx.branch.findMany({
          where: {
            deletedAt: null,
            ...(grant.branches === 'all' ? {} : { id: { in: [...grant.branches] } }),
          },
          orderBy: { id: 'asc' },
          select: { id: true, name: true },
        })
      : [],
    // Only who sees everybody chooses one of them.
    members: isWhole
      ? (
          await s.tx.membership.findMany({
            where: { status: 'active' },
            orderBy: { id: 'asc' },
            select: { userId: true, user: { select: { name: true } } },
          })
        ).map(({ userId, user }) => ({ id: userId, name: user.name ?? '' }))
      : [],
  };
}
export type Choices = Awaited<ReturnType<typeof choicesFor>>;

export function Builder({ t, choices, spec }: { t: Translate; choices: Choices; spec: Spec }) {
  const { names, place, branches, members } = choices;
  const days = daysOf(spec, place);
  const all = { value: '', label: t('reports.form.all') };
  const texts = (
    ['data', 'measure', 'by', 'range', 'from', 'to', 'branch', 'member', 'show'] as const
  ).map((name) => [name, t(`reports.form.${name}`)] as const);
  return (
    <ReportForm
      key={JSON.stringify(spec)}
      action={`${REPORTS}/view`}
      texts={Object.fromEntries(texts) as Record<(typeof texts)[number][0], string>}
      datasets={names.map((value) => ({
        value,
        label: t(`reports.data.${value}`),
        measures: DATASETS[value].measures.map((one) => ({
          value: one,
          label: t(`reports.measures.${one}`),
        })),
        by: DATASETS[value].by.map((one) => ({ value: one, label: t(`reports.by.${one}`) })),
      }))}
      ranges={[...RANGES, 'own' as const].map((value) => ({
        value,
        label: t(`reports.ranges.${value}`),
      }))}
      branches={[all, ...branches.map(({ id, name }) => ({ value: id, label: name }))]}
      members={[all, ...members.map(({ id, name }) => ({ value: id, label: name }))]}
      zone={place.zone}
      calendar={place.calendar}
      now={{
        data: spec.dataset,
        measure: spec.measure,
        by: spec.by,
        range: typeof spec.range === 'string' ? spec.range : 'own',
        from: days.from,
        to: days.to,
        branch: spec.branchId ?? '',
        member: spec.ownerId ?? '',
      }}
    />
  );
}
