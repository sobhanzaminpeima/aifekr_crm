import { isForDevelopers } from '@/lib/developer';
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
  searchParams: Promise<{ saved?: string }>;
}) {
  if (!isForDevelopers()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope, member) => {
    try {
      const row = await contactById(scope, id);
      return {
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
  const { business, row, edit, archive } = found;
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
