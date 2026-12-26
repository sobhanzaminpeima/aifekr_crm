import { createHmac, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { z } from 'zod';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { newToken } from '@/lib/accounts/token';
import { pinned, publicPage } from '@/lib/agents/sources';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { decrypt, encrypt } from '@/lib/crypto';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { EVENT_NAMES, type Happened } from '@/lib/events';
import { enqueue } from '@/lib/outbox';
import { ownersOf } from '@/lib/pilot/owners';
import { limitOf } from '@/lib/plans/limits';
import { startReading, startWork } from '@/lib/staff/work';

// What happened here is told to another program of the business. It hears only the kind and the id,
// and reads the rest with its key, so nothing personal lies in a queue or at a wrong address.

export const DELIVERY_TOPIC = 'webhook.send';
const PURPOSE = 'WebhookEndpoint.secret';
const MOST = 10;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Minutes and hours after each failed try: about three days in all. The help page says the same. */
export const RETRIES = [
  MINUTE,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  6 * HOUR,
  12 * HOUR,
  24 * HOUR,
  24 * HOUR,
] as const;

/** Shorter than all tries together. One late failure alone does not switch a working address off. */
const DOWN_FOR = 60 * HOUR;
/** After we have switched an address off, we still write down what it misses, for so long. */
const KEEP_FOR = 30 * 24 * HOUR;
/** So many go out again with one press. */
export const RESEND_AT_ONCE = 500;

const input = z.strictObject({
  url: z.string().max(500),
  events: z
    .array(z.enum(EVENT_NAMES))
    .min(1)
    .transform((all) => [...new Set(all)]),
});

/** `t=<seconds>,v1=<hex>`. The time is signed too, so an old message cannot be sent again. */
export function signature(secret: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}
/** What the receiver does. It stands in the documentation, and the tests use it. */
export function verifies(
  header: string,
  secret: string,
  body: string,
  now: Date,
  maxAge = 300,
): boolean {
  const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header) ?? [];
  if (!t || !v1 || Math.abs(now.getTime() / 1000 - Number(t)) > maxAge) return false;
  const good = createHmac('sha256', secret).update(`${t}.${body}`).digest();
  return timingSafeEqual(good, Buffer.from(v1, 'hex'));
}

/** The secret is shown once, as a key is. */
export async function addEndpoint(s: TenantScope, raw: z.input<typeof input>, proof: Proof) {
  await startWork(s, 'api_key.edit');
  checkProof(s, proof);
  const read = input.safeParse(raw);
  if (!read.success) throw new AppError('api.content');
  try {
    publicPage(read.data.url);
  } catch {
    throw new AppError('api.address');
  }
  if ((await limitOf(s, 'api_calls')) === 0) throw new AppError('plan.no_api');
  if ((await s.tx.webhookEndpoint.count({ where: { deletedAt: null } })) >= MOST)
    throw new AppError('api.too_many');
  const secret = `whsec_${newToken()}`;
  const { id } = await s.tx.webhookEndpoint.create({
    data: {
      businessId: s.businessId,
      url: read.data.url,
      events: read.data.events,
      secretBox: await encrypt(s, PURPOSE, secret),
      hint: secret.slice(-4),
      actorType: s.actor.type,
      actorId: s.actor.id,
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'webhook.create',
    targetType: 'WebhookEndpoint',
    targetId: id,
    after: { host: new URL(read.data.url).hostname, events: read.data.events.join(' ') },
  });
  return { id, secret };
}

export async function endpoints(s: TenantScope) {
  await startReading(s, 'api_key.edit');
  return s.tx.webhookEndpoint.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'desc' },
    select: {
      id: true,
      url: true,
      hint: true,
      events: true,
      enabled: true,
      offReason: true,
      failingSince: true,
      version: true,
      _count: { select: { deliveries: { where: { state: 'failed' } } } },
      deliveries: {
        orderBy: { id: 'desc' },
        take: 20,
        select: {
          id: true,
          type: true,
          state: true,
          attempts: true,
          nextAt: true,
          code: true,
          problem: true,
          createdAt: true,
          sentAt: true,
        },
      },
    },
  });
}

