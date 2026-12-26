-- Before going back past stage 07 for good. The program of stage 06 also runs with these rights there.
REVOKE UPDATE ("tokenHash") ON "PlatformSession" FROM crm_platform;
REVOKE DELETE ON "ContactImportRow" FROM crm_app;
