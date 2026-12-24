import { createCipheriv, createDecipheriv, randomBytes, type KeyObject } from 'node:crypto';
import { AppError } from '@/lib/errors';

// AES-256-GCM with a fresh random nonce of 96 bits for every value, as NIST SP 800-38D advises.
const ALGORITHM = 'aes-256-gcm';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/**
 * `context` is not secret and not stored. It must be the same again to open the box, so a box
 * cannot be moved to another place.
 */
const contextBytes = (context: readonly (string | number)[]) =>
  Buffer.from(JSON.stringify(context), 'utf8');

/** nonce + tag + ciphertext, as base64url. */
export function seal(key: KeyObject, context: readonly (string | number)[], plain: Buffer): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(contextBytes(context));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
}

/** Always the same error: it does not say what was wrong, and holds no key and no content. */
export function open(key: KeyObject, context: readonly (string | number)[], box: string): Buffer {
  const bytes = Buffer.from(box, 'base64url');
  try {
    const nonce = bytes.subarray(0, NONCE_BYTES);
    const tag = bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES);
    const decipher = createDecipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(contextBytes(context));
    decipher.setAuthTag(tag);
    const body = bytes.subarray(NONCE_BYTES + TAG_BYTES);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new AppError('crypto.cannot_decrypt');
  }
}
