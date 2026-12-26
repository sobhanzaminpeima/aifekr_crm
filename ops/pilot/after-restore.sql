-- Once, on a restored server, before the worker starts: docs/RUNBOOK.md. What was waiting at the
-- moment of the copy was probably done afterwards. So nothing goes out by itself a second time: a
-- person looks at it and decides.
\set ON_ERROR_STOP on
BEGIN;
-- Shown in /admin under the failed events, where each can be tried again.
UPDATE "OutboxEvent" SET "status" = 'dead', "lastError" = 'restored', "updatedAt" = now()
  WHERE "status" IN ('pending', 'processing');
-- "Not known whether it arrived", with a button to send again.
UPDATE "InboxMessage" SET "status" = 'unknown', "version" = "version" + 1, "updatedAt" = now()
  WHERE "direction" = 'out' AND "status" IN ('queued', 'sending');
UPDATE "MassAction" SET "status" = 'stopped', "endedAt" = now(), "updatedAt" = now()
  WHERE "status" = 'running';
-- A session that was ended after the copy would be open again.
UPDATE "Session" SET "endedAt" = now(), "endReason" = 'restored' WHERE "endedAt" IS NULL;
UPDATE "PlatformSession" SET "endedAt" = now(), "endReason" = 'restored' WHERE "endedAt" IS NULL;
UPDATE "SignInCode" SET "endedAt" = now() WHERE "endedAt" IS NULL;
COMMIT;
SELECT "status", count(*) FROM "OutboxEvent" GROUP BY 1 ORDER BY 1;
