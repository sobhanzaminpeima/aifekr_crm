'use client';

import { useState, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { WorkDialog } from '../businesses/parts/work-dialog';
import { lookUp, setStatus, type Found } from './actions';

type Change = { label: string; title: string; text: string; done: string };
type FinderProps = {
  texts: { phone: string; hint: string; find: string; close: Change; open: Change; prove: string };
  /** Where a fresh proof is asked. Empty: it is fresh. */
  provePage?: string;
  reason: ReactNode;
};

/** The number stays in the form and never gets into an address, where logs keep it. */
export function AccountFinder({ texts, provePage, reason }: FinderProps) {
  const [found, setFound] = useState<Found>();
  async function find(data: FormData) {
    const { found: account, ...answer } = await lookUp(data);
    setFound(account);
    return answer;
  }
  const change = found?.isOpen ? texts.close : texts.open;
  return (
    <div className="grid gap-8">
      <Form action={find} className="max-w-md">
        <TextField
          name="phone"
          kind="phone"
          label={texts.phone}
          hint={texts.hint}
          autoComplete="off"
          required
        />
        <div>
          <SubmitButton>{texts.find}</SubmitButton>
        </div>
      </Form>
      <div aria-live="polite" className="grid gap-6">
        {found?.card}
        {found?.canChange && provePage && (
          <div className="grid justify-items-start gap-2">
            <p className="text-sm text-secondary">{texts.prove}</p>
            <ButtonLink href={provePage}>{change.label}</ButtonLink>
          </div>
        )}
        {found?.canChange && !provePage && (
          <div>
            <WorkDialog
              // Another person, or another state of the same one, begins with an empty form.
              key={`${found.phone}-${found.isOpen}`}
              trigger={<Button>{change.label}</Button>}
              title={change.title}
              text={change.text}
              submit={change.label}
              isDanger={found.isOpen}
              done={change.done}
              action={async (data) => {
                const answer = await setStatus(found.phone, !found.isOpen, data);
                if (!answer.errors && !answer.message) {
                  const again = new FormData();
                  again.set('phone', found.phone);
                  await find(again);
                }
                return answer;
              }}
            >
              {reason}
            </WorkDialog>
          </div>
        )}
      </div>
    </div>
  );
}
