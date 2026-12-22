import { parseEnv } from '.';
import { setupEnvSchema } from './setup';

/**
 * Stops the process when the environment is wrong. Throwing is not enough: Next.js would keep
 * running and answer every request with status 500.
 */
export function checkEnvOrExit() {
  try {
    parseEnv(process.env);
    // .env holds them on a developer's computer. The running application must not know them.
    for (const name of Object.keys(setupEnvSchema.shape)) delete process.env[name];
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The environment check failed.');
    process.exit(1);
  }
}
