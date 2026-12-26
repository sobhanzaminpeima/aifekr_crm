import { isEventType, type EventType } from '@/lib/events';
import type { Step } from '@/lib/automation/schema';
import type { MessageKey, Translate } from '@/lib/i18n/translate';
import { formatMoney, money, type CurrencyCode } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { messagesOf } from '@/messages';
import { lengthOf, type Stage } from './draft';

/** What an automation is, in sentences. The page and the history say the same. */
export type Around = { stages: readonly Stage[]; currency: CurrencyCode };

export const eventText = (t: Translate, type: EventType): string =>
  t(`automation.events.${type.replace('.', '_')}` as MessageKey);
export const eventOf = (t: Translate, type: string): string =>
  isEventType(type) ? eventText(t, type) : type;

export function stepText(t: Translate, one: Step, { stages, currency }: Around): string {
  const stage = (id: string) =>
    stages.find((each) => each.id === id)?.name ?? t('automation.says.gone');
  switch (one.do) {
    case 'if': {
      if (one.field === 'still_open') return t('automation.says.still_open');
      const value =
        one.field === 'amount_from' || one.field === 'amount_to'
          ? formatMoney(money(BigInt(one.value), currency), t)
          : one.field === 'stage'
            ? stage(one.value)
            : one.value;
      return t(`automation.says.${one.field}`, { value });
    }
    case 'wait': {
      const { count, unit } = lengthOf(one.minutes);
      const time = t(`automation.says.${unit}`, { count: formatNumber(count, t.locale) });
      return t('automation.says.wait', { time });
    }
    case 'task':
      return one.days === 0
        ? t('automation.says.taskToday', { value: one.title })
        : t('automation.says.task', {
            days: formatNumber(one.days, t.locale),
            value: one.title,
          });
    case 'tell':
      return t(`automation.says.tell_${one.to}`, { value: one.text });
    case 'move':
      return t('automation.says.move', { value: stage(one.stageId) });
    case 'add_tag':
      return t('automation.says.add_tag', { value: one.tag });
    case 'note':
    case 'message':
      return t(`automation.says.${one.do}`, { value: one.text });
  }
}

/** A step of an earlier version, of which only the kind is still known. */
export const plainName = (t: Translate, one: Step['do']): string =>
  one === 'if'
    ? t('automation.fields.label')
    : one === 'wait'
      ? t('automation.builder.addWait')
      : t(`automation.actions.${one}`);

/** Why a run ended. A code without a text of its own gets the general one. */
export function reasonText(t: Translate, reason: string): string {
  const name = reason === 'access.denied' ? 'denied' : reason.replace('automation.', '');
  return Object.hasOwn(messagesOf.fa.automation.runs.reasons, name)
    ? t(`automation.runs.reasons.${name}` as MessageKey)
    : t('automation.runs.reasons.unknown');
}
