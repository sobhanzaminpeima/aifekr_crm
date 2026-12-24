import { adminPath } from '@/lib/platform/server';

/** Where to go after the proof. Never to the proof itself, which would ask again and again. */
export function afterProof(wanted: unknown): string {
  const path = wanted === undefined ? '/admin/me' : adminPath(wanted);
  return /^\/admin\/prove(?:[/?]|$)/.test(path) ? '/admin/me' : path;
}
