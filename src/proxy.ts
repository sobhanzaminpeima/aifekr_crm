import { NextResponse, type NextRequest } from 'next/server';
import { accounts } from '@/lib/accounts';
import { SESSION_SECONDS } from '@/lib/accounts/session';
import { hostCookie, sentCookie } from '@/lib/http/cookies';
import { refusal } from '@/lib/http/request-guard';
import { areaOf, securityHeaders } from '@/lib/http/security-headers';
import { requestLogger } from '@/lib/log';

/** Runs before every request, also for files and unknown addresses. Without a matcher, on purpose. */
export async function proxy(request: NextRequest) {
  const appUrl = process.env.CRM_APP_URL!; // checked when the server starts
  const area = areaOf(request.nextUrl.pathname);
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const headers = securityHeaders(area, {
    nonce,
    https: appUrl.startsWith('https://'),
    development: process.env.NODE_ENV === 'development',
  });

  const status = refusal(request, appUrl);
  if (status) return new NextResponse(null, { status, headers });

  // Next.js reads the nonce from the policy in the request. These lines also overwrite what a
  // visitor may have sent under the same names.
  const passed = new Headers(request.headers);
  passed.set('content-security-policy', headers['Content-Security-Policy']!);
  passed.set('x-nonce', nonce);
  passed.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  const answer = NextResponse.next({ request: { headers: passed }, headers });

  // Only here can a page answer with a new cookie. The page itself still works with the older token.
  if (area === 'page' && request.method === 'GET') {
    const token = await newSessionToken(request.headers.get('cookie'));
    if (token) {
      answer.cookies.set(hostCookie('session', token, { maxAgeSeconds: SESSION_SECONDS }));
    }
  }
  return answer;
}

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
