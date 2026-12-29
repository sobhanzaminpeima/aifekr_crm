import { z } from 'zod';
import { hashToken, newToken } from '@/lib/accounts/token';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { modulesOn } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { localDigits, toLatinDigits } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { numberedQuestions, statusQuestions } from '@/messages/order-questions';
import { wordsFor } from './notices';
import type { Address } from './store';
import { visit } from './web-cart';

const number = z.int().positive().max(2147483647);
export function statusQuestion(body: string) {
  const text = searchText(body)
    .replace(/[؟?!.]+$/, '')
    .trim();
  if (statusQuestions.some((pattern) => pattern.test(text))) return { number: undefined };
  for (const pattern of numberedQuestions) {
    const match = pattern.exec(text);
    if (match) return { number: number.safeParse(Number(match[1])).data ?? 0 };
  }
  return null;
}

// A receipt can authorize one inquiry in another channel. The closed cart belongs to the
// browser with the private receipt cookie. Issuing a replacement revokes the previous grant.
const lifetime = 15 * 60_000;
const pending = z.strictObject({ digest: z.string(), expires: z.int() });
const bound = z.strictObject({ message: z.uuid(), conversation: z.uuid(), expires: z.int() });
export async function issueInquiry(
  s: TenantScope,
  address: Address,
  token: string,
  version: number,
) {
  await lockBusiness(s);
  const { cart, shop } = await visit(s, address, token);
  if (!cart?.orderId || cart.version !== version) throw new AppError('crm.conflict');
  const order = await s.tx.order.findFirst({
    where: { id: cart.orderId, channel: 'store', branchId: shop.branch.id },
    select: { number: true },
  });
  if (!order) throw new AppError('not_found');
  const secret = newToken();
  const expires = (await databaseNow(s.tx)).getTime() + lifetime;
  const { count } = await s.tx.cart.updateMany({
    where: { id: cart.id, version },
    data: { draft: { digest: hashToken(secret), expires }, version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'shop.inquiryIssue',
    targetType: 'Cart',
    targetId: cart.id,
    after: { version: version + 1 },
  });
  return `ASK-${order.number}-${secret}`;
}

// Do not put a bearer code into the inbox, the model prompt or a knowledge correction.
// The number is a selector only. Received content cannot supply the grant.
export function readInquiry(body: string) {
  const text = toLatinDigits(body);
  if (!/ASK-\d+-[\w-]+/i.test(text)) return null;
  const hit = /(?:^|\s)ASK-(\d{1,10})-([\w-]{43})$/.exec(text);
  const value = number.safeParse(Number(hit?.[1])).data;
  if (hit && value) {
    const prefix = text.slice(0, hit.index).trim();
    const question = statusQuestion(prefix);
    if (!prefix || (question && (question.number === undefined || question.number === value)))
      return { number: value, secret: hit[2] };
  }
  return { number: 0, secret: undefined };
}

export async function inquiryText(s: TenantScope, value: number) {
  const { t } = await wordsFor(s);
  return t('agents.receiptRequest', { number: localDigits(value, t.locale) });
}

// Called while processing the authenticated receipt under the business lock. Even simultaneous
// submissions can bind only one immutable inbound message. Nothing is sent by this step.
export async function bindInquiry(
  s: TenantScope,
  thread: { id: string; branchId: string; connectionId: string },
  message: string,
  request: NonNullable<ReturnType<typeof readInquiry>>,
) {
  if (s.actor.type !== 'system' || s.actor.id !== thread.connectionId)
    throw new AppError('access.denied');
  if (!request.number || !request.secret || !(await modulesOn(s)).has('shop')) return;
  const cart = await s.tx.cart.findFirst({
    where: {
      channel: 'store',
      order: { number: request.number, channel: 'store', branchId: thread.branchId },
    },
    select: { id: true, version: true, draft: true },
  });
  if (!cart) return;
  const proof = pending.safeParse(cart.draft).data;
  const now = (await databaseNow(s.tx)).getTime();
  if (!proof || proof.digest !== hashToken(request.secret) || proof.expires <= now) return;
  const { count } = await s.tx.cart.updateMany({
    where: { id: cart.id, version: cart.version },
    data: {
      draft: { message, conversation: thread.id, expires: proof.expires },
      version: { increment: 1 },
    },
  });
  if (count)
    await writeAudit(s, {
      action: 'shop.inquiryBind',
      targetType: 'Cart',
      targetId: cart.id,
      after: { version: cart.version + 1 },
    });
}

export async function receiptOrder(
  s: TenantScope,
  branchId: string,
  conversation: string,
  message: string,
  value: number,
) {
  const cart = await s.tx.cart.findFirst({
    where: { channel: 'store', order: { number: value, channel: 'store', branchId } },
    select: { draft: true, orderId: true },
  });
  const proof = bound.safeParse(cart?.draft).data;
  if (
    !proof ||
    proof.message !== message ||
    proof.conversation !== conversation ||
    proof.expires <= (await databaseNow(s.tx)).getTime()
  )
    return null;
  return cart?.orderId ?? null;
}
