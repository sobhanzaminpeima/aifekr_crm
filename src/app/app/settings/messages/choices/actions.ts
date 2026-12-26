'use server';

import { z } from 'zod';
import { dismissTip, saveChoices } from '@/lib/care/choices';
import { memberWork } from '../../../products/work';

const list = z.array(z.string().max(50)).max(50);
const hour = z.coerce.number().int();

export async function save(business: string, data: FormData) {
  const wanted = list.parse(data.getAll('want'));
  const known = list.parse(data.getAll('known'));
  return memberWork(business, (s) =>
    saveChoices(s, {
      off: known.filter((name) => !wanted.includes(name)),
      marketing: data.get('marketing') === 'on',
      quietFrom: hour.parse(data.get('quietFrom')),
      quietTo: hour.parse(data.get('quietTo')),
    }),
  );
}
export async function dismiss(business: string, id: string) {
  return memberWork(business, (s) => dismissTip(s, z.uuid().parse(id)));
}
