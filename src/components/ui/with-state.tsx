import type { ReactNode } from 'react';
import type { UiTranslate } from '@/lib/i18n/translate';
import { Button } from './button';
import { LoadingState } from './skeleton';
import { EmptyState, ErrorState, NoPermissionState } from './states';

/** How far the data of a part is. `problem` says why it did not come, in plain words. */
export type LoadState =
  'ready' | 'loading' | 'forbidden' | { problem: string; onRetry: () => void };

type WithStateProps = {
  t: UiTranslate;
  state?: LoadState;
  /** Shapes in the size of the content. */
  loading?: ReactNode;
  /** Set when there is nothing to show. */
  empty?: { title: string; text: string; action?: ReactNode } | false;
  /** Whom to ask for permission, when it is not the manager of a business. */
  forbidden?: string;
  children: ReactNode;
};

/** The states that every part with data has: loading, no permission, error, empty, content. */
export function WithState(props: WithStateProps) {
  const { t, state = 'ready', loading, empty, forbidden, children } = props;
  if (state === 'loading') return <LoadingState t={t}>{loading}</LoadingState>;
  if (state === 'forbidden') return <NoPermissionState t={t} text={forbidden} />;
  if (typeof state === 'object') {
    return (
      <ErrorState
        title={t('ui.part.title')}
        text={state.problem}
        action={<Button onClick={state.onRetry}>{t('ui.retry')}</Button>}
      />
    );
  }
  return empty ? <EmptyState {...empty} /> : children;
}
