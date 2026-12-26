import { z } from 'zod';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { encrypt } from '@/lib/crypto';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { ACCOUNT_PURPOSE, zarinpalMode } from '@/lib/payment/zarinpal';
import { ownersOf } from '@/lib/pilot/owners';
import { wordsFor } from '@/lib/shop/notices';
import { begin, look, todayOf } from './common';

// Where the online money of a business goes: always to its own merchant id.

export async function paymentAccount(scope: TenantScope) {
  await look(scope, 'business.edit');
  const { region } = await todayOf(scope);
  const row = await scope.tx.paymentAccount.findFirst({
    where: { deletedAt: null },
    select: { id: true, provider: true, hint: true, status: true, checkedAt: true, mode: true },
  });
  // What only the sandbox has tried is not tried for real money.
  const isOther = row?.status === 'works' && row.mode !== zarinpalMode(process.env);
  return {
    account: row && (isOther ? { ...row, status: 'new' } : row),
    isPossible: region === 'iran',
  };
}

const saving = z.strictObject({
  merchantId: z.guid(),
  /** What Zarinpal has just said about it. Only `works` can take money. */
  result: z.enum(['works', 'refused', 'unknown']),
});
/**
 * The merchant id never replaces the old one: what was begun with that is still asked about with it.
 * Nobody ever reads it again, only its last four signs.
 */
export async function saveAccount(
  scope: TenantScope,
  raw: z.input<typeof saving>,
  proof: Proof,
): Promise<void> {
  await begin(scope, 'business.edit');
  checkProof(scope, proof);
  const { merchantId, result } = saving.parse(raw);
  if (result === 'refused') throw new AppError('payment.account_refused');
  const { region } = await todayOf(scope);
  if (region !== 'iran') throw new AppError('payment.region');
  const { tx, businessId, actor } = scope;
  await retire(scope);
  const now = await databaseNow(tx);
  const mode = zarinpalMode(process.env);
  const works = result === 'works' && mode !== 'off';
  const row = await tx.paymentAccount.create({
    data: {
      businessId,
      provider: 'zarinpal',
      secretBox: await encrypt(scope, ACCOUNT_PURPOSE, merchantId.toLowerCase()),
      hint: merchantId.slice(-4),
      status: works ? 'works' : 'new',
      mode: works ? mode : null,
      checkedAt: works ? now : null,
      actorType: actor.type,
      actorId: actor.id,
    },
  });
  await changed(scope, row.id, { hint: row.hint, status: row.status });
}
export async function removeAccount(scope: TenantScope, proof: Proof): Promise<void> {
  await begin(scope, 'business.edit');
  checkProof(scope, proof);
  const row = await scope.tx.paymentAccount.findFirst({ where: { deletedAt: null } });
  if (!row) return;
  await retire(scope);
  await changed(scope, row.id, { hint: row.hint, status: 'removed' });
}
const retire = async ({ tx }: TenantScope) =>
  tx.paymentAccount.updateMany({
    where: { deletedAt: null },
    data: { deletedAt: await databaseNow(tx), version: { increment: 1 } },
  });
async function changed(scope: TenantScope, id: string, after: { hint: string; status: string }) {
  await writeAudit(scope, {
    action: 'payment.account',
    targetType: 'PaymentAccount',
    targetId: id,
    after,
  });
  const { shop } = await wordsFor(scope);
  // Whoever changes this moves the income. Every owner hears of it.
  for (const userId of await ownersOf(scope))
    await raiseAlert(scope, userId, 'payment_account_changed', { business: shop });
}
