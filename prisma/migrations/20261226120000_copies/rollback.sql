-- Before going back past stage 07 for good. Stop the program of the copies first.
REVOKE USAGE ON SCHEMA public FROM crm_backup;
DROP FUNCTION copy_report(text, boolean, text, text, jsonb);
DROP FUNCTION copy_tick(text, boolean);
DROP FUNCTION copy_totals();
REVOKE SELECT ("id", "units") ON "AgentCredit" FROM crm_definer;
REVOKE SELECT ("id") ON "Contact", "Deal", "Task", "InboxMessage", "AuditLog", "PlatformAuditLog"
  FROM crm_definer;
REVOKE INSERT ("kind", "ok", "scope", "reason", "data") ON "OperationReport" FROM crm_definer;
ALTER TABLE "OperationReport" DISABLE TRIGGER append_only;
DELETE FROM "OperationReport" WHERE "kind" = 'wal';
ALTER TABLE "OperationReport" ENABLE TRIGGER append_only;
ALTER TABLE "OperationReport" DROP CONSTRAINT "OperationReport_kind_check";
ALTER TABLE "OperationReport" ADD CONSTRAINT "OperationReport_kind_check"
  CHECK ("kind" IN ('backup', 'files', 'drill', 'disk'));
