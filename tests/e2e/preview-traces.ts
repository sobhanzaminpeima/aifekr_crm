import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { messagesOf } from '../../src/messages';
import * as preview from '../../src/messages/preview';
import { PLACE_NAMES, PLACES } from '../../src/preview/areas/names';
import { codes } from '../../src/preview/data';
import productWords from '../../src/lib/shop/product-words.json' with { type: 'json' };

const textsOf = (node: unknown): string[] =>
  typeof node === 'string' ? [node] : Object.values(node as object).flatMap(textsOf);
const ascii = (text: string) =>
  text.replace(/[^\0-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** The longest part of a text without a {name}, because a bundler may cut there. */
const longestPart = (text: string) =>
  text.split(/\{\w+\}/).reduce((one, other) => (other.length > one.length ? other : one));

const production = textsOf(messagesOf).join('\n');
/** Titles of columns that the import of goods knows. Only exactly these say nothing about a prototype. */
const titles = new Set(textsOf(productWords));
const texts = textsOf(preview)
  .map(longestPart)
  .filter((text) => text.length >= 8 && !production.includes(text) && !titles.has(text));

/**
 * What the prototypes and the pages of the shared parts would leave in a build: their texts, data,
 * addresses, files and styles. The parts themselves are in src/components and belong to the product.
 */
export const TRACES: readonly string[] = [
  ...texts,
  ...Object.values(codes),
  '/preview/business/',
  ...PLACE_NAMES.map((place) => PLACES[place].path),
  'app/preview',
  'src/preview',
  'preview.tsx',
  '/preview/',
  '/preview/parts/',
  '/preview/frames/',
  'proto-arrive',
];

/** The traces that are in the files of a folder, each with the first file that has it. */
export function tracesIn(folder: string): { files: number; found: Map<string, string> } {
  const found = new Map<string, string>();
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((name) =>
    join(folder, name).replaceAll('\\', '/'),
  );
  let count = 0;
  for (const file of files) {
    for (const trace of TRACES) if (file.includes(trace)) found.set(trace, file);
    if (!statSync(file).isFile()) continue;
    count++;
    const content = readFileSync(file, 'utf8');
    for (const trace of TRACES) {
      if (found.has(trace)) continue;
      if (content.includes(trace) || content.includes(ascii(trace))) found.set(trace, file);
    }
  }
  return { files: count, found };
}
