'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { useT } from '@/lib/i18n/client';
import { words } from '@/messages/preview';
import { Rich } from '../parts/text';
import { useChosenSlip } from '../use-chosen';
import { useView } from '../view-context';
import { SlipA } from './slip';

const text = words.slip;

/** One decision at a time, like the pages of a letter. */
export function ApprovalA() {
  const t = useT();
  const { to } = useView();
  const { chosen, at, previous, next, count } = useChosenSlip();
  if (!chosen) return null;
  return (
    <div className="mx-auto grid max-w-2xl gap-8 px-5 pt-6 pb-12 @4xl:pt-12">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="text-md font-medium">{words.screens.approval}</h1>
        <p className="text-sm text-secondary">
          <Rich text={text.position} values={{ at: at + 1, count }} t={t} />
        </p>
      </header>
      <SlipA key={chosen.id} slip={chosen} large />
      <nav aria-label={text.list} className="flex justify-between border-t border-border pt-4">
        {previous ? (
          <ButtonLink variant="quiet" href={to('approval', { slip: previous.id })}>
            <ArrowRight aria-hidden className="ltr:-scale-x-100" />
            {text.previous}
          </ButtonLink>
        ) : (
          <span />
        )}
        {next && (
          <ButtonLink variant="quiet" href={to('approval', { slip: next.id })}>
            {text.next}
            <ArrowLeft aria-hidden className="ltr:-scale-x-100" />
          </ButtonLink>
        )}
      </nav>
    </div>
  );
}
