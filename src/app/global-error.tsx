'use client';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';
import { ui } from '@/messages/fa/ui';
import { fontVariables } from '@/styles/fonts';
import './globals.css';

/** Only when the frame itself failed, so the language of the visitor is unknown: always Persian. */
export default function GlobalError() {
  return (
    <html lang="fa" dir="rtl" data-theme="light" className={fontVariables}>
      <body>
        <title>{ui.pageError.title}</title>
        <main>
          <ErrorState
            level={1}
            title={ui.pageError.title}
            text={ui.pageError.text}
            action={
              <Button variant="primary" onClick={() => location.reload()}>
                {ui.retry}
              </Button>
            }
          />
        </main>
      </body>
    </html>
  );
}
