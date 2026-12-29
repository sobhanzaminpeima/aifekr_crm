'use server';
import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { endOffline, prepareOffline, syncSale } from '@/lib/shop/offline';
import type { OfflineSale, Register, Session } from '@/lib/shop/offline-pricing';

async function run<T>(business: string, work: (s: TenantScope) => Promise<T>) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  if (member.businessId !== business) throw new AppError('access.denied');
  return withTenant(
    { businessId: business, actor: { type: 'user', id: member.person.userId } },
    work,
  );
}
export async function start(business: string, register: Register) {
  return run(business, (s) => prepareOffline(s, register));
}
export async function send(business: string, session: Session, sale: OfflineSale) {
  const number = await run(business, (s) => syncSale(s, session, sale));
  return { number, position: sale.position, id: session.id };
}
export async function finish(business: string, session: Session, next: number) {
  await run(business, (s) => endOffline(s, session, next));
  return session.id;
}
