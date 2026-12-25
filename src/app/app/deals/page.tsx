import { RadioGroup } from '@/components/ui/choice';
import { z } from 'zod';
import { notFound } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { DateField } from '@/components/ui/date/date-field';
import { allows } from '@/lib/access';
import { board, pipelines } from '@/lib/crm/sales';
import { databaseNow } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatMoney, CURRENCIES, isCurrency } from '@/lib/money';
import { dayIn, formatDay } from '@/lib/time';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { saveWork } from './actions';
import { Board } from './board';
import { zoneFor, forCustomer } from './work';

export default async function Deals({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!isForDevelopers()) notFound();
  const query = await searchParams;
  const customer = z.uuid().safeParse(query.customer).data;
  const before = z.uuid().safeParse(query.before).data;
  const moved = z.uuid().safeParse(query.moved).data;
  const { why, found } = await look(async (scope, { access }) => {
    const flows = await pipelines(scope);
    const active = flows.find((f) => f.id === query.pipeline) ?? flows[0];
    const zone = await zoneFor(scope);
    const edit = allows(access, 'deal.edit');
    const canAdd = edit && allows(access, 'customer.view');
    return {
      business: scope.businessId,
      flows,
      active,
      edit,
      canAdd,
      manage: edit && allows(access, 'field.edit'),
      person: customer && canAdd ? await forCustomer(scope, customer) : null,
      zone,
      today: dayIn(await databaseNow(scope.tx), zone),
      rows: active ? await board(scope, active.id, before) : [],
    };
  });
  if (why) return <Blocked why={why} />;
  const { business, flows, active, edit, canAdd, manage, person, zone, today, rows } = found;
  const t = await getT();
  const initial =
    rows.find((r) => r.id === (moved ?? query.focus))?.stageId ?? active?.stages[0]?.id;
  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl">{t('crm.deals')}</h1>
        {canAdd && active && !person && (
          <ButtonLink variant="primary" href="/app/customers">
            {t('crm.newDeal')}
          </ButtonLink>
        )}
      </header>
      {manage && (
        <details className="max-w-lg" open={!active}>
          <summary className="min-h-control cursor-pointer">{t('crm.newPipeline')}</summary>
          <Form action={saveWork.bind(null, business, 'pipeline')}>
            <TextField name="name" label={t('crm.pipelineName')} required maxLength={200} />
            <TextField
              name="open"
              label={t('crm.openStages')}
              hint={t('crm.separator')}
              defaultValue={t('crm.initialStages')}
              required
            />
            <TextField name="won" label={t('crm.wonStage')} defaultValue={t('crm.won')} required />
            <TextField
              name="lost"
              label={t('crm.lostStage')}
              defaultValue={t('crm.lost')}
              required
            />
            <SubmitButton>{t('crm.newPipeline')}</SubmitButton>
          </Form>
        </details>
      )}
      {!active && <p>{t('crm.emptyPipeline')}</p>}
      {person && active && (
        <section className="grid max-w-lg gap-3">
          <h2 className="text-lg">
            {t('crm.newDeal')} ·{' '}
            <TextLink href={'/app/customers/' + person.id}>{person.name}</TextLink>
          </h2>
          <Form action={saveWork.bind(null, business, 'deal')}>
            <input type="hidden" name="contactId" value={person.id} />
            <SelectField
              name="pipelineId"
              defaultValue={active.id}
              options={flows.map((f) => ({ value: f.id, label: f.name }))}
              label={t('crm.pipeline')}
              required
            />
            <TextField name="title" label={t('crm.dealTitle')} required maxLength={200} />
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <TextField name="amount" kind="amount" label={t('crm.value')} required />
              <SelectField
                name="currency"
                label={t('crm.unit')}
                defaultValue="IRR"
                options={Object.keys(CURRENCIES).map((value) => ({
                  value,
                  label: value === 'IRR' ? t('crm.toman') : value,
                }))}
              />
            </div>
            <DateField name="expected" label={t('crm.expected')} zone={zone} />
            <SubmitButton>{t('crm.newDeal')}</SubmitButton>
          </Form>
        </section>
      )}
      {active && initial && (
        <>
          <nav className="flex flex-wrap gap-2" aria-label={t('crm.pipeline')}>
            {flows.map((f) => (
              <ButtonLink
                key={f.id}
                aria-current={f.id === active.id ? 'page' : undefined}
                href={'/app/deals?pipeline=' + f.id}
              >
                {f.name}
              </ButtonLink>
            ))}
          </nav>
          {moved && rows.some((row) => row.id === moved) && <p role="status">{t('crm.moved')}</p>}
          <Board
            key={active.id + (moved ?? '') + initial}
            edit={edit}
            initial={initial}
            label={active.name}
            empty={t('crm.emptyStage')}
            lanes={active.stages.map((stage) => ({
              id: stage.id,
              label: stage.name,
              lost: stage.state === 'lost',
              cards: rows
                .filter((r) => r.stageId === stage.id)
                .sort(
                  (a, b) =>
                    (a.expectedOn?.getTime() ?? Infinity) - (b.expectedOn?.getTime() ?? Infinity),
                )
                .map((row) => {
                  const date = row.expectedOn ? dayIn(row.expectedOn, 'UTC') : null;
                  return {
                    id: row.id,
                    body: (
                      <>
                        <h3 className="font-medium">{row.title}</h3>
                        {row.customer && (
                          <TextLink
                            className="text-sm wrap-anywhere"
                            href={'/app/customers/' + row.customer.id}
                          >
                            {row.customer.name}
                          </TextLink>
                        )}
                        {isCurrency(row.currency) && (
                          <p>{formatMoney({ amount: row.value, currency: row.currency }, t)}</p>
                        )}
                        {date && (
                          <p className="text-sm text-secondary">
                            {formatDay(date, t.locale)}{' '}
                            {stage.state === 'open' && date < today && t('crm.overdue')}
                          </p>
                        )}
                        {row.lossReason && <p>{row.lossReason}</p>}
                        {edit && (
                          <details>
                            <summary className="min-h-control cursor-pointer">
                              {t('crm.move')}
                            </summary>
                            <Form action={saveWork.bind(null, business, 'move')}>
                              <input type="hidden" name="id" value={row.id} />
                              <input type="hidden" name="version" value={row.version} />
                              <input type="hidden" name="pipelineId" value={active.id} />
                              <RadioGroup
                                required
                                name="stageId"
                                label={t('crm.moveTo')}
                                defaultValue={stage.id}
                                options={active.stages.map((s) => ({ value: s.id, label: s.name }))}
                              />
                              <TextField name="reason" label={t('crm.loss')} maxLength={200} />
                              <SubmitButton>{t('crm.move')}</SubmitButton>
                            </Form>
                          </details>
                        )}
                        <details>
                          <summary className="min-h-control cursor-pointer text-sm text-secondary">
                            {t('crm.stageHistory')}
                          </summary>
                          <ol>
                            {row.history.map((item) => (
                              <li className="py-1 text-sm" key={item.version}>
                                {active.stages.find((s) => s.id === item.stageId)?.name} ·{' '}
                                {formatDay(dayIn(item.createdAt, zone), t.locale)} {item.reason}
                              </li>
                            ))}
                          </ol>
                        </details>
                      </>
                    ),
                  };
                }),
            }))}
          />
          {rows.length === 100 && (
            <ButtonLink href={'/app/deals?pipeline=' + active.id + '&before=' + rows.at(-1)!.id}>
              {t('crm.next')}
            </ButtonLink>
          )}
        </>
      )}
    </div>
  );
}
