'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { Ltr } from '@/components/ui/values';

export type CodeTexts = Record<'shownTitle' | 'shownText' | 'copy' | 'copied' | 'kept', string>;

/** Recovery codes or one key, once. They are only in the memory of this page. */
export function ShownCodes({
  codes,
  texts,
  onKept,
}: {
  codes: string[];
  texts: CodeTexts;
  onKept: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-lg outline-none">
          {texts.shownTitle}
        </h2>
        <p className="text-sm text-secondary">{texts.shownText}</p>
      </div>
      <ol className="grid gap-2 font-mono sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className={codes.length === 1 ? 'col-span-full wrap-anywhere' : undefined}>
            <Ltr>{code}</Ltr>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => {
            void navigator.clipboard.writeText(codes.join('\n')).then(
              () => toast({ text: texts.copied }),
              // Not allowed by the browser: the codes are on the page.
              () => undefined,
            );
          }}
        >
          {texts.copy}
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            onKept();
            router.refresh();
          }}
        >
          {texts.kept}
        </Button>
      </div>
    </Card>
  );
}
