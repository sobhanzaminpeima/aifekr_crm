import type { Problems } from '@/app/admin/run';
import type { messagesOf } from '@/messages';
import { PROBLEMS as SHARED } from '../businesses/parts/problems';

type Name = keyof (typeof messagesOf)['fa']['platformResellers']['problems'];
const TABLE: readonly (readonly [code: string, text: Name, field?: string])[] = [
  ['reseller.input', 'input'],
  ['reseller.phone', 'phone', 'phone'],
  ['reseller.elsewhere', 'elsewhere', 'phone'],
  ['reseller.changed', 'changed'],
  ['reseller.terms', 'terms'],
  ['reseller.amount', 'amount', 'amount'],
  ['reseller.no_terms', 'no_terms'],
  ['move.same', 'same', 'toId'],
  ['move.closed', 'closed', 'toId'],
  ['move.waits', 'waits'],
  ['move.over', 'over'],
  ['message.nobody', 'nobody', 'toId'],
  ['mailing.time', 'time', 'time'],
  ['mass.filter', 'filter'],
];
export const PROBLEMS: Problems = {
  ...SHARED,
  ...Object.fromEntries(
    TABLE.map(([code, text, field]) => [
      code,
      { text: (t) => t(`platformResellers.problems.${text}`), ...(field && { field }) },
    ]),
  ),
  'money.over': { text: (t) => t('platformMoney.problems.over') },
  'talk.text': { text: (t) => t('talk.problems.text'), field: 'text' },
  'talk.subject': { text: (t) => t('talk.problems.subject'), field: 'subject' },
  'talk.file': { text: (t) => t('talk.problems.file'), field: 'file' },
  'talk.over': { text: (t) => t('talk.problems.over') },
};
