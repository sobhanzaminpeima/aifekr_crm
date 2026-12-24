'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

export type LinkTexts = Record<'title' | 'text' | 'copy' | 'copied', string>;

/** A setup link, once. It is only in the memory of this page. */
export function LinkSheet({ link, texts }: { link: string; texts: LinkTexts }) {
  const toast = useToast();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-lg outline-none">
          {texts.title}
        </h2>
        <p className="text-sm text-secondary">{texts.text}</p>
      </div>
      <p
        dir="ltr"
        data-testid="setup-link"
        className="font-mono text-sm wrap-anywhere rtl:text-end"
      >
        {link}
      </p>
      <div>
        <Button
          variant="primary"
          onClick={() => {
            void navigator.clipboard.writeText(link).then(
              () => toast({ text: texts.copied }),
              // Not allowed by the browser: the link is on the page.
              () => undefined,
            );
          }}
        >
          {texts.copy}
        </Button>
      </div>
    </Card>
  );
}
