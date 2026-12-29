// The code in the guide. It is the same in every language. A test runs the check of the signature.

/** The page puts the address of the visitor in its place. */
export const EXAMPLE = 'https://crm.aifekr.com';

export const FIRST = `curl https://crm.aifekr.com/api/v1/me \\
  -H "Authorization: Bearer crm_test_..."`;

export const LIST = `GET /api/v1/customers?limit=50&after=<id>

{ "data": [ ... ], "next": "0190..." }`;

export const WRITE = `curl https://crm.aifekr.com/api/v1/customers \\
  -H "Authorization: Bearer crm_live_..." \\
  -H "Idempotency-Key: signup-10452" \\
  -H "Content-Type: application/json" \\
  -d '{ "name": "Maryam Ahmadi", "phones": ["09121234567"] }'`;

export const BODIES = `customers  { name, kind?, phones?, emails?, tags?, branchId? }
deals      { title, customerId, pipelineId?, amount, currency }
tasks      { title, customerId, dueAt }
orders     { customerId, lines: [{ variantId, quantity }] }`;

export const PROBLEM = `{ "error": { "code": "content", "fields": ["phones.0"] } }`;

export const EVENT = `POST <address>
x-crm-event: order.paid
x-crm-delivery: 5b1c...
x-crm-signature: t=1767225600,v1=9f86d0...

{ "id": "5b1c...", "type": "order.paid",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "data": { "id": "0190..." } }`;

export const VERIFY = `import { createHmac, timingSafeEqual } from 'node:crypto';

export function isFromCrm(header, secret, rawBody, now = Date.now()) {
  const found = /^t=(\\d+),v1=([0-9a-f]{64})$/.exec(header ?? '');
  if (!found) return false;
  const [, time, sent] = found;
  if (Math.abs(now / 1000 - Number(time)) > 300) return false;
  const good = createHmac('sha256', secret)
    .update(time + '.' + rawBody)
    .digest();
  return timingSafeEqual(good, Buffer.from(sent, 'hex'));
}`;

/** Status and code of each error, with the name of its text. */
export const ERRORS = [
  ['401', 'key', 'key'],
  ['422', 'api.scope', 'scope'],
  ['403', 'access.denied', 'denied'],
  ['404', 'not_found', 'missing'],
  ['409', 'idempotency.other_request', 'reused'],
  ['422', 'idempotency.missing', 'none'],
  ['422', 'content', 'content'],
  ['429', 'rate', 'rate'],
  ['429', 'plan.api_day', 'day'],
  ['500', 'server', 'server'],
] as const;
