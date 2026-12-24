import type { ReactNode } from 'react';
import { BackLink } from '@/components/ui/back-link';
import type { Translate } from '@/lib/i18n/translate';

type HeadProps = { t: Translate; title: string; text?: ReactNode; actions?: ReactNode };

/** The top of a page of the account, with the way back. */
export function Head({ t, title, text, actions }: HeadProps) {
  return (
    <header className="grid gap-2">
      <BackLink href="/app/account">{t('security.account.back')}</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl">{title}</h1>
          {text && <p className="text-sm text-secondary">{text}</p>}
        </div>
        {actions}
      </div>
    </header>
  );
}
