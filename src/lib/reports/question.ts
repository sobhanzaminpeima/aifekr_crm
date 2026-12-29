import { searchText } from '@/lib/text/normalize';
import { BY, DATA, MEASURE, RANGE, type Words } from '@/messages/question-words';
import { DATASETS, type Spec } from './spec';

// A question in Persian becomes the same description that the builder makes. These are words and not
// a model: the same question always gives the same report, and nothing leaves this server. A model
// that comes later may only answer with a description, which is checked in the same way.

/** The words of a half-space stand apart, as the lists above write them. */
const plain = (text: string) => ` ${searchText(text.replaceAll('\u200c', ' '))} `;
function pick<T>(text: string, words: Words<T>): T | null {
  for (const [name, list] of words) {
    if (list.some((word) => text.includes(` ${plain(word).trim()}`))) return name;
  }
  return null;
}

/** null: no word says what the question is about. Then the page offers the ready reports. */
export function readQuestion(question: string): Spec | null {
  const text = plain(question.slice(0, 300));
  const dataset = pick(text, DATA);
  if (!dataset) return null;
  const { measures, by } = DATASETS[dataset];
  const fits = <T extends string>(list: readonly string[], one: T | null): one is T =>
    one !== null && list.includes(one);
  const wished = pick(
    text,
    BY.filter(([name]) => fits(by, name)),
  );
  const measure = pick(
    text,
    MEASURE.filter(([name]) => fits(measures, name)),
  );
  const range = pick(text, RANGE) ?? 'thisMonth';
  return {
    dataset,
    measure: measure ?? (fits(measures, 'amount') ? 'amount' : 'count'),
    by: wished ?? (range === 'thisYear' ? 'month' : by.includes('day' as never) ? 'day' : by[0]!),
    range,
  };
}
