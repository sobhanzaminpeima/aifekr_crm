-- Once, on a restored server, before the worker starts: docs/RUNBOOK.md. What was waiting at the
-- moment of the copy was probably done afterwards, and what was open was probably closed. So nothing
-- goes on by itself: a person looks at it and decides. tests/integration/after-restore.test.ts
\set ON_ERROR_STOP on
BEGIN;
-- Shown in /admin under the failed events. `node dist/dead-events.js` in the worker tries a single
-- one again. Work that was planned for a time that is still to come has surely not been done.
UPDATE "OutboxEvent" SET "status" = 'dead', "lastError" = 'restored', "updatedAt" = now()
  WHERE "status" IN ('pending', 'processing') AND "topic" <> 'team.morning'
    AND NOT ("status" = 'pending' AND "attempts" = 0 AND "nextAttemptAt" > now());
-- Each report of the morning plans the next one, so without its event none would ever come again.
-- It goes on at the same hour, from the next day on.
UPDATE "OutboxEvent" SET "status" = 'pending', "attempts" = 0, "updatedAt" = now(),
    "nextAttemptAt" = "nextAttemptAt" + make_interval(days =>
      1 + floor(greatest(extract(epoch FROM now() - "nextAttemptAt"), 0) / 86400)::int)
  WHERE "topic" = 'team.morning'
    AND ("status" = 'processing' OR "status" = 'pending' AND "nextAttemptAt" <= now());
-- "Not known whether it arrived", with a button to send again.
UPDATE "InboxMessage" SET "status" = 'unknown', "version" = "version" + 1, "updatedAt" = now()
  WHERE "direction" = 'out' AND "status" IN ('queued', 'sending');
-- The buyer may have paid after the copy. Such an order must not end by itself and free its pieces:
-- it stays until a person has looked at the payment provider.
UPDATE "Order" SET "holdUntil" = NULL, "version" = "version" + 1, "updatedAt" = now()
  WHERE "status" = 'waiting' AND "holdUntil" IS NOT NULL;
-- The rule of the table wants a name. It is the one who began it.
UPDATE "MassAction" SET "status" = 'stopped', "stoppedById" = "createdById", "endedAt" = now(),
    "updatedAt" = now()
  WHERE "status" = 'running';
-- Messages to many businesses, and messages of the journeys. Most of them have surely arrived.
UPDATE "Mailing" SET "state" = 'stopped', "endedAt" = now(), "updatedAt" = now()
  WHERE "state" IN ('planned', 'sending');
UPDATE "CareTouch" SET "state" = 'stopped', "reason" = 'restored'
  WHERE "state" IN ('proposed', 'waiting');
-- The real owner may have stopped it after the copy, and the worker would carry it out.
UPDATE "PhoneChange" SET "status" = 'cancelled', "endedAt" = now() WHERE "status" = 'waiting';
UPDATE "SupportAccess" SET "status" = 'ended', "endedByType" = 'system', "endedById" = 'restore',
    "updatedAt" = now()
  WHERE "status" = 'open';
-- An owner may have taken the wish back, or the business was already deleted. The tool that deletes
-- refuses a request with this mark until a person has found out. No program may write here, so the
-- rule rests for this one statement.
ALTER TABLE "ErasureRequest" DISABLE TRIGGER erasure_steps;
UPDATE "ErasureRequest" SET "counts" = '{"restored": true}'
  WHERE "status" IN ('waiting', 'approved');
ALTER TABLE "ErasureRequest" ENABLE TRIGGER erasure_steps;
-- A session that was ended after the copy would be open again.
UPDATE "Session" SET "endedAt" = now(), "endReason" = 'restored' WHERE "endedAt" IS NULL;
UPDATE "PlatformSession" SET "endedAt" = now(), "endReason" = 'restored' WHERE "endedAt" IS NULL;
UPDATE "PartnerSession" SET "endedAt" = now() WHERE "endedAt" IS NULL;
-- The same for a key of the API: one that was revoked after the copy would work again. The business
-- makes new ones.
UPDATE "ApiKey" SET "revokedAt" = now(), "updatedAt" = now() WHERE "revokedAt" IS NULL;
UPDATE "SignInCode" SET "endedAt" = now() WHERE "endedAt" IS NULL;
COMMIT;
SELECT "status", count(*) FROM "OutboxEvent" GROUP BY 1 ORDER BY 1;
