import withdrawalWords from './withdrawal-words.json' with { type: 'json' };
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { hashToken, isToken } from '@/lib/accounts/token';
import { cleanText, cleanLine, searchText } from '@/lib/text/normalize';

export type Medium = 'web' | 'telegram' | 'sms' | 'email';
export type Content = 'text' | 'photo' | 'voice' | 'file' | 'buttons';
export type Capabilities = {
  formats: readonly Content[];
  automation: boolean;
  replyWindowMs: number | null;
};
export type Policy = {
  actor: 'staff' | 'automation';
  purpose: 'inquiry' | 'marketing';
  consent: 'granted' | 'unknown' | 'withdrawn';
  optedOut: boolean;
  humanOnly: boolean;
  lastInbound: Date | null;
};
export function refusal(c: Capabilities, p: Policy, format: Content, now: Date) {
  if (
    p.optedOut ||
    p.consent === 'withdrawn' ||
    (p.purpose === 'marketing' && p.consent !== 'granted')
  )
    return 'consent';
  if (p.actor === 'automation' && (p.humanOnly || !c.automation)) return 'human';
  if (!c.formats.includes(format)) return 'format';
  if (c.replyWindowMs !== null) {
    const age = p.lastInbound ? now.getTime() - p.lastInbound.getTime() : NaN;
    if (!(age >= 0 && age < c.replyWindowMs)) return 'window';
  }
  return null;
}
const stops = new Set(withdrawalWords.map(searchText));
export const optedOutBy = (body: string) => stops.has(searchText(body));
export function permitsOrigin(origin: string | null, allowed: readonly string[]) {
  if (!origin || !allowed.includes(origin)) return false;
  try {
    const url = new URL(origin);
    return (
      origin === url.origin &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
    );
  } catch {
    return false;
  }
}
const key = z.string().regex(/^[a-zA-Z0-9_.:@+-]{1,180}$/);
const body = z.string().max(4096).transform(cleanText).pipe(z.string().min(1));
export const content = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), body }),
  z.strictObject({ type: z.enum(['voice', 'photo', 'file']), file: key, body: body.optional() }),
  z.strictObject({
    type: z.literal('buttons'),
    body,
    buttons: z
      .array(z.strictObject({ text: z.string().trim().min(1).max(64), value: key.max(64) }))
      .min(1)
      .max(8),
    /** So many beside each other, where the texts are short. One without it. */
    columns: z.int().min(1).max(3).optional(),
  }),
]);
export const inbound = z.strictObject({
  eventId: key,
  messageId: key,
  sender: key,
  name: z.string().max(150).transform(cleanLine).optional(),
  content,
});
export type Inbound = z.output<typeof inbound>;
export type Outgoing = { id: string; recipient: string; content: z.output<typeof content> };
export type Delivery =
  { status: 'accepted'; providerId: string } | { status: 'retry' | 'failed' | 'unknown' };
export type Transport = (message: Outgoing) => Promise<Delivery>;
export type Webhook = { raw: Uint8Array; secret: string | null; origin: string | null };
export type Adapter = {
  capabilities: Capabilities;
  verifyWebhook: (request: Webhook) => boolean;
  parseInbound: (raw: Uint8Array) => Inbound | null;
  send: (message: Outgoing, policy: Policy, now: Date) => Promise<Delivery>;
};
export function adapter(config: {
  capabilities: Capabilities;
  secretHash: string;
  origins?: readonly string[];
  decode?: (event: unknown) => unknown;
  deliver: Transport;
}): Adapter {
  const { capabilities } = config;
  return {
    capabilities,
    verifyWebhook({ raw, secret, origin }) {
      if (!raw.length || raw.length > 65536 || !isToken(secret) || !isToken(config.secretHash))
        return false;
      if (config.origins && !permitsOrigin(origin, config.origins)) return false;
      return timingSafeEqual(Buffer.from(hashToken(secret)), Buffer.from(config.secretHash));
    },
    parseInbound(raw) {
      if (!raw.length || raw.length > 65536) return null;
      try {
        const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
        const event = inbound.safeParse(config.decode ? config.decode(value) : value);
        return event.success && capabilities.formats.includes(event.data.content.type)
          ? event.data
          : null;
      } catch {
        return null;
      }
    },
    async send(message, policy, now) {
      const data = content.safeParse(message.content);
      if (!data.success || refusal(capabilities, policy, data.data.type, now))
        return { status: 'failed' };
      try {
        return await config.deliver({ ...message, content: data.data });
      } catch {
        return { status: 'unknown' };
      }
    },
  };
}
