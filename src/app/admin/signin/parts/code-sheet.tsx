'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Ltr } from '@/components/ui/values';

export type SheetTexts = Record<
  'shownTitle' | 'shownText' | 'copy' | 'copied' | 'kept' | 'print',
  string
>;

/** Prints only this part: everything beside it is hidden until the print is over. */
function printOnly(node: HTMLElement) {
  const hidden: HTMLElement[] = [];
  for (let at = node; at.parentElement && at !== document.body; at = at.parentElement) {
    for (const other of at.parentElement.children) {
      if (other !== at && other instanceof HTMLElement && !other.hidden) {
        other.hidden = true;
        hidden.push(other);
      }
    }
  }
  const restore = () => hidden.forEach((one) => (one.hidden = false));
  window.addEventListener('afterprint', restore, { once: true });
  window.print();
}

/** Recovery codes, once: they are only in the memory of this page. For paper or a safe place. */
export function CodeSheet({
  codes,
  texts,
  onKept,
}: {
  codes: string[];
  texts: SheetTexts;
  onKept: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div ref={sheet}>
      <Card className="grid gap-4">
        <div className="grid gap-1">
          <h2 ref={heading} tabIndex={-1} className="text-lg outline-none">
            {texts.shownTitle}
          </h2>
          <p className="text-sm text-secondary">{texts.shownText}</p>
        </div>
        <ol className="grid gap-2 font-mono sm:grid-cols-2">
          {codes.map((code) => (
            <li key={code}>
              <Ltr>{code}</Ltr>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3 print:hidden">
          <Button onClick={() => sheet.current && printOnly(sheet.current)}>{texts.print}</Button>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(codes.join('\n')).then(
                () => setCopied(true),
                // Not allowed by the browser: the codes are on the page.
                () => undefined,
              );
            }}
          >
            {texts.copy}
          </Button>
          <Button variant="primary" onClick={onKept}>
            {texts.kept}
          </Button>
        </div>
        <p role="status" className="text-sm text-success empty:hidden print:hidden">
          {copied && texts.copied}
        </p>
      </Card>
    </div>
  );
}
