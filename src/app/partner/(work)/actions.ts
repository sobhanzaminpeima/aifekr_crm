'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { noPartnerCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { parseMoney } from '@/lib/money';
import { privateStore } from '@/lib/files/storage';
import { AppError } from '@/lib/errors';
import { reportPayment } from '@/lib/resellers/account';
import {
  BRAND_JOURNEYS,
  lookUpTxt,
  proveDomain,
  readBrand,
  saveBrand,
  seesLine,
  setDomain,
} from '@/lib/resellers/brand';
import {
  answerTalk,
  closeTalk,
  planMailing,
  sendBatch,
  startTalk,
  stopMailing,
} from '@/lib/resellers/messages';
import {
  agreeTerms,
  createClient,
  refundClient,
  saveStaff,
  sellCredits,
  sellPlan,
  setRenewal,
  startClientTrial,
} from '@/lib/resellers/sales';
import { asPartner, closePartner } from '@/lib/resellers/server';
import { messageOf } from '@/lib/talk';
import { change, refused } from '../run';

const text = z.string().max(5000);
const id = z.uuid();
const pageOf = (business: string) => `/partner/businesses/${id.parse(business)}` as const;
const isGood = (answer: FormResult) => !answer.errors && !answer.message;

export async function leavePanel(): Promise<void> {
  await closePartner();
  (await cookies()).set(noPartnerCookie());
  redirect('/app');
}

const newForm = z.strictObject({
  id,
  phone: text,
  owner: text,
  name: text,
  industry: text,
  branch: text,
});
export async function create(data: FormData): Promise<FormResult> {
  const input = readForm(newForm, data);
  const answer = await change('/partner/businesses/new', (s) => createClient(s, input));
  if (isGood(answer)) redirect(pageOf(input.id));
  return answer;
}

/** `key` was made with the page, so that the same button sells once. */
export async function sell(business: string, priceId: string, key: string): Promise<FormResult> {
  return change(pageOf(business), (s) => sellPlan(s, { businessId: business, priceId, key }));
}
export async function buy(business: string, itemId: string, key: string): Promise<FormResult> {
  return change(pageOf(business), (s) => sellCredits(s, { businessId: business, itemId, key }));
}
export async function trial(business: string, planId: string): Promise<FormResult> {
  return change(pageOf(business), (s) => startClientTrial(s, business, planId));
}
export async function renewal(business: string, stop: boolean): Promise<FormResult> {
  return change(pageOf(business), (s) => setRenewal(s, business, stop === true));
}
export async function refund(business: string): Promise<FormResult> {
  return change(pageOf(business), (s, proof) => refundClient(s, business, proof));
}

export async function pay(data: FormData): Promise<FormResult> {
  const { amount, reference, currency } = readForm(
    z.strictObject({ amount: text, reference: text, currency: z.enum(['IRR', 'USD']) }),
    data,
  );
  const read = parseMoney(amount, currency);
  return change('/partner/money', (s) =>
    reportPayment(s, { amount: read.ok ? read.money.amount : 0n, reference }),
  );
}

const TALK = '/partner/messages';
export async function start(data: FormData): Promise<FormResult> {
  const field = (name: string) => {
    const value = data.get(name);
    return typeof value === 'string' ? value : '';
  };
  const threadId = field('id');
  try {
    // Who may not write leaves no file behind.
    await asPartner(async ({ me }) => {
      if (me.role === 'finance') throw new AppError('access.denied');
    });
    const message = await messageOf(data, privateStore);
    await asPartner((s) =>
      startTalk(s, {
        id: threadId,
        businessId: field('to') || null,
        subject: field('subject'),
        ...message,
      }),
    );
  } catch (error) {
    return refused(error, `${TALK}/new`);
  }
  redirect(`${TALK}/${id.parse(threadId)}`);
}
export async function answer(thread: string, data: FormData): Promise<FormResult> {
  const here = `${TALK}/${id.parse(thread)}` as const;
  try {
    await asPartner(async ({ me, tx }) => {
      if (me.role === 'finance') throw new AppError('access.denied');
      if (!(await tx.partnerThread.count({ where: { id: thread } })))
        throw new AppError('not_found');
    });
    const message = await messageOf(data, privateStore);
    return await change(here, (s) => answerTalk(s, thread, message));
  } catch (error) {
    return refused(error, here);
  }
}
export async function close(thread: string): Promise<FormResult> {
  return change(TALK, (s) => closeTalk(s, thread));
}

