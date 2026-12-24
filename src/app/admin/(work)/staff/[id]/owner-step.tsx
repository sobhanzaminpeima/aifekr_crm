import type { ReactNode } from 'react';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { TextLink } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/form';
import { TextArea } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import type { OwnerKind, OwnerState } from '@/lib/platform/people/staff';
import { askSecondPerson } from '../actions';

type OwnerStepProps = {
  t: Translate;
  id: string;
  kind: OwnerKind;
  state: OwnerState;
  /** The button that does it, when nothing is missing. */
  children?: ReactNode;
};

/** What makes somebody an owner: first the yes of a second person, then the button. */
export function OwnerStep({ t, id, kind, state, children }: OwnerStepProps) {
  const see = (
    <TextLink href="/admin/approvals" className="inline-flex min-h-control items-center">
      {t('platformPeople.staff.owner.see')}
    </TextLink>
  );
  if (state === 'free') return children;
  if (state === 'approved') {
    return (
      <div className="grid gap-3">
        <p className="text-sm">{t('platformPeople.staff.owner.approved')}</p>
        {children}
      </div>
    );
  }
  if (state === 'waiting') {
    return (
      <p className="text-sm">
        {t('platformPeople.staff.owner.waiting')} {see}
      </p>
    );
  }
  return (
    <ToastForm
      action={askSecondPerson.bind(null, id, kind)}
      done={t('platformPeople.staff.owner.sent')}
    >
      <TextArea
        name="reason"
        label={t('platformPeople.staff.owner.reason')}
        hint={t('platformPeople.staff.owner.ask')}
        rows={2}
        required
      />
      <div>
        <SubmitButton variant="secondary">{t('platformPeople.staff.owner.send')}</SubmitButton>
      </div>
    </ToastForm>
  );
}
