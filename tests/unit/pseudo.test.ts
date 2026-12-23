import { expect, it } from 'vitest';
import { PSEUDO_COOKIE, pseudoIsOn, pseudoMessages } from '@/lib/i18n/pseudo';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { messagesOf } from '@/messages';

it('makes every text longer and marks it, and keeps the parameters', () => {
  const t = createTranslate<MessageKey>('en', pseudoMessages('en'));
  expect(t('ui.close')).toBe('⟦Çlóšé Close⟧');
  expect(t('ui.money.toman', { amount: 'XX' })).toContain('XX tómáñ');
  expect(t('ui.form.problems', { count: 2 })).toMatch(/^⟦2 .+⟧$/);
  const count = (node: object): number =>
    Object.values(node).reduce((n, x) => n + (typeof x === 'string' ? 1 : count(x)), 0);
  const marked = JSON.stringify(pseudoMessages('fa')).match(/"⟦[^"]*⟧"/g);
  expect(marked).toHaveLength(count(messagesOf.fa));
});

it('does nothing on a server for customers', () => {
  const read = (name: string) => (name === PSEUDO_COOKIE ? 'on' : undefined);
  expect(pseudoIsOn(read, { NODE_ENV: 'production' })).toBe(false);
  expect(pseudoIsOn(read, { NODE_ENV: 'production', CRM_SHOWCASE: 'on' })).toBe(true);
  expect(pseudoIsOn(() => undefined, { NODE_ENV: 'development' })).toBe(false);
});
