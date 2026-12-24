'use client';

import { ChevronLeft, Fingerprint } from 'lucide-react';
import NextLink from 'next/link';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { formatPhone, parsePhone } from '@/lib/phone';
import { toLatinDigits } from '@/lib/text/digits';
import { start } from '@/messages/preview';
import { fa } from '../../business/data';
import { hrefOf as businessHref } from '../../business/names';
import { fill, Rich } from '../../parts/text';
import { hrefOf } from '../names';
import { usePlace } from '../use-place';
import { Step } from '@/components/shell/step';

const text = start.signin;
const CODE_LENGTH = 5;
const WAIT = 60;
const SAMPLE_PHONE = '+989121234567';

type At = 'phone' | 'code' | 'blocked' | 'choose';

/** Phone, code, business. The code is only counted: a prototype checks and keeps nothing. */
export function SignIn() {
  const { state } = usePlace();
  const first: At = state === 'normal' ? 'phone' : state === 'blocked' ? 'blocked' : 'code';
  const [at, setAt] = useState<At>(first);
  const [phone, setPhone] = useState(SAMPLE_PHONE);
  const moved = at !== first;

  if (at === 'blocked') {
    return (
      <Step title={text.blockedTitle} text={text.blockedText} moved={moved}>
        <Passkey primary />
      </Step>
    );
  }
  if (at === 'choose') return <Choose />;
  if (at === 'code') {
    return (
      <Code
        phone={phone}
        moved={moved}
        wrong={state === 'wrong'}
        onBack={() => setAt('phone')}
        onDone={() => setAt('choose')}
      />
    );
  }
  return (
    <Step title={text.title} text={text.text} moved={moved}>
      <Form
        action={async (data) => {
          const result = parsePhone(String(data.get('phone') ?? ''));
          if (!result.ok || result.kind === 'landline')
            return { errors: { phone: text.phoneProblem } };
          setPhone(result.e164);
          setAt('code');
        }}
      >
        <TextField kind="phone" name="phone" label={text.phone} required />
        <SubmitButton>{text.send}</SubmitButton>
      </Form>
      <p className="flex items-center gap-4 text-sm text-secondary before:h-px before:grow before:bg-border after:h-px after:grow after:bg-border">
        {text.or}
      </p>
      <Passkey />
    </Step>
  );
}

function Passkey({ primary }: { primary?: boolean }) {
  const [told, setTold] = useState(false);
  return (
    <div className="grid gap-3">
      <Button variant={primary ? 'primary' : 'secondary'} onClick={() => setTold(true)}>
        <Fingerprint aria-hidden />
        {text.passkey}
      </Button>
      <p role="status" className="text-sm empty:hidden">
        {told && text.passkeyText}
      </p>
    </div>
  );
}

type CodeProps = {
  phone: string;
  moved: boolean;
  wrong: boolean;
  onBack: () => void;
  onDone: () => void;
};

function Code({ phone, moved, wrong, onBack, onDone }: CodeProps) {
  const [left, setLeft] = useState(WAIT);
  const [again, setAgain] = useState(false);
  const [refused, setRefused] = useState(wrong);
  const running = left > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setLeft((now) => now - 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <Step
      moved={moved}
      title={text.codeTitle}
      text={
        <Rich
          t={fa}
          text={text.codeText}
          values={{ phone: <Ltr>{formatPhone(phone, 'fa')}</Ltr> }}
        />
      }
    >
      <Form
        action={async (data) => {
          setRefused(false);
          const code = toLatinDigits(String(data.get('code') ?? '')).trim();
          if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) {
            return { errors: { code: text.codeProblem } };
          }
          onDone();
        }}
      >
        <TextField
          kind="once"
          name="code"
          label={text.code}
          required
          maxLength={CODE_LENGTH}
          error={refused ? text.codeWrong : undefined}
          className="max-w-48 text-xl tracking-widest"
        />
        <SubmitButton>{text.enter}</SubmitButton>
      </Form>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {running ? (
          <p className="text-secondary">{fill(text.wait, fa, { count: left })}</p>
        ) : (
          <Button
            onClick={() => {
              setAgain(true);
              setRefused(false);
              setLeft(WAIT);
            }}
          >
            {text.again}
          </Button>
        )}
        <Button variant="quiet" onClick={onBack}>
          {text.otherPhone}
        </Button>
      </div>
      <p role="status" className="text-sm empty:hidden">
        {again && text.sentAgain}
      </p>
    </Step>
  );
}

function Choose() {
  const places = [
    { ...text.shop, href: businessHref({ screen: 'home' }) },
    { ...text.clinic, href: businessHref({ screen: 'home', trade: 'clinic' }) },
  ];
  return (
    <Step title={text.chooseTitle} text={text.chooseText} moved>
      <ul className="divide-y divide-border border-y border-border">
        {places.map(({ name, role, href }) => (
          <li key={name}>
            <NextLink
              href={href}
              className="flex min-h-16 items-center gap-3 py-2 hover:text-accent"
            >
              <span className="grow">
                <span className="block text-md font-medium">{name}</span>
                <span className="block text-sm text-secondary">{role}</span>
              </span>
              <ChevronLeft aria-hidden className="size-5 text-muted ltr:-scale-x-100" />
            </NextLink>
          </li>
        ))}
      </ul>
      <div>
        <ButtonLink href={hrefOf('setup')}>{text.fresh}</ButtonLink>
      </div>
      <p className="text-sm text-secondary">{text.device}</p>
    </Step>
  );
}
