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
export const sentCookie = (header: string | null, name: string): string | undefined =>
  valueOf(header, hostCookieName(name));

function valueOf(header: string | null, name: string): string | undefined {
  const found = (header ?? '').split(';').map((part) => part.trim());
  return found.find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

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

/**
 * The one cookie of /admin. The browser sends it only to /admin, so nothing of /app ever holds it.
 * `__Host-` would demand the path "/", so the name starts with `__Secure-`. Strict: also a link from
 * another site opens /admin without it.
 */
const ADMIN = '__Secure-crm-admin';
/** The same for the panel of the resellers. */
const PARTNER = '__Secure-crm-partner';

const areaCookie = (name: string, path: string, value: string, maxAgeSeconds: number) => ({
  name,
  value,
  path,
  secure: true,
  httpOnly: true,
  sameSite: 'strict' as const,
  maxAge: maxAgeSeconds,
});

export const adminCookie = (token: string, maxAgeSeconds: number) =>
  areaCookie(ADMIN, '/admin', token, maxAgeSeconds);
export const noAdminCookie = () => adminCookie('', 0);
export const sentAdminCookie = (header: string | null): string | undefined =>
  valueOf(header, ADMIN);

export const partnerCookie = (token: string, maxAgeSeconds: number) =>
  areaCookie(PARTNER, '/partner', token, maxAgeSeconds);
export const noPartnerCookie = () => partnerCookie('', 0);
export const sentPartnerCookie = (header: string | null): string | undefined =>
  valueOf(header, PARTNER);
