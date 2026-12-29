'use server';

import { requireModule } from '@/lib/business/modules';
import type { FormResult } from '@/components/ui/form';
import { todayOf } from '@/lib/invoices/common';
import {
  answerQuote,
  convertQuote,
  createQuote,
  editQuote,
  quoteById,
  sendQuote,
} from '@/lib/invoices/quotes';
import { moneySetting } from '@/lib/invoices/setting';
import { dropTemplate, saveTemplate } from '@/lib/invoices/templates';
import { costsFrom, dayFrom, linesFrom, partyFrom } from '../invoices/read';
import { FieldProblem, reader, shopWork } from '../products/work';

const page = (id: string, done = 'saved') => `/app/quotes/${id}?done=${done}`;

export async function saveQuote(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await moneySetting(scope);
    const { calendar } = await todayOf(scope);
    if (!read.text('title')) throw new FieldProblem('title', 'validation.required');
    const content = {
      title: read.text('title'),
      buyer: partyFrom(read),
      lines: linesFrom(read, currency),
      ...costsFrom(read, currency),
      validUntil: dayFrom(read, 'validUntil', calendar) ?? undefined,
      note: read.text('note'),
    };
    if (read.text('id')) {
      const revision = read.revision();
      await editQuote(scope, { ...content, ...revision });
      return page(revision.id);
    }
    const { id } = await createQuote(scope, {
      ...content,
      contactId: read.text('contactId'),
      dealId: read.text('dealId') || null,
    });
    return page(id);
  });
}

export async function moveQuote(
  business: string,
  to: 'send' | 'accept' | 'decline' | 'invoice' | 'order',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  const revision = read.revision();
  return shopWork(business, async (scope) => {
    if (to === 'send') await sendQuote(scope, revision);
    else if (to === 'accept' || to === 'decline')
      await answerQuote(scope, {
        ...revision,
        accepted: to === 'accept',
        reason: read.text('reason'),
      });
    else {
      if (to === 'order') await requireModule(scope, 'shop');
      const made = await convertQuote(scope, { ...revision, to });
      return made.to === 'invoice'
        ? `/app/invoices/${made.id}?done=saved`
        : `/app/orders/${made.id}?done=saved`;
    }
    return page(revision.id);
  });
}

/** The goods and the note of a quote, to begin the next one with. */
export async function keepAsTemplate(
  business: string,
  id: string,
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    if (!read.text('name')) throw new FieldProblem('name', 'validation.required');
    const { shown } = await quoteById(scope, id);
    await saveTemplate(scope, {
      kind: 'quote',
      name: read.text('name'),
      note: shown.note,
      lines: shown.lines.map((one) => ({
        title: one.title,
        variantId: one.variantId,
        unit: one.unit ?? '',
        quantity: one.quantity,
        unitPrice: one.unitPrice,
        taxRate: one.taxRate,
        taxIncluded: one.taxIncluded,
      })),
    });
    return page(id, 'template');
  });
}
export async function removeTemplate(
  business: string,
  kind: 'quote' | 'contract',
  id: string,
): Promise<FormResult> {
  return shopWork(business, async (scope) => {
    await dropTemplate(scope, kind, id);
  });
}
