// Wraps the data keys of every business with the current master key, CRM_MASTER_KEY.
// Safe to run again, also after a stop halfway. README.md has the order of the steps.
import { existsSync } from 'node:fs';
import { createSecrets } from '@/lib/crypto/secrets';
import { rewrapAll } from '@/lib/crypto/rewrap-all';
import { closeDatabase, database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const keys = masterKeysOf(parseEnv(process.env));
  const current = keys[0]!.id;
  const result = await rewrapAll(database(), createSecrets(keys), current);
  const { businesses, keys: count, failed } = result;
  console.log(`Wrapped ${count} data keys of ${businesses} businesses with "${current}".`);
  if (failed.length > 0) {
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
