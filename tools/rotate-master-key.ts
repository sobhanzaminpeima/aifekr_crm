// Wraps the data keys of every business, and those of persons and the platform, with the current master key, CRM_MASTER_KEY.
// Safe to run again, also after a stop halfway. README.md has the order of the steps.
import { existsSync } from 'node:fs';
import { createSecrets } from '@/lib/crypto/secrets';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import { rewrapAll, rewrapPersonSecrets } from '@/lib/crypto/rewrap-all';
import { closeDatabase, database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { masterKeysOf } from '@/lib/env/master-keys';

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const keys = masterKeysOf(parseEnv(process.env));
  const current = keys[0]!.id;
  const result = await rewrapAll(database(), createSecrets(keys), current);
  const { businesses, keys: count, failed } = result;
  console.log(`Wrapped ${count} data keys of ${businesses} businesses with "${current}".`);
  const others = await rewrapPersonSecrets(database(), createPersonSecrets(keys)).catch(
    (error: unknown) => {
      if (!(error instanceof AppError)) throw error;
      console.error(`- persons and platform: ${error.code}`);
      return null;
    },
  );
  if (others !== null) console.log(`Wrapped ${others} data keys of persons and the platform.`);
  if (failed.length > 0 || others === null) {
    for (const { businessId, code } of failed) console.error(`- ${businessId}: ${code}`);
    console.error('These still need an older master key. Keep it, and run this again.');
    process.exitCode = 1;
  } else {
    console.log('No data key needs an older master key now.');
  }
}

main()
  .catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : 'Unknown error.';
    console.error(`The rotation stopped. Run it again. ${reason}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
