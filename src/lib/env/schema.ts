import { z } from 'zod';

// Messages here are shown at startup. They must never contain the value.
const required = z.string({ error: 'is missing' });

const url = (protocols: string[]) =>
  required.refine((value) => protocols.includes(URL.parse(value)?.protocol ?? ''), {
    error: `must be a full address that starts with ${protocols.map((p) => `${p}//`).join(' or ')}`,
  });

export const postgresUrl = url(['postgresql:', 'postgres:']).refine(
  (value) => (URL.parse(value)?.pathname.length ?? 0) > 1,
  { error: 'must contain the database name' },
);

/** Every variable is explained in .env.example. A test keeps the two lists equal. */
export const envSchema = z.object({
  CRM_DATABASE_URL: postgresUrl,
  CRM_REDIS_URL: url(['redis:', 'rediss:']),
  CRM_S3_ENDPOINT: url(['http:', 'https:']),
  CRM_S3_REGION: required,
  CRM_S3_ACCESS_KEY: required,
  CRM_S3_SECRET_KEY: required.min(8, { error: 'must have at least 8 characters' }),

  // Only compose.yaml reads these. A server that does not use it leaves them out.
  CRM_LOCAL_POSTGRES_PASSWORD: z.string().optional(),
  CRM_LOCAL_REDIS_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;
