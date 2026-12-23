'use client';

import { WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useT } from '@/lib/i18n/client';

function listen(changed: () => void) {
  addEventListener('online', changed);
  addEventListener('offline', changed);
  return () => {
    removeEventListener('online', changed);
    removeEventListener('offline', changed);
  };
}

/** False only when the device knows that it has no connection. The server always says true. */
export const useOnline = (): boolean =>
  useSyncExternalStore(
    listen,
    () => navigator.onLine,
    () => true,
  );

type OfflineLineProps = {
  /** Set by a page that knows better than the browser whether the server can be reached. */
  offline?: boolean;
  /** For a place where work goes on without a connection, such as the till. */
  text?: string;
};

/** Says at the top of every frame that the data is old and nothing leaves. */
export function OfflineLine({ offline, text }: OfflineLineProps) {
  const t = useT();
  const online = useOnline() && !offline;
  return (
    <div role="status">
      {!online && (
        <p className="flex items-center gap-2 bg-warning-soft px-4 py-2 text-sm text-warning">
          <WifiOff aria-hidden className="size-4 shrink-0" />
          {text ?? t('ui.frame.offline')}
        </p>
      )}
    </div>
  );
}
