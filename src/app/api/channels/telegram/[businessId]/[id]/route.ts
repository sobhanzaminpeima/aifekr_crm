import { z } from 'zod';
import { database, withTenant } from '@/lib/db';
import { hashToken, isToken } from '@/lib/accounts/token';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { receive, drain, IGNORED } from '@/lib/channels/receipts';
import { isForPilot } from '@/lib/developer';

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string; id: string }> },
) {
  if (!isForPilot()) return new Response(null, { status: 404 });
  const { businessId, id } = await context.params;
  const h = request.headers,
    secret = h.get('x-telegram-bot-api-secret-token');
  if (
    !isToken(secret) ||
    !z.uuid().safeParse(id).success ||
    !z.uuid().safeParse(businessId).success ||
    h.has('cookie') ||
    h.has('origin') ||
    Number(h.get('content-length') ?? Infinity) > 65536
  )
    return new Response(null, { status: 403 });
  const ip = visitorAddress(h.get('x-forwarded-for'), accounts().proxyHops);
  const result = await database().withAccounts(({ tx }) =>
    countAll(
      tx,
      [
        { name: 'address', key: hashToken('telegram:ip:' + ip) },
        { name: 'device', key: hashToken('telegram:id:' + id) },
      ],
      { ...LIMITS, address: { max: 1200, seconds: 60 }, device: { max: 300, seconds: 60 } },
    ),
  );
  if (result.waitSeconds) return new Response(null, { status: 429 });
  const ctx = { businessId, actor: { type: 'system' as const, id } };
  const raw = new Uint8Array(await request.arrayBuffer());
  const accepted = await withTenant(ctx, (s) =>
    receive(s, id, { secret, origin: null, raw }, 'telegram'),
  );
  if (!accepted) return new Response(null, { status: 403 });
  if (accepted === IGNORED) return new Response(null, { status: 204 });
  const done = await withTenant(ctx, (s) => drain(s, id, accepted));
  return new Response(null, { status: done ? 204 : 503 });
}
