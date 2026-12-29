'use server';

import type { FormResult } from '@/components/ui/form';
import { todayOf } from '@/lib/invoices/common';
import { contractById, createContract, editContract, moveContract } from '@/lib/invoices/contracts';
import { saveTemplate } from '@/lib/invoices/templates';
import { dayFrom } from '../invoices/read';
import { FieldProblem, reader, shopWork } from '../products/work';

const page = (id: string, done = 'saved') => `/app/contracts/${id}?done=${done}`;
/** The reader cuts texts at 10,000 signs; a contract may be longer. */
const bodyFrom = (data: FormData) => {
  const body = data.get('body');
  return typeof body === 'string' ? body : '';
};

export async function saveContract(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { calendar } = await todayOf(scope);
    for (const name of ['title', 'body'])
      if (!read.text(name)) throw new FieldProblem(name, 'validation.required');
    const values: Record<string, string> = {};
    for (let index = 0; index < 60 && read.has(`place-${index}`); index += 1)
      if (read.text(`value-${index}`))
        values[read.text(`place-${index}`)] = read.text(`value-${index}`);
    const content = {
      title: read.text('title'),
      body: bodyFrom(data),
      values,
      startsOn: dayFrom(read, 'startsOn', calendar),
      endsOn: dayFrom(read, 'endsOn', calendar),
    };
    if (content.startsOn && content.endsOn && content.endsOn < content.startsOn)
      throw new FieldProblem('endsOn', 'invoice.problems.contract_days');
    if (read.text('id')) {
      const revision = read.revision();
      await editContract(scope, { ...content, ...revision });
      return page(revision.id);
    }
    const { id } = await createContract(scope, {
      ...content,
      contactId: read.text('contactId'),
      quoteId: read.text('quoteId') || null,
    });
    return page(id);
  });
}

export async function changeContract(
  business: string,
  to: 'sent' | 'signed' | 'cancelled',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { calendar } = await todayOf(scope);
    const revision = read.revision();
    await moveContract(scope, {
      ...revision,
      to,
      on: (to === 'signed' && dayFrom(read, 'on', calendar)) || undefined,
      reason: read.text('reason'),
    });
    return page(revision.id);
  });
}

export async function keepText(business: string, id: string, data: FormData): Promise<FormResult> {
  const name = reader(data).text('name');
  return shopWork(business, async (scope) => {
    if (!name) throw new FieldProblem('name', 'validation.required');
    const { shown } = await contractById(scope, id);
    await saveTemplate(scope, { kind: 'contract', name, body: shown.body });
    return page(id, 'template');
  });
}
