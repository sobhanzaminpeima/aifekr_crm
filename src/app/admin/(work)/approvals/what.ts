import type { Translate } from '@/lib/i18n/translate';
import type { ShownApproval } from '@/lib/platform/people/approvals';
import { isolateLtr } from '@/lib/text/direction';

type Of = Pick<ShownApproval, 'action' | 'target' | 'targetId' | 'details'>;

/** What happens after a yes, in one sentence. An action without its own sentence is named as it is. */
export function whatHappens(t: Translate, { action, target: name, targetId, details }: Of): string {
  const target = name ?? isolateLtr(targetId);
  if (action === 'staff.make_owner') {
    const { kind } = (details ?? {}) as { kind?: unknown };
    if (kind === 'role') return t('platformPeople.approvals.what.role', { target });
    if (kind === 'open') return t('platformPeople.approvals.what.open', { target });
    if (kind === 'link') return t('platformPeople.approvals.what.link', { target });
  }
  if (action === 'business.close') return t('platformPeople.approvals.what.close', { target });
  if (action === 'business.erase') return t('platformPeople.approvals.what.erase');
  if (action === 'money.refund_large') return t('platformPeople.approvals.what.refund');
  return t('platformPeople.approvals.what.unknown', { action: isolateLtr(action), target });
}

/** Details without an own sentence, so that nobody says yes to something that is not shown. */
export function restOf({ action, details }: Of): [string, string][] {
  if (action === 'staff.make_owner' && Object.keys(details ?? {}).join() === 'kind') return [];
  return Object.entries((details ?? {}) as Record<string, unknown>).map(([name, value]) => [
    name,
    String(value),
  ]);
}
