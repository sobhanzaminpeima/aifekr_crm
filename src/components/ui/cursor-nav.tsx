import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { UiTranslate } from '@/lib/i18n/translate';
import { Button, ButtonLink } from './button';

type CursorNavProps = {
  t: UiTranslate;
  /** Addresses with the cursor. Missing means that there is no such page. */
  previous?: string;
  next?: string;
};

/** Next and previous for a long list. There are no page numbers: lists are read by cursor. */
export function CursorNav({ t, previous, next }: CursorNavProps) {
  const before = (
    <>
      <ChevronLeft aria-hidden className="mirror" />
      {t('ui.pages.previous')}
    </>
  );
  const after = (
    <>
      {t('ui.pages.next')}
      <ChevronRight aria-hidden className="mirror" />
    </>
  );
  return (
    <nav aria-label={t('ui.pages.label')} className="flex justify-between gap-3">
      {previous ? (
        <ButtonLink href={previous}>{before}</ButtonLink>
      ) : (
        <Button disabled>{before}</Button>
      )}
      {next ? <ButtonLink href={next}>{after}</ButtonLink> : <Button disabled>{after}</Button>}
    </nav>
  );
}
