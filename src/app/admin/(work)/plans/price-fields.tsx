'use client';

import { useState } from 'react';
import { MoneyField } from '@/components/ui/money-field';
import { SelectField } from '@/components/ui/text-field';
import { CURRENCIES, isCurrency, type CurrencyCode } from '@/lib/money/currency';

type PriceFieldsProps = {
  texts: { currency: string; amount: string; amountHint: string };
  labels: Record<CurrencyCode, string>;
};

/** The currency says for whom the price is: the rial for Iran, the others for everybody else. */
export function PriceFields({ texts, labels }: PriceFieldsProps) {
  const [currency, setCurrency] = useState<CurrencyCode>('IRR');
  return (
    <>
      <SelectField
        name="currency"
        label={texts.currency}
        value={currency}
        onChange={({ target }) => isCurrency(target.value) && setCurrency(target.value)}
        options={(Object.keys(CURRENCIES) as CurrencyCode[]).map((value) => ({
          value,
          label: labels[value],
        }))}
        required
      />
      <MoneyField
        // An amount in toman is not the same amount in dollars.
        key={currency}
        name="amount"
        currency={currency}
        label={texts.amount}
        hint={texts.amountHint}
        required
      />
    </>
  );
}
