import type { Env } from '@/lib/env/schema';
import type { Locale } from '@/lib/i18n/locale';
import type { Logger } from '@/lib/log';
import { createDevelopmentSms } from './development';

/** A provider turns the kind into its own approved template. */
export type SmsMessage = { kind: 'sign_in_code'; to: string; code: string; locale: Locale };

/** Every SMS provider sits behind this. It throws when the message was not accepted. */
export type SmsSender = { send: (message: SmsMessage) => Promise<void> };

/** null: this server has no provider. Real ones come in stage 04. */
export const smsFromEnv = (env: Env, log: Logger): SmsSender | null =>
  env.CRM_SMS === 'log' ? createDevelopmentSms(log) : null;
