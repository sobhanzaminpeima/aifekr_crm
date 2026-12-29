import { z } from 'zod';
import { masterKey, masterKeyList } from './master-keys';
import { databaseReplicaUrl, required, storageUrl } from './schema';

/**
 * Only the program that copies the whole platform reads these, see src/copies. The key that opens the
 * copies is not here: CRM_COPIES_KEY_FILE names a file, and only the part that tests a restore has it.
 */
export const copiesEnvSchema = z.object({
  CRM_COPIES_DATABASE_URL: databaseReplicaUrl,
  CRM_COPIES_S3_ENDPOINT: storageUrl,
  CRM_COPIES_S3_REGION: required,
  CRM_COPIES_S3_BUCKET: required,
  CRM_COPIES_S3_ACCESS_KEY: required,
  CRM_COPIES_S3_SECRET_KEY: required.min(8, { error: 'must have at least 8 characters' }),
  CRM_COPIES_RECIPIENT: required.regex(/^age1(?:[0-9a-z]{58}|pq1[0-9a-z]{1900,2100})$/, {
    error: 'must be a public key of age, which starts with age1',
  }),
  CRM_COPIES_KEY_FILE: z.string().optional(),
  CRM_COPIES_SCOPE: z.enum(['test', 'live'], { error: 'must be test or live' }).optional(),

  // The files that are copied, and the master key that must fit to a restored database.
  CRM_S3_ENDPOINT: storageUrl,
  CRM_S3_REGION: required,
  CRM_S3_ACCESS_KEY: required,
  CRM_S3_SECRET_KEY: required,
  CRM_MASTER_KEY: masterKey.optional(),
  CRM_MASTER_KEYS_READONLY: masterKeyList.optional(),
  CRM_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
});
export type CopiesEnv = z.infer<typeof copiesEnvSchema>;
