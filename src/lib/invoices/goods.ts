import { allows, authorize, grantOf } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { modulesOn } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { titleOf } from '@/lib/shop/catalog';
import { searchText } from '@/lib/text/normalize';
import { look, partyOf, payer, type Party } from './common';
import { moneySetting } from './setting';

export type BillGoods = {
  variantId: string;
  title: string;
  price: bigint;
  /** Hundredths of a percent. */
  taxRate: number;
  taxIncluded: boolean;
};
/** What the shop sells, to write a line without typing it. Its price can be changed there. */
export async function goodsToBill(scope: TenantScope, q: string): Promise<BillGoods[]> {
  await authorize(scope, 'product.view');
  if (!(await modulesOn(scope)).has('shop')) return [];
  const { currency } = await moneySetting(scope);
  const text = searchText(q.slice(0, 200));
  const rows = await scope.tx.productVariant.findMany({
    where: {
      enabled: true,
      product: { status: 'active', currency },
      ...(text
        ? {
            OR: [
              { product: { searchName: { contains: text } } },
              { sku: { contains: q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: [{ productId: 'desc' }, { position: 'asc' }],
    take: 20,
    include: { product: { include: { taxRate: true } } },
  });
  return rows.map(({ id, price, values, product }) => ({
    variantId: id,
    title: titleOf(product.name, values),
    price,
    taxRate: product.taxRate?.rate ?? 0,
    taxIncluded: product.taxRate?.included ?? false,
  }));
}

/** The buyer as on the last paper of this customer, so that nobody types an address twice. */
export async function buyerFor(
  scope: TenantScope,
  action: 'invoice.edit' | 'quote.edit',
  contactId: string,
): Promise<{ id: string; buyer: Party }> {
  const { grant, access } = await look(scope, action);
  const contact = await payer(scope, grant, contactId);
  const { tx } = scope;
  const invoices = grantOf(access, 'invoice.view');
  const quotes = grantOf(access, 'quote.view');
  const paper =
    (invoices &&
      (await tx.invoice.findFirst({
        where: { ...limitTo(invoices), contactId: contact.id, kind: 'invoice' },
        orderBy: { id: 'desc' },
        select: { buyer: true },
      }))) ??
    (quotes &&
      (await tx.quoteVersion.findFirst({
        where: { quote: { ...limitTo(quotes), contactId: contact.id } },
        orderBy: { id: 'desc' },
        select: { buyer: true },
      })));
  const empty = { phone: '', nationalId: '', economicCode: '', address: '', postalCode: '' };
  return {
    id: contact.id,
    buyer: paper ? partyOf(paper.buyer) : { ...empty, name: contact.name },
  };
}
export const seesGoods = (access: Parameters<typeof allows>[0]) => allows(access, 'product.view');
