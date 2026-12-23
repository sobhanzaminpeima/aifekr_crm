// Server only: the number plans of all countries are about 150 KB. A browser test checks that they
// are not in the files of the browser. Pages get the finished text.
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import type { Locale } from '@/lib/i18n/locale';
import { localDigits, toLatinDigits } from '@/lib/text/digits';
import { cleanLine } from '@/lib/text/normalize';

export type PhoneKind = 'mobile' | 'landline' | 'other';
export type PhoneResult =
  | { ok: true; e164: string; kind: PhoneKind; country: string | null }
  | { ok: false; reason: 'empty' | 'not_a_number' | 'invalid' };

const ALLOWED = /^\+?[\d\s\-().\/]+$/;

/**
 * Turns a typed number into E.164, for example ۰۹۱۲ ۱۲۳ ۴۵۶۷ into +989121234567. A number without
 * country code belongs to `country`. A landline needs its area code.
 */
export function parsePhone(input: string, country: CountryCode = 'IR'): PhoneResult {
  const text = toLatinDigits(cleanLine(input)).replace(/^\uff0b/, '+');
  if (!text) return { ok: false, reason: 'empty' };
  if (!ALLOWED.test(text) || text.length > 40) return { ok: false, reason: 'not_a_number' };

  // 00 is how people in Iran and Europe write the plus sign.
  const digits = text.replace(/[^\d+]/g, '').replace(/^00/, '+');
  const phone = parsePhoneNumberFromString(digits, { defaultCountry: country, extract: false });
  if (!phone?.isValid()) return { ok: false, reason: 'invalid' };

  const type = phone.getType();
  const kind = type === 'MOBILE' ? 'mobile' : type === 'FIXED_LINE' ? 'landline' : 'other';
  return { ok: true, e164: phone.number, kind, country: phone.country ?? null };
}

/** For reading: ۰۹۱۲ ۱۲۳ ۴۵۶۷ inside its own country, +49 30 901820 elsewhere. Show it in <Ltr>. */
export function formatPhone(e164: string, locale: Locale, country: CountryCode = 'IR'): string {
  const phone = parsePhoneNumberFromString(e164);
  if (!phone) return localDigits(e164, locale);
  const text = phone.country === country ? phone.formatNational() : phone.formatInternational();
  return localDigits(text, locale);
}

/** Hides the middle: 0912•••••67. For people who may know that a number exists, but not call it. */
export function maskPhone(e164: string, locale: Locale): string {
  const digits = e164.startsWith('+98') ? `0${e164.slice(3)}` : e164;
  const start = digits.slice(0, Math.min(4, Math.max(0, digits.length - 7)));
  return localDigits(`${start}•••••${digits.slice(-2)}`, locale);
}
