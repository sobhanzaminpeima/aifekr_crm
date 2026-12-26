'use server';
import { refresh } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { spend } from '@/lib/accounts/heavy';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Transactions } from '@/lib/files/customer';
import { privateStore, type Store } from '@/lib/files/storage';
import { getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';
import { makeCopy, requestExport } from '@/lib/pilot/archive';
import { cancelErasure, requestErasure } from '@/lib/pilot/erasure';
import { requireOwner } from '@/lib/pilot/owners';
import { recoverCopy } from '@/lib/pilot/recovery';

const HERE = '/app/pilot/data';
const PROBLEMS: Partial<Record<string, { key: MessageKey; field?: string }>> = {
  'access.denied': { key: 'ui.noPermission.title' },
  'crm.conflict': { key: 'pilot.problems.conflict' },
  'copy.damaged': { key: 'pilot.problems.damaged' },
  'limit.reached': { key: 'pilot.problems.limit' },
  not_found: { key: 'pilot.problems.gone' },
  'business.typed': { key: 'pilot.problems.typed', field: 'typed' },
};
type Work = (run: Transactions, proof: Proof) => Promise<unknown>;

/** `business`: the page was opened for it. After a change of the business, nothing happens. */
async function act(business: string, work: Work, isHeavy = true): Promise<FormResult> {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (business !== businessId) notFound();
  try {
    const proof = requireProof(person);
    if (isHeavy) await spend(person.userId, 'backup');
    await work(
      (fn, need) =>
        withTenant({ businessId, actor: { type: 'user', id: person.userId } }, fn, need),
      proof,
    );
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(withNext('/app/account/prove', HERE));
    const problem = PROBLEMS[error.code];
    if (!problem) throw error;
    const text = (await getT())(problem.key as 'ui.noPermission.title');
    return problem.field ? { errors: { [problem.field]: text } } : { message: text };
  }
  refresh();
  return {};
}
async function withStore(work: (store: Store) => Promise<unknown>) {
  const store = privateStore();
  try {
    await work(store);
  } finally {
    store.close();
  }
}

export async function makeNow(business: string) {
  return act(business, async (run, proof) => {
    await run((s) => requireOwner(s, proof));
    await withStore((store) => makeCopy(run, store, 'before_restore'));
  });
}
export async function restore(business: string, id: string, digest: string) {
  return act(business, (run, proof) =>
    withStore((store) => recoverCopy(run, store, proof, id, digest)),
  );
}
export async function askExport(business: string) {
  return act(business, (run, proof) =>
    run(async (s) => {
      await requireOwner(s, proof);
      await requestExport(s);
    }),
  );
}
export async function askErasure(business: string, data: FormData) {
  return act(
    business,
    (run, proof) => run((s) => requestErasure(s, proof, String(data.get('typed') ?? ''))),
    false,
  );
}
/** Stopping must be easy, so it works without a proof. */
export async function stopErasure(business: string): Promise<FormResult> {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (business !== businessId) notFound();
  try {
    await withTenant({ businessId, actor: { type: 'user', id: person.userId } }, cancelErasure);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const t = await getT();
    return {
      message: t(
        error.code === 'access.denied' ? 'ui.noPermission.title' : 'pilot.problems.conflict',
      ),
    };
  }
  refresh();
  return {};
}
