/**
 * An error we expect. `code` is stable and safe to store, log and compare, for example
 * "crypto.cannot_decrypt". Texts for people come from the message files, never from here.
 */
export class AppError extends Error {
  override name = 'AppError';
  constructor(readonly code: string) {
    super(code);
  }
}
