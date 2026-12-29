import { DateField } from '@/components/ui/date/date-field';
import { MoneyField } from '@/components/ui/money-field';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import { money, type CurrencyCode } from '@/lib/money';
import { LEVELS, USUAL_TERMS, type ResellerPage } from '@/lib/platform/resellers';
import { localDigits } from '@/lib/text/digits';
import { addDays, dayIn } from '@/lib/time';
import { ADMIN_ZONE } from '../../businesses/parts/shared';

type Props = { t: Translate; found: ResellerPage; currency: CurrencyCode };
const COUNTS = [
  'percent',
  'lowPercent',
  'maxPercent',
  'minBusinesses',
  'dueDays',
  'blockDays',
  'graceDays',
  'trialDays',
] as const;

/** Starts with the last terms, or with the usual ones of docs/SUPER-ADMIN.md. */
export function TermsFields({ t, found, currency }: Props) {
  const last = found.terms[0];
  const now = last ?? USUAL_TERMS;
  const steps = now.steps as readonly { from: number; percent: number }[];
  const digits = (value: number) => localDigits(value, t.locale);
  const step = (from: number, percent: number) => `${digits(from)} : ${digits(percent)}`;
  const count = (name: (typeof COUNTS)[number]) => (
    <TextField
      key={name}
      name={name}
      kind="number"
      label={t(`platformResellers.terms.${name}`)}
      defaultValue={digits(now[name])}
      autoComplete="off"
      required
    />
  );
  return (
    <>
      <input type="hidden" name="currency" value={currency} />
      <SelectField
        name="level"
        label={t('platformResellers.terms.level')}
        defaultValue={found.reseller.level}
        options={LEVELS.map((value) => ({ value, label: t(`platformResellers.levels.${value}`) }))}
        required
      />
      <div className="grid gap-5 sm:grid-cols-2">{COUNTS.map(count)}</div>
      <TextArea
        name="steps"
        label={t('platformResellers.terms.steps')}
        hint={t('platformResellers.terms.stepsHint', { example: step(10, 33) })}
        defaultValue={steps.map(({ from, percent }) => step(from, percent)).join('\n')}
        rows={3}
        dir="ltr"
      />
      <DateField
        name="minFrom"
        label={t('platformResellers.terms.minFrom')}
        zone={ADMIN_ZONE}
        defaultValue={
          last ? dayIn(last.minFrom, ADMIN_ZONE) : addDays(dayIn(found.now, ADMIN_ZONE), 90)
        }
      />
      <MoneyField
        name="creditLimit"
        label={t('platformResellers.terms.creditLimit')}
        currency={currency}
        defaultValue={last && money(last.creditLimit, currency)}
        required
      />
      <TextArea
        name="note"
        label={t('platformResellers.terms.note')}
        defaultValue={last?.note ?? ''}
        rows={2}
        maxLength={2000}
      />
    </>
  );
}
