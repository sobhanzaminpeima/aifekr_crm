'use server';
import { notFound, redirect } from 'next/navigation';
import { isForDevelopers } from '@/lib/developer';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { requireProof } from '@/lib/accounts/proof';
import { backup, preview, recover } from '@/lib/pilot/recovery';
import { feedback } from '@/lib/pilot/week';
import { getT } from '@/lib/i18n/server';
import { z } from 'zod';

export async function saveFeedback(id: string, data: FormData) {
  if (!isForDevelopers()) notFound();
  const { businessId, person } = await requireMember();
  if (id !== businessId) notFound();
  try {
    await withTenant({ businessId, actor: { type: 'user', id: person.userId } }, (s) =>
      feedback(s, z.string().parse(data.get('body'))),
    );
  } catch {
    return { message: (await getT())('agents.fail') };
  }
  redirect('/app/pilot');
}
export async function recovery(id: string, raw: unknown) {
  if (!isForDevelopers()) notFound();
  const { businessId, person } = await requireMember();
  if (id !== businessId) notFound();
  const request = z
    .discriminatedUnion('mode', [
      z.strictObject({ mode: z.literal('create') }),
      z.strictObject({ mode: z.literal('inspect'), box: z.string().max(524288) }),
      z.strictObject({
        mode: z.literal('restore'),
        box: z.string().max(524288),
        digest: z.string().max(128),
      }),
    ])
    .parse(raw);
  const proof = requireProof(person);
  return withTenant({ businessId, actor: { type: 'user', id: person.userId } }, async (s) => {
    if (request.mode === 'create')
      return { mode: 'created' as const, box: (await backup(s, proof)).box };
    if (request.mode === 'inspect') {
      const { restore, skipped, unchanged, digest } = await preview(s, proof, request.box);
      return { mode: 'plan' as const, count: restore.length, skipped, unchanged, digest };
    }
    const result = await recover(s, proof, request.box, request.digest);
    return { mode: 'restored' as const, box: result.before.box };
  });
}
