import { z } from 'zod';
import { notFound } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';
import { formatNumber } from '@/lib/text/digits';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { imported } from '@/lib/crm/prepare-import';
import { importStopped, recentImports } from '@/lib/crm/import-service';
import { savedMappingSchema } from '@/lib/import';
import { zoneFor } from '../../deals/work';
import { look } from '../../settings/work';
import { Blocked } from '../../settings/blocked';
import { intake } from './actions';
import { Upload } from './upload';

export default async function Imports({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await searchParams).id).data;
  const { why, found } = await look(async (scope, { access }) => {
    const recent = await recentImports(scope);
    const selected = recent.find((r) => r.id === id);
    if (id && !selected) notFound();
    const branches = await scope.tx.branch.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
    });
    const rows = selected
      ? await scope.tx.contactImportRow.findMany({
          where: { importId: selected.id },
          orderBy: { row: 'asc' },
          take: 10,
          select: { row: true, data: true },
        })
      : [];
    const errors = selected
      ? await scope.tx.contactImportRow.count({
          where: { importId: selected.id, NOT: { problems: { equals: [] } } },
        })
      : 0;
    const invalid = selected
      ? await scope.tx.contactImportRow.count({
          where: { importId: selected.id, state: 'invalid' },
        })
      : 0;
    const lines = selected
      ? await scope.tx.contactImportRow.count({ where: { importId: selected.id } })
      : 0;
    const stopped = selected?.status === 'queued' && (await importStopped(scope, selected.id));
    const excluded = selected
      ? z.object({ excludedRows: z.int().nonnegative() }).safeParse(selected.mapping).data
          ?.excludedRows
      : undefined;
    return {
      invalid,
      excluded,
      recent,
      selected,
      rows,
      errors,
      branches,
      business: scope.businessId,
      zone: await zoneFor(scope),
      stopped,
      gone: lines === 0,
      undo: allows(access, 'customer.delete') && lines > 0,
      download: allows(access, 'data.export'),
    };
  });
  if (why) return <Blocked why={why} />;
  const { recent, selected, errors, rows, branches, business, zone, undo, download } = found;
  const t = await getT();
  const number = (n: number) => formatNumber(n, t.locale);
  const label = (date: Date) =>
    formatDay(dayIn(date, zone), t.locale) + ' · ' + formatTime(date, t.locale, zone);
  const status = z.enum(['queued', 'preview', 'done', 'undone']);
  return (
    <div className="grid min-w-0 max-w-lg gap-5 wrap-anywhere">
      <TextLink href="/app/customers">{t('crm.back')}</TextLink>
      <h1 className="text-xl">{t('crm.intake')}</h1>
      {selected ? (
        <section className="grid gap-4">
          <h2>{t(`crm.${status.parse(selected.status)}`)}</h2>
          <p>
            {t('crm.totalRows')} · {number(selected.total)}
          </p>
          <p>
            {t('crm.badRows')} · {number(errors)}
          </p>
          {download && errors > 0 && (
            <a
              className="underline"
              href={'/app/customers/import/download?id=' + selected.id + '&business=' + business}
            >
              {t('crm.errorFile')}
            </a>
          )}
          {selected.status !== 'preview' && (
            <p>
              {t('crm.addedRows')} · {number(selected.added)} / {t('crm.skippedRows')} ·{' '}
              {number(selected.skipped)}
            </p>
          )}
          <p>
            {t('agents.excluded')} · {found.excluded === undefined ? '—' : number(found.excluded)}
          </p>
          <p>
            {t('agents.invalidRows')} · {number(found.invalid)} / {t('agents.unprocessed')} ·{' '}
            {number(selected.total - found.invalid - selected.skipped - selected.added)}
          </p>
          {found.stopped && (
            <p role="alert" className="text-danger">
              {t('crm.importStopped')}
            </p>
          )}
          {found.gone && <p>{t('crm.importGone')}</p>}
          <p>{t('agents.cleaning')}</p>
          <h3>{t('crm.reviewRows')}</h3>
          <ol className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.row} className="py-2">
                {number(r.row)} · {imported.safeParse(r.data).data?.name ?? t('crm.invalidRow')}
              </li>
            ))}
          </ol>
          {(selected.status === 'preview' || (undo && selected.status === 'done')) && (
            <Form
              key={selected.id + selected.status}
              action={intake.bind(null, business, selected.status === 'preview' ? 'start' : 'undo')}
            >
              <input type="hidden" name="id" value={selected.id} />
              <input type="hidden" name="version" value={selected.version} />
              <Checkbox
                name="confirm"
                value="yes"
                label={t(selected.status === 'preview' ? 'crm.confirmImport' : 'crm.confirmUndo')}
                required
              />
              <SubmitButton>
                {t(selected.status === 'preview' ? 'crm.start' : 'crm.undoBatch')}
              </SubmitButton>
            </Form>
          )}
          {selected.status === 'queued' && (
            <a className="underline" href={'/app/customers/import?id=' + selected.id}>
              {t('crm.refresh')}
            </a>
          )}
          <ButtonLink href="/app/customers/import">{t('crm.intake')}</ButtonLink>
        </section>
      ) : branches.length ? (
        <Upload
          business={business}
          branches={branches.map((b) => ({ value: b.id, label: b.name }))}
          prior={recent
            .filter((r) => savedMappingSchema.safeParse(r.mapping).success)
            .map((r) => ({ value: r.id, label: label(r.createdAt) }))}
          labels={messagesOf[t.locale].crm}
        />
      ) : (
        <p>{t('crm.noBranch')}</p>
      )}
      {!!recent.length && (
        <section className="grid gap-3">
          <h2>{t('crm.recent')}</h2>
          {recent.map((r) => (
            <TextLink key={r.id} href={'/app/customers/import?id=' + r.id}>
              {label(r.createdAt)} · {number(r.total)} · {t(`crm.${status.parse(r.status)}`)}
            </TextLink>
          ))}
        </section>
      )}
    </div>
  );
}
