import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';
import type { MailingRow } from '@/lib/resellers/messages';
import { formatNumber } from '@/lib/text/digits';

const TONES: Record<string, BadgeTone> = { planned: 'info', sending: 'info', done: 'success' };

/** Messages to several, each with how many have it and how many have read it. */
export function MailingList({
  rows,
  when,
  t,
  actions,
}: {
  rows: readonly MailingRow[];
  when: (at: Date) => ReactNode;
  t: Translate;
  actions: (row: MailingRow) => ReactNode;
}) {
  const number = (value: number) => formatNumber(value, t.locale);
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="grid min-w-0 gap-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium wrap-anywhere">{row.title}</span>
              <Badge tone={TONES[row.state]}>
                {t(`partner.messages.states.${row.state as 'done'}`)}
              </Badge>
            </p>
            <p className="flex flex-wrap gap-x-4 text-sm text-secondary">
              <span>
                {t('partner.messages.progress', {
                  sent: number(row.sent),
                  total: number(row.total),
                  read: number(row.read),
                })}
              </span>
              {when(row.sendAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">{actions(row)}</div>
        </li>
      ))}
    </ul>
  );
}
