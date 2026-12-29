import { notFound } from 'next/navigation';
import { Section } from '@/components/ui/card';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { contractTemplates } from '@/lib/invoices/templates';
import { ActButton } from '../../account/parts/act-button';
import { summary } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { removeTemplate } from '../../quotes/actions';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';

export default async function ContractTemplates() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => {
    await authorize(scope, 'contract.edit');
    return { business: scope.businessId, ...(await contractTemplates(scope)) };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const text = (name: string, body: string) => (
    <details className="min-w-0 grow">
      <summary className={summary}>{name}</summary>
      <p className="py-3 text-sm whitespace-pre-line wrap-anywhere">{body}</p>
    </details>
  );
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.contract.templates')}
        back={{ href: '/app/contracts', label: t('invoice.contract.title') }}
      />
      <p className="rounded-md bg-warning-soft px-4 py-3 text-sm">{t('invoice.contract.legal')}</p>
      <Section title={t('invoice.contract.own')}>
        {found.own.length === 0 ? (
          <p className="text-secondary">{t('invoice.contract.ownNone')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {found.own.map(({ id, name, body }) => (
              <li key={id} className="flex flex-wrap items-start gap-3 py-2">
                {text(name, body)}
                <ActButton
                  action={removeTemplate.bind(null, found.business, 'contract', id)}
                  variant="quiet"
                  label={t('shop.remove')}
                  fullLabel={`${t('shop.remove')} ${name}`}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t('invoice.contract.starter')}>
        <ul className="divide-y divide-border border-y border-border">
          {found.starters.map(({ name, body }) => (
            <li key={name} className="py-2">
              {text(name, body)}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
