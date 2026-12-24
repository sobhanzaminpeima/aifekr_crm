'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import {
  amountInWords,
  formatAmount,
  parseMoney,
  type CurrencyCode,
  type Money,
  type MoneyResult,
} from '@/lib/money';
import type { FieldInfo } from './field';
import { TextField } from './text-field';

type MoneyFieldProps = FieldInfo & {
  currency?: CurrencyCode;
  defaultValue?: Money;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Gets null while the field is empty or wrong. */
  onChange?: (value: Money | null) => void;
};

/**
 * An amount in the unit people know: toman for the rial. The value stays a whole number of the
 * smallest unit. Digits may be Persian, Arabic or Latin. The line below says a large amount in words,
 * so that one zero too many is seen. The form sends the text of the field; the server reads it again
 * with parseMoney().
 */
export function MoneyField(props: MoneyFieldProps) {
  const { defaultValue, onChange, hint, error, currency = 'IRR', ...rest } = props;
  const t = useT();
  const [text, setText] = useState(defaultValue ? formatAmount(defaultValue, t.locale) : '');
  const [problem, setProblem] = useState<string>();
  const result = parseMoney(text, currency);
  const words = result.ok && amountInWords(result.money, t);

  const problemOf = (now: MoneyResult) =>
    now.ok || now.reason === 'empty' ? undefined : t(`ui.amount.problems.${now.reason}`);
  return (
    <TextField
      {...rest}
      kind="amount"
      autoComplete="off"
      unit={currency === 'IRR' ? t('ui.amount.unit') : currency}
      value={text}
      error={problem ?? error}
      hint={
        <>
          {hint}
          {/* It always has its place, so nothing moves while typing. */}
          <span className="block min-h-6">{words}</span>
        </>
      }
      onChange={({ target }) => {
        setText(target.value);
        const now = parseMoney(target.value, currency);
        // A problem goes away as soon as it is solved, and comes only after typing.
        if (problem) setProblem(problemOf(now));
        onChange?.(now.ok ? now.money : null);
      }}
      onBlur={() => {
        setProblem(problemOf(result));
        if (result.ok) setText(formatAmount(result.money, t.locale));
      }}
    />
  );
}
