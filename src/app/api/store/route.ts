import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { isToken, newToken } from '@/lib/accounts/token';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { securityHeaders } from '@/lib/http/security-headers';
import { mayAsk } from '@/lib/shop/pay-page';
import { storeHost } from '@/lib/shop/store-host';
import { issueInquiry } from '@/lib/shop/inquiry';
import { renderStore } from '@/lib/shop/store-view';
import { adjust, checkout, reminderChoice, choice } from '@/lib/shop/web-cart';
import { shop } from '@/messages/fa/shop-pages';

const settings = {
  secure: true,
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 86400 * 30,
};
const basket = '__Host-store-cart',
  track = '__Host-store-receipt',
  pay = '__Host-store-payment';
async function serve(request: NextRequest) {
  const path = request.headers.get('x-store-path');
  const address = await storeHost(
    request.headers.get('host'),
    new URL(process.env.CRM_APP_URL!).host,
  );
  if (!address || !path) return new NextResponse(null, { status: 404 });
  const origin = 'https://' + address.host;
  const nonce = newToken();
  const headers = securityHeaders('page', { nonce, https: true, development: false });
  headers['Referrer-Policy'] = 'same-origin';
  const read = (name: string) => {
    const value = request.cookies.get(name)?.value;
    return isToken(value) ? value : '';
  };
  const token = read(basket) || newToken();
  const ctx = { businessId: address.businessId, actor: { type: 'system' as const, id: 'store' } };
  const page = async (issueVersion?: number) => {
    const tracking = read(track);
    const body = await withTenant(ctx, async (s) =>
      renderStore(s, {
        address,
        path,
        token,
        tracking,
        payment: read(pay),
        q: request.nextUrl.searchParams,
        nonce,
        ...(issueVersion !== undefined && {
          inquiry: await issueInquiry(s, address, tracking, issueVersion),
        }),
      }),
    );
    headers['Content-Type'] =
      (path === '/sitemap.xml'
        ? 'application/xml'
        : path === '/robots.txt'
          ? 'text/plain'
          : 'text/html') + '; charset=utf-8';
    const response = new NextResponse(body, { headers });
    if (!read(basket)) response.cookies.set(basket, token, settings);
    return response;
  };
  try {
    if (request.method === 'POST') {
      if (
        !read(basket) ||
        request.headers.get('origin') !== origin ||
        !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
        !(await mayAsk())
      )
        return new NextResponse(null, { status: 403, headers });
      const data = await request.formData();
      const field = (k: string) => z.string().max(600).parse(data.get(k));
      const version = z.coerce.number().int().parse(field('version'));
      if (path === '/track') return await page(version);
      if (path === '/reminder') {
        const input = choice.parse(
          data.get('mode') === 'stop'
            ? { mode: 'stop' }
            : { mode: data.get('mode'), consent: data.get('consent'), phone: data.get('phone') },
        );
        await withTenant(ctx, (s) => reminderChoice(s, address, token, version, input));
        const target = new URL('/cart', origin);
        const route = data.get('route');
        if (z.uuid().safeParse(route).success) target.searchParams.set('route', String(route));
        return NextResponse.redirect(target, { status: 303, headers });
      }
      if (path === '/cart') {
        await withTenant(ctx, (s) =>
          adjust(s, address, token, field('variant'), Number(field('delta')), version),
        );
        return NextResponse.redirect(origin + '/cart', { status: 303, headers });
      }
      if (path === '/checkout') {
        const result = await withTenant(ctx, (s) =>
          checkout(s, address, token, {
            version,
            total: BigInt(
              z
                .string()
                .regex(/^\d{1,20}$/)
                .parse(field('total')),
            ),
            route: field('route'),
            recipient: {
              name: field('name'),
              phone: field('phone'),
              address: String(data.get('address') ?? ''),
            },
          }),
        );
        const response = NextResponse.redirect(origin + '/track', { status: 303, headers });
        response.cookies.set(track, token, settings);
        response.cookies.set(basket, newToken(), settings);
        if (result.payment) response.cookies.set(pay, result.payment, settings);
        return response;
      }
      return new NextResponse(null, { status: 404, headers });
    }
    return await page();
  } catch (error) {
    if (error instanceof AppError || error instanceof z.ZodError) {
      const missing = error instanceof AppError && error.code === 'not_found';
      return new NextResponse(missing ? null : shop.web.retry, {
        status: missing ? 404 : 409,
        headers,
      });
    }
    throw error;
  }
}
export { serve as GET, serve as POST };