export async function changeEndpoint(
  s: TenantScope,
  { id, version, to }: { id: string; version: number; to: 'on' | 'off' | 'delete' },
): Promise<void> {
  await startWork(s, 'api_key.edit');
  const { count } = await s.tx.webhookEndpoint.updateMany({
    where: { id: z.uuid().parse(id), version, deletedAt: null },
    data: {
      enabled: to === 'on',
      offReason: null,
      failingSince: null,
      ...(to === 'delete' ? { deletedAt: await databaseNow(s.tx) } : {}),
      version: { increment: 1 },
    },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: to === 'on' ? 'webhook.on' : to === 'off' ? 'webhook.off' : 'webhook.delete',
    targetType: 'WebhookEndpoint',
    targetId: id,
  });
}

/** One delivery for each address that wants this event, also when the event arrives twice. */
export async function planDeliveries(s: TenantScope, event: Happened): Promise<void> {
  const now = await databaseNow(s.tx);
  const wanted = await s.tx.webhookEndpoint.findMany({
    where: {
      deletedAt: null,
      events: { has: event.type },
      OR: [
        { enabled: true },
        // Switched off by us: what it misses is kept, and somebody sends it later.
        { offReason: 'failing', failingSince: { gt: new Date(now.getTime() - KEEP_FOR) } },
      ],
    },
    select: { id: true, enabled: true },
  });
  if (!wanted.length || (await limitOf(s, 'api_calls')) === 0) return;
  for (const { id: endpointId, enabled } of wanted) {
    const eventKey = event.key;
    if (await s.tx.webhookDelivery.count({ where: { endpointId, eventKey } })) continue;
    const id = crypto.randomUUID();
    await s.tx.webhookDelivery.create({
      data: {
        id,
        businessId: s.businessId,
        endpointId,
        eventKey,
        type: event.type,
        body: JSON.stringify({
          id,
          type: event.type,
          createdAt: now.toISOString(),
          data: { id: event.id },
        }),
        ...(enabled ? { nextAt: now } : { state: 'failed', problem: 'off' }),
      },
    });
    if (!enabled) continue;
    await enqueue(s, { topic: DELIVERY_TOPIC, payload: { id }, idempotencyKey: `${id}:0` });
  }
}

