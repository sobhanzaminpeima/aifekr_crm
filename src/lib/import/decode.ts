import type { Reason, Source } from './types';

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1256';
export type Decoded = { encoding: Encoding } | { text: string } | { stopped: Reason };

const HEAD = 4096;
const SAMPLE = 65_536;

const join = (parts: readonly Uint8Array[]): Uint8Array => {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};

/** The encoding that the first bytes prove; null: a program, a picture; undefined: not known yet. */
export function fromHead(head: Uint8Array): Encoding | null | undefined {
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) return 'utf-8';
  if (head[0] === 0xff && head[1] === 0xfe) return 'utf-16le';
  if (head[0] === 0xfe && head[1] === 0xff) return 'utf-16be';
  // Zip (also a renamed xlsx) and PDF.
  if (/^(PK\x03\x04|%PDF-)/.test(String.fromCharCode(...head.slice(0, 5)))) return null;
  // UTF-16 without a mark: digits, commas and line breaks have a zero as one of their two bytes.
  const zeros = [0, 0];
  head.forEach((byte, index) => {
    if (byte === 0) zeros[index % 2]! += 1;
  });
  const [even, odd] = zeros as [number, number];
  if (even === 0 && odd === 0) return undefined;
  if (even === 0 && odd > head.length / 40) return 'utf-16le';
  if (odd === 0 && even > head.length / 40) return 'utf-16be';
  return null;
}

/**
 * Persian text in Windows-1256 is almost never valid UTF-8. A UTF-8 file with a few damaged bytes
 * stays UTF-8, and the damaged cells are refused later.
 */
function fromLetters(sample: Uint8Array): Encoding {
  const text = new TextDecoder('utf-8').decode(sample, { stream: true });
  let good = 0;
  let bad = 0;
  for (const letter of text) {
    if (letter === '\ufffd') bad += 1;
    else if (letter > '\u007f') good += 1;
  }
  return bad === 0 || good > bad * 10 ? 'utf-8' : 'windows-1256';
}

/**
 * Bytes to text, piece by piece. Plain ASCII is passed on at once; `encoding` comes when the mark at
 * the start or the first other letters show it.
 */
export async function* decodeText(
  source: Source<Uint8Array>,
  { encoding, maxBytes }: { encoding?: Encoding; maxBytes: number },
): AsyncGenerator<Decoded> {
  let decoder: TextDecoder | undefined;
  let waiting: Uint8Array[] = [];
  let size = 0;
  let total = 0;
  let headDone = false;
  let asciiOnly = true;

  function* start(found: Encoding): Generator<Decoded> {
    decoder = new TextDecoder(found);
    yield { encoding: found };
  }

  function* flush(last: boolean): Generator<Decoded> {
    if (size === 0) return;
    if (!headDone) {
      if (size < HEAD && !last) return;
      const bytes = join(waiting);
      waiting = [bytes];
      headDone = true;
      const found = fromHead(bytes.subarray(0, HEAD));
      if (!encoding && found === null) {
        yield { stopped: 'file_binary' };
        return;
      }
      const known = encoding ?? found;
      if (known) yield* start(known);
    }
    if (!decoder) {
      let bytes = join(waiting);
      if (asciiOnly) {
        const first = bytes.findIndex((byte) => byte > 0x7f);
        const plain = first < 0 ? bytes : bytes.subarray(0, first);
        if (plain.length) yield { text: new TextDecoder('utf-8').decode(plain) };
        bytes = first < 0 ? new Uint8Array() : bytes.slice(first);
        asciiOnly = first < 0;
      }
      waiting = bytes.length ? [bytes] : [];
      size = bytes.length;
      if (asciiOnly || (size < SAMPLE && !last)) return;
      yield* start(fromLetters(bytes));
    }
    const text = decoder!.decode(join(waiting), { stream: true });
    waiting = [];
    size = 0;
    if (text) yield { text };
  }

  for await (const chunk of source) {
    total += chunk.length;
    if (total > maxBytes) {
      yield { stopped: 'file_too_large' };
      return;
    }
    waiting.push(chunk);
    size += chunk.length;
    for (const item of flush(false)) {
      yield item;
      if ('stopped' in item) return;
    }
  }
  if (total === 0) {
    yield { stopped: 'file_empty' };
    return;
  }
  for (const item of flush(true)) {
    yield item;
    if ('stopped' in item) return;
  }
  if (!decoder) yield { encoding: 'utf-8' };
  const rest = decoder?.decode();
  if (rest) yield { text: rest };
}
