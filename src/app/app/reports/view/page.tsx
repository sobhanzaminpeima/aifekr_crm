import { notFound, redirect } from 'next/navigation';
import { Chart } from '@/components/report/chart';
import { FrameLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { accessOf, allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { runReport } from '@/lib/reports';
import { formatNumber } from '@/lib/text/digits';
import { formatDay } from '@/lib/time';
import { summary } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { save } from '../actions';
import { Builder, choicesFor } from '../builder';
import { pointsOf, REPORTS, rowName, shown, specOf, titleOf, viewOf } from '../work';

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const { why, found } = await look(async (s) => {
    const choices = await choicesFor(s);
    const read = specOf(query, choices.place.calendar);
    if (!read) return null;
    return {
      ...read,
      choices,
      business: s.businessId,
      report: await runReport(s, read.spec),
      mayExport: allows(await accessOf(s), 'data.export'),
    };
  });
  if (why) return <Blocked why={why} />;
  if (!found) redirect(REPORTS);
  const t = await getT();
  const { spec, changed, choices, business, report, mayExport } = found;
  const { days, calendar, total, counted, more, currency } = report;
  const day = (value: typeof days.from) => formatDay(value, t.locale, undefined, calendar);
  const isTime = spec.by === 'day' || spec.by === 'month';
  const points = isTime ? pointsOf(report, choices.place.today) : [];
  const says = t('reports.result.says', {
    measure: t(`reports.measures.${spec.measure}`),
    data: t(`reports.data.${spec.dataset}`),
    total: shown(t, report, total),
  });
  const address = viewOf(spec);
  // An average has no share of a whole.
  const hasShare = spec.measure !== 'average' && total > 0n;
  const share = (value: bigint) => Number((value * 1000n) / total) / 10;
  const how = (
    <div className="grid gap-2">
      <p>{t(`reports.result.how.${spec.dataset}`)}</p>
      <p>
        {t('reports.result.counted', { count: formatNumber(counted, t.locale) })}{' '}
        {currency &&
          t('reports.result.currency', {
            currency: currency === 'IRR' ? t('ui.money.toman', { amount: '' }).trim() : currency,
          })}{' '}
        {t('reports.result.yours')}
      </p>
    </div>
  );
  return (
    <div className="grid max-w-4xl min-w-0 gap-8">
      <Head back={{ href: REPORTS, label: t('reports.back') }} title={titleOf(t, spec)}>
        {mayExport && counted > 0n && (
          <FrameLink
            href={address.replace(`${REPORTS}/view?`, `${REPORTS}/file?business=${business}&`)}
            className="inline-flex min-h-control items-center"
          >
            {t('reports.file.do')}
          </FrameLink>
        )}
      </Head>
      {changed && <p className="text-sm text-warning">{t('reports.form.fit')}</p>}
      <p className="text-secondary">
        {t('reports.result.period', { from: day(days.from), to: day(days.to) })}
      </p>
      {counted === 0n ? (
        <EmptyState title={t('reports.result.none')} text={t('reports.result.noneText')} />
      ) : isTime ? (
        <Chart
          conclusion={says}
          measure={titleOf(t, spec)}
          kind={points.length > 40 ? 'line' : 'bars'}
          points={points.map((row) => ({
            label: rowName(t, report, row),
            value: row.value,
            shown: shown(t, report, row.value),
          }))}
          how={how}
        />
      ) : (
        <div className="grid gap-4">
          <h2 className="text-lg">{says}</h2>
          <Table
            caption={titleOf(t, spec)}
            rows={report.rows}
            rowKey={({ key }) => key}
            columns={[
              {
                key: 'name',
                header: t(`reports.by.${spec.by}`),
                cell: (row) => rowName(t, report, row),
              },
              {
                key: 'value',
                header: t(`reports.measures.${spec.measure}`),
                numeric: true,
                cell: ({ value }) => shown(t, report, value),
              },
              ...(hasShare
                ? [
                    {
                      key: 'share',
                      header: t('reports.result.share'),
                      cell: ({ value }: { value: bigint }) => (
                        <span className="flex min-w-32 items-center gap-2">
                          <Meter percent={share(value)} />
                          <span className="w-12 shrink-0 text-end">
                            {t('reports.targets.percent', {
                              percent: formatNumber(share(value), t.locale),
                            })}
                          </span>
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
          {more > 0 && (
            <p className="text-sm text-secondary">
              {t('reports.result.more', { count: formatNumber(more, t.locale) })}
            </p>
          )}
          <details>
            <summary className={summary}>{t('reports.result.howTitle')}</summary>
            <div className="max-w-prose text-sm text-secondary">{how}</div>
          </details>
        </div>
      )}
      <details open={counted === 0n}>
        <summary className={summary}>{t('reports.form.title')}</summary>
        <div className="pt-3">
          <Builder t={t} choices={choices} spec={spec} />
        </div>
      </details>
      <details>
        <summary className={summary}>{t('reports.save.title')}</summary>
        <Form action={save.bind(null, business, address.split('?')[1]!)} className="max-w-md pt-3">
          <TextField name="name" label={t('reports.save.name')} maxLength={100} required />
          <Checkbox name="shared" label={t('reports.save.shared')} />
          <div>
            <SubmitButton>{t('reports.save.do')}</SubmitButton>
          </div>
        </Form>
      </details>
    </div>
  );
}
