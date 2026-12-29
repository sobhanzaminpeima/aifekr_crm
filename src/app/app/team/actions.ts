'use server';

import { sayThanks } from '@/lib/team';
import { memberWork, reader } from '../products/work';

export async function say(business: string, data: FormData) {
  const read = reader(data);
  return memberWork(business, (s) =>
    sayThanks(s, { toId: read.text('toId'), text: read.text('text') }),
  );
}
