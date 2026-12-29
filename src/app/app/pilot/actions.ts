'use server';
import { notFound, redirect } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import { backup, preview, recover } from '@/lib/pilot/recovery';
import { feedback, setWeekly } from '@/lib/pilot/week';
import { getT } from '@/lib/i18n/server';
import { z } from 'zod';
import { refresh } from 'next/cache';
import { spend } from '@/lib/accounts/heavy';
import { AppError } from '@/lib/errors';
import { reportError } from '@/lib/report';

export async function saveFeedback(id: string, data: FormData) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (id !== businessId) notFound();
  try {
    await spend(person.userId, 'feedback');
    await withTenant({ businessId, actor: { type: 'user', id: person.userId } }, (s) =>
      feedback(s, z.string().parse(data.get('body'))),
    );
  } catch (error) {
    if (!(error instanceof AppError) && !(error instanceof z.ZodError))
      await reportError(error, 'pilot/feedback');
    return { message: (await getT())('agents.fail') };
  }
  redirect('/app/pilot');
}
export async function recovery(id: string, raw: unknown) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (id !== businessId) notFound();
  const request = requests.parse(raw);
  const proof = requireProof(person);
  try {
    if (request.mode !== 'inspect') await spend(person.userId, 'backup');
    return await runRecovery(businessId, person.userId, proof, request);
  } catch (error) {
    if (error instanceof AppError && error.code === 'limit.reached')
      return { mode: 'problem' as const, code: 'limit' as const };
    if (error instanceof AppError && error.code === 'copy.too_large')
      return { mode: 'problem' as const, code: 'too_large' as const };
    // The page says that it did not work. Only what nobody expected is an error of the program.
    if (!(error instanceof AppError)) await reportError(error, 'pilot/recovery');
    throw error;
  }
}
const requests = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('create') }),
  z.strictObject({ mode: z.literal('inspect'), box: z.string().max(524288) }),
  z.strictObject({
    mode: z.literal('restore'),
    box: z.string().max(524288),
    digest: z.string().max(128),
  }),
]);
function runRecovery(
  businessId: string,
  userId: string,
  proof: Proof,
  request: z.output<typeof requests>,
) {
  return withTenant({ businessId, actor: { type: 'user', id: userId } }, async (s) => {
    if (request.mode === 'create')
      return { mode: 'created' as const, box: (await backup(s, proof)).box };
    if (request.mode === 'inspect') {
      const { restore, add, skipped, unchanged, changed, digest } = await preview(
        s,
        proof,
        request.box,
      );
      return {
        mode: 'plan' as const,
        count: restore.length + add.length,
        skipped: skipped + changed,
        unchanged,
        digest,
      };
    }
    const result = await recover(s, proof, request.box, request.digest);
    return { mode: 'restored' as const, box: result.before.box };
  });
}

export async function switchWeekly(id: string, isOn: boolean) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (id !== businessId) notFound();
  await withTenant({ businessId, actor: { type: 'user', id: person.userId } }, (s) =>
    setWeekly(s, z.boolean().parse(isOn)),
  );
  refresh();
  return {};
}
