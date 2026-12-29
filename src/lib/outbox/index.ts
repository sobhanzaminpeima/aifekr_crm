import { databaseNow, type Prisma, type TenantScope } from '@/lib/db';

export const MAX_ATTEMPTS = 10;
const FIRST_RETRY_SECONDS = 10;
const LONGEST_RETRY_SECONDS = 60 * 60;

export type NewEvent = {
  topic: string;
  payload: Prisma.InputJsonValue;
  /** The same topic and key are kept once per business. */
  idempotencyKey: string;
};

/** What a worker holds. `attempts` shows that the event is still in its hands. */
export type ClaimedEvent = {
  id: string;
  topic: string;
  payload: Prisma.JsonValue;
  idempotencyKey: string;
  attempts: number;
};

/** Saved in the transaction of the change it tells about. */
export async function enqueue(
  { tx, businessId }: TenantScope,
  event: NewEvent,
  due?: Date,
): Promise<void> {
  // Workers compare the due time with PostgreSQL now(), even if the app clock is ahead.
  const now = await databaseNow(tx);
  const nextAttemptAt = due && due > now ? due : now;
  await tx.outboxEvent.createMany({
    data: [{ ...event, businessId, nextAttemptAt }],
    skipDuplicates: true,
  });
}

/**
 * Reads an event after claimOutboxEvents(). Returns null when there is nothing to do: it is no
 * longer in work, or it stopped its worker too often and is now dead.
 */
export async function openEvent({ tx }: TenantScope, id: string): Promise<ClaimedEvent | null> {
  const event = await tx.outboxEvent.findFirst({
    where: { id, status: 'processing' },
    select: { id: true, topic: true, payload: true, idempotencyKey: true, attempts: true },
  });
  if (event && event.attempts > MAX_ATTEMPTS) {
    await tx.outboxEvent.updateMany({
      where: { id, status: 'processing', attempts: event.attempts },
      data: { status: 'dead', lastError: 'The worker stopped during every attempt.' },
    });
    return null;
  }
  return event;
}

/** False when the lease ended and another worker took the event. */
export async function completeEvent({ tx }: TenantScope, event: ClaimedEvent): Promise<boolean> {
  const { count } = await tx.outboxEvent.updateMany({
    where: { id: event.id, status: 'processing', attempts: event.attempts },
    data: { status: 'done', lastError: null },
  });
  return count === 1;
}

/** Tries again later, each time after a longer wait. After the last attempt the event is dead. */
export async function failEvent(
  { tx }: TenantScope,
  event: ClaimedEvent,
  /** A short reason for a person. No secrets and no customer data. */
  reason: string,
): Promise<boolean> {
  const wait = Math.min(FIRST_RETRY_SECONDS * 2 ** (event.attempts - 1), LONGEST_RETRY_SECONDS);
  const status = event.attempts >= MAX_ATTEMPTS ? 'dead' : 'pending';
  const count = await tx.$executeRaw`
    update "OutboxEvent"
    set "status" = ${status}::"OutboxStatus", "lastError" = ${reason.slice(0, 500)},
        "nextAttemptAt" = now() + make_interval(secs => ${wait}::int), "updatedAt" = now()
    where "id" = ${event.id}::uuid and "status" = 'processing' and "attempts" = ${event.attempts}`;
  return count === 1;
}
