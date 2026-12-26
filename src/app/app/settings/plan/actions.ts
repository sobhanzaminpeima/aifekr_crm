'use server';

import { randomUUID } from 'node:crypto';
import { notFound, redirect, unstable_rethrow } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { authorize } from '@/lib/access';
import { answerOwnTest, OWN_TEST } from '@/lib/billing/bank';
import { checkVisit, goToBank, reportTransfer, withdrawTransfer } from '@/lib/billing/pay';
import {
  buyItem,
  cancelPlan,
  choosePlan,
  keepPlan,
  LEAVE_REASONS,
  pausePlan,
  preview,
  refundPlan,
  startTrial,
  swapSeat,
} from '@/lib/billing/plan';
import { requireMember } from '@/lib/accounts/server';
import { spend } from '@/lib/accounts/heavy';
import { dispute } from '@/lib/billing/wallet';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { claimCode, makeCode } from '@/lib/referral';
import { memberWork, problemText, reader } from '../../products/work';
import { bankPage, invoicePage, PLAN, runOfMember, visitPage } from './work';

const act = (business: string, work: Parameters<typeof memberWork>[1]) =>
  memberWork(business, work);

/** Counts a code that somebody typed. The text of the refusal, or nothing. */
async function tried(): Promise<{ message: string } | null> {
  try {
    await spend((await requireMember()).person.userId, 'code');
    return null;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { message: problemText(error, await getT())! };
  }
}
export async function order(business: string, priceId: string, code: string) {
  const refused = code ? await tried() : null;
  if (refused) return refused;
  return act(business, async (s) => {
    const made = await choosePlan(s, priceId, String(code));
    return made.kind === 'invoice' ? invoicePage(made.id) : `${PLAN}?done=changed`;
  });
}
/** Shows the page with the lower price. Nothing is used until the invoice is made. */
export async function useCode(business: string, priceId: string, data: FormData) {
  const code = reader(data).text('code');
  const refused = await tried();
  if (refused) return refused;
  return act(business, async (s, t) => {
    await authorize(s, 'subscription.change');
    try {
      await preview(s, priceId, code);
    } catch (error) {
      if (error instanceof AppError && error.code === 'billing.coupon')
        return { errors: { code: t('trouble.billing.coupon') } };
      throw error;
    }
    const query = new URLSearchParams({ code });
    return `${PLAN}/choose/${priceId}?${query}`;
  });
}
export async function recommend(business: string) {
  return act(business, async (s) => void (await makeCode(s)));
}
export async function claim(business: string, data: FormData) {
  const code = reader(data).text('code');
  const refused = await tried();
  if (refused) return refused;
  return act(business, (s) => claimCode(s, code));
}
export async function buy(business: string, itemId: string) {
  return act(business, async (s) => invoicePage((await buyItem(s, itemId)).id));
}
export async function tryPlan(business: string, planId: string) {
  return act(business, async (s) => void (await startTrial(s, planId)));
}
export async function keep(business: string) {
  return act(business, (s) => keepPlan(s));
}
export async function cancel(business: string, data: FormData) {
  const read = reader(data);
  return act(business, async (s) => {
    await cancelPlan(s, {
      reason: LEAVE_REASONS.find((one) => one === read.text('reason')),
      text: read.text('text'),
    });
    return `${PLAN}?done=cancelled`;
  });
}
export async function pause(business: string, data: FormData) {
  const read = reader(data);
  return act(business, async (s) => {
    await pausePlan(s, Number(read.text('months')));
    return `${PLAN}?done=paused`;
  });
}
export async function moneyBack(business: string, invoiceId: string) {
  return act(business, (s) => refundPlan(s, invoiceId));
}
export async function swap(business: string, data: FormData) {
  const read = reader(data);
  return act(business, async (s) => {
    await swapSeat(s, read.text('out'), read.text('in'));
    return `${PLAN}?done=seat`;
  });
}
export async function transfer(business: string, invoiceId: string, data: FormData) {
  const read = reader(data);
  return act(business, (s) =>
    reportTransfer(s, { invoiceId, code: read.text('code'), note: read.text('note') }),
  );
}
export async function takeBack(business: string, id: string) {
  return act(business, (s) => withdrawTransfer(s, id));
}
export async function object(business: string, creditId: string, data: FormData) {
  const read = reader(data);
  return act(business, (s) => dispute(s, { creditId, reason: read.text('reason') }));
}

/** To the page of the bank. What the bank is asked happens outside of any transaction. */
export async function payOnline(business: string, invoiceId: string): Promise<FormResult> {
  const { run, member, bank } = await runOfMember();
  const t = await getT();
  if (member.businessId !== business) return { message: t('ui.noPermission.title') };
  if (!bank) return { message: t('billing.pay.off') };
  const id = randomUUID();
  let url: string;
  try {
    url = await goToBank(run, bank, { invoiceId, id, title: t('app.name') }, bankPage);
  } catch (error) {
    unstable_rethrow(error);
    const message = problemText(error, t);
    if (!message) throw error;
    return { message };
  }
  redirect(url);
}
export async function askBank(business: string, id: string): Promise<FormResult> {
  const { run, member, bank } = await runOfMember();
  if (member.businessId !== business || !bank) notFound();
  await checkVisit(run, bank, id);
  redirect(visitPage(id));
}
/** The two buttons of the test bank. They exist only where the test bank does. */
export async function pressTest(id: string, answer: 'paid' | 'cancelled') {
  const { run, bank } = await runOfMember();
  if (bank?.name !== OWN_TEST) notFound();
  await run((s) => answerOwnTest(s, id, answer === 'paid' ? 'paid' : 'cancelled'));
  redirect(visitPage(id));
}
