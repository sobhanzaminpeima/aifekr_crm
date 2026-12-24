import { createHash } from 'node:crypto';
import type { LeakedRanges } from '@/lib/credentials';

const sha1 = (text: string) => createHash('sha1').update(text).digest('hex').toUpperCase();

/** The service for leaked passwords without a network. It knows only the given passwords. */
export function fakeRanges(...leaked: string[]) {
  const asked: string[] = [];
  const ranges: LeakedRanges = async (prefix) => {
    asked.push(prefix);
    const real = leaked
      .map(sha1)
      .filter((hash) => hash.startsWith(prefix))
      .map((hash) => `${hash.slice(5)}:42`);
    const padding = Array.from({ length: 800 }, (_, i) => `${sha1(`padding ${i}`).slice(5)}:0`);
    return [...real, ...padding].join('\r\n');
  };
  return { ranges, asked };
}
