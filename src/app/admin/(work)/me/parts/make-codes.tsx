'use client';

import { unstable_rethrow, useRouter } from 'next/navigation';
import { useState } from 'react';
import { CodeSheet, type SheetTexts } from '@/app/admin/signin/parts/code-sheet';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { FormResult } from '@/components/ui/form';
import { useT } from '@/lib/i18n/client';

type MakeCodesProps = {
  /** Server action. Its answer is the only place where the codes can be read. */
  make: () => Promise<FormResult & { codes?: string[] }>;
  ask: Record<'label' | 'title' | 'text', string>;
  sheet: SheetTexts;
};

/** New codes instead of the older ones, so it asks first, and then shows them once. */
export function MakeCodes({ make, ask, sheet }: MakeCodesProps) {
  const t = useT();
  const router = useRouter();
  const [codes, setCodes] = useState<string[]>([]);
  if (codes.length > 0) {
    return (
      <CodeSheet
        codes={codes}
        texts={sheet}
        onKept={() => {
          setCodes([]);
          router.refresh();
        }}
      />
    );
  }
  return (
    <div>
      <ConfirmDialog
        trigger={<Button>{ask.label}</Button>}
        title={ask.title}
        text={ask.text}
        confirmLabel={ask.label}
        onConfirm={async () => {
          try {
            const { codes: made = [], message } = await make();
            if (message) return message;
            setCodes(made);
          } catch (error) {
            unstable_rethrow(error); // the redirect to the proof
            return t('ui.form.failed');
          }
        }}
      />
    </div>
  );
}
