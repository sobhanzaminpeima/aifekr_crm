import { z } from 'zod';
import { postgresUrl } from './schema';

/**
 * Only the database tools read these: db:setup, db:migrate and db:new.
 * parseEnv() does not return them, and the application removes them from its process at startup.
 */
export const setupEnvSchema = z.object({
  CRM_DATABASE_ADMIN_URL: postgresUrl.optional(),
  CRM_DATABASE_OWNER_URL: postgresUrl,
  CRM_DATABASE_PLATFORM_URL: postgresUrl.optional(),
});
