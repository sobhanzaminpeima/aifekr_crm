import { WorkDialog, type WorkDialogProps } from '@/app/admin/(work)/businesses/parts/work-dialog';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, type ButtonVariant } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText } from '@/components/ui/values';
import { placeOf } from '@/lib/billing/rules';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import type { Region } from '@/lib/db';
import { provePage } from '../run';

/** Dates of the panel, in the calendar and the zone of the region of the reseller. */
export const whenOf = (region: Region, t: Translate) => {
  const { zone, calendar } = placeOf(region);
  const when = (at: Date, time = false) => (
    <DateText value={at} zone={zone} calendar={calendar} t={t} withTime={time} />
  );
  return when;
};

const TONES: Record<string, BadgeTone> = {
  trial: 'info',
  active: 'success',
  past_due: 'warning',
};
const STATES = ['trial', 'active', 'past_due', 'cancelled', 'ended'] as const;
export function PlanState({
  row,
  t,
}: {
  row: { status: string; subscription: string | null };
  t: Translate;
}) {
  if (row.status === 'closed') return <Badge>{t('partner.home.closed')}</Badge>;
  if (row.status === 'suspended')
    return <Badge tone="warning">{t('partner.home.suspended')}</Badge>;
  const state = STATES.find((one) => one === row.subscription) ?? 'none';
  return <Badge tone={TONES[state] ?? 'neutral'}>{t(`partner.states.${state}`)}</Badge>;
}

export async function Missing() {
  const t = await getT();
  return (
    <EmptyState
      level={1}
      title={t('partner.problems.not_found')}
      text={t('partner.problems.denied')}
      action={<ButtonLink href="/partner">{t('partner.nav.businesses')}</ButtonLink>}
    />
  );
}

type AskProps = Omit<WorkDialogProps, 'trigger'> & {
  label: string;
  fullLabel?: string;
  variant?: ButtonVariant;
};
/** A button that asks once more, for what is no danger but costs something. */
export const Ask = ({ label, fullLabel, variant, ...dialog }: AskProps) => (
  <WorkDialog
    {...dialog}
    trigger={
      <Button variant={variant} aria-label={fullLabel}>
        {label}
      </Button>
    }
  />
);

type ProvedProps = AskProps & {
  /** Without a fresh proof the button first leads to it, so that nothing typed is lost. */
  provedNow: boolean;
  here: `/partner${string}`;
};
export function Proved(props: ProvedProps) {
  const { provedNow, here, ...ask } = props;
  if (provedNow) return <Ask {...ask} />;
  return (
    <ButtonLink href={provePage(here)} variant={ask.variant} aria-label={ask.fullLabel}>
      {ask.label}
    </ButtonLink>
  );
}