const mailForm = z.strictObject({
  id,
  title: text,
  text,
  subscription: z.enum(['', 'trial', 'active', 'past_due', 'ended']),
  typed: text,
});
/** Each batch is a transaction of its own, so that somebody can stop the rest in between. */
async function sendAll(mailing: string): Promise<void> {
  const until = Date.now() + 8000;
  while ((await asPartner((s) => sendBatch(s, mailing))) && Date.now() < until);
}
export async function sendMany(data: FormData): Promise<FormResult> {
  const input = readForm(mailForm, data);
  const planned = await change(`${TALK}/many`, (s, proof) => planMailing(s, input, proof));
  if (!isGood(planned)) return planned;
  await sendAll(input.id);
  redirect(TALK);
}
export async function goOn(mailing: string): Promise<FormResult> {
  await sendAll(id.parse(mailing));
  return change(TALK, async () => undefined);
}
export async function stopMany(mailing: string): Promise<FormResult> {
  return change(TALK, (s) => stopMailing(s, mailing));
}

const brandForm = z.strictObject({
  name: text,
  colour: text,
  senderLine: text,
  supportPhone: text,
  supportEmail: text,
  chatLine: text,
  careOn: text,
});
const BRAND = '/partner/brand';
export async function brand(data: FormData): Promise<FormResult> {
  const { careOn, ...input } = readForm(brandForm, data);
  const on = careOn.split(',');
  return change(BRAND, (s) =>
    saveBrand(s, { ...input, careOff: BRAND_JOURNEYS.filter((name) => !on.includes(name)) }),
  );
}
export async function domain(data: FormData): Promise<FormResult> {
  const typed = readForm(z.strictObject({ domain: text }), data).domain;
  return change(BRAND, (s, proof) => setDomain(s, typed, proof));
}
export async function removeDomain(): Promise<FormResult> {
  return change(BRAND, (s, proof) => setDomain(s, '', proof));
}
export async function checkDomain(): Promise<FormResult> {
  const saved = await asPartner(readBrand);
  if (!saved?.domain || !saved.domainToken) return refused(new AppError('brand.first'), BRAND);
  const now = { domain: saved.domain, token: saved.domainToken };
  // The question to the DNS stays outside of the transaction.
  if (!(await seesLine(now.domain, now.token, lookUpTxt)))
    return refused(new AppError('brand.line'), BRAND);
  return change(BRAND, (s, proof) => proveDomain(s, now, proof));
}

const role = z.enum(['owner', 'sales', 'finance', 'support']);
const PEOPLE = '/partner/people';
export async function addPerson(data: FormData): Promise<FormResult> {
  const input = readForm(z.strictObject({ phone: text, name: text, role }), data);
  return change(PEOPLE, (s, proof) =>
    saveStaff(s, { ...input, memberId: null, active: true }, proof),
  );
}
export async function editPerson(member: string, data: FormData): Promise<FormResult> {
  const input = readForm(z.strictObject({ name: text, role }), data);
  return change(PEOPLE, (s, proof) =>
    saveStaff(s, { ...input, memberId: id.parse(member), phone: null, active: true }, proof),
  );
}
export async function switchPerson(member: string, active: boolean): Promise<FormResult> {
  return change(PEOPLE, async (s, proof) => {
    const now = await s.tx.resellerMember.findUnique({ where: { id: id.parse(member) } });
    if (!now) throw new AppError('not_found');
    await saveStaff(
      s,
      {
        memberId: now.id,
        phone: null,
        name: now.name,
        role: role.parse(now.role),
        active: active === true,
      },
      proof,
    );
  });
}

export async function agree(terms: string): Promise<FormResult> {
  return change('/partner/terms', (s, proof) => agreeTerms(s, terms, proof));
}
