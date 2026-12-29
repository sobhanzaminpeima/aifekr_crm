import { database } from '@/lib/db';
import { localSms } from './settings';
import type { CodePurpose } from '@/lib/db';
import type { Env } from '@/lib/env/schema';
import type { Locale } from '@/lib/i18n/locale';
import type { Logger } from '@/lib/log';
import { createDevelopmentSms } from './development';

/**
 * A provider turns the kind into its own approved template. The text says what the code is for, so
 * that nobody gives away a code for a change of the number as if it were for a sign-in.
 */
export type SmsMessage = {
  kind: `${CodePurpose}_code`;
  to: string;
  code: string;
  locale: Locale;
};

/** Every SMS provider sits behind this. It throws when the message was not accepted. */
export type SmsSender = { send: (message: SmsMessage) => Promise<void> };

/** null: this server has no provider. Real ones come in stage 04. */
export const smsFromEnv = (env: Env, log: Logger): SmsSender | null =>
  env.CRM_SMS === 'log'
    ? localSms(database(), createDevelopmentSms(log), (r) =>
        log.info({ ...r, cost: r.cost.toString() }, 'Local SMS delivery'),
      )
    : null;
