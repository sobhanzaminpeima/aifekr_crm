import { developmentSmsIsAllowed } from '@/lib/env/development-sms';
import type { Logger } from '@/lib/log';
import { maskPhone } from '@/lib/phone';
import type { SmsSender } from '.';

/**
 * Sends nothing. It writes the code into the log of this computer, the only place where a code may
 * ever be written. The check at the start of the server refuses it in production; this one is there
 * in case somebody makes it in another way.
 */
export function createDevelopmentSms(
  log: Logger,
  env: Record<string, string | undefined> = process.env,
): SmsSender {
  if (!developmentSmsIsAllowed(env)) {
    throw new Error('The SMS sender for development is only for a local computer.');
  }
  return {
    async send({ to, code }) {
      log.info({ to: maskPhone(to, 'en'), signInCode: code }, 'SMS for development, not sent');
    },
  };
}