export type Sent = { code: number } | { problem: 'address' | 'unreachable' };
export type Post = (
  url: string,
  init: { headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<Sent>;

/** Only to a public address, which is asked for once and then used. No redirect is followed. */
export const post: Post = async (raw, { headers, body, signal }) => {
  let url: URL;
  let selected: string;
  try {
    url = publicPage(raw);
    const found = await lookup(url.hostname, { all: true, family: 4 });
    selected = pinned(found.map(({ address }) => address));
  } catch (error) {
    return { problem: error instanceof AppError ? 'address' : 'unreachable' };
  }
  return new Promise((resolve) => {
    const request = httpsRequest(
      url,
      {
        method: 'POST',
        agent: false,
        family: 4,
        lookup: (_name, _options, done) => done(null, selected, 4),
        signal,
        headers: { ...headers, 'content-length': Buffer.byteLength(body) },
      },
      (response) => {
        // Only the number counts. The rest is thrown away unread.
        response.destroy();
        resolve({ code: response.statusCode ?? 0 });
      },
    );
    request.on('error', () => resolve({ problem: 'unreachable' }));
    request.end(body);
  });
};

type Run = <T>(work: (s: TenantScope) => Promise<T>) => Promise<T>;
/** One try. The address is asked outside of every transaction. */
export async function deliver(run: Run, id: string, signal: AbortSignal, send: Post = post) {
  const job = await run(async (s) => {
    const row = await s.tx.webhookDelivery.findFirst({
      where: { id, state: 'waiting' },
      include: { endpoint: true },
    });
    if (!row) return null;
    const { endpoint } = row;
    const now = await databaseNow(s.tx);
    // The job of an earlier try that has come back late.
    if (row.nextAt && row.nextAt > now) return null;
    if (!endpoint.enabled || endpoint.deletedAt) {
      await s.tx.webhookDelivery.update({
        where: { id },
        data: { state: 'failed', nextAt: null, problem: 'off', version: { increment: 1 } },
      });
      return null;
    }
    return {
      url: endpoint.url,
      body: row.body,
      type: row.type,
      version: row.version,
      secret: await decrypt(s, PURPOSE, endpoint.secretBox),
      now,
    };
  });
  if (!job) return;
  const result = await send(job.url, {
    body: job.body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: {
      'content-type': 'application/json',
      'user-agent': 'AIFekr-CRM-Webhook/1',
      'x-crm-event': job.type,
      // The same for every try: whoever has seen it already does nothing again.
      'x-crm-delivery': id,
      'x-crm-signature': signature(job.secret, job.body, job.now),
    },
  });
  await run((s) => record(s, id, job.version, result));
}

async function record(s: TenantScope, id: string, version: number, result: Sent) {
  const { tx } = s;
  const row = await tx.webhookDelivery.findFirst({ where: { id, version, state: 'waiting' } });
  if (!row) return;
  const now = await databaseNow(tx);
  const code = 'code' in result ? result.code : null;
  const isGood = code !== null && code >= 200 && code < 300;
  const attempts = row.attempts + 1;
  const wait = RETRIES[row.attempts];
  const nextAt = isGood || wait === undefined ? null : new Date(now.getTime() + wait);
  await tx.webhookDelivery.update({
    where: { id },
    data: {
      state: isGood ? 'sent' : nextAt ? 'waiting' : 'failed',
      attempts,
      nextAt,
      code,
      problem: 'problem' in result ? result.problem : null,
      sentAt: isGood ? now : null,
      version: { increment: 1 },
    },
  });
  const endpoint = await tx.webhookEndpoint.findUniqueOrThrow({ where: { id: row.endpointId } });
  if (isGood) {
    if (endpoint.failingSince)
      await tx.webhookEndpoint.update({
        where: { id: endpoint.id },
        data: { failingSince: null, version: { increment: 1 } },
      });
    return;
  }
  if (nextAt) {
    if (!endpoint.failingSince)
      await tx.webhookEndpoint.update({
        where: { id: endpoint.id },
        data: { failingSince: now, version: { increment: 1 } },
      });
    await enqueue(
      s,
      { topic: DELIVERY_TOPIC, payload: { id }, idempotencyKey: `${id}:${version + 1}` },
      nextAt,
    );
    return;
  }
  // Three days without a good answer. What waits stays in the list and can be sent again by hand.
  if (!endpoint.enabled || !endpoint.failingSince) return;
  if (now.getTime() - endpoint.failingSince.getTime() < DOWN_FOR) return;
  await tx.webhookEndpoint.update({
    where: { id: endpoint.id },
    data: { enabled: false, offReason: 'failing', version: { increment: 1 } },
  });
  const { hostname } = new URL(endpoint.url);
  for (const userId of await ownersOf(s))
    await raiseAlert(s, userId, 'webhook_off', { host: hostname });
}

/** Once more, now, from the first try on. */
export async function resendDelivery(s: TenantScope, id: string): Promise<void> {
  await startWork(s, 'api_key.edit');
  const row = await s.tx.webhookDelivery.findFirst({
    where: { id: z.uuid().parse(id), state: 'failed', endpoint: { deletedAt: null } },
    include: { endpoint: { select: { enabled: true } } },
  });
  if (!row) throw new AppError('not_found');
  if (!row.endpoint.enabled) throw new AppError('api.off');
  await again(s, id);
  await writeAudit(s, { action: 'webhook.resend', targetType: 'WebhookDelivery', targetId: id });
}
async function again(s: TenantScope, id: string): Promise<void> {
  const changed = await s.tx.webhookDelivery.update({
    where: { id },
    data: {
      state: 'waiting',
      attempts: 0,
      problem: null,
      nextAt: await databaseNow(s.tx),
      version: { increment: 1 },
    },
  });
  await enqueue(s, {
    topic: DELIVERY_TOPIC,
    payload: { id },
    idempotencyKey: `${id}:${changed.version}`,
  });
}

/** Everything that did not arrive at this address, the oldest first. Returns how many go out now. */
export async function resendAll(s: TenantScope, endpointId: string): Promise<number> {
  await startWork(s, 'api_key.edit');
  const endpoint = await s.tx.webhookEndpoint.findFirst({
    where: { id: z.uuid().parse(endpointId), deletedAt: null },
    select: { enabled: true },
  });
  if (!endpoint) throw new AppError('not_found');
  if (!endpoint.enabled) throw new AppError('api.off');
  const rows = await s.tx.webhookDelivery.findMany({
    where: { endpointId, state: 'failed' },
    orderBy: { createdAt: 'asc' },
    take: RESEND_AT_ONCE,
    select: { id: true },
  });
  for (const { id } of rows) await again(s, id);
  await writeAudit(s, {
    action: 'webhook.resend',
    targetType: 'WebhookEndpoint',
    targetId: endpointId,
    after: { count: rows.length },
  });
  return rows.length;
}
