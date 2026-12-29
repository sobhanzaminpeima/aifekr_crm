'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { createTranslate, type MessageKey, type Translate } from '@/lib/i18n/translate';

/** Only what the forms in the browser say. The pages themselves are made on the server. */
type Part = 'form' | 'link' | 'subtotal' | 'discount' | 'tax' | 'taxInside' | 'shipping' | 'pay';
export type InvoiceKey = Extract<MessageKey, `invoice.${Part}` | `invoice.${Part}.${string}`>;
const Context = createContext<Translate<InvoiceKey> | null>(null);

export function InvoiceTexts({ texts, children }: { texts: object; children: ReactNode }) {
  const { locale } = useT();
  const t = useMemo(() => createTranslate<InvoiceKey>(locale, { invoice: texts }), [locale, texts]);
  return <Context value={t}>{children}</Context>;
}

export function useInvoiceT(): Translate<InvoiceKey> {
  const t = useContext(Context);
  if (!t) throw new Error('useInvoiceT() needs InvoiceTexts');
  return t;
}
