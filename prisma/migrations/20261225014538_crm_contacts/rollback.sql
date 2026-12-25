-- Only before any business data has been stored. Refuse to discard even archived contacts.
BEGIN;
LOCK TABLE "Contact", "ContactIdentity" IN ACCESS EXCLUSIVE MODE;
ALTER TABLE "Contact" NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM "Contact") THEN
    RAISE EXCEPTION 'Preserve existing contacts before reverting this migration';
  END IF;
END $$;
DROP TABLE "ContactIdentity";
DROP TABLE "Contact";
DROP TYPE "ContactKind";
COMMIT;
