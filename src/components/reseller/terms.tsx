import type { ReactNode } from 'react';
import { Facts } from '@/app/admin/(work)/businesses/parts/shared';
import { Sum } from '@/app/app/settings/plan/parts';
import type { Translate } from '@/lib/i18n/translate';
import { localDigits } from '@/lib/text/digits';

export type Terms = {
  percent: number;
  steps: unknown;
  lowPercent: number;
  minBusinesses: number;
  minFrom: Date;
  creditLimit: bigint;
  currency: string;
  dueDays: number;
  blockDays: number;
  graceDays: number;
  trialDays: number;
  note: string | null;
};

/** The numbers of one contract, the same for the reseller and for us. */
export function TermsFacts({
  terms,
  day,
  t,
}: {
  terms: Terms;
  day: (at: Date) => ReactNode;
  t: Translate;
}) {
  const digits = (value: number) => localDigits(value, t.locale);
  const percent = (value: number) => t('partner.terms.percentOf', { percent: digits(value) });
  const days = (count: number) => t('partner.terms.days', { count });
  const steps = terms.steps as { from: number; percent: number }[];
  return (
    <div className="grid max-w-2xl gap-4">
      <Facts
        rows={[
          [t('partner.terms.percent'), percent(terms.percent)],
          ...(steps.length > 0
            ? [
                [
                  t('partner.terms.steps'),
                  <ul key="s">
                    {steps.map((one) => (
                      <li key={one.from}>
                        {t('partner.terms.step', {
                          from: digits(one.from),
                          percent: digits(one.percent),
                        })}
                      </li>
                    ))}
                  </ul>,
                ] as const,
              ]
            : []),
          [t('partner.terms.minimum'), digits(terms.minBusinesses)],
          [t('partner.money.from'), day(terms.minFrom)],
          [t('partner.terms.low'), percent(terms.lowPercent)],
          [
            t('partner.terms.limit'),
            <Sum key="l" amount={terms.creditLimit} currency={terms.currency} t={t} />,
          ],
          [t('partner.terms.due'), days(terms.dueDays)],
          [t('partner.terms.block'), days(terms.blockDays)],
          [t('partner.terms.grace'), days(terms.blockDays + terms.graceDays)],
          [t('partner.terms.trial'), days(terms.trialDays)],
        ]}
      />
      {terms.note && <p className="text-sm wrap-anywhere whitespace-pre-line">{terms.note}</p>}
    </div>
  );
}
