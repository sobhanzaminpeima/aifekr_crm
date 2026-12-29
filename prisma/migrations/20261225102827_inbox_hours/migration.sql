-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "inboxHours" JSONB,
ADD COLUMN     "inboxVersion" INTEGER NOT NULL DEFAULT 1;

GRANT UPDATE ("inboxVersion", "inboxHours") ON "Branch" TO crm_app;
