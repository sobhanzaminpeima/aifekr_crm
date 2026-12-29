import { NextResponse, type NextRequest } from 'next/server';
import { storeBase } from '@/lib/shop/store';
import { storeHost } from '@/lib/shop/store-host';
import { accounts } from '@/lib/accounts';
import { SESSION_SECONDS } from '@/lib/accounts/session';
import { hostCookie, sentCookie } from '@/lib/http/cookies';
import { refusal } from '@/lib/http/request-guard';
import { areaOf, securityHeaders } from '@/lib/http/security-headers';
import { requestLogger } from '@/lib/log';
import { database } from '@/lib/db';
import { createPartnerHosts, isPageOfPartner, PARTNER_HOST } from '@/lib/resellers/host';
import { adminDoor, isAdminPath, isUnknownPage, NOWHERE } from '@/lib/platform/door';

/** Runs before every request, also for files and unknown addresses. Without a matcher, on purpose. */
export async function proxy(request: NextRequest) {
  const appUrl = process.env.CRM_APP_URL!; // checked when the server starts
  const area = areaOf(request.nextUrl.pathname);
  const url = new URL(appUrl);
  const host = request.headers.get('host');
  const shop = await storeHost(host, url.host);
  if (shop) {
    if (
      !['GET', 'HEAD', 'POST'].includes(request.method) ||
      request.headers.has('next-action') ||
      refusal(request, 'https://' + shop.host)
    )
      return new NextResponse(null, { status: 403 });
    const h = new Headers(request.headers);
    h.set('x-store-path', request.nextUrl.pathname);
    const target = new URL('/api/store', request.url);
    target.search = request.nextUrl.search;
    return NextResponse.rewrite(target, { request: { headers: h } });
  }
  const base = storeBase();
  if (
    base &&
    host
      ?.toLowerCase()
      .replace(/:\d+$/, '')
      .replace(/\.$/, '')
      .endsWith('.' + base.hostname)
  )
    return new NextResponse(null, { status: 404 });
  if (request.nextUrl.pathname.startsWith('/api/store'))
    return new NextResponse(null, { status: 404 });
  const partner = await partnerHosts().find(request.headers.get('host'), url.host);
  // The address under which the visitor sees us. Another site must not act in the name of either.
  const here = partner ? `${url.protocol}//${partner}` : appUrl;
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const headers = securityHeaders(area, {
    nonce,
    https: appUrl.startsWith('https://'),
    development: process.env.NODE_ENV === 'development',
  });

  const widget =
    request.nextUrl.pathname === '/api/widget/chat' &&
    request.method === 'POST' &&
    !request.headers.has('cookie') &&
    !request.headers.has('authorization') &&
    !request.headers.has('next-action') &&
    request.headers.get('content-type') === 'text/plain' &&
    !!request.headers.get('origin');
  const status = refusal(
    request,
    widget && /^https?:\/\//.test(request.headers.get('origin')!)
      ? (URL.parse(request.headers.get('origin')!)?.origin ?? here)
      : here,
  );
  if (request.nextUrl.pathname === '/api/widget/script' && request.method === 'GET')
    headers['Cross-Origin-Resource-Policy'] = 'cross-origin';
  if (status) {
    requestLogger().warn({ status, area, method: request.method }, 'request refused');
    return new NextResponse(null, { status, headers });
  }

  const isAdmin = isAdminPath(request.nextUrl.pathname);
  // On the domain of a reseller nothing of ours exists, whoever asks.
  const isElsewhere = partner !== null && !isPageOfPartner(request.nextUrl.pathname);
  if (isElsewhere && request.nextUrl.pathname === '/' && request.method === 'GET')
    return new NextResponse(null, {
      status: 307,
      headers: { ...headers, Location: `${here}/signin` },
    });
  const isClosed = isElsewhere || (isAdmin && !adminDoor().isOpen(request.headers));
  // An action or a form never reaches a closed /admin. A page gets the usual answer, below.
  if (isClosed && request.method !== 'GET') return new NextResponse(null, { status: 404, headers });
  if (isAdmin && !isClosed) headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive';

  // Next.js reads the nonce from the policy in the request. These lines also overwrite what a
  // visitor may have sent under the same names.
  const passed = new Headers(request.headers);
  passed.set('content-security-policy', headers['Content-Security-Policy']!);
  passed.delete('x-store-path');
  passed.set('x-nonce', nonce);
  passed.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  if (partner) passed.set(PARTNER_HOST, partner);
  else passed.delete(PARTNER_HOST);
  const init = { request: { headers: passed }, headers };
  // Closed: exactly the page that every unknown address gets.
  const isUnknown = area === 'page' && !isAdmin && isUnknownPage(request.nextUrl.pathname);
  if (isClosed || (isUnknown && request.method === 'GET')) {
    return NextResponse.rewrite(new URL(NOWHERE, request.url), init);
  }
  const answer = NextResponse.next(init);

  // Only here can a page answer with a new cookie. The page itself still works with the older token.
  // /admin has its own session and does not touch the one of /app.
  if (area === 'page' && !isAdmin && request.method === 'GET') {
    const token = await newSessionToken(request.headers.get('cookie'));
    if (token) {
      answer.cookies.set(hostCookie('session', token, { maxAgeSeconds: SESSION_SECONDS }));
    }
  }
  return answer;
}

let hosts: ReturnType<typeof createPartnerHosts> | undefined;
const partnerHosts = () => (hosts ??= createPartnerHosts(database()));

async function newSessionToken(cookies: string | null): Promise<string | null> {
  const token = sentCookie(cookies, 'session');
  if (!token) return null;
  try {
    return await accounts().rotate(token);
  } catch (err) {
    // The page needs the database too, and says what is wrong. The older token stays good.
    requestLogger().error({ err }, 'the session token was not changed');
    return null;
  }
}
