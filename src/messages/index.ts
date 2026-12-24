import type { Locale } from '@/lib/i18n/locale';
import * as en from './en';
import * as fa from './fa';
import type { Shape } from './shape';

/**
 * Persian is the source of the keys. A key that is missing or extra in English is a type error, and
 * a test compares the {parameters}. A name inside a text or `other` marks a plural.
 */
export type Messages = typeof fa;

export const messagesOf: Record<Locale, Shape<Messages>> = { fa, en };
