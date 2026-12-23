'use client';

import { useEffect, useRef, type ReactNode } from 'react';

type StepProps = {
  title: string;
  text: ReactNode;
  /** The visitor came from another step, so the new title is read first. */
  moved: boolean;
  children?: ReactNode;
};

/** One question on the page. */
export function Step({ title, text, moved, children }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (moved) heading.current?.focus();
  }, [moved]);
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h1 ref={heading} tabIndex={-1} className="text-2xl outline-none">
          {title}
        </h1>
        <div className="text-secondary">{text}</div>
      </header>
      {children}
    </section>
  );
}
