import type { LogLine } from '@/app/app/audit/log-list';
import type { AuditRow } from '@/lib/audit/search';
import { actionText, changesOf, targetName, type Words } from '@/lib/support/describe';
import { isolateLtr } from '@/lib/text/direction';

/** One line of the log of the platform. A customer has no name here, because we do not keep it. */
export function platformLine(words: Words, row: AuditRow): LogLine {
  const { t, messages, names } = words;
  const kind = { user: 'user', agent: 'agent', system: 'system' }[row.actorType];
  const who =
    names.get(row.actorId) ??
    (kind === 'user'
      ? t('platformSupport.audit.user')
      : t(`support.audit.actors.${(kind ?? 'support') as 'agent' | 'system' | 'support'}`));
  return {
    id: row.id,
    who,
    what:
      actionText(messages, 'platform', row.action) ??
      t('support.audit.unknown', { code: isolateLtr(row.action) }),
    target: targetName(words, row),
    time: row.createdAt,
    changes: changesOf(words, row),
  };
}
