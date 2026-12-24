import { ActButton } from '@/app/app/account/parts/act-button';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { zoneOf } from '@/app/app/account/work';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import { DateText, Ltr, MixedText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import { getT } from '@/lib/i18n/server';
import { listApprovals, type ShownApproval } from '@/lib/platform/people/approvals';
import { requirePlatform } from '@/lib/platform/server';
import { answerApproval, takeBackApproval } from './actions';
import { restOf, whatHappens } from './what';

const TONES = {
  waiting: 'neutral',
  approved: 'success',
  refused: 'danger',
  withdrawn: 'neutral',
  used: 'success',
} as const;

/** Exactly what will happen, who asks, why, and until when. */
function Facts({ t, of }: { t: Translate; of: ShownApproval }) {
  const zone = zoneOf(t.locale);
  const rest = restOf(of);
  return (
    <div className="grid gap-1">
      <h3 className="text-md font-medium wrap-anywhere">
        <MixedText>{whatHappens(t, of)}</MixedText>
      </h3>
      {rest.length > 0 && (
        <ul className="text-sm">
          {rest.map(([name, value]) => (
            <li key={name}>
              <Ltr>{`${name}: ${value}`}</Ltr>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm wrap-anywhere">
        {t('platformPeople.approvals.reason')} <bdi>{of.reason}</bdi>
      </p>
      <p className="text-sm text-secondary">
        {t('platformPeople.approvals.by', { person: of.requestedBy.name })}{' '}
        <DateText value={of.createdAt} zone={zone} t={t} withTime />
      </p>
      {(of.status === 'waiting' || of.status === 'approved') && !of.isOver && (
        <p className="text-sm text-secondary">
          {t('platformPeople.approvals.until')}{' '}
          <DateText value={of.expiresAt} zone={zone} t={t} withTime />
        </p>
      )}
      {of.decidedBy && (
        <p className="text-sm text-secondary">
          {t('platformPeople.approvals.decidedBy', { person: of.decidedBy.name })}
        </p>
      )}
    </div>
  );
}

const State = ({ t, of }: { t: Translate; of: ShownApproval }) => (
  <div>
    <Badge tone={of.isOver ? 'neutral' : TONES[of.status]}>
      {t(`platformPeople.approvals.status.${of.isOver ? 'over' : of.status}`)}
    </Badge>
  </div>
);

const list = 'divide-y divide-border border-y border-border';

export default async function ApprovalsPage() {
  const staff = await requirePlatform('approval.view');
  const [t, { found }] = await Promise.all([getT(), read(staff, listApprovals)]);
  if (!found) return <NoPermissionState level={1} t={t} text={t('platform.noAccess')} />;
  const { waiting, mine, past, canDecide } = found;
  return (
    <div className="grid max-w-3xl gap-8">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('platformPeople.approvals.title')}</h1>
        <p className="text-sm text-secondary">{t('platformPeople.approvals.text')}</p>
      </header>
      {waiting.length === 0 ? (
        <EmptyState
          title={t('platformPeople.approvals.noneTitle')}
          text={t('platformPeople.approvals.noneText')}
        />
      ) : (
        <Section
          title={t('platformPeople.approvals.waiting')}
          text={!canDecide && t('platformPeople.approvals.emergency')}
        >
          <ul className={list}>
            {waiting.map((one) => (
              <li key={one.id} className="grid gap-4 border-s-2 border-s-waiting py-4 ps-4">
                <Facts t={t} of={one} />
                {canDecide && (
                  <div className="flex flex-wrap gap-3">
                    <ActButton
                      variant="primary"
                      action={answerApproval.bind(null, one.id, true)}
                      label={t('platformPeople.approvals.approve')}
                      fullLabel={`${t('platformPeople.approvals.approve')}: ${whatHappens(t, one)}`}
                    />
                    <ActButton
                      action={answerApproval.bind(null, one.id, false)}
                      label={t('platformPeople.approvals.refuse')}
                      fullLabel={`${t('platformPeople.approvals.refuse')}: ${whatHappens(t, one)}`}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mine.length > 0 && (
        <Section title={t('platformPeople.approvals.mine')}>
          <ul className={list}>
            {mine.map((one) => (
              <li key={one.id} className="grid gap-3 py-4">
                <State t={t} of={one} />
                <Facts t={t} of={one} />
                <div>
                  <AskFirst
                    label={t('platformPeople.approvals.withdraw')}
                    fullLabel={`${t('platformPeople.approvals.withdraw')}: ${whatHappens(t, one)}`}
                    title={t('platformPeople.approvals.withdrawTitle')}
                    text={t('platformPeople.approvals.withdrawText')}
                    done={t('platformPeople.approvals.withdrawn')}
                    action={takeBackApproval.bind(null, one.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {past.length > 0 && (
        <Section title={t('platformPeople.approvals.past')}>
          <ul className={list}>
            {past.map((one) => (
              <li key={one.id} className="grid gap-3 py-4">
                <State t={t} of={one} />
                <Facts t={t} of={one} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
