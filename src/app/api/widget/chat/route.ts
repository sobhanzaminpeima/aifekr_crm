import { z } from 'zod';
import { database, withTenant } from '@/lib/db';
import { hashToken, isToken } from '@/lib/accounts/token';
import { visitorAddress } from '@/lib/accounts/address';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { widgetReceive, widgetHistory, processReceipt } from '@/lib/channels/receipts';
import { isForDevelopers } from '@/lib/developer';

const schema = z.strictObject({
  businessId: z.uuid(),
  id: z.uuid(),
  token: z.string().refine(isToken),
  send: z.strictObject({ nonce: z.uuid(), body: z.string().trim().min(1).max(4096) }).optional(),
});
export async function POST(request: Request) {
  if (!isForDevelopers()) return new Response(null, { status: 404 });
  const h = request.headers,
    origin = h.get('origin');
  if (
    !origin ||
    h.has('cookie') ||
    h.has('authorization') ||
    h.get('content-type') !== 'text/plain' ||
    Number(h.get('content-length') ?? Infinity) > 20000
  )
    return new Response(null, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { businessId, id, token, send } = parsed.data;
  const sender = hashToken(JSON.stringify([origin, id, token]));
  const ip = visitorAddress(h.get('x-forwarded-for'), Number(process.env.CRM_PROXY_HOPS ?? 1));
  const limit = await database().withAccounts(({ tx }) =>
    countAll(
      tx,
      [
        { name: 'address', key: hashToken('widget:ip:' + ip + !!send) },
        { name: 'device', key: hashToken('widget:sender:' + sender + !!send) },
      ],
      {
        ...LIMITS,
        address: { max: send ? 120 : 1200, seconds: 60 },
        device: { max: send ? 20 : 80, seconds: 60 },
      },
    ),
  );
  if (limit.waitSeconds) return new Response(null, { status: 429 });
  const ctx = { businessId, actor: { type: 'system' as const, id } };
  if (send) {
    const receipt = await withTenant(ctx, (s) =>
      widgetReceive(s, id, origin, sender, send.nonce, send.body),
    );
    if (!receipt) return new Response(null, { status: 403 });
    // Drain earlier deliveries after concurrent requests or a restart.
    const done = await withTenant(ctx, async (s) => {
      for (let i = 0; i < 8; i++) {
        const target = await s.tx.channelReceipt.findFirst({
          where: { id: receipt, connectionId: id },
          select: { processedAt: true },
        });
        if (target?.processedAt) return true;
        if (!(await processReceipt(s, id))) break;
      }
      return !!(await s.tx.channelReceipt.count({
        where: { id: receipt, connectionId: id, processedAt: { not: null } },
      }));
    });
    if (!done) return new Response(null, { status: 503 });
  }
  const rows = await withTenant(ctx, (s) => widgetHistory(s, id, origin, sender));
  if (!rows) return new Response(null, { status: 403 });
  return Response.json(rows, {
    headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' },
  });
}
