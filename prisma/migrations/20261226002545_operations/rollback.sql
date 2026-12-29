GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed')
  THEN
    RAISE EXCEPTION 'The platform cannot send this alert' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Alert" ("userId", "kind", "data")
    SELECT m."userId", p_kind, p_data || jsonb_build_object('business', b."name")
    FROM public."Membership" m JOIN public."Business" b ON b."id" = m."businessId"
    WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active';
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
-- Before going back past stage 07 for good. The program of stage 06 also runs with these tables there.
DROP FUNCTION operation_counts();
DROP FUNCTION active_businesses(uuid, integer);
DROP FUNCTION record_error(text, text);
DROP TABLE "ErasureRequest", "BusinessCopy", "BusinessSignal",
  "OperationError", "OperationIncident", "OperationReport";
DROP FUNCTION erasure_rules();
REVOKE SELECT ("outcome", "createdAt") ON "AgentRun" FROM crm_definer;
REVOKE SELECT ("processedAt", "createdAt", "deletedAt") ON "ChannelReceipt" FROM crm_definer;
REVOKE SELECT ("status", "createdAt", "direction", "deletedAt") ON "InboxMessage" FROM crm_definer;
