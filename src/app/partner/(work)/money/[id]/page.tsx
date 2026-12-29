import { Facts, PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { Sum } from '@/app/app/settings/plan/parts';
import { PrintButton } from '@/components/shell/print-button';
import { BackLink } from '@/components/ui/back-link';
import { Table } from '@/components/ui/table';
import { getT } from '@/lib/i18n/server';
import { readInvoice } from '@/lib/resellers/account';
import { localDigits } from '@/lib/text/digits';
import { read } from '../../../run';
import { Missing, whenOf } from '../../parts';

export default async function ResellerInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await read(async (s) => ({ ...(await readInvoice(s, id)), house: s.house }));
  if (!found) return <Missing />;
  const { bill, lines, house } = found;
  const t = await getT();
  const when = whenOf(house.region, t);
  const sum = (amount: bigint) => <Sum amount={amount} currency={bill.currency} t={t} />;
  return (
    <div className="grid max-w-3xl min-w-0 gap-8">
      <div className="grid gap-3 print:hidden">
        <BackLink href="/partner/money">{t('partner.money.title')}</BackLink>
      </div>
      <PageHead
        title={t('partner.money.invoiceOf', {
          month: localDigits(bill.month.replace('-', '/'), t.locale),
        })}
      />
      <Facts
        rows={[
          [t('partner.money.number'), localDigits(bill.number, t.locale)],
          [t('partner.money.seller'), t('app.name')],
          [t('partner.money.buyer'), house.name],
          [t('partner.money.from'), when(bill.fromAt)],
          [t('partner.money.to'), when(new Date(bill.untilAt.getTime() - 1))],
          [t('partner.money.due'), when(bill.dueAt)],
          [
            t('partner.money.total'),
            <strong key="s" className="text-md">
              {sum(bill.total)}
            </strong>,
          ],
        ]}
      />
      <Table
        caption={t('partner.money.lines')}
        rows={lines}
        rowKey={(line) => line.id}
        columns={[
          {
            key: 'what',
            header: t('partner.money.what'),
            cell: ({ kind, name }) => (
              <span className="grid">
                {t(`partner.money.kinds.${kind as 'charge'}`)}
                {name && <span className="text-sm text-secondary wrap-anywhere">{name}</span>}
              </span>
            ),
          },
          {
            key: 'day',
            header: t('partner.money.day'),
            cell: ({ createdAt }) => when(createdAt),
          },
          {
            key: 'amount',
            header: t('partner.money.amount'),
            numeric: true,
            // On the invoice a sale is what the reseller pays, so it stands without a minus.
            cell: ({ amount }) => sum(-amount),
          },
        ]}
      />
      <div className="print:hidden">
        <PrintButton>{t('partner.money.print')}</PrintButton>
      </div>
    </div>
  );
}
