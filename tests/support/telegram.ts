import { connectChannel, drain, IGNORED, receive } from '@/lib/channels/receipts';
import { deliverNext } from '@/lib/channels/worker';
import type { Database } from '@/lib/db';
import { switchShop } from '@/lib/shop/setting';
import type { Shop } from './shop';

type Key = { text: string; callback_data: string };
type Sent = { text: string; keys: Key[] };
let updates = 1;
let chats = 100_000;

/** A bot of this shop. Telegram itself is simulated on both sides: nothing leaves this computer. */
export async function newBot(db: Database, shop: Shop, isShopOn = true) {
  const { as, boss, branchId, businessId } = shop;
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { medium: 'telegram', label: 'بات', branchId, token: 'x'.repeat(40) }),
  );
  if (isShopOn) await as(boss, (s) => switchShop(s, { id, isOn: true }));
  const system = { businessId, actor: { type: 'system' as const, id } };

  /** One person with Telegram on the phone. */
  function buyer(chat = ++chats) {
    const from = { id: chat, is_bot: false, first_name: 'نگار' };
    const seen: Sent[] = [];
    /** Gives an update to our server as Telegram does, and returns what the phone shows then. */
    async function update(content: object, updateId = ++updates): Promise<Sent[]> {
      const raw = Buffer.from(JSON.stringify({ update_id: updateId, ...content }));
      const receipt = await db.withTenant(system, (s) =>
        receive(s, id, { secret, origin: null, raw }, 'telegram'),
      );
      if (!receipt || receipt === IGNORED) throw new Error('The update was not accepted.');
      if (!(await db.withTenant(system, (s) => drain(s, id, receipt))))
        throw new Error('The update is not done.');
      return arrive();
    }
    async function arrive(): Promise<Sent[]> {
      const thread = await shop.system(({ tx }) =>
        tx.conversation.findFirst({ where: { connectionId: id, sender: String(chat) } }),
      );
      const now: Sent[] = [];
      const telegram = async (_token: string, method: string, data: object) => {
        const { text, chat_id, reply_markup } = data as {
          text: string;
          chat_id: string;
          reply_markup?: { inline_keyboard: Key[][] };
        };
        if (method !== 'sendMessage' || chat_id !== String(chat)) throw new Error('Wrong message.');
        now.push({ text, keys: reply_markup?.inline_keyboard.flat() ?? [] });
        return { ok: true, result: { message_id: 1 + seen.length + now.length } };
      };
      // The clock of a database in a virtual machine can step back a little. What was queued just
      // before is due a moment later, and the worker would come again.
      for (let tries = 0; thread && tries < 40; tries++) {
        while (await deliverNext(db, businessId, thread.id, { telegram }));
        const left = await shop.system(({ tx }) =>
          tx.inboxMessage.count({ where: { conversationId: thread.id, status: 'queued' } }),
        );
        if (left === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      seen.push(...now);
      return now;
    }
    const message = (more: object) => ({
      message: { message_id: ++updates, chat: { id: chat, type: 'private' }, from, ...more },
    });
    const write = (text: string) => update(message({ text }));
    const send = (data: string, updateId?: number) =>
      update(
        {
          callback_query: {
            id: String(++updates),
            from,
            message: { chat: { id: chat, type: 'private' } },
            data,
          },
        },
        updateId,
      );
    /** The newest button with this text, as a finger finds it. */
    function find(text: string): string {
      for (const { keys } of seen.toReversed()) {
        const key = keys.find((one) => one.text === text);
        if (key) return key.callback_data;
      }
      throw new Error(`There is no button "${text}". Last: ${JSON.stringify(seen.at(-1))}`);
    }
    return {
      chat,
      seen,
      write,
      send,
      find,
      arrive,
      photo: () => update(message({ photo: [{ file_id: 'photo1' }] })),
      press: (text: string) => send(find(text)),
      last: () => seen.at(-1)!,
    };
  }
  return { id, secret, buyer };
}
