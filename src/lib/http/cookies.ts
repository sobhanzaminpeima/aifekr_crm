/**
 * The one way to make a cookie. Browsers accept the name `__Host-` only with Secure, Path=/ and
 * without Domain. So aifekr.com and other subdomains neither see our cookies nor set them.
 */
export const hostCookieName = <Name extends string>(name: Name) => `__Host-crm-${name}` as const;

type CookieKind = {
  /** How long it lives. Without it, until the browser is closed. */
  maxAgeSeconds?: number;
  /** Only for a choice that is neither secret nor personal, such as the theme. */
  readableByScripts?: boolean;
  /**
   * `lax` also comes along when a person follows a link to us. `strict` is for pages that nobody
   * reaches by a link from outside, such as /admin.
   */
  sameSite?: 'lax' | 'strict';
};

/**
 * Reads one cookie from the header of the browser. The cookies() of Next.js also holds what
 * src/proxy.ts sets in the answer of the same request, which the browser may never receive.
 */
export const sentCookie = (header: string | null, name: string): string | undefined => {
  const start = `${hostCookieName(name)}=`;
  const found = (header ?? '').split(';').map((part) => part.trim());
  return found.find((part) => part.startsWith(start))?.slice(start.length);
};

/** For the cookies() of Next.js: `jar.set(hostCookie('session', token, { maxAgeSeconds: 3600 }))`. */
export const hostCookie = (name: string, value: string, kind: CookieKind = {}) => ({
  name: hostCookieName(name),
  value,
  path: '/',
  secure: true,
  httpOnly: !kind.readableByScripts,
  sameSite: kind.sameSite ?? ('lax' as const),
  maxAge: kind.maxAgeSeconds,
});

/** Takes a cookie away. It needs the same attributes, or the browser ignores it. */
export const noCookie = (name: string) => hostCookie(name, '', { maxAgeSeconds: 0 });
