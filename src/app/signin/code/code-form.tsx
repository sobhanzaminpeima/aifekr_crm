'use client';

import { useEffect, useState } from 'react';
import { Step } from '@/components/shell/step';
import { Button, ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { useAct } from '@/components/ui/use-act';
import { Ltr } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import type { CodeAnswer } from './ask';

const WAIT = 60;

type CodeFormProps = {
  /** Server actions: checks the code, and sends another one. */
  enter: (data: FormData) => Promise<CodeAnswer>;
  again: () => Promise<string | void>;
  back: string;
  /** Finished text, because the number plans are too large for the browser. */
  phone: string;
  length: number;
  blocked: boolean;
  /** Seconds until another code can be sent. */
  againIn: number;
  texts: Shape<Messages['signin']['codePage']>;
};

export function CodeForm(props: CodeFormProps) {
  const { enter, back, phone, length, againIn, texts } = props;
  const [blocked, setBlocked] = useState(props.blocked);
  const [round, setRound] = useState(0);
  const [left, startClock] = useClock(againIn);
  const again = (
    <Again
      ask={props.again}
      back={back}
      texts={texts}
      left={left}
      blocked={blocked}
      onSent={() => {
        setBlocked(false);
        setRound((now) => now + 1);
        startClock(WAIT);
      }}
    />
  );
  const sentAgain = (
    <p role="status" className="text-sm empty:hidden">
      {round > 0 && !blocked && texts.sentAgain}
    </p>
  );

  if (blocked) {
    return (
      <Step key="blocked" title={texts.blockedTitle} text={texts.blockedText} moved>
        {again}
      </Step>
    );
  }
  const [before, after] = texts.text.split('{phone}');
  return (
    <Step
      key="code"
      moved
      title={texts.title}
      text={
        <>
          {before}
          <Ltr>{phone}</Ltr>
          {after}
        </>
      }
    >
      {/* A new code starts with an empty field. */}
      <Form
        key={`form-${round}`}
        action={async (data) => {
          const { blocked: isBlocked, ...result } = await enter(data);
          if (isBlocked) setBlocked(true);
          return result;
        }}
      >
        <TextField
          kind="once"
          name="code"
          label={texts.code}
          required
          // Room for spaces of a pasted code. The server counts the digits.
          maxLength={length + 4}
          className="max-w-48 text-xl tracking-widest"
        />
        <SubmitButton>{texts.enter}</SubmitButton>
      </Form>
      {again}
      {sentAgain}
    </Step>
  );
}

/** Counts down to 0. By the clock: a phone stops the timers of a page in the background. */
function useClock(seconds: number) {
  const [run, setRun] = useState({ seconds });
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (run.seconds <= 0) return;
    const end = Date.now() + run.seconds * 1000;
    const timer = setInterval(() => {
      const now = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(now);
      if (now === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [run]);
  const start = (from: number) => {
    setLeft(from);
    setRun({ seconds: from });
  };
  return [left, start] as const;
}

type AgainProps = {
  ask: CodeFormProps['again'];
  back: string;
  texts: CodeFormProps['texts'];
  /** Seconds to wait. */
  left: number;
  blocked: boolean;
  onSent: () => void;
};

/** Another code after a minute, or another number. */
function Again({ ask, back, texts, left, blocked, onSent }: AgainProps) {
  const t = useT();
  const { act, busy, problem } = useAct();
  return (
    <div className="grid gap-3">
      <div role="alert" className="empty:hidden">
        {problem && (
          <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{problem}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {left > 0 ? (
          <p className="text-secondary">
            {t(blocked ? 'ui.codeWaitBlocked' : 'ui.codeWait', { count: left })}
          </p>
        ) : (
          <Button
            variant={blocked ? 'primary' : 'secondary'}
            busy={busy}
            onClick={() => act(ask, onSent)}
          >
            {texts.again}
          </Button>
        )}
        <ButtonLink href={back} variant="quiet">
          {texts.otherPhone}
        </ButtonLink>
      </div>
    </div>
  );
}
