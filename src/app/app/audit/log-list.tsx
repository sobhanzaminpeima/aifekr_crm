import type { ReactNode } from 'react';
import { DateText, mixed } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { Change } from '@/lib/support/describe';

export type LogLine = {
  id: string;
  who: string;
  what: string;
  /** What it is about, when it has a name. */
  target?: string;
  time: Date;
  changes: Change[];
};

type LogListProps = { t: Translate; zone: string; label: string; lines: readonly LogLine[] };

/** The lines of a log, for the owner of a business and for our own people. */
export const LogList = ({ t, zone, label, lines }: LogListProps) => (
  <ol aria-label={label} className="grid border-t border-border">
    {lines.map((line) => (
      <li key={line.id} className="grid gap-1 border-b border-border py-3">
        <p className="font-medium wrap-anywhere">
          {mixed(line.what)}
          {line.target && (
            <>
              {': '}
              <bdi>{line.target}</bdi>
            </>
          )}
        </p>
        <p className="flex flex-wrap gap-x-3 text-sm text-secondary">
          <bdi className="wrap-anywhere">{line.who}</bdi>
          <DateText value={line.time} zone={zone} t={t} withTime />
        </p>
        {line.changes.length > 0 && <Changes t={t} {...line} />}
      </li>
    ))}
  </ol>
);

function Changes({ t, changes, what }: { t: Translate } & Pick<LogLine, 'changes' | 'what'>) {
  return (
    <details className="text-sm">
      <summary className="min-h-control w-fit cursor-pointer content-center text-accent">
        {t('support.audit.details')}
        <span className="sr-only">{`: ${what}`}</span>
      </summary>
      <dl className="grid gap-2 rounded-md bg-surface-2 p-3">
        {changes.map(({ field, label, before, after }) => (
          <div key={field} className="grid gap-x-3 sm:grid-cols-[10rem_1fr]">
            <dt className="text-secondary">{mixed(label)}</dt>
            <dd className="grid min-w-0 gap-0.5 wrap-anywhere">
              {before !== null && after !== null ? (
                <>
                  <Side name={t('support.audit.before')}>{before}</Side>
                  <Side name={t('support.audit.after')}>{after}</Side>
                </>
              ) : (
                <bdi>{after ?? before}</bdi>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const Side = ({ name, children }: { name: string; children: ReactNode }) => (
  <span>
    <span className="text-secondary">{name}: </span>
    <bdi>{children}</bdi>
  </span>
);
