'use server';

import { setBranchPrice } from '@/lib/shop/branches';
import { readSetting } from '@/lib/shop/setting';
import { countStock } from '@/lib/shop/stock';
import { decideTransfer, receiveTransfer, requestTransfer } from '@/lib/shop/transfers';
import { reader, shopWork } from '../../work';

type Change = 'count' | 'price' | 'reset' | 'ask' | 'approve' | 'refuse' | 'receive';

export async function changeBranch(business: string, change: Change, data: FormData) {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const branchId = read.text('branchId');
    const variantId = read.text('variantId');
    const nonce = read.text('nonce');
    switch (change) {
      case 'count':
        return void (await countStock(scope, {
          branchId,
          nonce,
          items: [{ variantId, seen: read.count('seen'), stock: read.count('stock') }],
        }));
      case 'price':
      case 'reset': {
        const { currency } = await readSetting(scope);
        return setBranchPrice(scope, {
          branchId,
          variantId,
          version: read.count('version'),
          price: change === 'reset' ? null : read.money('price', currency),
        });
      }
      case 'ask':
        return void (await requestTransfer(scope, {
          nonce,
          source: branchId,
          destination: read.text('destination'),
          lines: [{ variantId, quantity: read.count('quantity') }],
        }));
      case 'approve':
      case 'refuse':
        return decideTransfer(scope, { ...read.revision(), approve: change === 'approve' });
      case 'receive':
        return receiveTransfer(scope, {
          ...read.revision(),
          lines: read
            .many('variantId')
            .map((id) => ({ variantId: id, quantity: read.count('received-' + id) })),
        });
    }
  });
}
