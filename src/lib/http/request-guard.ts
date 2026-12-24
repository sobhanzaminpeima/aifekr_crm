/** One request holds at most this. Files do not come this way: they go to the storage directly. */
export const MAX_BODY_BYTES = 1024 * 1024;

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

type Asked = Pick<Request, 'method' | 'headers'>;

/**
 * Why a request must not reach the application, as an HTTP status, or null. Works before any page
 * or API code, also for server actions, which Next.js checks once more by itself.
 *
 * A browser says where a request comes from. If that is not our own address, another site is using
 * the cookies of our visitor. A server that calls us, such as a webhook, has no cookies and says
 * nothing; its own signature protects it. With cookies but without an origin it is refused.
 */
export function refusal({ method, headers }: Asked, appUrl: string): 403 | 411 | 413 | null {
  if (SAFE_METHODS.includes(method)) return null;

  const origin = headers.get('origin');
  const site = headers.get('sec-fetch-site');
  if (origin !== null) {
    if (origin !== new URL(appUrl).origin) return 403;
  } else if (site !== null) {
    if (site !== 'same-origin') return 403;
  } else if (headers.has('cookie')) return 403;

  // The size must be known before the body is read.
  if (headers.has('transfer-encoding') && !headers.has('content-length')) return 411;
  return Number(headers.get('content-length') ?? 0) > MAX_BODY_BYTES ? 413 : null;
}
