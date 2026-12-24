'use client';

import { useState, type ReactNode } from 'react';
import { Seal, type SealId } from '@/components/agents/seal';
import { WaitingDot, WaitingText, waitingEdge, waitingSurface } from '@/components/agents/waiting';
import { Badge } from '@/components/ui/badge';
import { Button, TextLink } from '@/components/ui/button';
import { Switch } from '@/components/ui/choice';
import { cx } from '@/components/ui/cx';
import { Meter } from '@/components/ui/meter';
import { MoneyField } from '@/components/ui/money-field';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { design, groups } from '@/messages/preview';
import { fa, toman } from '../../business/data';
import { GROUPS, groupHref } from '../../groups/names';
import { fill, Rich } from '../../parts/text';
import { AreaTools } from '../tools';
import { Tone } from './tones';

const { colours, type, shape, parts, words } = design;
type SectionId = keyof typeof design.sections;
const { names } = colours;
const gridClass = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4';
const USED = 68;

/** The living reference: everything on it is the real token or the real part. */
export function DesignPage() {
  return (
    <>
      <AreaTools theme />
      <main id="content" className="mx-auto grid max-w-5xl gap-14 px-4 pt-8 pb-20 lg:px-8 lg:pt-12">
        <header className="grid gap-4">
          <h1 className="text-xl lg:text-2xl">{design.title}</h1>
          <p className="max-w-prose text-secondary">{design.text}</p>
          <nav aria-label={design.contents}>
            <ul className="flex flex-wrap gap-x-5">
              {Object.entries(design.sections).map(([id, title]) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="flex min-h-control items-center font-medium text-accent underline underline-offset-4"
                  >
                    {title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <Section id="colours" text={colours.text}>
          <Colours />
        </Section>
        <Section id="type" text={type.text}>
          <Type />
        </Section>
        <Section id="shape">
          <Shape />
        </Section>
        <Section id="parts" text={parts.text}>
          <Parts />
        </Section>
        <Section id="words" text={words.text}>
          <Table
            caption={design.sections.words}
            rows={words.rows}
            rowKey={({ when }) => when}
            columns={[
              { key: 'when', header: words.columns.when, cell: ({ when }) => when },
              { key: 'not', header: words.columns.not, cell: ({ not }) => <s>{not}</s> },
              { key: 'write', header: words.columns.write, cell: ({ write }) => write },
            ]}
          />
        </Section>
        <Section id="rules">
          <ol className="grid max-w-prose list-[persian] gap-3 ps-6">
            {design.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
        </Section>
      </main>
    </>
  );
}

function Section({ id, text, children }: { id: SectionId; text?: string; children: ReactNode }) {
  return (
    <section id={id} className="grid min-w-0 scroll-mt-4 gap-6 border-t border-border pt-8">
      <div className="grid gap-1">
        <h2 className="text-lg">{design.sections[id]}</h2>
        {text && <p className="max-w-prose text-secondary">{text}</p>}
      </div>
      {children}
    </section>
  );
}

function Group({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3">
      <div>
        <h3 className="text-md">{title}</h3>
        {text && <p className="text-sm text-secondary">{text}</p>}
      </div>
      {children}
    </section>
  );
}

function Colours() {
  const { groups: titles } = colours;
  return (
    <div className="grid gap-10">
      <Group title={titles.surfaces}>
        <ul className={gridClass}>
          <Tone name={names.page} className="border border-border bg-surface-0" />
          <Tone name={names.card} className="border border-border bg-surface-1" />
          <Tone name={names.quiet} className="bg-surface-2" />
          <Tone name={names.pressed} className="bg-surface-3" />
        </ul>
      </Group>
      <Group title={titles.texts}>
        <ul className={gridClass}>
          <Tone by="text" name={names.primary} className="border border-border bg-surface-1" />
          <Tone
            by="text"
            name={names.secondary}
            className="border border-border bg-surface-1 text-secondary"
          />
          <Tone
            by="text"
            name={names.muted}
            className="border border-border bg-surface-1 text-muted"
          />
        </ul>
      </Group>
      <Group title={titles.action} text={colours.actionText}>
        <ul className={gridClass}>
          <Tone name={names.button} className="bg-action text-on-action" />
          <Tone name={names.soft} className="bg-accent-soft" />
          <Tone
            by="text"
            name={names.accent}
            className="border border-border bg-surface-1 text-accent"
          />
        </ul>
      </Group>
      <Group title={titles.waiting} text={colours.waitingText}>
        <ul className={gridClass}>
          <Tone name={names.waits} className={cx(waitingSurface, waitingEdge)} />
          <li className="flex items-center gap-2 text-sm">
            <WaitingDot />
            <WaitingText>{names.waits}</WaitingText>
          </li>
        </ul>
      </Group>
      <Group title={titles.signals}>
        <ul className={gridClass}>
          <Tone name={names.success} className="bg-success-soft text-success" />
          <Tone name={names.warning} className="bg-warning-soft text-warning" />
          <Tone name={names.danger} className="bg-danger-soft text-danger" />
          <Tone name={names.info} className="bg-info-soft text-info" />
        </ul>
      </Group>
      <Group title={titles.agents} text={colours.agentsText}>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
          {(Object.keys(colours.agents) as SealId[]).map((seal) => (
            <li key={seal} className="flex items-center gap-3">
              <Seal agent={seal} />
              {colours.agents[seal]}
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

const SIZES = [
  ['text-2xl font-bold', type.sizes.xxl],
  ['text-xl font-bold', type.sizes.xl],
  ['text-lg font-bold', type.sizes.lg],
  ['text-md', type.sizes.md],
  ['text-sm', type.sizes.sm],
  ['text-xs', type.sizes.xs],
] as const;

const Type = () => (
  <div className="grid gap-8">
    <ul className="divide-y divide-border">
      {SIZES.map(([size, about]) => (
        <li key={size} className="grid gap-1 py-3 sm:grid-cols-[1fr_16rem] sm:items-baseline">
          <span className={size}>{type.sample}</span>
          <span className="text-sm text-secondary">{about}</span>
        </li>
      ))}
    </ul>
    <div>
      <p className="text-md">
        <Rich t={fa} text={type.mixed} />
      </p>
      <p className="text-sm text-secondary">{type.mixedText}</p>
    </div>
  </div>
);

const Shape = () => (
  <div className="grid gap-6">
    <ul className="grid gap-3 sm:grid-cols-3">
      <li className="rounded-sm border border-field-border p-4">{shape.corners.sm}</li>
      <li className="rounded-md border border-field-border p-4">{shape.corners.md}</li>
      <li className="rounded-lg border border-field-border p-4">{shape.corners.lg}</li>
    </ul>
    <ul className="grid max-w-prose list-disc gap-2 ps-6">
      <li>{shape.target}</li>
      <li>{shape.space}</li>
      <li>{shape.motion}</li>
      <li>{shape.shadow}</li>
    </ul>
  </div>
);

function Parts() {
  const [pressed, setPressed] = useState<string>();
  const press = (name: string) => () => setPressed(name);
  return (
    <div className="grid gap-10">
      <Group title={parts.buttons} text={parts.buttonsText}>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={press(parts.primary)}>
            {parts.primary}
          </Button>
          <Button onClick={press(parts.secondary)}>{parts.secondary}</Button>
          <Button variant="quiet" onClick={press(parts.quiet)}>
            {parts.quiet}
          </Button>
          <Button variant="danger" onClick={press(parts.danger)}>
            {parts.danger}
          </Button>
          <Button disabled>{parts.disabled}</Button>
        </div>
        <p role="status" className="min-h-6 text-sm">
          {pressed && fill(parts.pressed, fa, { name: pressed })}
        </p>
      </Group>
      <Group title={parts.fields}>
        <div className="grid max-w-md gap-5">
          <TextField name="name" label={parts.name} hint={parts.nameHint} autoComplete="off" />
          <TextField
            kind="phone"
            name="phone"
            label={parts.phone}
            required
            defaultValue={parts.phoneShort}
            error={parts.phoneError}
            autoComplete="off"
          />
          <MoneyField name="amount" label={parts.amount} required defaultValue={toman(1_890_000)} />
          <Switch name="notice" label={parts.notice} defaultChecked />
        </div>
      </Group>
      <Group title={parts.states}>
        <div className="flex flex-wrap gap-3">
          <Badge tone="success">{names.success}</Badge>
          <Badge tone="warning">{names.warning}</Badge>
          <Badge tone="danger">{names.danger}</Badge>
          <Badge tone="info">{names.info}</Badge>
        </div>
      </Group>
      <Group title={parts.meter}>
        <div className="max-w-md">
          <Meter percent={USED} />
        </div>
      </Group>
      <EmptyState title={parts.seen.empty} text={parts.seen.emptyText} />
      <Group title={parts.more}>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <li key={group} className="flex min-h-control items-center">
              <TextLink href={groupHref(group)}>{groups.names[group]}</TextLink>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}
