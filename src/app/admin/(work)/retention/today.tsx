import { ActButton } from '@/app/app/account/parts/act-button';
import { Badge } from '@/components/ui/badge';
import { Button, TextLink } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/text-field';
import { MixedText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import { WorkDialog } from '../businesses/parts/work-dialog';
import { approve, put } from './actions';
import { suggestedText, whyText, type Proposal } from './texts';

type TodayProps = {
  rows: readonly Proposal[];
  giftUnits: number;
  canDecide: boolean;
  canOpen: boolean;
  t: Translate;
};

/** Who needs somebody today, why, and what the retention agent proposes. */
export function Today({ rows, giftUnits, canDecide, canOpen, t }: TodayProps) {
  if (rows.length === 0) return <p className="text-secondary">{t('platformCare.todayNone')}</p>;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map((row) => {
        const { id, businessId, name, reseller, health, advice, journey } = row;
        const reasons = health?.reasons ?? [];
        return (
          <li key={id} className="grid gap-3 py-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-md font-medium wrap-anywhere">
                {canOpen ? (
                  <TextLink href={`/admin/businesses/${businessId}`}>{name}</TextLink>
                ) : (
                  name
                )}
              </h3>
              <Badge tone={advice.action === 'call' ? 'warning' : 'info'}>
                {t(`platformCare.advice.${advice.action}`)}
              </Badge>
              {reseller && (
                <span className="text-sm text-secondary">
                  {t('platformCare.of', { name: reseller })}
                </span>
              )}
            </div>
            <div className="grid gap-1 text-sm">
              <p>{whyText(t, row)}</p>
              {reasons.length > 0 && (
                <p className="text-secondary">
                  {new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(
                    reasons.map((reason) => t(`platformOperations.retention.reasons.${reason}`)),
                  )}
                </p>
              )}
              <p className="text-secondary">{t(`platformCare.advice.${advice.why}`)}</p>
            </div>
            <blockquote
              dir={row.region === 'iran' ? 'rtl' : 'ltr'}
              className="max-w-prose rounded-md bg-surface-2 p-3 text-sm wrap-anywhere"
            >
              <MixedText>{suggestedText(row)}</MixedText>
            </blockquote>
            {canDecide && (
              <div className="flex flex-wrap items-start gap-3">
                <WorkDialog
                  trigger={
                    <Button
                      variant={advice.action === 'message' ? 'primary' : undefined}
                      aria-label={t('platformCare.approveOf', { name })}
                    >
                      {t('platformCare.approve')}
                    </Button>
                  }
                  title={t('platformCare.approveOf', { name })}
                  text={t('platformCare.approveText')}
                  submit={t('platformCare.approve')}
                  done={t('platformCare.approved')}
                  action={approve.bind(null, id)}
                >
                  <TextArea
                    name="text"
                    label={t('platformCare.words')}
                    hint={t('platformCare.wordsHint')}
                    placeholder={suggestedText(row)}
                    maxLength={500}
                    rows={4}
                  />
                  {journey === 'bad_experience' && (
                    <TextField
                      name="units"
                      kind="number"
                      label={t('platformCare.gift')}
                      hint={t('platformCare.giftHint', { count: giftUnits })}
                      autoComplete="off"
                    />
                  )}
                </WorkDialog>
                <ActButton
                  variant={advice.action === 'call' ? 'primary' : undefined}
                  action={put.bind(null, id, 'call')}
                  label={t('platformCare.call')}
                  fullLabel={t('platformCare.callOf', { name })}
                />
                <ActButton
                  variant="quiet"
                  action={put.bind(null, id, 'dismiss')}
                  label={t('platformCare.dismiss')}
                  fullLabel={t('platformCare.dismissOf', { name })}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
