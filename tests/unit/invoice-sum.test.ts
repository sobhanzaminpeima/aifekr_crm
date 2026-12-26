import { describe, expect, it } from 'vitest';
import { sumOf, textsOf } from '@/app/app/invoices/sum';
import { fill, missingIn, placesOf } from '@/lib/invoices/contract-text';
import { priceOrder } from '@/lib/shop/pricing';

const none = { kind: '' as const, value: '', shipping: '' };
const row = {
  title: 'دوخت',
  variantId: null,
  unit: null,
  quantity: 3,
  unitPrice: 1_234_560n,
  taxRate: 950,
  taxIncluded: false,
};

describe('the sum while somebody types', () => {
  it('is the one of the server, for each way to write numbers', () => {
    for (const locale of ['fa', 'en'] as const)
      for (const taxIncluded of [true, false])
        for (const hand of [null, { kind: 'percent', value: 1250n } as const]) {
          const lines = [
            { ...row, taxIncluded },
            { ...row, quantity: 1000, taxRate: 0 },
          ];
          const server = priceOrder(lines, hand, 500_000n, 'IRR');
          const typed = sumOf(
            textsOf(lines, 'IRR', locale),
            { kind: hand ? 'percent' : '', value: hand ? '۱۲٫۵' : '', shipping: '۵۰٬۰۰۰' },
            'IRR',
          );
          expect(typed).toMatchObject({
            subtotal: server.subtotal,
            discount: server.discountTotal,
            shipping: server.shipping,
            total: server.total,
          });
        }
  });
  it('says nothing while a line is not finished', () => {
    const [line] = textsOf([row], 'IRR', 'fa');
    for (const wrong of [{ quantity: '۰' }, { quantity: '۱.۵' }, { price: 'صد' }, { tax: '۱۰۱' }])
      expect(sumOf([{ ...line!, ...wrong }], none, 'IRR')).toBeNull();
    expect(sumOf([], none, 'IRR')).toBeNull();
  });
});

describe('the places of a contract', () => {
  it('are filled once, also when a value looks like a place', () => {
    const body = 'میان {{customer}} و {{business}}: {{کار}}';
    expect(placesOf(body)).toEqual(['customer', 'business', 'کار']);
    const values = { customer: '{{business}}', business: 'بهار' };
    expect(fill(body, values)).toBe('میان {{business}} و بهار: {{کار}}');
    expect(missingIn(body, values)).toEqual(['کار']);
  });
});
