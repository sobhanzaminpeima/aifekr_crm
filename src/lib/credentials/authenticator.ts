import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readDigits } from './typed-code';

// SHA-1, 6 digits and 30 seconds: Google Authenticator ignores any other choice in the address and
// would then show wrong codes. SHA-1 is still sound inside an HMAC.
const DIGITS = 6;
const STEP_SECONDS = 30;
/** One step before and one after, for clocks that are a little wrong and for slow typing. */
const TOLERANCE = 1;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// 160 bits, as RFC 4226 recommends. That is 32 characters of base32 without padding.
const SECRET_BYTES = 20;
const SECRET = /^[A-Z2-7]{32}$/;

const encode = (bytes: Buffer): string =>
  [...bytes]
    .map((byte) => byte.toString(2).padStart(8, '0'))
    .join('')
    .match(/.{5}/g)!
    .map((bits) => ALPHABET[parseInt(bits, 2)])
    .join('');

const decode = (secret: string): Buffer =>
  Buffer.from(
    [...secret]
      .map((letter) => ALPHABET.indexOf(letter).toString(2).padStart(5, '0'))
      .join('')
      .match(/.{8}/g)!
      .map((bits) => parseInt(bits, 2)),
  );

/** Base32. Store it only encrypted: whoever has it can make every code. */
export const newAuthenticatorSecret = (): string => encode(randomBytes(SECRET_BYTES));

/** A colon separates the two parts of the label, so neither may contain one. */
const labelPart = (text: string) => text.toWellFormed().replaceAll(':', ' ').trim();

/**
 * The address inside the QR code. It contains the secret: never log it, and draw the picture
 * ourselves. https://github.com/google/google-authenticator/wiki/Key-Uri-Format
 */
export function authenticatorAddress(input: {
  secret: string;
  /** What the person sees in the app: the product, then the account. */
  issuer: string;
  account: string;
}): string {
  const issuer = encodeURIComponent(labelPart(input.issuer));
  const account = encodeURIComponent(labelPart(input.account));
  return (
    `otpauth://totp/${issuer}:${account}?secret=${input.secret}&issuer=${issuer}` +
    `&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`
  );
}

/** RFC 4226, section 5.3. */
export function hotp(key: Buffer, counter: number, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', key).update(message).digest();
  const number = mac.readUInt32BE(mac.at(-1)! & 0xf) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, '0');
}

export const timeStep = (now: Date): number => Math.floor(now.getTime() / 1000 / STEP_SECONDS);

/** What the app shows at this moment. The product never needs it, tests of a sign-in do. */
export const authenticatorCode = (secret: string, now = new Date()): string =>
  hotp(decode(secret), timeStep(now));

export type AuthenticatorCheck =
  /**
   * `step` must be greater than the last one used by this person, and then be stored, in one
   * statement. Otherwise somebody who saw the code could use it again.
   */
  | { kind: 'right'; step: number }
  | { kind: 'wrong' }
  /** Not 6 digits. */
  | { kind: 'not_a_code' }
  /** The stored secret cannot be used. */
  | { kind: 'broken' };

/** The caller limits the attempts: with 6 digits, guessing works without a limit. */
export function checkAuthenticatorCode(
  secret: string,
  typed: string,
  now = new Date(),
): AuthenticatorCheck {
  if (!SECRET.test(secret)) return { kind: 'broken' };
  const code = readDigits(typed, DIGITS);
  if (!code) return { kind: 'not_a_code' };
  const key = decode(secret);
  const given = Buffer.from(code);
  let step: number | undefined;
  // All steps are always compared, so the time does not tell which one was right.
  for (let away = -TOLERANCE; away <= TOLERANCE; away += 1) {
    const candidate = timeStep(now) + away;
    if (timingSafeEqual(Buffer.from(hotp(key, candidate)), given)) step = candidate;
  }
  return step === undefined ? { kind: 'wrong' } : { kind: 'right', step };
}
