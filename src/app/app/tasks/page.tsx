import { z } from 'zod';
import { notFound } from 'next/navigation';
import { Bell, CalendarDays } from 'lucide-react';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { DateField } from '@/components/ui/date/date-field';
import { allows } from '@/lib/access';
import { linkedWork } from '@/lib/crm/sales';
import { tasks } from '@/lib/crm/tasks';
import { databaseNow } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { listStaff } from '@/lib/staff/people';
import {
  addDays,
  calendarOf,
  dayIn,
  formatDay,
  formatTime,
  isDay,
  readDay,
  startOfDay,
} from '@/lib/time';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { saveWork } from '../deals/actions';
import { zoneFor, forCustomer } from '../deals/work';

export default async function Tasks({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!isForDevelopers()) notFound();
  const t = await getT();
  const query = await searchParams;
  const customer = z.uuid().safeParse(query.customer).data;
  const parsed = readDay(
    typeof query.date === 'string' ? query.date.slice(0, 60) : '',
    calendarOf(t.locale),
  );
  const selected = isDay(query.day) ? query.day : parsed.ok ? parsed.day : null;
  const { why, found } = await look(async (scope, { access }) => {
    const zone = await zoneFor(scope);
    const today = dayIn(await databaseNow(scope.tx), zone);
    const rows = await tasks(
      scope,
      selected ? startOfDay(selected, zone) : undefined,
      selected ? startOfDay(addDays(selected, 1), zone) : undefined,
    );
    const edit = allows(access, 'task.edit');
    const canAdd = edit && allows(access, 'customer.view');
    const person = customer && canAdd ? await forCustomer(scope, customer) : null;
    const deals = person
      ? (await linkedWork(scope, person.id)).deals.filter((d) => d.contactId === person.id)
      : [];
    const members =
      person && allows(access, 'staff.view')
        ? (await listStaff(scope)).members.filter((m) => m.isActive && !m.isSelf && m.name)
        : [];
    return { business: scope.businessId, rows, person, edit, canAdd, zone, today, deals, members };
  });
  if (why) return <Blocked why={why} />;
  const { business, rows, person, edit, canAdd, zone, today, deals, members } = found;
  return (
    <div className="grid min-w-0 max-w-3xl gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl">{t('crm.tasks')}</h1>
        {canAdd && !person && (
          <ButtonLink variant="primary" href="/app/customers">
            {t('crm.newTask')}
          </ButtonLink>
        )}
      </header>
      {person && (
        <section className="grid max-w-lg gap-3">
          <h2 className="text-lg">
            {t('crm.newTask')} ·{' '}
            <TextLink href={'/app/customers/' + person.id}>{person.name}</TextLink>
          </h2>
          <Form action={saveWork.bind(null, business, 'task')}>
            <input type="hidden" name="contactId" value={person.id} />
            <TextField name="title" label={t('crm.taskTitle')} required maxLength={200} />
            <SelectField
              name="ownerId"
              options={[
                { value: '', label: t('crm.myself') },
                ...members.map((m) => ({ value: m.userId, label: m.name! })),
              ]}
              label={t('crm.assignee')}
            />
            {!!deals.length && (
              <SelectField
                name="dealId"
                options={[
                  { value: '', label: t('crm.noDeal') },
                  ...deals.map((d) => ({ value: d.id, label: d.title })),
                ]}
                label={t('crm.attached')}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <DateField
                name="due"
                label={t('crm.due')}
                zone={zone}
                defaultValue={today}
                required
              />
              <TextField
                name="time"
                kind="code"
                label={t('crm.clock')}
                hint={t('crm.clockHint')}
                maxLength={5}
                required
              />
            </div>
            <TextField name="lead" kind="number" label={t('crm.remind')} maxLength={5} />
            <TextField
              name="repeatDays"
              kind="number"
              label={t('crm.repeat')}
              hint={t('crm.repeatHint')}
              maxLength={3}
            />
            <SubmitButton>{t('crm.newTask')}</SubmitButton>
          </Form>
        </section>
      )}
      <form className="flex flex-wrap items-end gap-2" action="/app/tasks">
        <DateField
          name="date"
          label={t('crm.calendar')}
          zone={zone}
          defaultValue={selected ?? today}
          key={selected ?? today}
        />
        <Button type="submit">{t('crm.goDay')}</Button>
        {selected && <ButtonLink href="/app/tasks">{t('crm.agenda')}</ButtonLink>}
      </form>
      {!parsed.ok && <p role="alert">{t('crm.workInvalid')}</p>}
      {query.done === '1' && <p role="status">{t('crm.completed')}</p>}
      <section className="grid gap-3">
        <h2 className="text-lg">
          {selected ? formatDay(selected, t.locale, 'long') : t('crm.agenda')}
        </h2>
        {rows.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-4"
                key={row.id}
                id={'task-' + row.id}
              >
                <div className="grid min-w-0 gap-1">
                  <h3 className="wrap-anywhere">{row.title}</h3>
                  {row.customer && (
                    <TextLink
                      className="text-sm wrap-anywhere"
                      href={'/app/customers/' + row.customer.id}
                    >
                      {row.customer.name}
                    </TextLink>
                  )}
                  <p className="text-sm text-secondary">
                    {formatDay(dayIn(row.dueAt, zone), t.locale)} ·{' '}
                    {formatTime(row.dueAt, t.locale, zone)} {row.due && t('crm.overdue')}
                  </p>
                  {row.reminder && (
                    <span className="flex items-center gap-1 text-sm">
                      <Bell className="size-4" aria-hidden />
                      {t('crm.reminder')}
                    </span>
                  )}
                </div>
                {edit && (
                  <Form action={saveWork.bind(null, business, 'complete')}>
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="version" value={row.version} />
                    <SubmitButton variant="secondary">{t('crm.complete')}</SubmitButton>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid justify-items-center gap-3 py-10 text-secondary">
            <CalendarDays aria-hidden />
            <p>{t('crm.noTasks')}</p>
          </div>
        )}
      </section>
    </div>
  );
}
