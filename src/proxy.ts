import { NextResponse, type NextRequest } from 'next/server';
import { refusal } from '@/lib/http/request-guard';
import { areaOf, securityHeaders } from '@/lib/http/security-headers';

/** Runs before every request, also for files and unknown addresses. Without a matcher, on purpose. */
export function proxy(request: NextRequest) {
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
  return NextResponse.next({ request: { headers: passed }, headers });
}
