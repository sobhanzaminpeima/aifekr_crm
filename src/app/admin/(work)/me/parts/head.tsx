import type { ReactNode } from 'react';
import { BackLink } from '@/components/ui/back-link';

type HeadProps = {
  back: { href: string; label: string };
  title: ReactNode;
  text?: ReactNode;
  actions?: ReactNode;
};

/** The top of a page below /admin/me or /admin/staff, with the way back. */
export const Head = ({ back, title, text, actions }: HeadProps) => (
  <header className="grid gap-2">
    <BackLink href={back.href}>{back.label}</BackLink>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="grid min-w-0 gap-1">
        <h1 className="text-xl wrap-anywhere">{title}</h1>
        {text && <p className="text-sm text-secondary">{text}</p>}
      </div>
      {actions}
    </div>
  </header>
);
