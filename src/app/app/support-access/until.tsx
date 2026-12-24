'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * Shows its content until a moment, then takes it away by itself and asks the server for the page
 * again. It is only for the eyes: the database decides whether an access is still open.
 */
export function Until({ end, children }: { end: string; children: ReactNode }) {
  const router = useRouter();
  const [ended, setEnded] = useState<string>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      const left = Date.parse(end) - Date.now();
      if (left > 0) {
        timer = setTimeout(check, left);
        return;
      }
      setEnded(end);
      router.refresh();
    };
    check();
    // A clock of a sleeping phone stands still.
    const wake = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [end, router]);
  return ended === end ? null : children;
}
