import { modulesOn } from '@/lib/business/modules';
import { todayOf } from '@/lib/invoices/common';
import { invoices } from '@/lib/invoices/invoices';
import { quotes } from '@/lib/invoices/quotes';
import { orders } from '@/lib/shop/orders';
import { InvoiceList } from '../../invoices/parts';
import { OrderList } from '../../orders/list';
import { QuoteList } from '../../quotes/state';
import { recordSheet } from '@/lib/crm/custom';
import { contacts } from '@/lib/crm/contacts';
import { RecordSheet } from '../records/sheet';
import { Attachment } from '../files/upload';
import { customerFiles } from '@/lib/files/customer';
import { linkedWork } from '@/lib/crm/sales';
import { watchState } from '@/lib/crm/team';
import { listStaff } from '@/lib/staff/people';
import { Checkbox } from '@/components/ui/choice';
import { TextArea, SelectField } from '@/components/ui/text-field';
import { TextLink } from '@/components/ui/button';
import { messagesOf } from '@/messages';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { actionText } from '@/lib/support/describe';
import { timeline } from '@/lib/crm/history';
import { previewMerge } from '@/lib/crm/merge';
import { zoneOfRegion } from '../../support-access/work';
import { isForPilot } from '@/lib/developer';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { contactById } from '@/lib/crm/contacts';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { saveCustomer } from '../actions';

