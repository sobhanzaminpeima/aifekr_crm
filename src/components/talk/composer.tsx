'use client';

import { SendHorizontal, Undo2 } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Seal, type AgentInfo } from '@/components/agents/seal';
import { waitingEdge, waitingSurface, WaitingText } from '@/components/agents/waiting';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { mixed } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';

type AnsweringProps = {
  agent: AgentInfo;
  /** `draft`: the agent has written, a person decides. */
  who: 'you' | 'agent' | 'draft';
  busy?: boolean;
  /** True: the person takes over. False: the agent answers again. Without it there is no choice. */
  onChange?: (mine: boolean) => void;
  className?: string;
};

/** Always clear: does the agent answer, or a person? With one button to change it. */
export function Answering({ agent, who, busy, onChange, className }: AnsweringProps) {
  const t = useT();
  const name = { agent: agent.name };
  const mine = who === 'you';
  return (
    <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-sm', className)}>
      {!mine && <Seal agent={agent.seal} size="sm" />}
      <p className="min-w-0 flex-1 text-secondary">
        {mine && t('ui.talk.mine')}
        {who === 'agent' && t('ui.talk.answering', name)}
        {who === 'draft' && t('ui.talk.draftFor', name)}
      </p>
      {onChange && (
        <Button busy={busy} onClick={() => onChange(!mine)}>
          {mine ? t('ui.talk.giveBack', name) : t('ui.talk.takeOver')}
        </Button>
      )}
    </div>
  );
}

export type ComposerProps = {
  value: string;
  onWrite: (text: string) => void;
  onSend: () => void;
  /** Set while the text comes from the agent, perhaps with changes. */
  draft?: { agent: AgentInfo; edited: boolean; why?: ReactNode; onDiscard: () => void };
  /** Set after a draft was put aside: brings it back. */
  onRestore?: () => void;
  /** The agent did not know the answer and says why. */
  unsure?: { agent: AgentInfo; why: ReactNode };
  busy?: boolean;
  problem?: string;
  /** How the box looks: a sheet with space, a tight bar, or a paper of the agent. */
  look?: 'sheet' | 'bar' | 'paper';
  field?: Omit<ComponentProps<'textarea'>, 'value' | 'onChange'>;
};

/**
 * The place to write. The draft of the agent is already in it: send, change or put aside. The state
 * comes from useComposer(). Enter makes a new line and Ctrl+Enter sends, so nothing leaves by
 * mistake.
 */
export function Composer(props: ComposerProps) {
  const { value, draft, unsure, onRestore, busy, problem, look = 'bar', field } = props;
  const t = useT();
  const id = useId();
  const looks = {
    sheet: cx(
      'gap-3 rounded-md bg-surface-1 p-4',
      draft ? cx('rounded-s-none', waitingEdge) : 'border border-border',
    ),
    bar: cx(
      'gap-2 border-t border-border px-3 py-3 @4xl:px-8',
      draft ? waitingSurface : 'bg-surface-1',
    ),
    paper: cx(
      'gap-3 rounded-lg border border-border bg-surface-1 p-4 shadow-float',
      draft && cx('rounded-s-none', waitingEdge),
    ),
  };
  return (
    <form
      className={cx('grid', looks[look])}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) props.onSend();
      }}
    >
      {unsure && (
        <div className="flex items-start gap-2.5 text-sm">
          <Seal agent={unsure.agent.seal} size="sm" />
          <p>
            {t('ui.talk.unsure')} <span className="text-secondary">{mixed(unsure.why)}</span>
          </p>
        </div>
      )}
      {onRestore && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-secondary">{t('ui.talk.discarded')}</p>
          <Button onClick={onRestore}>
            <Undo2 aria-hidden />
            {t('ui.undo')}
          </Button>
        </div>
      )}
      <label htmlFor={id} className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
        {draft ? (
          <>
            {look === 'paper' && <Seal agent={draft.agent.seal} size="sm" />}
            <WaitingText>{t('ui.talk.draft', { agent: draft.agent.name })}</WaitingText>
            {draft.edited && (
              <span className="font-normal text-secondary">({t('ui.talk.edited')})</span>
            )}
          </>
        ) : (
          t('ui.talk.write')
        )}
      </label>
      <textarea
        rows={draft ? 3 : 2}
        {...field}
        id={id}
        value={value}
        onChange={(event) => props.onWrite(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        aria-keyshortcuts="Control+Enter"
        placeholder={t('ui.talk.writeHint')}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        className={cx(
          'field-sizing-content max-h-44 w-full resize-none rounded-md bg-surface-1 text-md placeholder:text-muted @4xl:max-h-60',
          look === 'sheet' && draft ? 'py-1' : 'border border-field-border px-3 py-2',
        )}
      />
      {problem && (
        <p id={`${id}-problem`} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {draft?.why && (
        <p className="text-sm text-secondary">
          <strong className="font-medium text-primary">{t('ui.slip.why')}</strong>{' '}
          {mixed(draft.why)}
        </p>
      )}
      <div
        className={cx(
          'flex flex-wrap gap-2',
          look !== 'bar' &&
            'tall:sticky bottom-(--frame-bottom) border-t border-border bg-surface-1 py-3 @4xl:static @4xl:border-t-0 @4xl:py-0',
        )}
      >
        <Button type="submit" variant="primary" busy={busy} className="min-w-28">
          <SendHorizontal aria-hidden className="rtl:-scale-x-100" />
          {t('ui.talk.send')}
        </Button>
        {draft && (
          <Button variant="quiet" onClick={draft.onDiscard}>
            {t('ui.talk.discard')}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Stands in place of the composer for a person who may read but not answer. */
export function CannotAnswer() {
  const t = useT();
  return (
    <p className="border-t border-border bg-surface-1 px-3 py-4 text-sm text-secondary @4xl:px-8">
      {t('ui.talk.notAllowed')}
    </p>
  );
}
