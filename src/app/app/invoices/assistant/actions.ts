'use server';

import { newToken } from '@/lib/accounts/token';
import { decide, execute, propose } from '@/lib/agents/actions';
import type { FormResult } from '@/components/ui/form';
import { AppError } from '@/lib/errors';
import { reader, shopWork } from '../../products/work';

const PAGE = '/app/invoices/assistant?done=';

/** Prepares one thing. Nothing happens before the person has said yes to it. */
export async function suggest(
  business: string,
  tool: 'remind' | 'match',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope, t) => {
    const invoiceId = read.text('invoiceId');
    await propose(scope, {
      agent: 'finance',
      eventKey: newToken(),
      source: t('invoice.assistant.title'),
      reason: t(tool === 'remind' ? 'invoice.assistant.remind' : 'invoice.assistant.matches'),
      payload:
        tool === 'remind'
          ? { tool, invoiceId, conversationId: read.text('conversationId') }
          : { tool, invoiceId, depositId: read.text('depositId') },
    });
    return PAGE + 'proposed';
  });
}

export async function answer(
  business: string,
  approve: boolean,
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  const [id, digest] = [read.text('id'), read.text('digest')];
  // In two steps like every assistant: first the yes is written down, then it is done.
  let state = '';
  const refused = await shopWork(business, async (scope) => {
    state = (await decide(scope, id, digest, approve)).state;
    return {};
  });
  if (refused.message) return refused;
  return shopWork(business, async (scope) => {
    if (state === 'approved') state = (await execute(scope, id, digest)).state;
    if (state === 'done') return PAGE + 'done';
    if (state === 'rejected') return PAGE + 'rejected';
    if (['expired', 'superseded'].includes(state)) return PAGE + 'old';
    throw new AppError('crm.conflict');
  });
}
