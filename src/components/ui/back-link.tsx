import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { TextLink } from './button';

/** The way back, above the title of a page. As high as every other control. */
export const BackLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <TextLink
    href={href}
    className="inline-flex min-h-control items-center gap-1 justify-self-start text-sm"
  >
    <ArrowRight aria-hidden className="size-4 shrink-0 ltr:-scale-x-100" />
    {children}
  </TextLink>
);
