import { notFound } from 'next/navigation';

/**
 * The showcase is for developers: it is open in `npm run dev`, and in a production build only when
 * the server has CRM_SHOWCASE=on, as the browser tests do. Otherwise the address does not exist.
 */
export const showcaseIsOpen = (env: Record<string, string | undefined> = process.env): boolean =>
  env.NODE_ENV === 'development' || env.CRM_SHOWCASE === 'on';

export function requireShowcase() {
  if (!showcaseIsOpen()) notFound();
}
