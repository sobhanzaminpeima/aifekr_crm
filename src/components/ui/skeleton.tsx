import type { ReactNode } from 'react';
import type { UiTranslate } from '@/lib/i18n/translate';
import { cx } from './cx';

/** A quiet shape in the size of what is coming. */
export const Skeleton = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cx('animate-pulse rounded-sm bg-surface-3 motion-reduce:animate-none', className)}
  />
);

/** For loading.tsx and Suspense. It appears only when loading takes longer than 300 ms. */
export function LoadingState({ t, children }: { t: UiTranslate; children?: ReactNode }) {
  return (
    <div role="status" className="late grid gap-3">
      <span className="sr-only">{t('ui.loading')}</span>
      {children ?? (
        <>
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </>
      )}
    </div>
  );
}
