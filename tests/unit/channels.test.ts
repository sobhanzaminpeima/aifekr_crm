import { expect, it, vi } from 'vitest';
import { hashToken, newToken } from '@/lib/accounts/token';
import {
  adapter,
  permitsOrigin,
  refusal,
  optedOutBy,
  type Policy,
  type Capabilities,
  type Outgoing,
} from '@/lib/channels';
const secret = newToken();
const origin = 'https://shop.example';
const capabilities: Capabilities = { formats: ['text'], automation: true, replyWindowMs: 60000 };
const now = new Date(60000);
const policy: Policy = {
  actor: 'automation',
  purpose: 'inquiry',
  consent: 'unknown',
  humanOnly: false,
  optedOut: false,
  lastInbound: new Date(1),
};
const content = { type: 'text', body: 'علي' } as const;
const raw = Buffer.from(JSON.stringify({ eventId: '1', messageId: '2', sender: '3', content }));
const request = { raw, secret, origin };
const message: Outgoing = { id: '4', recipient: '3', content };
const config = {
  capabilities,
  secretHash: hashToken(secret),
  origins: [origin],
  deliver: vi.fn(async () => ({ status: 'accepted' as const, providerId: '5' })),
};
it('requires a connection secret and an exact approved origin before accepting a receipt', () => {
  const channel = adapter(config);
  expect(channel.verifyWebhook(request)).toBe(true);
  for (const changed of [
    { secret: null },
    { secret: newToken() },
    { raw: Buffer.alloc(65537) },
    { origin: null },
    { origin: 'https://shop.example.evil.example' },
  ])
    expect(channel.verifyWebhook({ ...request, ...changed })).toBe(false);
  for (const bad of [
    'http://shop.example',
    'null',
    'https://shop.example/',
    'https://user@shop.example',
  ])
    expect(permitsOrigin(bad, [bad])).toBe(false);
  expect(channel.parseInbound(raw)?.content.body).toBe('علی');
  for (const bad of [Buffer.from([255]), Buffer.from('{}'), Buffer.alloc(65537)])
    expect(channel.parseInbound(bad)).toBeNull();
});
it('checks consent and restrictions before calling a provider', async () => {
  const channel = adapter(config);
  for (const changed of [
    { optedOut: true },
    { consent: 'withdrawn' },
    { purpose: 'marketing' },
    { humanOnly: true },
    { lastInbound: null },
    { lastInbound: new Date(0) },
    { lastInbound: new Date(60001) },
  ] as Partial<Policy>[])
    expect(await channel.send(message, { ...policy, ...changed }, now)).toEqual({
      status: 'failed',
    });
  expect(refusal(capabilities, policy, 'voice', now)).toBe('format');
  expect(refusal({ ...capabilities, automation: false }, policy, 'text', now)).toBe('human');
  expect(config.deliver).not.toHaveBeenCalled();
  expect(await channel.send(message, policy, now)).toEqual({ status: 'accepted', providerId: '5' });
  expect(config.deliver).toHaveBeenCalledTimes(1);
});
it('keeps uncertain delivery distinct from rejection and does not surface transport errors', async () => {
  const channel = adapter({
    ...config,
    deliver: async () => {
      throw new Error(secret);
    },
  });
  expect(await channel.send(message, policy, now)).toEqual({ status: 'unknown' });
});
it('recognises explicit withdrawal without interpreting ordinary text as a command', () => {
  expect(optedOutBy('  STOP ')).toBe(true);
  expect(optedOutBy('لغو عضويت')).toBe(true);
  expect(optedOutBy('لغو سفارش')).toBe(false);
});

import { telegramInbound, telegramRequest, telegramTransport } from '@/lib/channels/telegram';
it('decodes private Telegram messages, attachments and button clicks without trusting display names', () => {
  const chat = { id: 42, type: 'private' },
    from = { id: 42, is_bot: false, first_name: 'test' };
  const base = { chat, from, message_id: 19 };
  const decode = (fields: object) =>
    telegramInbound({ update_id: 1, message: { ...base, ...fields } });
  expect(decode({ text: 'hello' })).toMatchObject({
    sender: '42',
    messageId: '19',
    content: { body: 'hello' },
  });
  expect(decode({ photo: [{ file_id: 'small' }, { file_id: 'big' }] })).toMatchObject({
    content: { type: 'photo', file: 'big' },
  });
  expect(decode({ voice: { file_id: 'voice' } })).toMatchObject({ content: { type: 'voice' } });
  expect(decode({ document: { file_id: 'file' } })).toMatchObject({ content: { type: 'file' } });
  expect(decode({ from: { ...from, id: 55 }, text: 'other' })).toBeNull();
  expect(
    telegramInbound({
      update_id: 1,
      callback_query: { id: '5', from, message: { chat }, data: 'ok' },
    }),
  ).toMatchObject({ sender: '42', messageId: 'button:5', content: { body: 'ok' } });
});
it('uses the right Telegram method and never returns bot credentials on transport errors', async () => {
  for (const [type, method] of [
    ['voice', 'sendVoice'],
    ['photo', 'sendPhoto'],
    ['file', 'sendDocument'],
  ] as const)
    expect(telegramRequest({ ...message, content: { type, file: 'file' } }).method).toBe(method);
  expect(
    telegramRequest({
      ...message,
      content: { type: 'buttons', body: 'hello', buttons: [{ value: 'yes', text: 'Yes' }] },
    }),
  ).toMatchObject({
    method: 'sendMessage',
    data: { reply_markup: { inline_keyboard: [[{ callback_data: 'yes' }]] } },
  });
  const send = (result: unknown) => telegramTransport(secret, async () => result)(message);
  expect(await send({ ok: true, result: { message_id: 123 } })).toEqual({
    status: 'accepted',
    providerId: '123',
  });
  expect(await send({ ok: false, error_code: 429 })).toEqual({ status: 'retry' });
  expect(await send({ ok: false, error_code: 400 })).toEqual({ status: 'failed' });
  expect(
    await telegramTransport(secret, async () => {
      throw new Error(secret);
    })(message),
  ).toEqual({ status: 'unknown' });
});
