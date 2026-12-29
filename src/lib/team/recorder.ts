import { parsePhone } from '@/lib/phone';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import words from './terms.json' with { type: 'json' };

export function sensitive(input: string) {
  const text = searchText(input);
  return words.sensitive.some((term) => text.includes(searchText(term)));
}
export function extract(input: string, source: string) {
  const text = toLatinDigits(input.slice(0, 4096));
  if (sensitive(text)) return [];
  const fields: {
    key: 'phone' | 'name' | 'need' | 'budget' | 'next';
    value: string;
    confidence: number;
    source: string;
  }[] = [];
  for (const hit of text.matchAll(/(?:^|[^\d])((?:\+98|0)9\d{9})(?!\d)/g)) {
    const phone = parsePhone(hit[1]!);
    if (phone.ok) fields.push({ key: 'phone', value: phone.e164, confidence: 95, source });
  }
  for (const key of ['name', 'need', 'budget', 'next'] as const) {
    for (const line of text.split(/[\n،,؛;]/)) {
      const parts = line.split(/[:：]/);
      if (parts.length !== 2 || !words[key].some((k) => searchText(k) === searchText(parts[0]!)))
        continue;
      const value = cleanLine(parts[1]!).slice(0, 100);
      if (value)
        fields.push({
          key,
          value,
          confidence: key === 'budget' && !/\d/.test(value) ? 40 : 85,
          source,
        });
    }
  }
  for (const f of fields) if (fields.filter((g) => g.key === f.key).length > 1) f.confidence = 35;
  return fields.slice(0, 12);
}
