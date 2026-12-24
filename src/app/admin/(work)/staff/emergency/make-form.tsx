'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { CodeSheet, type SheetTexts } from '@/app/admin/signin/parts/code-sheet';
import { Form } from '@/components/ui/form';
import { makeEmergency } from '../actions';
import { LOGIN } from './login-mark';

type MakeFormProps = {
  draft: string;
  /** `shownText` holds LOGIN where the sign-in name belongs. */
  sheet: SheetTexts;
  children: ReactNode;
};

export function MakeForm({ draft, sheet, children }: MakeFormProps) {
  const router = useRouter();
  const [made, setMade] = useState<{ login: string; codes: string[] }>();
  if (made) {
    const shownText = sheet.shownText.replace(LOGIN, made.login);
    return (
      <CodeSheet
        codes={made.codes}
        texts={{ ...sheet, shownText }}
        onKept={() => {
          setMade(undefined);
          router.refresh();
        }}
      />
    );
  }
  return (
    <Form
      draft={draft}
      action={async (data) => {
        const { login, codes, ...answer } = await makeEmergency(data);
        if (login && codes) setMade({ login, codes });
        return answer;
      }}
    >
      {children}
    </Form>
  );
}
