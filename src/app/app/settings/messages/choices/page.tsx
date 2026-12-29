import { z } from 'zod';
import { ActButton } from '@/app/app/account/parts/act-button';
import { alertText } from '@/app/app/account/alerts/text';
import { BackLink } from '@/components/ui/back-link';
import { Checkbox } from '@/components/ui/choice';
import { SelectField } from '@/components/ui/text-field';
import { DateText, MixedText } from '@/components/ui/values';
import { placeOfBusiness } from '@/lib/billing/rules';
import { readChoices } from '@/lib/care/choices';
import { isJourney, OPTIONAL } from '@/lib/care/journeys';
import { getT } from '@/lib/i18n/server';
import { localDigits } from '@/lib/text/digits';
import { Blocked } from '../../blocked';
import { MESSAGES } from '../../provider/work';
import { look } from '../../work';
import { dismiss, save } from './actions';
import { ChoicesForm } from './form';

const kept = z.record(z.string(), z.string()).catch({});
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour));

/** What this person wants to hear from us or from the reseller, and what came lately. */
export default async function ChoicesPage() {
  const { why, found } = await look(async (s) => ({
    ...(await readChoices(s)),
    place: await placeOfBusiness(s),
    business: s.businessId,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { choice, sent, place, business } = found;
  const hours = HOURS.map((value) => ({
    value,
    label: localDigits(`${value.padStart(2, '0')}:00`, t.locale),
  }));
  return (
    <div className="grid max-w-2xl gap-8">
      <header className="grid gap-1">
        <BackLink href={MESSAGES}>{t('provider.messages.title')}</BackLink>
        <h1 className="text-xl">{t('care.choices.title')}</h1>
        <p className="text-secondary">{t('care.choices.text')}</p>
      </header>
      <ChoicesForm
        action={save.bind(null, business)}
        submit={t('care.choices.submit')}
        done={t('care.choices.done')}
      >
        <fieldset className="grid">
          <legend className="font-medium">{t('care.choices.which')}</legend>
          {OPTIONAL.filter((name) => name !== 'reason_fixed').map((name) => (
            <div key={name}>
              <input type="hidden" name="known" value={name} />
              <Checkbox
                name="want"
                value={name}
                label={t(`care.journeys.${name}`)}
                defaultChecked={!choice.off.includes(name)}
              />
            </div>
          ))}
        </fieldset>
        <Checkbox
          name="marketing"
          label={t('care.choices.marketing')}
          hint={t('care.choices.marketingHint')}
          defaultChecked={choice.marketing}
        />
        <fieldset className="grid gap-3">
          <legend className="font-medium">{t('care.choices.quiet')}</legend>
          <p className="text-sm text-secondary">{t('care.choices.quietText')}</p>
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              name="quietFrom"
              label={t('care.choices.from')}
              options={hours}
              defaultValue={String(choice.quietFrom)}
              required
            />
            <SelectField
              name="quietTo"
              label={t('care.choices.until')}
              options={hours}
              defaultValue={String(choice.quietTo)}
              required
            />
          </div>
        </fieldset>
      </ChoicesForm>
      <section className="grid gap-3">
        <h2 className="text-lg">{t('care.choices.sent')}</h2>
        {sent.length === 0 ? (
          <p className="text-secondary">{t('care.choices.sentNone')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {sent.map((row) => {
              const { kind = '', ...numbers } = kept.parse(row.data);
              const text = row.text ?? alertText(t, kind, numbers);
              return (
                <li key={row.id} className="grid gap-1 py-4">
                  {isJourney(row.journey) && (
                    <h3 className="font-medium">{t(`care.journeys.${row.journey}`)}</h3>
                  )}
                  <p className="wrap-anywhere">
                    <MixedText>{text}</MixedText>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 text-sm text-secondary">
                    {row.sentAt && <DateText value={row.sentAt} zone={place.zone} t={t} withTime />}
                    {row.journey === 'unused_feature' &&
                      (row.reason === 'dismissed' ? (
                        <span>{t('care.choices.dismissed')}</span>
                      ) : (
                        <ActButton
                          variant="quiet"
                          action={dismiss.bind(null, business, row.id)}
                          label={t('care.choices.useless')}
                          fullLabel={t('care.choices.uselessOf', { text })}
                        />
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
