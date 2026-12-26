import { z } from 'zod';
import type { Outgoing, Transport } from '.';

const who = z.object({
  id: z.int().positive(),
  is_bot: z.literal(false),
  first_name: z.string(),
  last_name: z.string().optional(),
});
const file = z.object({ file_id: z.string() });
const chat = z.object({ id: z.int().positive(), type: z.literal('private') });
const update = z.object({
  update_id: z.int().nonnegative(),
  message: z
    .object({
      message_id: z.int().positive(),
      chat,
      from: who,
      text: z.string().optional(),
      caption: z.string().optional(),
      voice: file.optional(),
      document: file.optional(),
      photo: z.array(file).max(20).optional(),
    })
    .optional(),
  callback_query: z
    .object({ id: z.string(), from: who, message: z.object({ chat }), data: z.string().max(64) })
    .optional(),
});
export function telegramInbound(raw: unknown) {
  const event = update.parse(raw);
  const msg = event.message,
    click = event.callback_query;
  const person = msg?.from ?? click?.from;
  if (!person || !!msg === !!click || person.id !== (msg ?? click?.message)?.chat.id) return null;
  const base = {
    eventId: String(event.update_id),
    sender: String(person.id),
    name: [person.first_name, person.last_name].filter(Boolean).join(' '),
  };
  if (click)
    return {
      ...base,
      messageId: 'button:' + click.id,
      content: { type: 'text', body: click.data },
    };
  if (!msg) return null;
  const media = msg.photo?.at(-1) ?? msg.voice ?? msg.document;
  const content = media
    ? {
        type: msg.photo?.length ? 'photo' : msg.voice ? 'voice' : 'file',
        file: media.file_id,
        body: msg.caption,
      }
    : { type: 'text', body: msg.text };
  return { ...base, messageId: String(msg.message_id), content };
}

/** Buttons beside each other. A long text gets a row of its own, because a phone would cut it. */
function rows<B extends { text: string }>(buttons: readonly B[], columns: number): B[][] {
  const all: B[][] = [];
  const isLong = ({ text }: B) => text.length > 36 / columns;
  for (const one of buttons) {
    const last = all.at(-1);
    if (last && last.length < columns && !isLong(one) && !isLong(last[0]!)) last.push(one);
    else all.push([one]);
  }
  return all;
}

export function telegramRequest({ recipient, content }: Outgoing) {
  const common = { chat_id: recipient };
  if (content.type === 'text')
    return { method: 'sendMessage', data: { ...common, text: content.body } };
  if (content.type === 'buttons')
    return {
      method: 'sendMessage',
      data: {
        ...common,
        text: content.body,
        reply_markup: {
          inline_keyboard: rows(content.buttons, content.columns ?? 1).map((row) =>
            row.map((b) => ({ text: b.text, callback_data: b.value })),
          ),
        },
      },
    };
  const field = content.type === 'file' ? 'document' : content.type;
  return {
    method: field === 'document' ? 'sendDocument' : field === 'voice' ? 'sendVoice' : 'sendPhoto',
    data: { ...common, [field]: content.file, caption: content.body },
  };
}

export type TelegramCall = (token: string, method: string, data: object) => Promise<unknown>;
export function telegramTransport(token: string, call: TelegramCall): Transport {
  return async (message) => {
    const { method, data } = telegramRequest(message);
    try {
      const response = z
        .discriminatedUnion('ok', [
          z.object({ ok: z.literal(true), result: z.object({ message_id: z.int().positive() }) }),
          z.object({ ok: z.literal(false), error_code: z.int() }),
        ])
        .parse(await call(token, method, data));
      if (response.ok)
        return { status: 'accepted', providerId: String(response.result.message_id) };
      return {
        status: response.error_code === 429 || response.error_code >= 500 ? 'retry' : 'failed',
      };
    } catch {
      return { status: 'unknown' };
    }
  };
}
