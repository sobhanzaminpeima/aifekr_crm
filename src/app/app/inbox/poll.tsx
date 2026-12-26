'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const EVERY = 4000;
/** What the stamp does not know, such as the state of a channel, is renewed with the whole page. */
const WHOLE = 60_000;

/** Asks for news and renews the page only when there is any. `stamp` belongs to what is shown. */
export function Poll({ id, stamp }: { id: string | null; stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    const shownAt = Date.now();
    let isAsking = false;
    const look = async () => {
      if (document.hidden || isAsking) return;
      if (Date.now() - shownAt > WHOLE) return router.refresh();
      isAsking = true;
      try {
        const answer = await fetch(`/app/inbox/news${id ? `?id=${id}` : ''}`, {
          cache: 'no-store',
          redirect: 'manual',
        });
        // Without permission or a sign-in the page itself knows where to go.
        if (answer.status < 500 && (!answer.ok || (await answer.text()) !== stamp))
          router.refresh();
      } catch {
        // No connection at this moment. The next time comes soon.
      } finally {
        isAsking = false;
      }
    };
    const timer = setInterval(look, EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [router, id, stamp]);
  return null;
}
