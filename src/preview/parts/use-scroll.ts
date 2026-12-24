'use client';

import { useEffect, useRef } from 'react';

/** A conversation opens at its newest message, and goes there again when `changed` changes. */
export function useScrollToEnd(changed: unknown) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [changed]);
  return end;
}
