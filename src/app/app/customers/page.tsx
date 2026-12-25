import { isForDevelopers } from '@/lib/developer';
import { notFound } from 'next/navigation';
import { UsersRound, Plus } from 'lucide-react';
import { z } from 'zod';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { allows, authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { contacts } from '@/lib/crm/contacts';
import { getT } from '@/lib/i18n/server';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { saveCustomer } from './actions';

type Params = Promise<Record<string, string | string[] | undefined>>;
export default async function Customers({ searchParams }: { searchParams: Params }) {
  if (!isForDevelopers()) notFound();
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.slice(0, 320) : '';
  const before = z.uuid().safeParse(query.before).data;
  const archived = z.uuid().safeParse(query.archived).data;
  const { why, found } = await look(async (scope, member) => {
    const rows = await contacts(scope, q, before);
    const grant = await authorize(scope, 'customer.view');
    const undo =
      archived && allows(member.access, 'customer.delete')
        ? await scope.tx.contact.findFirst({
            where: { ...limitTo(grant), id: archived, deletedAt: { not: null } },
            select: { id: true, version: true },
          })
        : null;
    return {
      download:
        allows(member.access, 'data.export') && allows(member.access, 'customer.contact_details'),
      intake:
        allows(member.access, 'data.import') && allows(member.access, 'customer.contact_details'),
      business: scope.businessId,
      rows,
      undo,
      edit: allows(member.access, 'customer.edit'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, undo, edit, business } = found;
  return (
    <div className="grid max-w-4xl gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl">{t('crm.customers')}</h1>
        <TextLink href="/app/customers/records">{t('crm.records')}</TextLink>
        {found.download && (
          <a className="underline" href={'/app/customers/export?business=' + business}>
            {t('crm.exportCSV')}
          </a>
        )}
        {edit && found.intake && (
          <ButtonLink href="/app/customers/import">{t('crm.intake')}</ButtonLink>
        )}
        {edit && (
          <ButtonLink variant="primary" href="/app/customers/new">
            <Plus aria-hidden />
            {t('crm.add')}
          </ButtonLink>
        )}
      </header>
      {undo && (
        <Form
          className="flex flex-wrap items-center gap-3"
          action={saveCustomer.bind(null, business, 'restore')}
        >
          <span role="status">{t('crm.archived')}</span>
          <input type="hidden" name="id" value={undo.id} />
          <input type="hidden" name="version" value={undo.version} />
          <input type="hidden" name="confirmed" value="yes" />
          <SubmitButton variant="secondary">{t('crm.undo')}</SubmitButton>
        </Form>
      )}
      <form role="search" action="/app/customers" className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField name="q" defaultValue={q} label={t('crm.search')} maxLength={320} />
        </div>
        <Button type="submit">{t('crm.find')}</Button>
      </form>
      {rows.length ? (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <TextLink
                className="inline-flex min-h-control items-center wrap-anywhere"
                href={'/app/customers/' + row.id}
              >
                {row.name}
              </TextLink>
              <span className="text-sm text-secondary">{t(`crm.${row.kind}`)}</span>
              {row.tags.length > 0 && (
                <div className="flex w-full flex-wrap gap-2">
                  {row.tags.map((tag) => (
                    <span
                      className="rounded-md bg-surface-2 px-2 py-1 text-sm wrap-anywhere"
                      key={tag}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-3 py-12 text-secondary">
          <UsersRound aria-hidden />
          <p>{t(q || before ? 'crm.noMatch' : 'crm.empty')}</p>
        </div>
      )}
      {rows.length === 50 && (
        <ButtonLink href={{ pathname: '/app/customers', query: { q, before: rows.at(-1)!.id } }}>
          {t('crm.next')}
        </ButtonLink>
      )}
    </div>
  );
}
