import type { Prisma } from '@/lib/db';

// Found anywhere in a field name, without separators: accessToken, api_key, "Password hash".
const PARTS =
  /passw|passphrase|passcode|secret|token|apikey|accesskey|privatekey|credential|authorization|cookie|cardnumber|verificationcode/;
// Too short for that ("footprint" contains "otp"), so these must be a whole word: otpCode, card_pin.
const WORDS = new Set(['otp', 'pin', 'cvv', 'cvv2', 'pwd', 'iban', 'session']);

/** Also used for the log. */
export function isSecretName(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  return PARTS.test(words.join('')) || words.some((word) => WORDS.has(word));
}

/** A plain JSON copy. Values of fields with a secret name are replaced, at every depth. */
export function redact(value: unknown): Prisma.InputJsonValue | undefined {
  const text = JSON.stringify(value, (key, item: unknown) => {
    if (key && isSecretName(key)) return '[redacted]';
    return typeof item === 'bigint' ? item.toString() : item;
  });
  return text === undefined || text === 'null' ? undefined : JSON.parse(text);
}
