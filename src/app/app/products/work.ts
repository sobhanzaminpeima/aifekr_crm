import { refresh } from 'next/cache';
import { notFound, redirect, unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import type { MessageKey, Translate } from '@/lib/i18n/translate';
import { parseMoney, type CurrencyCode } from '@/lib/money';
import { reportError } from '@/lib/report';
import { toLatinDigits } from '@/lib/text/digits';
import { messagesOf } from '@/messages';

// What the server actions of the shop share. The services decide who may do what.

/** One field of a form is wrong. */
export class FieldProblem extends Error {
  constructor(
    readonly field: string,
    readonly key: MessageKey,
    /** For a text that needs more than its key. */
    readonly text?: (t: Translate) => string,
  ) {
    super(field);
  }
}

/** Reads the fields of a form. What a service gets is checked there once more. */
export function reader(data: FormData) {
  const text = (name: string) => {
    const value = data.get(name);
    return typeof value === 'string' ? value.trim().slice(0, 10_000) : '';
  };
  const count = (name: string) => {
    const plain = toLatinDigits(text(name)).replace(/[\u066c\u060c,\s]/g, '');
    if (!/^\d{1,7}$/.test(plain)) throw new FieldProblem(name, 'shop.problems.number');
    return Number(plain);
  };
  const money = (name: string, currency: CurrencyCode) => {
    const result = parseMoney(text(name), currency);
    if (!result.ok) throw new FieldProblem(name, 'shop.problems.amount');
    return result.money.amount;
  };
  /** «۱۲٫۵» → 1250 hundredths of a percent. */
  const percent = (name: string) => {
    const plain = toLatinDigits(text(name)).replace(/[%\u066a\s]/g, '');
    const parts = /^(-?)(\d{1,4})(?:[.\u066b/](\d{1,2}))?$/.exec(plain);
    if (!parts) throw new FieldProblem(name, 'shop.problems.percent');
    const value = Number(parts[2]) * 100 + Number((parts[3] ?? '').padEnd(2, '0'));
    return parts[1] ? -value : value;
  };
  return {
    text,
    count,
    money,
    percent,
    /** A code that a person may have typed with Persian digits. */
    code: (name: string) => toLatinDigits(text(name)) || null,
    has: (name: string) => data.has(name),
    many: (name: string) => data.getAll(name).filter((one) => typeof one === 'string'),
    mayBe: <T>(name: string, read: (name: string) => T): T | null =>
      text(name) ? read(name) : null,
    revision: () => ({ id: text('id'), version: Number(text('version')) }),
  };
}
export type Reader = ReturnType<typeof reader>;

const FIXED: Record<string, MessageKey> = {
  'access.denied': 'ui.noPermission.title',
  not_found: 'business.problems.not_found',
  'module.off': 'business.problems.module_off',
  'crm.conflict': 'crm.conflict',
};
/** The text for an expected problem, or null for one that nobody has expected. */
export function problemText(error: unknown, t: Translate): string | null {
  if (error instanceof AppError && error.code === 'limit.reached') return t('pilot.problems.limit');
  if (error instanceof z.ZodError) return t('shop.problems.invalid');
  if (!(error instanceof AppError)) return null;
  const fixed = FIXED[error.code];
  if (fixed) return t(fixed);
  const [area, reason = ''] = error.code.split('.');
  if (area === 'shop' && Object.hasOwn(messagesOf.fa.shop.problems, reason))
    return t(`shop.problems.${reason}` as MessageKey);
  const money = area === 'invoice' ? reason : `${area}_${reason}`;
  if (Object.hasOwn(messagesOf.fa.invoice.problems, money))
    return t(`invoice.problems.${money}` as MessageKey);
  const known: Record<string, object> = messagesOf.fa.trouble;
  if (Object.hasOwn(known, area!) && Object.hasOwn(known[area!]!, reason))
    return t(`trouble.${error.code}` as MessageKey);
  if (error.code === 'crm.invalid') return t('shop.problems.invalid');
  return area === 'import' ? t('shop.problems.file') : null;
}

type Work = (scope: TenantScope, t: Translate) => Promise<string | FormResult | void>;

/**
 * Runs one action of the shop as the signed-in person. A text that comes back is the page to go to;
 * without one the page is only new.
 */
export async function shopWork(business: string, work: Work): Promise<FormResult> {
  if (!isForPilot()) notFound();
  return memberWork(business, work);
}

/**
 * The same for what has nothing to do with the pilot, such as the subscription. `provePage`: where to
 * come back to after showing who it is, for work that needs that.
 */
export async function memberWork(
  business: string,
  work: Work,
  provePage?: string,
): Promise<FormResult> {
  const member = await requireMember();
  const t = await getT();
  if (member.businessId !== business) return { message: t('ui.noPermission.title') };
  let answer: string | FormResult | void;
  try {
    answer = await withTenant(
      { businessId: business, actor: { type: 'user', id: member.person.userId } },
      (scope) => work(scope, t),
    );
  } catch (error) {
    unstable_rethrow(error);
    if (provePage && error instanceof AppError && error.code === 'proof.needed')
      redirect(withNext('/app/account/prove', provePage));
    if (error instanceof FieldProblem)
      return { errors: { [error.field]: error.text?.(t) ?? t(error.key) } };
    const message = problemText(error, t);
    if (message) return { message };
    await reportError(error, 'shop.action');
    return { message: t('ui.form.failed') };
  }
  if (typeof answer === 'string') redirect(answer);
  if (answer) return answer;
  refresh();
  return {};
}

/** The same for a component that shows one text beside its button. */
export async function shopAnswer(business: string, work: Work): Promise<string | void> {
  const { message, errors } = await shopWork(business, work);
  return message ?? Object.values(errors ?? {})[0];
}
