import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea, TextField } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import { KNOWN, placesOf } from '@/lib/invoices/contract-text';
import type { Calendar, Day } from '@/lib/time';
import { Revision } from '../invoices/parts';
import { saveContract } from './actions';

type Props = {
  business: string;
  place: { zone: string; calendar: Calendar };
  t: Translate;
  contactId?: string;
  quoteId?: string;
  paper: {
    id?: string;
    version?: number;
    title: string;
    body: string;
    values: Readonly<Record<string, string>>;
    /** Also what the program could not fill in itself. */
    missing: readonly string[];
    startsOn: Day | null;
    endsOn: Day | null;
  };
};
export function ContractForm({ business, place, t, contactId, quoteId, paper }: Props) {
  const own = placesOf(paper.body).filter(
    (name) => !(KNOWN as readonly string[]).includes(name) || paper.missing.includes(name),
  );
  const days = [
    ['startsOn', paper.startsOn],
    ['endsOn', paper.endsOn],
  ] as const;
  return (
    <Form action={saveContract.bind(null, business)} className="gap-8">
      {paper.id && paper.version && <Revision of={{ id: paper.id, version: paper.version }} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      {quoteId && <input type="hidden" name="quoteId" value={quoteId} />}
      <p className="rounded-md bg-warning-soft px-4 py-3 text-sm">{t('invoice.contract.legal')}</p>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField
            name="title"
            label={t('invoice.contract.subject')}
            defaultValue={paper.title}
            required
            maxLength={200}
            autoComplete="off"
          />
        </div>
        {days.map(([name, value]) => (
          <DateField
            key={name}
            name={name}
            label={t(`invoice.contract.${name}`)}
            zone={place.zone}
            calendar={place.calendar}
            defaultValue={value ?? undefined}
          />
        ))}
      </div>
      {own.length > 0 && (
        <Section title={t('invoice.contract.values')} text={t('invoice.contract.valuesText')}>
          <div className="grid items-start gap-5 sm:grid-cols-2">
            {own.map((name, index) => (
              <div key={name}>
                <input type="hidden" name={`place-${index}`} value={name} />
                <TextField
                  name={`value-${index}`}
                  label={labelOf(name, t)}
                  defaultValue={paper.values[name]}
                  maxLength={2000}
                  autoComplete="off"
                />
              </div>
            ))}
          </div>
        </Section>
      )}
      <TextArea
        name="body"
        label={t('invoice.contract.body')}
        hint={t('invoice.contract.bodyHint', {
          example: '{{payment}}',
          names: KNOWN.map((name) => `{{${name}}}`).join(' '),
        })}
        defaultValue={paper.body}
        required
        rows={18}
        maxLength={60_000}
      />
      <div>
        <SubmitButton>{t('invoice.form.save')}</SubmitButton>
      </div>
    </Form>
  );
}
/** What the program knows by itself has a name for people too. */
export const labelOf = (name: string, t: Translate): string => {
  const known = KNOWN.find((one) => one === name);
  return known ? t(`invoice.contract.places.${known}`) : name;
};
