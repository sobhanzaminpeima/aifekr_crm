-- The lines of a finished import hold private data that nobody needs any more. The daily work removes them.
GRANT DELETE ON "ContactImportRow" TO crm_app;
-- After a new proof the session of a colleague gets a new token.
GRANT UPDATE ("tokenHash") ON "PlatformSession" TO crm_platform;