export default async function Customer({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; before?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const before = z.uuid().safeParse((await searchParams).before).data;
  const { why, found } = await look(async (scope, member) => {
    try {
      const row = await contactById(scope, id);
      const sheet = await recordSheet(scope, id);
      const merge =
        allows(member.access, 'customer.delete') &&
        allows(member.access, 'customer.edit') &&
        allows(member.access, 'customer.contact_details');
      const business = await scope.tx.business.findUniqueOrThrow({
        where: { id: scope.businessId },
        select: { region: true },
      });
      const modules = await modulesOn(scope);
      return {
        calendar: (await todayOf(scope)).calendar,
        zone: zoneOfRegion(business.region),
        work: await linkedWork(scope, id),
        invoices:
          allows(member.access, 'invoice.view') && modules.has('invoices')
            ? await invoices(scope, { contactId: id, take: 10 })
            : [],
        quotes:
          allows(member.access, 'quote.view') && modules.has('invoices')
            ? await quotes(scope, { contactId: id, take: 10 })
            : [],
        orders:
          allows(member.access, 'order.view') && modules.has('shop')
            ? await orders(scope, { contactId: id, take: 10 })
            : [],
        newDeal: allows(member.access, 'deal.edit') && allows(member.access, 'deal.view'),
        newQuote: allows(member.access, 'quote.edit') && modules.has('invoices'),
        newInvoice: allows(member.access, 'invoice.edit') && modules.has('invoices'),
        newTask: allows(member.access, 'task.edit') && allows(member.access, 'task.view'),
        sheet,
        people: sheet.types.some((k) => k.fields.some((f) => f.type === 'relation'))
          ? await contacts(scope)
          : [],
        files: await customerFiles(scope, id),
        watch: await watchState(scope, id),
        colleagues:
          allows(member.access, 'staff.view') && allows(member.access, 'customer.edit')
            ? (await listStaff(scope)).members.filter((m) => m.isActive && !m.isSelf && m.name)
            : [],
        events: await timeline(scope, id, before),
        preview: merge ? await previewMerge(scope, id) : null,
        row,
        business: scope.businessId,
        edit: allows(member.access, 'customer.edit'),
        archive: allows(member.access, 'customer.delete'),
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { business, row, edit, archive, zone, events, preview } = found;
  const revision = (
    <>
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="version" value={row.version} />
    </>
  );
  return (
    <div className="grid max-w-lg gap-6">
      <div>
        <ButtonLink href="/app/customers">{t('crm.back')}</ButtonLink>
      </div>
      <header className="grid gap-2">
        <p className="text-sm text-secondary">{t(`crm.${row.kind}`)}</p>
        <h1 className="text-xl wrap-anywhere">{row.name}</h1>
        {row.tags.length > 0 && (
          <p className="text-secondary wrap-anywhere">{row.tags.join(' · ')}</p>
        )}
      </header>
      <RecordSheet
        sheet={found.sheet}
        people={found.people}
        business={business}
        edit={edit}
        contactId={id}
        zone={zone}
        files={found.files.filter((f) => f.status === 'clean')}
      />
      <Form action={saveCustomer.bind(null, business, 'watch')}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={found.watch.version} />
        <div>
          <SubmitButton variant="secondary">
            {t(found.watch.watching ? 'crm.unwatch' : 'crm.watch')}
          </SubmitButton>
        </div>
      </Form>
      <div className="flex flex-wrap gap-2">
        {found.newDeal && (
          <ButtonLink href={'/app/deals?customer=' + id}>{t('crm.newDeal')}</ButtonLink>
        )}
        {found.newTask && (
          <ButtonLink href={'/app/tasks?customer=' + id}>{t('crm.newTask')}</ButtonLink>
        )}
        {found.newQuote && (
          <ButtonLink href={'/app/quotes/new?customer=' + id}>{t('invoice.quote.make')}</ButtonLink>
        )}
        {found.newInvoice && (
          <ButtonLink href={'/app/invoices/new?customer=' + id}>{t('invoice.make')}</ButtonLink>
        )}
      </div>
      {found.quotes.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('invoice.quote.title')}</h2>
          <QuoteList rows={found.quotes} t={t} calendar={found.calendar} withName={false} />
        </section>
      )}
      {found.invoices.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('invoice.title')}</h2>
          <InvoiceList
            rows={found.invoices}
            t={t}
            calendar={found.calendar}
            zone={found.zone}
            withName={false}
          />
        </section>
      )}
      {found.orders.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('shop.orders.ofCustomer')}</h2>
          <OrderList rows={found.orders} zone={found.zone} t={t} withName={false} />
        </section>
      )}
      {!!found.work.deals.length && (
        <section className="grid gap-2">
          <h2 className="text-lg">{t('crm.deals')}</h2>
          {found.work.deals.map((d) => (
            <TextLink
              key={d.id}
              href={
                '/app/deals?pipeline=' + d.stage.pipelineId + '&focus=' + d.id + '#deal-' + d.id
              }
            >
              {d.title} · {d.stage.name}
            </TextLink>
          ))}
        </section>
      )}
      {!!found.work.tasks.length && (
        <section className="grid gap-2">
          <h2 className="text-lg">{t('crm.tasks')}</h2>
          {found.work.tasks.map((d) => (
            <p key={d.id} className="wrap-anywhere">
              {d.completedAt ? (
                <s>{d.title}</s>
              ) : (
                <TextLink href={'/app/tasks?day=' + dayIn(d.dueAt, zone) + '#task-' + d.id}>
                  {d.title}
                </TextLink>
              )}{' '}
              · {formatDay(dayIn(d.dueAt, zone), t.locale)}
            </p>
          ))}
        </section>
      )}
      {(await searchParams).saved === '1' && <p role="status">{t('crm.saved')}</p>}
      {row.identities && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('crm.details')}</h2>
          {row.identities.length ? (
            <ul>
              {row.identities.map((item) => (
                <li
                  className="border-b border-border py-3 wrap-anywhere"
                  key={item.channel + ':' + item.value}
                >
                  <bdi dir="ltr">{item.value}</bdi>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary">{t('crm.none')}</p>
          )}
        </section>
      )}
      {edit && (
        <details key={row.version} className="border-t border-border py-3">
          <summary className="min-h-control cursor-pointer text-action">{t('crm.edit')}</summary>
          <Form action={saveCustomer.bind(null, business, 'edit')}>
            {revision}
            <TextField
              label={t('crm.name')}
              name="name"
              required
              maxLength={200}
              defaultValue={row.name}
            />
            <TextField
              label={t('crm.tags')}
              name="tags"
              hint={t('crm.separator')}
              defaultValue={row.tags.join(', ')}
            />
            <div>
              <SubmitButton>{t('ui.save')}</SubmitButton>
            </div>
          </Form>
        </details>
      )}
      {preview &&
        [false, true].map((undo) => {
          const group = undo ? preview.merged : preview.candidates;
          if (!group.length) return null;
          return (
            <section key={String(undo)} className="grid gap-3 border-t border-border pt-4">
              <h2 className="text-lg">{t(undo ? 'crm.merged' : 'crm.duplicates')}</h2>
              {!undo && <p className="text-secondary">{t('crm.explanation')}</p>}
              {group.map((item) => (
                <details key={item.id}>
                  <summary className="min-h-control cursor-pointer wrap-anywhere">
                    {item.name}
                  </summary>
                  {item.tags.length > 0 && <p className="wrap-anywhere">{item.tags.join(' · ')}</p>}
                  <ul>
                    {item.identities.map((identity) => (
                      <li className="wrap-anywhere" key={identity.channel + identity.value}>
                        <bdi dir="ltr">{identity.value}</bdi>
                      </li>
                    ))}
                  </ul>
                  <Form action={saveCustomer.bind(null, business, undo ? 'unmerge' : 'merge')}>
                    {revision}
                    <input type="hidden" name="other" value={item.id} />
                    <input type="hidden" name="otherVersion" value={item.version} />
                    <label className="flex min-h-control items-center gap-2">
                      <input type="checkbox" name="confirmed" value="yes" required />
                      {t(undo ? 'crm.undoYes' : 'crm.mergeYes')}
                    </label>
                    <div>
                      <SubmitButton variant="secondary">
                        {t(undo ? 'crm.unmerge' : 'crm.merge')}
                      </SubmitButton>
                    </div>
                  </Form>
                </details>
              ))}
            </section>
          );
        })}
      <section className="grid gap-4 border-t border-border pt-4">
        <details>
          <summary className="min-h-control cursor-pointer">{t('crm.files')}</summary>
          <ul className="grid gap-3 py-3">
            {found.files.map((f) => (
              <li className="wrap-anywhere" key={f.id}>
                {f.status === 'clean' ? (
                  <a
                    className="underline"
                    href={'/app/customers/files?business=' + business + '&id=' + f.id}
                  >
                    {f.name}
                  </a>
                ) : (
                  <bdi>{f.name}</bdi>
                )}{' '}
                · {t(`crm.${z.enum(['locked', 'blocked', 'uploading', 'clean']).parse(f.status)}`)}
              </li>
            ))}
          </ul>
          {edit && (
            <Attachment
              business={business}
              contactId={id}
              labels={messagesOf[t.locale].crm.attachment}
            />
          )}
        </details>
        <h2 className="text-lg">{t('crm.history')}</h2>
        {edit && (
          <Form key={events[0]?.id} action={saveCustomer.bind(null, business, 'note')}>
            <input type="hidden" name="id" value={id} />
            {!!found.colleagues.length && (
              <SelectField
                name="mentionedId"
                label={t('crm.mention')}
                options={[
                  { value: '', label: t('crm.nobody') },
                  ...found.colleagues.map((m) => ({ value: m.userId, label: m.name! })),
                ]}
              />
            )}
            <Checkbox name="handover" value="yes" label={t('crm.handover')} />
            <TextArea label={t('crm.note')} name="note" rows={3} maxLength={4000} required />
            <div>
              <SubmitButton>{t('crm.addNote')}</SubmitButton>
            </div>
          </Form>
        )}
        <ol className="divide-y divide-border">
          {events.map((event) => (
            <li key={event.id} className="grid gap-1 py-3">
              <time className="text-sm text-secondary" dateTime={event.createdAt.toISOString()}>
                {formatDay(dayIn(event.createdAt, zone), t.locale)} ·{' '}
                {formatTime(event.createdAt, t.locale, zone)}
              </time>
              {event.handover && <strong className="block">{t('crm.handover')}</strong>}
              <p className="whitespace-pre-line wrap-anywhere">
                {event.note ??
                  actionText(messagesOf[t.locale], 'business', 'contact.' + event.action) ??
                  t('crm.event')}
              </p>
            </li>
          ))}
        </ol>
        {events.length === 50 && (
          <TextLink href={'/app/customers/' + id + '?before=' + events.at(-1)!.id}>
            {t('crm.earlier')}
          </TextLink>
        )}
      </section>
      {archive && (
        <details className="border-t border-border py-3">
          <summary className="min-h-control cursor-pointer text-danger">{t('crm.archive')}</summary>
          <Form action={saveCustomer.bind(null, business, 'archive')}>
            {revision}
            <label className="flex min-h-control items-center gap-2">
              <input type="checkbox" name="confirmed" value="yes" required />
              {t('crm.confirm')}
            </label>
            <div>
              <SubmitButton variant="danger">{t('crm.archive')}</SubmitButton>
            </div>
          </Form>
        </details>
      )}
    </div>
  );
}
