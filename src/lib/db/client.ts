import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

/** The raw client has no tenant context, so it sees no rows. Only src/lib/db may use it. */
export function createClient(url: string, poolSize = 10) {
  const adapter = new PrismaPg({
    connectionString: url,
    max: poolSize,
    connectionTimeoutMillis: 5000,
    application_name: 'aifekr-crm',
  });
  return new PrismaClient({ adapter, errorFormat: 'minimal' });
}
