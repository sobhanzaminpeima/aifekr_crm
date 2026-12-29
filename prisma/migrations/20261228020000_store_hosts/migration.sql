ALTER TABLE "Store" DROP CONSTRAINT store_pending_only,
 ADD CONSTRAINT store_pending_only CHECK (
 (domain IS NULL AND "domainProvedAt" IS NULL) OR
 (domain IS NOT NULL AND "domainToken" IS NOT NULL AND domain ~ '^[a-z0-9-]+([.][a-z0-9-]+)+$'
 AND domain !~ '(^|[.])aifekr[.]com$'));
CREATE UNIQUE INDEX store_verified ON "Store"(domain) WHERE "domainProvedAt" IS NOT NULL;
GRANT CREATE ON SCHEMA public TO crm_definer;
GRANT SELECT (slug,domain,"domainProvedAt","domainToken","businessId",enabled),
 UPDATE ("domainProvedAt") ON "Store" TO crm_definer;
SET ROLE crm_definer;
-- Changing the address or challenge always invalidates the previous proof.
CREATE FUNCTION store_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='Store' THEN
   IF TG_OP='INSERT' AND NEW."domainProvedAt" IS NOT NULL THEN
     RAISE EXCEPTION 'store_pending_only';
   END IF;
   IF TG_OP='UPDATE' AND (OLD.domain IS DISTINCT FROM NEW.domain OR OLD."domainToken" IS DISTINCT FROM NEW."domainToken") THEN
     NEW."domainProvedAt" := NULL;
   END IF;
 END IF;
 IF NEW."domainProvedAt" IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(NEW.domain, 147));
   IF (TG_TABLE_NAME='Store' AND EXISTS(SELECT FROM public."ResellerBrand" WHERE domain=NEW.domain AND "domainProvedAt" IS NOT NULL))
     OR (TG_TABLE_NAME='ResellerBrand' AND EXISTS(SELECT FROM public."Store" WHERE domain=NEW.domain AND "domainProvedAt" IS NOT NULL)) THEN
     RAISE unique_violation USING MESSAGE='domain_taken';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION store_confirm(host text, challenge text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE public."Store" SET "domainProvedAt"=clock_timestamp()
 WHERE "businessId"=nullif(current_setting('app.tenant_id',true),'')::uuid
 AND domain=host AND "domainToken"=challenge AND "domainProvedAt" IS NULL;
 RETURN FOUND;
END $$;
CREATE FUNCTION store_host(host text, label text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT "businessId" FROM public."Store" WHERE enabled AND
 CASE WHEN label IS NULL THEN domain=host AND "domainProvedAt" IS NOT NULL ELSE slug=label END
$$;
REVOKE ALL ON FUNCTION store_guard(),store_confirm(text,text),store_host(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION store_confirm(text,text),store_host(text,text) TO crm_app;
GRANT EXECUTE ON FUNCTION store_guard() TO crm_owner;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
CREATE TRIGGER store_guard BEFORE INSERT OR UPDATE ON "Store" FOR EACH ROW EXECUTE FUNCTION store_guard();
CREATE TRIGGER store_guard BEFORE INSERT OR UPDATE ON "ResellerBrand" FOR EACH ROW EXECUTE FUNCTION store_guard();
SET ROLE crm_definer;
REVOKE EXECUTE ON FUNCTION store_guard() FROM crm_owner;
RESET ROLE;
