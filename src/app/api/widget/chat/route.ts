import { createHash } from 'node:crypto';
import { privateStore } from '@/lib/files/storage';
import { checkFile } from '@/lib/files/check';
import { z } from 'zod';
import { database, withTenant } from '@/lib/db';
import { hashToken, isToken } from '@/lib/accounts/token';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { widgetChannel, widgetReceive, widgetHistory, drain } from '@/lib/channels/receipts';
import { isForPilot } from '@/lib/developer';

const schema = z.strictObject({
  businessId: z.uuid(),
  id: z.uuid(),
  token: z.string().refine(isToken),
  send: z
    .strictObject({
      nonce: z.uuid(),
      body: z.string().trim().min(1).max(4096),
      upload: z
        .strictObject({ data: z.string().max(700000).base64(), name: z.string().max(160) })
        .optional(),
    })
    .optional(),
});
export async function POST(request: Request) {
  if (!isForPilot()) return new Response(null, { status: 404 });
  const h = request.headers,
    origin = h.get('origin');
  if (
    !origin ||
    h.has('cookie') ||
    h.has('authorization') ||
    h.get('content-type') !== 'text/plain' ||
    Number(h.get('content-length') ?? Infinity) > 730000
  )
    return new Response(null, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { businessId, id, token, send } = parsed.data;
  const sender = hashToken(JSON.stringify([origin, id, token]));
  const ip = visitorAddress(h.get('x-forwarded-for'), accounts().proxyHops);
  const limit = await database().withAccounts(({ tx }) =>
    countAll(
      tx,
      [
        { name: 'address', key: hashToken('widget:ip:' + ip + !!send) },
        { name: 'device', key: hashToken('widget:sender:' + sender + !!send) },
        // One channel cannot fill the storage or the inbox, whatever names and addresses are used.
        ...(send ? [{ name: 'overall' as const, key: hashToken('widget:channel:' + id) }] : []),
        ...(send?.upload
          ? [{ name: 'number' as const, key: hashToken('widget:uploads:' + businessId) }]
          : []),
      ],
      {
        ...LIMITS,
        address: { max: send ? 120 : 1200, seconds: 60 },
        device: { max: send ? 20 : 80, seconds: 60 },
        overall: { max: 300, seconds: 60 },
        // At most 100 MB a day for one business.
        number: { max: 200, seconds: 24 * 60 * 60 },
      },
    ),
  );
  if (limit.waitSeconds) return new Response(null, { status: 429 });
  const ctx = { businessId, actor: { type: 'system' as const, id } };
  if (send) {
    let objectId: string | undefined;
    if (send.upload) {
      const bytes = Buffer.from(send.upload.data, 'base64');
      const file = new File([bytes], send.upload.name);
      if (await checkFile(file, { kinds: ['image', 'pdf'], maxBytes: 512 * 1024 }))
        return new Response(null, { status: 400 });
      if (!(await withTenant(ctx, (s) => widgetChannel(s, id, origin))))
        return new Response(null, { status: 403 });
      objectId = createHash('sha256').update(sender).update(send.nonce).update(bytes).digest('hex');
      const store = privateStore();
      await store.ready();
      await store.write(businessId + '/inbox/' + id + '/' + objectId, bytes);
    }
    const receipt = await withTenant(ctx, (s) =>
      widgetReceive(s, id, origin, sender, send.nonce, send.body, objectId),
    );
    if (!receipt) return new Response(null, { status: 403 });
    // Drain earlier deliveries after concurrent requests or a restart.
    const done = await withTenant(ctx, (s) => drain(s, id, receipt));
    if (!done) return new Response(null, { status: 503 });
  }
  const rows = await withTenant(ctx, (s) => widgetHistory(s, id, origin, sender));
  if (!rows) return new Response(null, { status: 403 });
  return Response.json(rows, {
    headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' },
  });
}
