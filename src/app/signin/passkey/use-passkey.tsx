'use client';

import {
  browserSupportsWebAuthn,
  startAuthentication,
  WebAuthnError,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAct } from '@/components/ui/use-act';

export type AskedPasskey = { problem: string } | { options: PublicKeyCredentialRequestOptionsJSON };

type UsePasskeyProps = {
  /** Server actions: what to ask the device for, and what to do with its answer. */
  ask: () => Promise<AskedPasskey>;
  enter: (answer: unknown) => Promise<string | void>;
  texts: Record<'start' | 'cancelled' | 'unsupported', string>;
};

/** Asks the device for a passkey. For the sign-in and for a new proof. */
export function UsePasskey({ ask, enter, texts }: UsePasskeyProps) {
  const { act, busy, problem } = useAct();

  async function run(): Promise<string | void> {
    if (!browserSupportsWebAuthn()) return texts.unsupported;
    const asked = await ask();
    if ('problem' in asked) return asked.problem;
    let answer;
    try {
      answer = await startAuthentication({ optionsJSON: asked.options });
    } catch (error) {
      // Closed by the person, too late, or no passkey here. Browsers do not say which.
      if (error instanceof WebAuthnError || error instanceof DOMException) return texts.cancelled;
      throw error;
    }
    return enter(answer);
  }

  return (
    <div className="grid justify-items-start gap-3">
      <div role="alert" className="empty:hidden">
        {problem && (
          <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{problem}</p>
        )}
      </div>
      <Button variant="primary" busy={busy} onClick={() => act(run)}>
        {!busy && <KeyRound aria-hidden />}
        {texts.start}
      </Button>
    </div>
  );
}
