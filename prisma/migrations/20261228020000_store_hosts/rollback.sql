BEGIN;
DROP TRIGGER store_guard ON "ResellerBrand";
DROP TRIGGER store_guard ON "Store";
DROP FUNCTION store_guard(),store_confirm(text,text),store_host(text,text);
DROP INDEX store_verified;
REVOKE SELECT (slug,domain,"domainProvedAt","domainToken","businessId",enabled),UPDATE ("domainProvedAt") ON "Store" FROM crm_definer;
ALTER TABLE "Store" DROP CONSTRAINT store_pending_only,
 ADD CONSTRAINT store_pending_only CHECK ("domainProvedAt" IS NULL AND (domain IS NULL OR
 ("domainToken" IS NOT NULL AND domain ~ '^[a-z0-9-]+([.][a-z0-9-]+)+$'
 AND domain !~ '(^|[.])aifekr[.]com$')));
COMMIT;
