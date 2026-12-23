export const HOME = '/app';
/** The invitations of a person who may be in no business yet. Only this address, without more. */
export const INVITE = '/invite';

/**
 * Where to go after the sign-in. The address comes from the visitor, so somebody else may have
 * written it. Only a path of the business area
 * or the page of the invitations is used; everything else leads to its first page.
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
  if (url.pathname !== HOME && !url.pathname.startsWith(`${HOME}/`)) return HOME;
  return url.pathname.includes('//') ? HOME : url.pathname + url.search;
}

/** Adds the address to a step of the sign-in, when it is not the usual one. */
export const withNext = (step: string, next: unknown): string => {
  const path = insidePath(next);
  return path === HOME ? step : `${step}?next=${encodeURIComponent(path)}`;
};
