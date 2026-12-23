import { insidePath } from '@/lib/accounts/redirect';

/** Where to go after the proof. Never to the proof itself, which would ask again and again. */
export function afterProof(wanted: unknown): string {
  if (wanted === undefined) return '/app/account';
  const path = insidePath(wanted);
  return /^\/app\/account\/prove(?:[/?]|$)/.test(path) ? '/app/account' : path;
}
