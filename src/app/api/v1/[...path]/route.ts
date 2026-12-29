import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { answer } from '@/lib/api/answer';
import { database } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { maintenanceNow } from '@/lib/maintenance';
import { reportError } from '@/lib/report';

type Context = { params: Promise<{ path: string[] }> };
const MAX = 256 * 1024;

async function handle(request: Request, { params }: Context): Promise<Response> {
  if (!isForPilot()) return new Response(null, { status: 404 });
  const { headers, method } = request;
  const headersOut = { 'Cache-Control': 'no-store' };
  let body: unknown = null;
  if (method !== 'GET') {
    if (Number(headers.get('content-length') ?? Infinity) > MAX)
      return Response.json({ error: { code: 'too_large' } }, { status: 413, headers: headersOut });
    if (!/^application\/json\b/.test(headers.get('content-type') ?? ''))
      return Response.json({ error: { code: 'json' } }, { status: 415, headers: headersOut });
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: { code: 'json' } }, { status: 400, headers: headersOut });
    }
  }
  try {
    if ((await maintenanceNow(database())).isOn)
      return Response.json(
        { error: { code: 'maintenance' } },
        { status: 503, headers: { ...headersOut, 'Retry-After': '600' } },
      );
    const result = await answer(database(), {
      method,
      path: (await params).path.join('/'),
      query: new URL(request.url).searchParams,
      authorization: headers.get('authorization'),
      idempotencyKey: headers.get('idempotency-key'),
      body,
      address: visitorAddress(headers.get('x-forwarded-for'), accounts().proxyHops) ?? 'unknown',
    });
    return Response.json(result.body, {
      status: result.status,
      headers: { ...headersOut, ...result.headers },
    });
  } catch (error) {
    await reportError(error, 'api.v1');
    return Response.json({ error: { code: 'server' } }, { status: 500, headers: headersOut });
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
