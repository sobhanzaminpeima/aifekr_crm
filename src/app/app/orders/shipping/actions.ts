'use server';

import { readSetting } from '@/lib/shop/setting';
import { archiveZone, saveZone } from '@/lib/shop/shipping';
import { reader, shopWork } from '../../products/work';

export async function changeZone(business: string, step: 'save' | 'archive', data: FormData) {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    if (step === 'archive') await archiveZone(scope, read.revision());
    else {
      const { currency } = await readSetting(scope);
      await saveZone(scope, {
        previous: read.has('id') ? read.revision() : undefined,
        branchId: read.text('branchId'),
        name: read.text('name'),
        places: read
          .text('places')
          .split(/[,،\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
        days: read.count('days'),
        fee: read.money('fee', currency),
        freeFrom: read.mayBe('freeFrom', (key) => read.money(key, currency)),
      });
    }
    return '/app/orders/shipping?done=saved';
  });
}
