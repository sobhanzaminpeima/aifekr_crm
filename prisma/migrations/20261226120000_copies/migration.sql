-- The program that copies the whole platform (src/copies) has a role of its own. It can read the
-- stream of the database and call the three functions below, and no table.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_backup') THEN
    RAISE EXCEPTION 'Run "npm run db:setup" first. It makes the role crm_backup.';
  END IF;
END $$;

ALTER TABLE "OperationReport" DROP CONSTRAINT "OperationReport_kind_check";
ALTER TABLE "OperationReport" ADD CONSTRAINT "OperationReport_kind_check"
  CHECK ("kind" IN ('backup', 'files', 'drill', 'disk', 'wal'));

GRANT INSERT ("kind", "ok", "scope", "reason", "data") ON "OperationReport" TO crm_definer;
GRANT SELECT ("id") ON "Contact", "Deal", "Task", "InboxMessage", "AuditLog", "PlatformAuditLog"
  TO crm_definer;
GRANT SELECT ("id", "units") ON "AgentCredit" TO crm_definer;

GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;

-- What must be the same in a restored copy: how many rows, and the sum of the credit.
CREATE FUNCTION copy_totals() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'businesses', (SELECT count("id") FROM public."Business"),
    'users', (SELECT count("id") FROM public."User"),
    'members', (SELECT count("id") FROM public."Membership"),
    'contacts', (SELECT count("id") FROM public."Contact"),
    'deals', (SELECT count("id") FROM public."Deal"),
    'tasks', (SELECT count("id") FROM public."Task"),
    'messages', (SELECT count("id") FROM public."InboxMessage"),
    'audit', (SELECT count("id") FROM public."AuditLog"),
    'platformAudit', (SELECT count("id") FROM public."PlatformAuditLog"),
    'credits', (SELECT count("id") FROM public."AgentCredit"),
    'creditUnits', (SELECT coalesce(sum("units"), 0) FROM public."AgentCredit"))
$$;

-- A mark in the stream of changes. A restore can stop exactly behind it and compare the totals.
CREATE FUNCTION copy_tick(p_scope text, p_ok boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  totals jsonb := public.copy_totals();
BEGIN
  INSERT INTO public."OperationReport" ("kind", "ok", "scope", "reason")
    VALUES ('wal', p_ok, p_scope, CASE WHEN p_ok THEN NULL ELSE 'late' END);
  RETURN jsonb_build_object('xid', pg_current_xact_id()::text, 'at', clock_timestamp(),
    'totals', totals);
END $$;

CREATE FUNCTION copy_report(p_kind text, p_ok boolean, p_scope text, p_reason text, p_data jsonb)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."OperationReport" ("kind", "ok", "scope", "reason", "data")
    VALUES (p_kind, p_ok, p_scope, p_reason, p_data)
$$;

REVOKE ALL ON FUNCTION copy_totals(), copy_tick(text, boolean),
  copy_report(text, boolean, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION copy_tick(text, boolean),
  copy_report(text, boolean, text, text, jsonb) TO crm_backup;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
GRANT USAGE ON SCHEMA public TO crm_backup;
