import { z } from 'zod';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { hashToken, newToken } from '@/lib/accounts/token';
import { accessOf, allows } from '@/lib/access';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { limitOf } from '@/lib/plans/limits';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine } from '@/lib/text/normalize';
import { SCOPE_NAMES, SCOPES } from './scopes';

const KEY = /^crm_(live|test)_[\w-]{43}$/;
export const isKey = (text: string): boolean => KEY.test(text);
const MOST = 20;

const input = z.strictObject({
  name: z.string().max(400).transform(cleanLine).pipe(z.string().min(1).max(100)),
  scopes: z
    .array(z.enum(SCOPE_NAMES))
    .min(1)
    .transform((all) => [...new Set(all)]),
  isTest: z.boolean(),
  days: z.int().min(1).max(730).nullable(),
});

/** Shown once. The database keeps only its hash, so nobody can read it again. */
export async function createKey(
  s: TenantScope,
  raw: z.input<typeof input>,
  proof: Proof,
): Promise<{ id: string; key: string }> {
  const { access } = await startWork(s, 'api_key.edit');
  checkProof(s, proof);
  const read = input.safeParse(raw);
  if (!read.success) throw new AppError('api.content');
  const { name, scopes, isTest, days } = read.data;
  // Nobody hands out what they may not do.
  if (!scopes.every((one) => allows(access, SCOPES[one]))) throw new AppError('access.denied');
  if ((await limitOf(s, 'api_calls')) === 0) throw new AppError('plan.no_api');
  if ((await s.tx.apiKey.count({ where: { revokedAt: null } })) >= MOST)
    throw new AppError('api.too_many');
  const key = `crm_${isTest ? 'test' : 'live'}_${newToken()}`;
  const expiresAt = days ? new Date((await databaseNow(s.tx)).getTime() + days * 86_400_000) : null;
  const { id } = await s.tx.apiKey.create({
    data: {
      businessId: s.businessId,
      memberId: access.userId,
      name,
      hash: hashToken(key),
      hint: key.slice(-4),
      scopes,
      isTest,
      expiresAt,
      actorType: s.actor.type,
      actorId: s.actor.id,
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'api_key.create',
    targetType: 'ApiKey',
    targetId: id,
    after: { name, scopes: scopes.join(' '), isTest },
  });
  return { id, key };
}

export async function revokeKey(s: TenantScope, id: string): Promise<void> {
  await startWork(s, 'api_key.edit');
  const { count } = await s.tx.apiKey.updateMany({
    where: { id: z.uuid().parse(id), revokedAt: null },
    data: { revokedAt: await databaseNow(s.tx), version: { increment: 1 } },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(s, { action: 'api_key.revoke', targetType: 'ApiKey', targetId: id });
}

export async function keys(s: TenantScope) {
  await startReading(s, 'api_key.edit');
  const rows = await s.tx.apiKey.findMany({
    orderBy: { id: 'desc' },
    take: 50,
    select: {
      id: true,
      name: true,
      hint: true,
      scopes: true,
      isTest: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      lastUsedAt: true,
      member: { select: { user: { select: { name: true } } } },
    },
  });
  const access = await accessOf(s);
  return {
    rows,
    limit: await limitOf(s, 'api_calls'),
    may: SCOPE_NAMES.filter((one) => allows(access, SCOPES[one])),
  };
}
