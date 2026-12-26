'use server';

import { dropReport, readQuestion, saveReport } from '@/lib/reports';
import { removeTarget, setTarget } from '@/lib/reports/targets';
import { placeOfBusiness } from '@/lib/billing/rules';
import { AppError } from '@/lib/errors';
import { reader, shopWork } from '../products/work';
import { REPORTS, specOf, viewOf } from './work';

/** The question does not come into the address: it may hold a name. */
export async function ask(business: string, data: FormData) {
  const { text } = reader(data);
  return shopWork(business, async (_, t) => {
    const spec = readQuestion(text('question'));
    return spec ? viewOf(spec) : { errors: { question: t('reports.notUnderstood') } };
  });
}
export async function save(business: string, address: string, data: FormData) {
  const { text, has } = reader(data);
  return shopWork(business, async (s) => {
    const { calendar } = await placeOfBusiness(s);
    const read = specOf(Object.fromEntries(new URLSearchParams(address)), calendar);
    if (!read) throw new AppError('report.spec');
    await saveReport(s, { name: text('name'), spec: read.spec, shared: has('shared') });
    return `${REPORTS}?done=saved`;
  });
}
export async function drop(business: string, id: string) {
  return shopWork(business, (s) => dropReport(s, id));
}
export async function target(business: string, month: string, data: FormData) {
  const read = reader(data);
  return shopWork(business, async (s) => {
    const { region } = await placeOfBusiness(s);
    const [kind, id] = read.text('whose').split(':');
    await setTarget(s, {
      month,
      branchId: kind === 'branch' ? (id ?? '') : null,
      memberId: kind === 'member' ? (id ?? '') : null,
      amount: read.money('amount', region === 'iran' ? 'IRR' : 'USD'),
    });
  });
}
export async function dropTarget(business: string, id: string) {
  return shopWork(business, (s) => removeTarget(s, id));
}
