import { createHash } from 'node:crypto';
import type { Prisma, TenantScope } from '@/lib/db';

export class IdempotencyConflictError extends Error {
  override name = 'IdempotencyConflictError';
}

export type Operation = {
  /** The kind of operation, for example "payment.create". */
  scope: string;
  key: string;
  /** What was asked. The same key with another request is refused. */
  request: unknown;
  /** How long a repeat gets the stored result. */
  ttlSeconds?: number;
};

const ONE_DAY = 24 * 60 * 60;

/** The order of fields does not matter: {a, b} and {b, a} are the same request. */
function hash(request: unknown) {
  const text = JSON.stringify(request, (_key, value: unknown) => {
    if (typeof value === 'bigint') return `${value}n`;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)));
  });
  return createHash('sha256')
    .update(text ?? '')
    .digest('hex');
}

/**
 * Runs `fn` once for a key and gives its stored result to every repeat.
 * The key is saved in the same transaction as the work: a parallel call waits at the unique index,
 * then finds the result, or takes over when the first call failed.
 * Do not call outside services in `fn`. They cannot be rolled back: write an outbox event.
 */
export async function runOnce<T extends Prisma.JsonValue>(
  { tx, businessId }: TenantScope,
  { scope, key, request, ttlSeconds = ONE_DAY }: Operation,
  fn: () => Promise<T>,
): Promise<T> {
  const requestHash = hash(request);
  // The clock, not now(): this transaction may have waited here for another one.
  const [mine] = await tx.$queryRaw<{ id: string }[]>`
    insert into "IdempotencyKey" as k ("businessId", "scope", "key", "requestHash", "expiresAt")
    values (${businessId}::uuid, ${scope}, ${key}, ${requestHash},
            clock_timestamp() + make_interval(secs => ${ttlSeconds}::int))
    on conflict ("businessId", "scope", "key") do update
      set "requestHash" = excluded."requestHash", "result" = null,
          "expiresAt" = excluded."expiresAt", "createdAt" = clock_timestamp()
      where k."expiresAt" <= clock_timestamp()
    returning "id"::text`;

  if (!mine) {
    const stored = await tx.idempotencyKey.findUniqueOrThrow({
      where: { businessId_scope_key: { businessId, scope, key } },
    });
    if (stored.requestHash !== requestHash) {
      throw new IdempotencyConflictError('This key was already used for another request.');
    }
    return stored.result as T;
  }

  // The first caller gets the same JSON as the later ones.
  const result = JSON.stringify(await fn()) ?? 'null';
  await tx.$executeRaw`
    update "IdempotencyKey" set "result" = ${result}::jsonb where "id" = ${mine.id}::uuid`;
  return JSON.parse(result);
}
