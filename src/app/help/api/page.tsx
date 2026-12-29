import { siteOrigin } from '@/lib/resellers/site';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { eventText } from '@/app/app/automations/words';
import { BackLink } from '@/components/ui/back-link';
import { Ltr } from '@/components/ui/values';
import { SCOPE_NAMES } from '@/lib/api/scopes';
import { isForPilot } from '@/lib/developer';
import { EVENT_NAMES } from '@/lib/events';
import { getMessages, getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';
import { BODIES, ERRORS, EVENT, EXAMPLE, FIRST, LIST, PROBLEM, VERIFY, WRITE } from './samples';

const Code = ({ children, label }: { children: string; label: string }) => (
  <pre
    dir="ltr"
    // A long line is scrolled, also with the keyboard.
    tabIndex={0}
    role="region"
    aria-label={label}
    className="overflow-x-auto rounded-md bg-surface-2 p-4 text-start font-mono text-sm"
  >
    {children}
  </pre>
);
const Word = ({ children }: { children: string }) => (
  <span className="font-mono text-sm wrap-anywhere">
    <Ltr>{children}</Ltr>
  </span>
);
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid min-w-0 gap-3">
    <h2 className="text-lg">{title}</h2>
    {children}
  </section>
);

export default async function ApiHelp() {
  const origin = await siteOrigin();
  const here = (sample: string) => sample.replace(EXAMPLE, origin);
  if (!isForPilot()) notFound();
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  const text = messages.connect.help;
  const paths = [
    { path: 'GET /me', can: text.me, needs: '' },
    ...SCOPE_NAMES.map((scope) => {
      const [name, kind] = scope.split('.') as [string, 'read' | 'write'];
      return {
        path: kind === 'read' ? `GET /${name}, /${name}/{id}` : `POST /${name}`,
        can: t(`connect.scopes.${name}_${kind}` as MessageKey),
        needs: scope,
      };
    }),
  ];
  return (
    <article className="grid min-w-0 gap-10 leading-body">
      <header className="grid gap-2">
        <BackLink href="/help">{t('help.back')}</BackLink>
        <h1 className="text-2xl">{text.title}</h1>
        <p className="text-secondary">{text.text}</p>
      </header>
      <Part title={text.start}>
        <p>{text.startText}</p>
        <Code label={text.start}>{here(FIRST)}</Code>
      </Part>
      <Part title={text.rules}>
        <ul className="grid list-disc gap-2 ps-5">
          {Object.values(text.ruleList).map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </Part>
      <Part title={text.paths}>
        <dl className="divide-y divide-border border-y border-border">
          {paths.map(({ path, can, needs }) => (
            <div key={path} className="grid gap-0.5 py-3">
              <dt>
                <Word>{path}</Word>
              </dt>
              <dd className="flex flex-wrap justify-between gap-x-4 text-secondary">
                <span>{can}</span>
                {needs && <Word>{needs}</Word>}
              </dd>
            </div>
          ))}
        </dl>
      </Part>
      <Part title={text.list}>
        <p>{text.listText}</p>
        <Code label={text.list}>{LIST}</Code>
      </Part>
      <Part title={text.write}>
        <p>{text.writeText}</p>
        <Code label={text.write}>{here(WRITE)}</Code>
        <Code label={text.writes}>{BODIES}</Code>
        <p>{text.writeOrder}</p>
      </Part>
      <Part title={text.test}>
        <p>{text.testText}</p>
      </Part>
      <Part title={text.errors}>
        <p>{text.errorsText}</p>
        <Code label={text.errors}>{PROBLEM}</Code>
        <dl className="divide-y divide-border border-y border-border">
          {ERRORS.map(([status, code, name]) => (
            <div key={code} className="grid gap-0.5 py-3">
              <dt>
                <Word>{`${status} ${code}`}</Word>
              </dt>
              <dd className="text-secondary">{text.codes[name]}</dd>
            </div>
          ))}
        </dl>
      </Part>
      <Part title={text.hooks}>
        <p>{text.hooksText}</p>
        <Code label={text.hooks}>{EVENT}</Code>
        <p>{text.twice}</p>
        <p>{text.retry}</p>
      </Part>
      <Part title={text.verify}>
        <p>{text.verifyText}</p>
        <Code label={text.verify}>{VERIFY}</Code>
      </Part>
      <Part title={text.events}>
        <dl className="divide-y divide-border border-y border-border">
          {EVENT_NAMES.map((name) => (
            <div key={name} className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt>
                <Word>{name}</Word>
              </dt>
              <dd className="text-secondary">{eventText(t, name)}</dd>
            </div>
          ))}
        </dl>
      </Part>
    </article>
  );
}
