import { FileText } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import type { FormResult } from '@/components/ui/form';
import type { Translate } from '@/lib/i18n/translate';
import type { ThreadPage, ThreadRow } from '@/lib/talk';
import { TalkForm } from './talk-form';

type When = (at: Date) => ReactNode;

export const talkTexts = (t: Translate, send = t('talk.send')) => ({
  text: t('talk.text'),
  file: t('talk.file'),
  fileHint: t('talk.fileHint'),
  send,
  sent: t('talk.sent'),
});

export function ThreadList({
  rows,
  href,
  when,
  t,
}: {
  rows: readonly (ThreadRow & { with?: ReactNode })[];
  href: (id: string) => string;
  when: When;
  t: Translate;
}) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <span className="grid min-w-0 gap-0.5">
            <TextLink
              href={href(row.id)}
              className={cx('wrap-anywhere', row.unread > 0 && 'font-bold')}
            >
              {row.subject}
            </TextLink>
            <span className="flex flex-wrap gap-x-3 text-sm text-secondary">
              {row.with && <span className="wrap-anywhere">{row.with}</span>}
              {when(row.lastAt)}
            </span>
          </span>
          <span className="flex flex-wrap gap-2">
            {row.unread > 0 && <Badge tone="info">{t('talk.unread', { count: row.unread })}</Badge>}
            {row.status === 'closed' ? (
              <Badge>{t('talk.closed')}</Badge>
            ) : (
              row.isMyTurn && <Badge tone="warning">{t('talk.myTurn')}</Badge>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The messages in order, and a form for the answer. `answer` missing: it can only be read. */
export function Thread({
  found: { messages },
  mine,
  when,
  t,
  answer,
}: {
  found: ThreadPage;
  mine: 'us' | 'them';
  when: When;
  t: Translate;
  answer?: (data: FormData) => Promise<FormResult>;
}) {
  return (
    <div className="grid gap-8">
      <ol className="grid gap-4">
        {messages.map(({ id, side, authorName, text, createdAt, readAt, file }) => (
          <li
            key={id}
            className={cx(
              'grid max-w-prose gap-2 rounded-md px-4 py-3',
              side === mine ? 'bg-surface-2' : 'border border-border',
            )}
          >
            <p className="flex flex-wrap justify-between gap-x-4 text-sm text-secondary">
              <strong className="font-medium">{side === mine ? t('talk.you') : authorName}</strong>
              {when(createdAt)}
            </p>
            <p className="wrap-anywhere whitespace-pre-line">{text}</p>
            {file && (
              <p className="flex items-start gap-2 text-sm">
                <FileText aria-hidden className="size-5 shrink-0" />
                <span className="grid min-w-0">
                  <bdi className="wrap-anywhere">{file.name}</bdi>
                  <span className="text-secondary">
                    {t(`talk.fileStates.${file.state as 'quarantine'}`)}
                  </span>
                </span>
              </p>
            )}
            {side === mine && (
              <p className="text-xs text-secondary">{t(readAt ? 'talk.read' : 'talk.notRead')}</p>
            )}
          </li>
        ))}
      </ol>
      {answer ? (
        <section className="grid max-w-prose gap-4" aria-label={t('talk.answer')}>
          <h2 className="text-lg">{t('talk.answer')}</h2>
          <TalkForm action={answer} texts={talkTexts(t)} />
        </section>
      ) : (
        <p className="text-sm text-secondary">{t('talk.over')}</p>
      )}
    </div>
  );
}
