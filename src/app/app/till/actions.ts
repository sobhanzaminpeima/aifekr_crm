'use server';
import { resolveShortage } from '@/lib/shop/offline';
import { begin } from '@/lib/shop/common';
import { AppError } from '@/lib/errors';
import { openTill, countTill } from '@/lib/shop/till';
import { editSale, sell, returnSale } from '@/lib/shop/counter';
import { shopSetting } from '@/lib/shop/setting';
import { reader, shopWork } from '../products/work';

type Command = {
  business: string;
  branch: string;
  shiftId: string;
  sale: string;
  version: number;
  currency: string;
  nonce: string;
};
type Task =
  | { kind: 'open' | 'in' | 'out' | 'close' }
  | { kind: 'edit'; variant: string; delta: number }
  | { kind: 'sell'; total: string }
  | { kind: 'return'; id: string; lineId: string; version: number; number: number };
export async function register(command: Command, task: Task, data: FormData) {
  const { business, branch, shiftId, sale, version, nonce } = command;
  const { text, money, count } = reader(data);
  return shopWork(business, async (s) => {
    await begin(s, 'pos.sell');
    const { currency } = await shopSetting(s);
    if (currency !== command.currency) throw new AppError('crm.conflict');
    const read = (field: string) => (text(field) ? money(field, currency) : 0n);
    const url = new URLSearchParams({ branch, shift: shiftId });
    const revision = { shiftId, sale, version };
    if (task.kind === 'open') {
      url.set(
        'shift',
        await openTill(s, {
          branchId: branch,
          nonce,
          cash: money('amount', currency),
          name: text('name'),
        }),
      );
    } else if (task.kind === 'edit') {
      if (await editSale(s, revision, task.variant, task.delta)) url.set('sale', sale);
    } else if (task.kind === 'sell') {
      const id = await sell(s, {
        ...revision,
        cash: read('cash'),
        card: read('card'),
        transfer: read('transfer'),
        total: BigInt(task.total),
      });
      const order = await s.tx.order.findFirstOrThrow({ where: { id }, select: { number: true } });
      url.set('receipt', String(order.number));
    } else if (task.kind === 'return') {
      await returnSale(s, {
        id: task.id,
        shiftId,
        nonce,
        lineId: task.lineId,
        version: task.version,
        quantity: count('quantity'),
        method: text('method') as 'cash' | 'card' | 'transfer',
        reason: text('reason'),
        restock: text('restock') === 'yes',
      });
      url.set('receipt', String(task.number));
    } else await countTill(s, shiftId, task.kind, money('amount', currency), nonce);
    return '/app/till?' + url;
  });
}

export async function reviewShortage(business: string, id: string, data: FormData) {
  return shopWork(business, async (s) => {
    await resolveShortage(s, id, reader(data).text('reason'));
  });
}
