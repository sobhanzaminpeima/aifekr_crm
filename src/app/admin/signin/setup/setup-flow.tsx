'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { useAct } from '@/components/ui/use-act';
import { CodeSheet, type SheetTexts } from '../parts/code-sheet';
import { registerPasskey, type RegisterTexts } from '../parts/register-passkey';
import { askSetupPasskey, beginSetup, finishWithApp, finishWithPasskey } from './actions';

type SetupFlowProps = {
  /** null: the last step is not reached, and `children` is all there is. */
  factor: { hasPasskey: boolean; appTitle: string; passkeyTitle: string } | null;
  /** The key for the app. It goes away together with the form. */
  shownKey: ReactNode;
  children: ReactNode;
  texts: Record<'code' | 'finish' | 'makePasskey', string> & RegisterTexts;
  sheet: SheetTexts;
};

/**
 * Always the same place in the page: finishing sets a cookie, so the page is drawn again, and the
 * codes must stay on it.
 */
export function SetupFlow({ factor, shownKey, children, texts, sheet }: SetupFlowProps) {
  const router = useRouter();
  const [codes, setCodes] = useState<string[]>([]);
  const { act, busy, problem } = useAct();
  const keep = ({ codes: made = [], ...result }: FormResult & { codes?: string[] }) => {
    if (made.length > 0) setCodes(made);
    return result;
  };
  if (codes.length > 0) {
    return <CodeSheet codes={codes} texts={sheet} onKept={() => router.replace('/admin')} />;
  }
  if (!factor) return children;
  return (
    <>
      <section className="grid gap-4">
        <h2 className="text-lg">{factor.appTitle}</h2>
        {shownKey}
        <Form action={async (data) => keep(await finishWithApp(data))}>
          <TextField kind="once" name="code" label={texts.code} required />
          <div>
            <SubmitButton>{texts.finish}</SubmitButton>
          </div>
        </Form>
      </section>
      {factor.hasPasskey && (
        <section className="grid justify-items-start gap-3 border-t border-border pt-6">
          <h2 className="text-lg">{factor.passkeyTitle}</h2>
          <p role="alert" className="text-sm text-danger empty:hidden">
            {problem}
          </p>
          <Button
            busy={busy}
            onClick={() =>
              act(async () => {
                const made = await registerPasskey(askSetupPasskey, texts);
                if ('problem' in made) return made.problem;
                return keep(await finishWithPasskey(made.answer)).message;
              })
            }
          >
            {texts.makePasskey}
          </Button>
        </section>
      )}
    </>
  );
}

const never = () => () => undefined;
/** Stays here when it is gone from the address, until the page is loaded again. */
let ofLink = '';
const readLink = () => (ofLink = window.location.hash.slice(1) || ofLink);

/** Reads the value of the link, which only the browser knows, and takes it out of the address. */
export function OpenLink({
  begin,
  over,
}: {
  begin: { text: string; button: string };
  over: ReactNode;
}) {
  const { act, busy, problem } = useAct();
  const token = useSyncExternalStore(never, readLink, () => null);
  useEffect(() => {
    if (token) window.history.replaceState(null, '', window.location.pathname);
  }, [token]);
  if (token === null) return null;
  if (!token) return over;
  return (
    <div className="grid justify-items-start gap-4">
      <p className="text-secondary">{begin.text}</p>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <Button variant="primary" busy={busy} onClick={() => act(() => beginSetup(token))}>
        {begin.button}
      </Button>
    </div>
  );
}
