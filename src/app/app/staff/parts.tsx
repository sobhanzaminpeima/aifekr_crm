import type { ReactNode } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import type { Translate } from '@/lib/i18n/translate';
import { formatPhone, maskPhone } from '@/lib/phone';
import type { FullPlace } from '@/lib/staff/place';
import { isolateLtr } from '@/lib/text/direction';
import { proofPage } from './server';

type PageHeadProps = {
  title: string;
  text?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
};

/** The top of every page of staff and roles. */
export function PageHead({ title, text, actions, back }: PageHeadProps) {
  return (
    <header className="grid gap-2">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 max-w-prose gap-1">
          <h1 className="text-xl wrap-anywhere">{title}</h1>
          {text && <p className="text-sm text-secondary">{text}</p>}
        </div>
        {actions}
      </div>
    </header>
  );
}

type NothingProps = {
  t: Translate;
  why: 'denied' | 'missing';
  title: string;
  text: string;
  back: { href: string; label: string };
};

/** The whole page, when somebody may not see it or there is no such thing. */
export function Nothing({ t, why, title, text, back }: NothingProps) {
  if (why === 'denied') {
    return (
      <NoPermissionState
        t={t}
        level={1}
        action={<ButtonLink href="/app">{t('ui.backToToday')}</ButtonLink>}
      />
    );
  }
  return (
    <EmptyState
      level={1}
      title={title}
      text={text}
      action={<ButtonLink href={back.href}>{back.label}</ButtonLink>}
    />
  );
}

/** In the place of a form that would be refused: first the proof, so that nothing typed is lost. */
export function ProofFirst({ t, here }: { t: Translate; here: string }) {
  return (
    <div className="grid justify-items-start gap-3 rounded-md bg-surface-2 p-4">
      <p className="text-sm">{t('staff.proof.text')}</p>
      <ButtonLink href={proofPage(here)}>{t('staff.proof.go')}</ButtonLink>
    </div>
  );
}

export const phoneText = (t: Translate, phone: string, inFull: boolean): string =>
  inFull ? formatPhone(phone, t.locale) : maskPhone(phone, t.locale);

/** The name, or the hidden number of somebody who has not written one yet. */
export const nameText = (t: Translate, name: string | null, phone: string | null): string =>
  name ?? (phone ? isolateLtr(maskPhone(phone, t.locale)) : t('staff.noName'));

export const roleText = (t: Translate, { role }: FullPlace, roleName: string | null): string =>
  roleName ?? t(`roles.${role}`);

export const branchText = (t: Translate, { branches }: FullPlace, names: string[]): string => {
  if (branches === 'all') return t('staff.allBranches');
  if (names.length === 0) return t('staff.noBranch');
  return new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(names);
};
