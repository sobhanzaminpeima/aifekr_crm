import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import type { Party } from '@/lib/invoices/common';
import { formatAmount, type CurrencyCode } from '@/lib/money';
import type { Calendar, Day } from '@/lib/time';
import { findBillGoods, saveInvoice } from './actions';
import { LinesField } from './lines-field';
import { PartyFields, Revision } from './parts';
import { percentIn, textsOf } from './sum';

type Hand = { kind: 'percent' | 'amount'; value: bigint } | null;
export type Line = Parameters<typeof textsOf>[0][number];
/** The lines of a saved paper or a template, as the form shows them. */
export const formOf = (
  { lines, hand, shipping }: { lines: readonly Line[]; hand: Hand; shipping: bigint },
  currency: CurrencyCode,
  t: Translate,
) => ({
  lines: textsOf(lines, currency, t.locale),
  kind: hand?.kind ?? ('' as const),
  value: !hand
    ? ''
    : hand.kind === 'percent'
      ? percentIn(Number(hand.value), t.locale)
      : formatAmount({ amount: hand.value, currency }, t.locale),
  shipping: shipping === 0n ? '' : formatAmount({ amount: shipping, currency }, t.locale),
});

type Props = {
  business: string;
  currency: CurrencyCode;
  place: { zone: string; calendar: Calendar; today: Day };
  goods: boolean;
  t: Translate;
  contactId?: string;
  paper: {
    id?: string;
    version?: number;
    /** Its goods and prices came with the order and stay. */
    isOfOrder?: boolean;
    buyer: Party;
    dueOn: Day | null;
    note: string;
    lines: readonly Line[];
    hand: Hand;
    shipping: bigint;
  };
};
/** A draft of an invoice, new or old. */
export function InvoiceForm({ business, currency, place, goods, t, contactId, paper }: Props) {
  return (
    <Form action={saveInvoice.bind(null, business)} className="gap-10">
      {paper.id && paper.version && <Revision of={{ id: paper.id, version: paper.version }} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      <Section title={t('invoice.form.lines')}>
        {paper.isOfOrder ? (
          <>
            <input type="hidden" name="fromOrder" value="yes" />
            <p className="text-secondary">{t('invoice.form.fromOrder')}</p>
          </>
        ) : (
          <LinesField
            currency={currency}
            initial={formOf(paper, currency, t)}
            find={goods ? findBillGoods.bind(null, business) : undefined}
          />
        )}
      </Section>
      <Section title={t('invoice.form.buyer')}>
        <PartyFields party={paper.buyer} t={t} nameLabel={t('invoice.form.buyerName')} />
      </Section>
      <div className="grid max-w-xl gap-5">
        <DateField
          name="dueOn"
          label={t('invoice.form.dueOn')}
          hint={t('invoice.form.dueHint')}
          zone={place.zone}
          calendar={place.calendar}
          min={place.today}
          defaultValue={paper.dueOn ?? undefined}
        />
        <TextArea
          name="note"
          label={t('invoice.form.note')}
          defaultValue={paper.note}
          rows={3}
          maxLength={1000}
        />
        <div>
          <SubmitButton>{t('invoice.form.save')}</SubmitButton>
        </div>
      </div>
    </Form>
  );
}
