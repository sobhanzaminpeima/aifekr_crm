'use client';

import { unstable_rethrow } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAct } from '@/components/ui/use-act';
import { useT } from '@/lib/i18n/client';
import { ShownCodes, type CodeTexts } from '../parts/shown-codes';
import { makeRecoveryCodes } from './actions';

type MakeCodesProps = {
  /** There are codes that would stop working, so ask first. */
  has: boolean;
  texts: CodeTexts & Record<'make' | 'remake' | 'remakeTitle' | 'remakeText', string>;
};

export function MakeCodes({ has, texts }: MakeCodesProps) {
  const t = useT();
  const { act, busy, problem } = useAct();
  const [codes, setCodes] = useState<string[]>([]);

  async function make(): Promise<string | void> {
    const { codes: made = [], message } = await makeRecoveryCodes();
    if (message) return message;
    setCodes(made);
  }

  if (codes.length > 0) {
    return <ShownCodes codes={codes} texts={texts} onKept={() => setCodes([])} />;
  }
  if (!has) {
    return (
      <div className="grid justify-items-start gap-2">
        <Button variant="primary" busy={busy} onClick={() => act(make)}>
          {texts.make}
        </Button>
        <p role="alert" className="text-sm text-danger empty:hidden">
          {problem}
        </p>
      </div>
    );
  }
  return (
    <div>
      <ConfirmDialog
        trigger={<Button>{texts.remake}</Button>}
        title={texts.remakeTitle}
        text={texts.remakeText}
        confirmLabel={texts.remake}
        onConfirm={() =>
          make().catch((error: unknown) => {
            unstable_rethrow(error); // the redirect to the proof
            return t('ui.form.failed');
          })
        }
      />
    </div>
  );
}
