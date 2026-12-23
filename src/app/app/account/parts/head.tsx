import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { TextLink } from '@/components/ui/button';
import type { Translate } from '@/lib/i18n/translate';

type HeadProps = { t: Translate; title: string; text?: ReactNode; actions?: ReactNode };

/** The top of a page of the account, with the way back. */
export function Head({ t, title, text, actions }: HeadProps) {
  return (
    <header className="grid gap-2">
      <TextLink
        href="/app/account"
        className="inline-flex min-h-control items-center gap-1 justify-self-start text-sm"
      >
        <ArrowRight aria-hidden className="size-4 ltr:-scale-x-100" />
        {t('security.account.back')}
      </TextLink>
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
