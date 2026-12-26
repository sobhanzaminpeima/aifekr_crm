'use server';

import { notFound, redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { parseEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import type { MessageKey } from '@/lib/i18n/translate';
import { translator } from '@/lib/i18n/translator';
import { onlineProvider } from '@/lib/payment';
import { answerTest, TEST_PROVIDER } from '@/lib/payment/test-provider';
import { mayAsk, readPayment, runFor, type PayAddress } from '@/lib/shop/pay-page';
import { beginPayment } from '@/lib/shop/payments';

const pageOf = ({ businessId, token }: PayAddress) => `/pay/${businessId}/${token}`;

/** What the buyer can do something about, or at least has to know. Nothing about the account. */
const SAID: Record<string, MessageKey> = {
  'payment.no_account': 'invoice.payPage.noAccount',
  'payment.account_refused': 'invoice.payPage.noAccount',
  'payment.unreachable': 'invoice.payPage.unreachable',
  'payment.amount': 'invoice.payPage.noAccount',
  'shop.payment_pending': 'shop.pay.pendingText',
  'payment.too_large': 'invoice.payPage.tooLarge',
};

/** Leads the buyer to the bank. */
export async function pay(address: PayAddress): Promise<FormResult> {
  const payment = await readPayment(address);
  if (!payment) notFound();
  const t = translator(payment.locale);
  const run = runFor(address.businessId);
  const provider = onlineProvider(run);
  if (!provider) return { message: t('shop.pay.off') };
  if (!(await mayAsk())) return { message: t('ui.form.failed') };
  let url: string;
  try {
    const page = new URL(pageOf(address), parseEnv(process.env).CRM_APP_URL).href;
    url = await beginPayment(run, provider, address.token, page);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const said = SAID[error.code];
    if (said) return { message: t(said) };
    // Too late, paid already, or the shop is closed. The page itself says which.
    redirect(pageOf(address));
  }
  redirect(url);
}

/** The two buttons of the test bank. They exist only where the test provider does. */
export async function answerBank(address: PayAddress, answer: 'paid' | 'cancelled') {
  const payment = await readPayment(address);
  const run = runFor(address.businessId);
  if (!payment || onlineProvider(run)?.name !== TEST_PROVIDER) notFound();
  await answerTest(run, payment.id, answer === 'paid' ? 'paid' : 'cancelled');
  redirect(pageOf(address));
}
