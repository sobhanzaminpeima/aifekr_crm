'use client';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';
import { Ltr } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';

type PageErrorProps = { error: Error & { digest?: string }; retry: () => void };

/** A page that failed. The menu around it still works. The server has already logged the cause. */
export default function PageError({ error, retry }: PageErrorProps) {
  const t = useT();
  return (
    <>
      <ErrorState
        level={1}
        title={t('ui.pageError.title')}
        text={t('ui.pageError.text')}
        action={
          <Button variant="primary" onClick={retry}>
            {t('ui.retry')}
          </Button>
        }
      />
      {error.digest && (
        <p className="text-center text-xs text-muted">
          {t('ui.pageError.code')}: <Ltr>{error.digest}</Ltr>
        </p>
      )}
    </>
  );
}
