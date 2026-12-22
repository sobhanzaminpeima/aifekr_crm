import { parseEnv } from '.';

/**
 * Stops the process when the environment is wrong. Throwing is not enough: Next.js would keep
 * running and answer every request with status 500.
 */
export function checkEnvOrExit() {
  try {
    parseEnv(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The environment check failed.');
    process.exit(1);
  }
}
