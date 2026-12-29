'use server';

import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember } from '@/lib/accounts/server';
import { parseEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { paymentAccount, removeAccount, saveAccount } from '@/lib/invoices/account';
import { saveMoneySetting } from '@/lib/invoices/setting';
import { readMerchant, tryMerchant, zarinpalMode } from '@/lib/payment/zarinpal';
import { partyFrom } from '../../invoices/read';
import { FieldProblem, reader, shopWork } from '../../products/work';

const PAGE = '/app/settings/money';

export async function changeMoney(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const days = (name: string, least: number, most: number) => {
      const value = read.count(name);
      if (value < least || value > most) throw new FieldProblem(name, 'invoice.problems.range');
      return value;
    };
    await saveMoneySetting(scope, {
      version: Number(read.text('version')),
      seller: partyFrom(read, true),
      footer: read.text('footer'),
      quoteDays: days('quoteDays', 1, 365),
      dueDays: days('dueDays', 0, 365),
      linkDays: days('linkDays', 1, 30),
      remindDays: days('remindDays', 0, 60),
    });
    return PAGE + '?done=saved';
  });
}

/** Only somebody who has just shown who it is moves the income of a business. */
async function proofNow(): Promise<Proof> {
  const { person } = await requireMember();
  try {
    return requireProof(person);
  } catch (error) {
    if (error instanceof AppError && error.code === 'proof.needed')
      redirect(withNext('/app/account/prove', PAGE));
    throw error;
  }
}

export async function connectAccount(business: string, data: FormData): Promise<FormResult> {
  const proof = await proofNow();
  const merchantId = readMerchant(reader(data).text('merchant'));
  // The right first: nobody else makes this server ask Zarinpal anything.
  const refused = await shopWork(business, async (scope) => {
    if (!merchantId) throw new FieldProblem('merchant', 'invoice.problems.merchant');
    if (!(await paymentAccount(scope)).isPossible) throw new AppError('payment.region');
    return {};
  });
  if (!merchantId || refused.message || refused.errors) return refused;
  const mode = zarinpalMode(process.env);
  const page = new URL(PAGE, parseEnv(process.env).CRM_APP_URL).href;
  const result = mode === 'off' ? 'unknown' : await tryMerchant(mode, merchantId, page);
  return shopWork(business, async (scope) => {
    if (result === 'refused')
      throw new FieldProblem('merchant', 'invoice.problems.payment_account_refused');
    await saveAccount(scope, { merchantId, result }, proof);
    return `${PAGE}?done=${result === 'works' ? 'connected' : 'kept'}`;
  });
}

export async function disconnectAccount(business: string): Promise<FormResult> {
  const proof = await proofNow();
  return shopWork(business, async (scope) => {
    await removeAccount(scope, proof);
    return PAGE + '?done=removed';
  });
}
