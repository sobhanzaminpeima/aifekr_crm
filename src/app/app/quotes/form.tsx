import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea, TextField } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import type { Party } from '@/lib/invoices/common';
import type { CurrencyCode } from '@/lib/money';
import type { Calendar, Day } from '@/lib/time';
import { findBillGoods } from '../invoices/actions';
import { formOf, type Line } from '../invoices/form';
import { LinesField } from '../invoices/lines-field';
import { PartyFields, Revision } from '../invoices/parts';
import { saveQuote } from './actions';

type Props = {
  business: string;
  currency: CurrencyCode;
  place: { zone: string; calendar: Calendar; today: Day };
  goods: boolean;
  t: Translate;
  contactId?: string;
  dealId?: string;
  paper: {
    id?: string;
    version?: number;
    title: string;
    buyer: Party;
    validUntil: Day | null;
    note: string;
    lines: readonly Line[];
    hand: { kind: 'percent' | 'amount'; value: bigint } | null;
    shipping: bigint;
  };
};
export function QuoteForm(props: Props) {
  const { business, currency, place, goods, t, contactId, dealId, paper } = props;
  return (
    <Form action={saveQuote.bind(null, business)} className="gap-10">
      {paper.id && paper.version && <Revision of={{ id: paper.id, version: paper.version }} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      {dealId && <input type="hidden" name="dealId" value={dealId} />}
      <div className="max-w-xl">
        <TextField
          name="title"
          label={t('invoice.quote.subject')}
          hint={t('invoice.quote.subjectHint')}
          defaultValue={paper.title}
          required
          maxLength={200}
          autoComplete="off"
        />
      </div>
      <Section title={t('invoice.form.lines')}>
        <LinesField
          currency={currency}
          initial={formOf(paper, currency, t)}
          find={goods ? findBillGoods.bind(null, business) : undefined}
        />
      </Section>
      <Section title={t('invoice.form.buyer')}>
        <PartyFields party={paper.buyer} t={t} nameLabel={t('invoice.form.buyerName')} />
      </Section>
      <div className="grid max-w-xl gap-5">
        <DateField
          name="validUntil"
          label={t('invoice.quote.validUntil')}
          hint={t('invoice.quote.validHint')}
          zone={place.zone}
          calendar={place.calendar}
          min={place.today}
          defaultValue={paper.validUntil ?? undefined}
        />
        <TextArea
          name="note"
          label={t('invoice.form.note')}
          defaultValue={paper.note}
          rows={3}
          maxLength={2000}
        />
        <div>
          <SubmitButton>{t('invoice.form.save')}</SubmitButton>
        </div>
      </div>
    </Form>
  );
}
