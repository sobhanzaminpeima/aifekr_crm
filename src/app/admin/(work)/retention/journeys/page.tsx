import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/choice';
import { TextArea, TextField } from '@/components/ui/text-field';
import { NumberText } from '@/components/ui/values';
import { TEXT_NUMBERS } from '@/lib/care/journeys';
import { getT } from '@/lib/i18n/server';
import { readJourneys } from '@/lib/platform/care';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { Facts, PageHead, ProvedDialog } from '../../businesses/parts/shared';
import { edit, editRules } from '../actions';

const HERE = '/admin/retention/journeys';
const RULES = ['referralUnits', 'referralMonth', 'giftUnits', 'bigFrom'] as const;

/** Every journey with its switch, its text, its comparison group and what came of it. */
export default async function JourneysPage() {
  const staff = await requirePlatform('retention.view');
  const { found } = await read(staff, readJourneys);
  if (!found) return null;
  const t = await getT();
  const { journeys, rules, canEdit } = found;
  const sizes = { ...rules, bigFrom: rules.bigFrom / 10n };
  const number = (value: number) => localDigits(value, t.locale);
  return (
    <div className="grid max-w-3xl gap-10">
      <BackLink href="/admin/retention">{t('platformOperations.retention.title')}</BackLink>
      <PageHead title={t('platformCare.journeys.title')} text={t('platformCare.journeys.text')} />
      <ul className="divide-y divide-border border-y border-border">
        {journeys.map(({ code, isOn, needsYes, holdout, textFa, textEn, result, info }) => {
          const name = t(`care.journeys.${code}`);
          const names = TEXT_NUMBERS[code];
          const hint = names
            ? t('platformCare.journeys.numbersHint', {
                names: names.map((one) => `{${one}}`).join(' '),
              })
            : t('platformCare.journeys.textHint');
          return (
            <li key={code} className="flex flex-wrap items-start justify-between gap-3 py-4">
              <div className="grid min-w-0 gap-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-md font-medium">{name}</h2>
                  <Badge tone={isOn ? 'success' : 'neutral'}>
                    {t(`platformCare.journeys.${isOn ? 'on' : 'off'}`)}
                  </Badge>
                  {needsYes && <Badge tone="info">{t('platformCare.journeys.needsYes')}</Badge>}
                </div>
                <p>
                  {t('platformCare.journeys.result', {
                    sent: number(result.sent),
                    reached: info.goal ? number(result.reached) : '—',
                  })}
                </p>
                {(holdout > 0 || result.held > 0) && (
                  <p>
                    {t('platformCare.journeys.compare', {
                      held: number(result.held),
                      reached: number(result.heldReached),
                    })}
                  </p>
                )}
                {result.off > 0 && (
                  <p>{t('platformCare.journeys.offCount', { count: number(result.off) })}</p>
                )}
                {info.essential && (
                  <p className="text-secondary">{t('platformCare.journeys.essential')}</p>
                )}
                {info.marketing && (
                  <p className="text-secondary">{t('platformCare.journeys.marketing')}</p>
                )}
                {(textFa || textEn) && (
                  <p className="text-secondary">{t('platformCare.journeys.own')}</p>
                )}
              </div>
              {canEdit && (
                <ProvedDialog
                  staff={staff}
                  here={HERE}
                  label={t('platformCare.journeys.edit')}
                  fullLabel={t('platformCare.journeys.editOf', { name })}
                  title={t('platformCare.journeys.editOf', { name })}
                  text={t('platformCare.journeys.editText')}
                  submit={t('platformCare.journeys.submit')}
                  done={t('platformCare.journeys.done')}
                  action={edit.bind(null, code)}
                >
                  <Checkbox
                    name="isOn"
                    label={t('platformCare.journeys.isOn')}
                    defaultChecked={isOn}
                  />
                  <Checkbox
                    name="needsYes"
                    label={t('platformCare.journeys.askYes')}
                    defaultChecked={needsYes}
                  />
                  <TextField
                    name="holdout"
                    kind="number"
                    label={t('platformCare.journeys.holdout')}
                    hint={t('platformCare.journeys.holdoutHint')}
                    defaultValue={number(holdout)}
                    autoComplete="off"
                    required
                  />
                  <TextArea
                    name="textFa"
                    label={t('platformCare.journeys.textFa')}
                    hint={hint}
                    defaultValue={textFa ?? ''}
                    maxLength={500}
                    dir="rtl"
                    rows={3}
                  />
                  <TextArea
                    name="textEn"
                    label={t('platformCare.journeys.textEn')}
                    hint={hint}
                    defaultValue={textEn ?? ''}
                    maxLength={500}
                    dir="ltr"
                    rows={3}
                  />
                </ProvedDialog>
              )}
            </li>
          );
        })}
      </ul>
      <section className="grid justify-items-start gap-4">
        <h2 className="text-lg">{t('platformCare.rules.title')}</h2>
        <Facts
          rows={RULES.map((name) => [
            t(`platformCare.rules.${name}`),
            <NumberText key={name} value={sizes[name]} t={t} />,
          ])}
        />
        {canEdit && (
          <ProvedDialog
            staff={staff}
            here={HERE}
            label={t('platformCare.rules.edit')}
            title={t('platformCare.rules.edit')}
            text={t('platformCare.rules.text')}
            submit={t('platformCare.journeys.submit')}
            done={t('platformCare.rules.done')}
            action={editRules}
          >
            {RULES.map((name) => (
              <TextField
                key={name}
                name={name}
                kind="number"
                label={t(`platformCare.rules.${name}`)}
                defaultValue={formatNumber(sizes[name], t.locale)}
                autoComplete="off"
                required
              />
            ))}
          </ProvedDialog>
        )}
      </section>
    </div>
  );
}
