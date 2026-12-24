import { readFileSync } from 'node:fs';
import type { ImportSettings } from '@/lib/import';

export const settings: ImportSettings = { today: '2026-12-23', country: 'IR', currency: 'IRR' };

export const fixture = (name: string): Uint8Array =>
  readFileSync(`${import.meta.dirname}/../../fixtures/import/${name}`);

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The same bytes in pieces, so that letters, quotes and line breaks are cut in the middle. */
export function* pieces(bytes: Uint8Array, size: number): Generator<Uint8Array> {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}

export async function all<T>(source: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of source) items.push(item);
  return items;
}

export async function textOf(source: AsyncIterable<Uint8Array>): Promise<string> {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(Buffer.concat(await all(source)));
}

/** Windows-1256, written with the table of the decoder itself. */
export function windows1256(text: string): Uint8Array {
  const table = new Map<string, number>();
  for (let byte = 0; byte < 256; byte++) {
    table.set(new TextDecoder('windows-1256').decode(Uint8Array.of(byte)), byte);
  }
  return Uint8Array.from(text, (letter) => {
    const byte = table.get(letter);
    if (byte === undefined) throw new Error(`Not in Windows-1256: ${letter}`);
    return byte;
  });
}

export function utf16(text: string, order: 'le' | 'be'): Uint8Array {
  const bytes = Buffer.from(text, 'utf16le');
  return order === 'be' ? bytes.swap16() : bytes;
}
