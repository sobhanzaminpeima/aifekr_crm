'use server';

import type { FormResult } from '@/components/ui/form';
import { readSetting, saveSetting, switchShop } from '@/lib/shop/setting';
import { FieldProblem, reader, shopWork } from '../../products/work';

export async function changeShop(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await readSetting(scope);
    const money = (name: string) => read.money(name, currency);
    const holdMinutes = read.count('holdMinutes');
    if (holdMinutes < 5 || holdMinutes > 1440)
      throw new FieldProblem('holdMinutes', 'shop.setting.holdMinutesHint');
    await saveSetting(scope, {
      version: Number(read.text('version')),
      holdMinutes,
      shippingFee: money('shippingFee'),
      freeShippingFrom: read.mayBe('freeShippingFrom', money),
      handLimit: read.percent('handLimit'),
      lowStock: read.count('lowStock'),
      greeting: read.text('greeting'),
    });
    return '/app/settings/shop?done=saved';
  });
}

export async function switchBot(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, (scope) =>
    switchShop(scope, { id: read.text('id'), isOn: read.text('isOn') === 'yes' }),
  );
}
