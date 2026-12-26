import { randomInt } from 'node:crypto';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requireDirect } from '@/lib/resellers/provider';
import { startReading, startWork } from '@/lib/staff/work';
import { toLatinDigits } from '@/lib/text/digits';

// One business recommends another. The credit comes when the new one has really paid and the days of
// refund are over. All rules against fraud stand in the database: claim_referral() and referral_day().

/** Without letters and digits that look alike. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 8;
const CLAIM_DAYS = 14;
const DAY = 86_400_000;

export async function readReferral(s: TenantScope) {
  await startReading(s, 'subscription.view');
  await requireDirect(s);
  const { createdAt } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { createdAt: true },
  });
  const now = await databaseNow(s.tx);
  const code = await s.tx.referralCode.findUnique({ where: { businessId: s.businessId } });
  // Which businesses came is theirs to tell. Here are only the numbers and what became of them.
  const given = await s.tx.referral.findMany({
    where: { businessId: s.businessId },
    select: { id: true, state: true, units: true, createdAt: true },
    orderBy: { id: 'desc' },
    take: 50,
  });
  const [rule] = await s.tx.$queryRaw<{ units: number }[]>`
    select care_rule('referralUnits', 200) as units`;
  return {
    code: code?.code ?? null,
    given,
    units: rule!.units,
    canClaim: now.getTime() - createdAt.getTime() < CLAIM_DAYS * DAY,
  };
}

/** Makes the code of this business. The second call gives the same one. */
export async function makeCode(s: TenantScope): Promise<string> {
  await startWork(s, 'subscription.change');
  await requireDirect(s);
  const found = await s.tx.referralCode.findUnique({ where: { businessId: s.businessId } });
  if (found) return found.code;
  const code = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  await s.tx.referralCode.createMany({
    data: [{ businessId: s.businessId, code }],
    skipDuplicates: true,
  });
  await writeAudit(s, {
    action: 'referral.code',
    targetType: 'ReferralCode',
    targetId: s.businessId,
  });
  return (await s.tx.referralCode.findUniqueOrThrow({ where: { businessId: s.businessId } })).code;
}

/** The new business says who recommended us. Every refusal gives the same answer. */
export async function claimCode(s: TenantScope, raw: string): Promise<void> {
  await startWork(s, 'subscription.change');
  const code = toLatinDigits(raw).replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) throw new AppError('referral.refused');
  const [row] = await s.tx.$queryRaw<{ done: string }[]>`select claim_referral(${code}) as done`;
  if (row?.done !== 'yes') throw new AppError('referral.refused');
  await writeAudit(s, {
    action: 'referral.claim',
    targetType: 'Business',
    targetId: s.businessId,
  });
}

/** For the worker: whether the credit for the one who recommended this business is due. */
export async function referralDay({ tx }: TenantScope): Promise<void> {
  await tx.$queryRaw`select referral_day() as done`;
}
