-- The tables of the sign-in belong to no business. While a business is set, nobody sees or changes
-- them, also not with raw SQL. The sign-in itself works before a business is chosen, so there the
-- setting is empty. FORCE binds crm_owner too. crm_definer passes row-level security: its clean-up
-- has its own fixed limits. The checks of foreign keys pass it as well.
-- To go back: drop the four policies and disable row-level security on the four tables.
ALTER TABLE "SignInCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SignInCode" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "SignInCode"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);

ALTER TABLE "RateCount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateCount" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "RateCount"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);

ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "Session"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);

ALTER TABLE "SessionToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SessionToken" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "SessionToken"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);
