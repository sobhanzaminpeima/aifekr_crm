import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, type ButtonVariant } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { TextArea } from '@/components/ui/text-field';
import { DateText, Ltr } from '@/components/ui/values';
import type { BusinessStatus } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import type { History } from '@/lib/platform/business/look';
import { adminProofPage } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';
import { WorkDialog, type WorkDialogProps } from './work-dialog';

/** Our people work in Iran, so every time of /admin is of Tehran. */
export const ADMIN_ZONE = 'Asia/Tehran';

export const When = ({ at, t, day }: { at: Date; t: Translate; day?: boolean }) => (
  <DateText value={at} zone={ADMIN_ZONE} t={t} withTime={!day} />
);

export const planName = (
  t: Translate,
  { nameFa, nameEn }: { nameFa: string; nameEn: string },
): string => (t.locale === 'fa' ? nameFa : nameEn);

const TONES: Record<BusinessStatus, BadgeTone> = {
  active: 'success',
  suspended: 'warning',
  closed: 'neutral',
};
export const StatusBadge = ({ status, t }: { status: BusinessStatus; t: Translate }) => (
  <Badge tone={TONES[status]}>{t(`platformBusiness.status.${status}`)}</Badge>
);

export function PageHead({
  title,
  text,
  actions,
}: {
  title: string;
  text?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="grid min-w-0 gap-1">
        <h1 className="text-xl wrap-anywhere">{title}</h1>
        {text && <p className="max-w-prose text-sm text-secondary">{text}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}

/** What this page looks for is not there, or not for this person. The answer is the same. */
export async function Missing() {
  const t = await getT();
  return (
    <EmptyState
      level={1}
      title={t('platformBusiness.missing.title')}
      text={t('platformBusiness.missing.text')}
    />
  );
}

type ProvedDialogProps = Omit<WorkDialogProps, 'trigger'> & {
  staff: StaffSession;
  /** This page, to come back to. */
  here: string;
  label: string;
  /** The full name, when several buttons look the same. */
  fullLabel?: string;
  variant?: ButtonVariant;
};

/**
 * For work that needs a fresh proof. Without one, the button first leads to the proof, so that
 * nobody writes a reason that is lost on the way.
 */
export function ProvedDialog(props: ProvedDialogProps) {
  const { staff, here, label, fullLabel, variant, ...dialog } = props;
  if (!staff.provedNow) {
    return (
      <ButtonLink href={adminProofPage(here)} variant={variant} aria-label={fullLabel}>
        {label}
      </ButtonLink>
    );
  }
  return (
    <WorkDialog
      {...dialog}
      trigger={
        <Button variant={variant} aria-label={fullLabel}>
          {label}
        </Button>
      }
    />
  );
}

/** For a long form that needs a fresh proof. */
export async function ProofFirst({
  staff,
  here,
  children,
}: {
  staff: StaffSession;
  here: string;
  children: ReactNode;
}) {
  if (staff.provedNow) return children;
  const t = await getT();
  return (
    <div className="grid justify-items-start gap-3">
      <p className="text-sm text-secondary">{t('platformBusiness.proof.text')}</p>
      <ButtonLink href={adminProofPage(here)}>{t('platformBusiness.proof.go')}</ButtonLink>
    </div>
  );
}

/** Why we do it. The owner of the business reads it too, except where the hint says otherwise. */
export const ReasonField = ({ t, hint }: { t: Translate; hint?: string }) => (
  <TextArea
    name="reason"
    label={t('platformBusiness.reason.label')}
    hint={hint ?? t('platformBusiness.reason.hint')}
    rows={2}
    maxLength={500}
    required
  />
);

const actionText = (t: Translate, action: string): ReactNode => {
  const name = action.replaceAll('.', '_');
  return isKnown(name) ? t(`platformBusiness.did.${name}`) : <Ltr>{action}</Ltr>;
};
const KNOWN = [
  'business_create',
  'business_suspend',
  'business_open',
  'business_close',
  'business_plan',
  'business_limits',
  'business_modules',
  'business_note',
  'business_note_remove',
  'flag_choose',
  'account_open',
  'account_close',
  'plan_create',
  'plan_save',
  'plan_retire',
  'plan_offer',
  'plan_price',
  'support_access_request',
  'support_access_take',
  'support_access_end',
] as const;
const isKnown = (name: string): name is (typeof KNOWN)[number] =>
  (KNOWN as readonly string[]).includes(name);

/** What we did to one thing, newest first. */
export function HistoryList({ lines, t }: { lines: History['lines']; t: Translate }) {
  if (lines.length === 0) {
    return <p className="text-sm text-secondary">{t('platformBusiness.did.nothing')}</p>;
  }
  return (
    <ul className="divide-y divide-border border-y border-border">
      {lines.map(({ id, action, at, by, reason }) => (
        <li key={id} className="grid gap-1 py-3 text-sm">
          <p className="flex flex-wrap justify-between gap-x-4">
            <span className="font-medium">{actionText(t, action)}</span>
            <span className="text-secondary">
              {by ?? t('platformBusiness.did.program')} · <When at={at} t={t} />
            </span>
          </p>
          {reason && <p className="wrap-anywhere text-secondary">{reason}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Names and values of one thing. */
export const Facts = ({
  rows,
}: {
  rows: readonly (readonly [label: string, value: ReactNode])[];
}) => (
  <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
    {rows.map(([label, value]) => (
      <div key={label} className="flex flex-wrap justify-between gap-x-4 sm:contents">
        <dt className="text-secondary">{label}</dt>
        <dd className="min-w-0 wrap-anywhere">{value}</dd>
      </div>
    ))}
  </dl>
);
