import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/ui/states';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { quoteTemplates } from '@/lib/invoices/templates';
import { ActButton } from '../../account/parts/act-button';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { removeTemplate } from '../actions';

export default async function QuoteTemplates() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => {
    await authorize(scope, 'quote.edit');
    return { business: scope.businessId, rows: await quoteTemplates(scope) };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  return (
    <div className="grid min-w-0 max-w-3xl gap-6">
      <Head
        title={t('invoice.quote.templates')}
        back={{ href: '/app/quotes', label: t('invoice.quote.title') }}
      />
      {found.rows.length === 0 ? (
        <EmptyState
          title={t('invoice.quote.templatesNone')}
          text={t('invoice.quote.templatesText')}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {found.rows.map(({ id, name, lines }) => (
            <li key={id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 grow wrap-anywhere">
                {name}
                <span className="block text-sm text-secondary">
                  {lines.map(({ title }) => title).join('، ')}
                </span>
              </span>
              <ActButton
                action={removeTemplate.bind(null, found.business, 'quote', id)}
                variant="quiet"
                label={t('shop.remove')}
                fullLabel={`${t('shop.remove')} ${name}`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
