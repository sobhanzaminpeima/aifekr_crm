import type { ReactNode } from 'react';
import { InvoiceTexts } from '@/components/shell/invoice-texts';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';

/** The layout of every area with papers. */
export async function PaperTexts({ children }: { children: ReactNode }) {
  const { form, link, subtotal, discount, tax, taxInside, shipping, pay } =
    messagesOf[(await getT()).locale].invoice;
  return (
    <InvoiceTexts texts={{ form, link, subtotal, discount, tax, taxInside, shipping, pay }}>
      {children}
    </InvoiceTexts>
  );
}
