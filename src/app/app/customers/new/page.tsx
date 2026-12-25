import { isForDevelopers } from '@/lib/developer';
import { notFound } from 'next/navigation';
import { allows, authorize } from '@/lib/access';
import { ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField, SelectField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { look } from '../../settings/work';
import { Blocked } from '../../settings/blocked';
import { saveCustomer } from '../actions';

export default async function AddCustomer() {
  if (!isForDevelopers()) notFound();
  const t = await getT();
  const { why, found } = await look(async (scope, member) => {
    await authorize(scope, 'customer.view');
    const { branches } = await authorize(scope, 'customer.edit');
    const rows = await scope.tx.branch.findMany({
      where: { deletedAt: null, ...(branches === 'all' ? {} : { id: { in: [...branches] } }) },
      select: { id: true, name: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return {
      business: scope.businessId,
      details: allows(member.access, 'customer.contact_details'),
      rows,
    };
  });
  if (why) return <Blocked why={why} />;
  const options = found.rows.map(({ id, name }) => ({ value: id, label: name }));
  return (
    <section className="grid max-w-lg gap-6">
      <div>
        <ButtonLink href="/app/customers">{t('crm.back')}</ButtonLink>
      </div>
      <h1 className="text-xl">{t('crm.add')}</h1>
      {!options.length ? (
        <p>{t('crm.noBranch')}</p>
      ) : (
        <Form action={saveCustomer.bind(null, found.business, 'create')}>
          <TextField name="name" label={t('crm.name')} maxLength={200} required />
          <SelectField
            name="kind"
            label={t('crm.kind')}
            options={(['person', 'company'] as const).map((value) => ({
              value,
              label: t(`crm.${value}`),
            }))}
            defaultValue="person"
            required
          />
          <SelectField
            name="branchId"
            label={t('crm.branch')}
            options={options}
            defaultValue={options[0]!.value}
            required
          />
          {found.details && (
            <>
              <TextField
                name="phones"
                kind="phone"
                label={t('crm.phone')}
                hint={t('crm.separator')}
              />
              <TextField
                name="emails"
                kind="email"
                multiple
                label={t('crm.email')}
                hint={t('crm.separator')}
              />
            </>
          )}
          <TextField name="tags" label={t('crm.tags')} hint={t('crm.separator')} />
          <div>
            <SubmitButton>{t('ui.save')}</SubmitButton>
          </div>
        </Form>
      )}
    </section>
  );
}
