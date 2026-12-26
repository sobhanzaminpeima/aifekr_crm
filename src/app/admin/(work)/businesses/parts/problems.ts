import type { Problems } from '@/app/admin/run';
import type { messagesOf } from '@/messages';

type Name = keyof (typeof messagesOf)['fa']['platformBusiness']['problems'];

/** The code of a service, the name of its text, and the field that shows it. */
const TABLE: readonly (readonly [code: string, text: Name, field?: string])[] = [
  ['business.reason', 'reason', 'reason'],
  ['business.already', 'already'],
  ['business.is_closed', 'is_closed'],
  ['business.no_subscription', 'no_subscription'],
  ['business.typed', 'typed', 'typed'],
  ['business.name', 'name', 'name'],
  ['business.branch', 'branch', 'branch'],
  ['business.industry', 'industry', 'industry'],
  ['business.phone', 'phone', 'phone'],
  ['business.owner', 'owner', 'owner'],
  ['business.note_text', 'note_text', 'text'],
  ['business.region', 'region', 'region'],
  ['account.phone', 'phone_any', 'phone'],
  ['account.unknown', 'account_unknown', 'phone'],
  ['account.already', 'already'],
  ['plan.unknown', 'plan_unknown', 'planId'],
  ['plan.retired', 'plan_retired', 'planId'],
  ['plan.no_price', 'plan_no_price', 'price'],
  ['plan.price_choice', 'plan_price_choice', 'price'],
  ['plan.trial_end', 'plan_trial_end', 'endDay'],
  ['plan.limit_value', 'limit_value', 'value'],
  ['plan.name_fa', 'name', 'nameFa'],
  ['plan.name_en', 'name', 'nameEn'],
  ['plan.position', 'position', 'position'],
  ['plan.code', 'plan_code', 'code'],
  ['plan.code_taken', 'plan_code_taken', 'code'],
  ['plan.default_stays', 'plan_default_stays'],
  ['plan.price_currency', 'price_currency', 'currency'],
  ['plan.price_past', 'price_past', 'fromDay'],
  ['plan.price_taken', 'price_taken', 'fromDay'],
  ['flag.name', 'flag_name', 'name'],
  ['flag.taken', 'flag_taken', 'name'],
  ['flag.percent', 'flag_percent', 'percent'],
  ['announcement.titleFa', 'title', 'titleFa'],
  ['announcement.titleEn', 'title', 'titleEn'],
  ['announcement.textFa', 'text', 'textFa'],
  ['announcement.textEn', 'text', 'textEn'],
  ['announcement.end', 'announcement_end', 'endDay'],
  ['announcement.ours', 'announcement_ours', 'textFa'],
  ['announcement.published', 'announcement_published'],
  ['announcement.over', 'announcement_over'],
  ['setting.phone', 'phone_any', 'phone'],
  ['setting.email', 'email', 'email'],
  ['setting.contact_empty', 'contact_empty'],
  ['mass.nobody', 'mass_nobody'],
  ['mass.typed', 'mass_typed', 'typed'],
  ['mass.over', 'mass_over'],
];

export const PROBLEMS: Problems = Object.fromEntries(
  TABLE.map(([code, text, field]) => [
    code,
    { text: (t) => t(`platformBusiness.problems.${text}`), ...(field && { field }) },
  ]),
);
