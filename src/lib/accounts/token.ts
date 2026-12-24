import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits. Nobody can guess it, so a plain SHA-256 is enough to keep it in the database. */
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('base64url');

/** A cookie can hold anything. */
export const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{43}$/.test(value);
