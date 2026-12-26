export const HOME = '/app';
/** The invitations of a person who may be in no business yet. Only this address, without more. */
export const INVITE = '/invite';
/** The panel of the resellers. It asks for a proof of its own. */
export const PARTNER = '/partner';

/**
 * Where to go after the sign-in. The address comes from the visitor, so somebody else may have
 * written it. Only a path of the business area
 * or of the panel of the resellers, or the page of the invitations is used; everything else leads to
 * the first page of the business area.
 *
 * Refused at once, because browsers and servers read them in different ways: a backslash, a control
 * character, and an encoded slash, backslash, dot or percent sign. The rest is judged after the URL
 * parser has removed "..".
 */
export function insidePath(wanted: unknown): string {
  if (wanted === INVITE) return INVITE;
  if (typeof wanted !== 'string' || wanted.length > 500) return HOME;
  if (
    !/^\/(?!\/)[\x21-\x7e]*$/.test(wanted) ||
    /\\|%(?:2f|5c|2e|25|[01][0-9a-f]|7f)/i.test(wanted)
  ) {
    return HOME;
  }
  const here = 'https://inside.invalid';
  const url = URL.parse(wanted, here);
  if (url?.origin !== here) return HOME;
  const isIn = (area: string) => url.pathname === area || url.pathname.startsWith(`${area}/`);
  if (!isIn(HOME) && !isIn(PARTNER)) return HOME;
  return url.pathname.includes('//') ? HOME : url.pathname + url.search;
}

/** This page needs no business. */
export const isPartnerPath = (path: string): boolean => /^\/partner(?:[/?]|$)/.test(path);

/** Adds the address to a step of the sign-in, when it is not the usual one. */
export const withNext = (step: string, next: unknown): string => {
  const path = insidePath(next);
  return path === HOME ? step : `${step}?next=${encodeURIComponent(path)}`;
};
