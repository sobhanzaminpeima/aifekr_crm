'use client';

import { ArrowLeft, Check, Undo2, X } from 'lucide-react';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { Seal, type AgentInfo } from '@/components/agents/seal';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { mixed, MixedText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';

/*
 * The parts of an approval slip in the order of DESIGN section 5: who and when, the question, the
 * exact result, why, and the buttons. <ApprovalSlip> puts them together and keeps the state.
 */

/** 1. Which agent, and when. */
export function SlipWho({ agent, when }: { agent: AgentInfo; when: ReactNode }) {
  const t = useT();
  const [before, after] = t('ui.slip.from', { agent: '\n' }).split('\n');
  return (
    <p className="flex items-center gap-2.5 text-sm text-secondary">
      <Seal agent={agent.seal} size="sm" />
      <span>
        {before}
        <strong className="font-medium text-primary">{agent.name}</strong>
        {after} · {when}
      </span>
    </p>
  );
}

type SlipAskProps = ComponentProps<'h2'> & { level?: 2 | 3 };

/** 2. One sentence with a verb. It takes the focus when the owner comes back to the question. */
export function SlipAsk({ level = 3, className, ...rest }: SlipAskProps) {
  const Title = level === 2 ? 'h2' : 'h3';
  return <Title {...rest} tabIndex={-1} className={cx('outline-none', className)} />;
}

export type SlipFact = { label: string; value: ReactNode };

/** Large numbers for risky work: how many people, how much money. */
export const SlipFacts = ({ facts, note }: { facts: readonly SlipFact[]; note?: string }) => (
  <div className="grid gap-1">
    <dl className="flex flex-wrap gap-x-5 gap-y-2 @4xl:gap-x-12">
      {facts.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-sm text-secondary">{label}</dt>
          <dd className="text-xl leading-title font-bold @4xl:text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
    {note && <p className="text-sm font-medium">{note}</p>}
  </div>
);

/** 3. The exact result as before → after. */
export const BeforeAfter = ({ before, after }: { before: SlipFact; after: SlipFact }) => (
  <dl className="flex flex-wrap items-center gap-x-6 gap-y-2">
    <div>
      <dt className="text-sm text-secondary">{before.label}</dt>
      <dd className="text-xl text-secondary">{before.value}</dd>
    </div>
    <ArrowLeft aria-hidden className="size-5 text-muted ltr:-scale-x-100" />
    <div>
      <dt className="text-sm text-secondary">{after.label}</dt>
      <dd className="text-xl font-bold">{after.value}</dd>
    </div>
  </dl>
);

/** 4. One line with the reason, and the source one step behind it. */
export function SlipWhy({ why, source }: { why: ReactNode; source?: ReactNode }) {
  const t = useT();
  return (
    <div className="text-sm text-secondary">
      <p>
        <strong className="font-medium text-primary">{t('ui.slip.why')}</strong> {mixed(why)}
      </p>
      {source && (
        <details>
          <summary className="flex min-h-control w-fit items-center underline underline-offset-4">
            {t('ui.slip.source')}
          </summary>
          <div>{mixed(source)}</div>
        </details>
      )}
    </div>
  );
}

type SlipButtonsProps = {
  /** The main verb: بفرست، بساز. Never "OK". */
  yes: string;
  problem?: string;
  busy?: boolean;
  /**
   * On a phone the buttons stay in sight while a long slip scrolls behind them. Only where the slip
   * starts at the top of the page: nobody may approve a text before seeing it.
   */
  docked?: boolean;
  onApprove: () => void;
  onReject: () => void;
  /** Without it there is nothing to edit. */
  onEdit?: () => void;
  /** Set while editing: the way back to the first suggestion. */
  restore?: { label: string; onSelect: () => void };
};

/** 5. The main verb, edit, reject. */
export function SlipButtons(props: SlipButtonsProps) {
  const { yes, problem, busy, docked, onApprove, onReject, onEdit, restore } = props;
  const t = useT();
  return (
    <div
      className={cx(
        'grid gap-2',
        docked &&
          'tall:sticky bottom-(--frame-bottom) -mb-px border-t border-border bg-surface-1 py-3 @4xl:static @4xl:border-t-0 @4xl:py-0',
      )}
    >
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          busy={busy}
          className="min-w-24 @4xl:min-w-28"
          onClick={onApprove}
        >
          {yes}
        </Button>
        {restore && <Button onClick={restore.onSelect}>{restore.label}</Button>}
        {!restore && onEdit && <Button onClick={onEdit}>{t('ui.slip.edit')}</Button>}
        <Button className="min-w-16" onClick={onReject}>
          {t('ui.slip.reject')}
        </Button>
      </div>
    </div>
  );
}

type SlipAgainProps = {
  title: string;
  text: ReactNode;
  yes: string;
  busy?: boolean;
  problem?: string;
  onYes: () => void;
  onNo: () => void;
};

/**
 * The second question of risky work. It is in the same place, so nothing covers the slip, and the
 * focus starts on the harmless answer.
 */
export function SlipAgain({ title, text, yes, busy, problem, onYes, onNo }: SlipAgainProps) {
  const t = useT();
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={title}
      className="arrive grid gap-3 rounded-md border border-field-border bg-surface-1 p-4"
    >
      <p className="text-lg leading-title font-bold">{title}</p>
      <p className="text-sm">{text}</p>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" busy={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button ref={no} onClick={onNo}>
          {t('ui.slip.notYet')}
        </Button>
      </div>
    </div>
  );
}

type SlipResultProps = Omit<ComponentProps<'div'>, 'children'> & {
  yes: boolean;
  topic: string;
  /** What came out of it: «پیام به ۳ مشتری فرستاده شد.» */
  text: ReactNode;
  changed?: boolean;
  busy?: boolean;
  problem?: string;
  /** Only while it can still be taken back. */
  onUndo?: () => void;
};

/** What came out of the decision, and the way back while there is one. It has no lapis edge. */
export function SlipResult(props: SlipResultProps) {
  const { yes, topic, text, changed, busy, problem, onUndo, className, ...rest } = props;
  const t = useT();
  const Icon = yes ? Check : X;
  return (
    <div
      {...rest}
      tabIndex={-1}
      className={cx('arrive flex items-center gap-3 outline-none', className)}
    >
      <Icon aria-hidden className={cx('size-5 shrink-0', yes ? 'text-success' : 'text-muted')} />
      <div className="min-w-0 grow">
        <p className="font-medium">
          <MixedText>{topic}</MixedText>
          {yes && changed && (
            <span className="font-normal text-secondary"> ({t('ui.slip.changed')})</span>
          )}
        </p>
        <p className="text-sm text-secondary">{mixed(text)}</p>
        <p role="alert" className="text-sm text-danger empty:hidden">
          {problem}
        </p>
      </div>
      {onUndo && (
        <Button className="shrink-0" busy={busy} onClick={onUndo}>
          <Undo2 aria-hidden />
          {t('ui.undo')}
        </Button>
      )}
    </div>
  );
}
