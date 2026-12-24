import { expect, expectTypeOf, it } from 'vitest';
import { createTranslate, type MessageKey, type UiTranslate } from '@/lib/i18n/translate';
import { cleanLine } from '@/lib/text/normalize';
import { messagesOf } from '@/messages';
import * as preview from '@/messages/preview';

const fa = createTranslate<MessageKey>('fa', messagesOf.fa);
const en = createTranslate<MessageKey>('en', messagesOf.en);

/** Every text with its address. All plural forms of one text share the address. */
function texts(node: object, path = ''): [address: string, text: string][] {
  const plural = 'other' in node;
  return Object.entries(node).flatMap(([name, value]) => {
    const address = plural ? path : `${path}.${name}`;
    return typeof value === 'string'
      ? [[address, value] as [string, string]]
      : texts(value, address);
  });
}
const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const byAddress = (messages: object) =>
  Object.fromEntries(texts(messages).map(([address, text]) => [address, names(text)]));

it('has the same keys and parameters in every language', () => {
  expect(texts(messagesOf.fa).length).toBeGreaterThan(50);
  expect(byAddress(messagesOf.en)).toEqual(byAddress(messagesOf.fa));
});

it('fills parameters, with the digits of the language', () => {
  expect(fa('ui.money.toman', { amount: '۱۲' })).toBe('۱۲ تومان');
  expect(fa('ui.form.problems', { count: 12 })).toBe('۱۲ مورد باید درست شود.');
  expect(en('ui.form.problems', { count: 1 })).toBe('1 thing needs a fix.');
  expect(en('ui.form.problems', { count: 0 })).toBe('0 things need a fix.');
});

it('refuses unknown keys and missing parameters, in types and when running', () => {
  // @ts-expect-error there is no such key
  expect(() => fa('ui.nothing')).toThrow('Unknown message key');
  // @ts-expect-error a group is not a text
  expect(() => fa('ui.nav')).toThrow('Unknown message key');
  // @ts-expect-error the amount is missing
  expect(() => fa('ui.money.toman', {})).toThrow('needs {amount}');
  // The full translator also fits where only the "ui" texts are needed.
  expectTypeOf(fa).toExtend<UiTranslate>();
});

it('Persian texts are written well', () => {
  for (const [address, text] of [...texts(messagesOf.fa), ...texts(preview)]) {
    expect(text, `${address}: Arabic letters, double spaces or loose half-spaces`).toBe(
      cleanLine(text),
    );
    expect(text, `${address}: digits must be Persian`).not.toMatch(/[0-9\u0660-\u0669]/);
    expect(text, `${address}: a half-space is missing`).not.toMatch(
      /(^|\s)(ن?می) |\S (ها|های|هایی)(\s|$)/,
    );
  }
});
