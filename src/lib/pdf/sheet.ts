import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { directionOfText } from '@/lib/text/direction';
import { visualRuns, type Direction } from './bidi';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 42;
const FOOT = 34;
const MOST_SIGNS = 1_000;
export const INK = '#1f2421';
export const PALE = '#5c645f';
export const RULE = '#cfd4d0';
export const FILL = '#f1f3f1';

export type Say = {
  size?: number;
  color?: string;
  bold?: boolean;
  align?: 'start' | 'center' | 'end';
  /** Of the text. Without it, the one of its own letters. */
  dir?: Direction;
};

let font: Promise<Buffer> | undefined;
const loadFont = () =>
  (font ??= readFile(join(process.cwd(), 'src/styles/fonts/vazirmatn-regular.ttf')));

/** A4 pages for texts in both directions. Places are counted from the side where reading begins. */
export class Sheet {
  readonly width = PAGE.width - 2 * MARGIN;
  /** How far down the page is filled. */
  y = MARGIN;
  private readonly chunks: Buffer[] = [];
  private readonly done: Promise<Buffer>;
  private readonly widths = new Map<string, number>();

  private constructor(
    private readonly doc: PDFKit.PDFDocument,
    readonly dir: Direction,
  ) {
    this.done = new Promise((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => this.chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(this.chunks)));
      doc.on('error', reject);
    });
  }
  static async open(dir: Direction, title: string, date: Date): Promise<Sheet> {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      bufferPages: true,
      // The type of this option knows only names of fonts, but the program takes the file itself.
      font: (await loadFont()) as unknown as string,
      lang: dir === 'rtl' ? 'fa' : 'en',
      displayTitle: true,
      info: { Title: title, CreationDate: date },
    });
    return new Sheet(doc, dir);
  }

  private clean(text: string): string {
    // A sign that the font does not have would be an empty box.
    const { font: face } = (this.doc as unknown as { _font: { font: Face } })._font;
    return [...text.replace(/[\t\u00a0]/g, ' ')]
      .filter((sign) => sign >= ' ' && face.hasGlyphForCodePoint(sign.codePointAt(0)!))
      .join('');
  }
  /** A Persian name on an English page keeps the order of its own words. */
  private dirOf = (text: string): Direction => directionOfText(text) ?? this.dir;
  private measure(part: string, size: number): number {
    const key = `${size} ${part}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      this.doc.fontSize(size);
      width = this.doc.widthOfString(part, { features: ['kern'] });
      this.widths.set(key, width);
    }
    return width;
  }
  private widthOf(line: string, size: number, dir: Direction): number {
    return visualRuns(line, dir).reduce((sum, run) => sum + this.measure(run, size), 0);
  }

  /** The text in lines that are not wider than this. */
  wrap(text: string, width: number, size: number, dir = this.dirOf(text)): string[] {
    return this.paragraphs(text).flatMap((paragraph) => {
      const lines: string[] = [];
      let line = '';
      let filled = 0;
      const space = this.measure(' ', size);
      for (let word of paragraph.split(' ')) {
        let wide = this.wordWidth(word, size, dir);
        if (line && filled + space + wide > width) {
          lines.push(line);
          line = '';
          filled = 0;
        }
        // One word that is longer than a line is cut.
        while (wide > width && word.length > 1) {
          const count = this.fitting(word, width, size, dir);
          if (count >= word.length) break;
          lines.push(word.slice(0, count));
          word = word.slice(count);
          wide = this.wordWidth(word, size, dir);
        }
        filled += (line ? space : 0) + wide;
        line = line ? `${line} ${word}` : word;
      }
      return [...lines, line];
    });
  }
  /** No line holds so many signs, so the shaper never gets a whole page as one word. */
  private wordWidth = (word: string, size: number, dir: Direction): number =>
    word.length > MOST_SIGNS ? Infinity : this.widthOf(word, size, dir);
  /** How many signs of a word fill a line. Each sign is measured alone, so the work stays small. */
  private fitting(word: string, width: number, size: number, dir: Direction): number {
    let count = 0;
    let filled = 0;
    for (const sign of word.slice(0, MOST_SIGNS)) {
      filled += this.measure(sign, size);
      if (count > 0 && filled > width) break;
      count += sign.length;
    }
    // Joined letters are rarely wider than single ones.
    while (count > 2 && this.widthOf(word.slice(0, count), size, dir) > width)
      count = Math.floor(count * 0.9);
    return count;
  }
  private paragraphs(text: string): string[] {
    return text.split(/\r?\n/).map((one) => this.clean(one).trim());
  }

  /** Draws lines that `wrap` has made. `at` is the distance from the side where reading begins. */
  draw(lines: readonly string[], at: number, y: number, width: number, say: Say = {}): number {
    const { size = 10, color = INK, bold = false, align = 'start' } = say;
    const dir = say.dir ?? this.dirOf(lines.join(' '));
    const height = lineHeight(size);
    const isRight = (align === 'end') !== (this.dir === 'rtl');
    const box = this.dir === 'rtl' ? PAGE.width - MARGIN - at - width : MARGIN + at;
    lines.forEach((line, index) => {
      const runs = visualRuns(line, dir);
      const wide = runs.reduce((sum, run) => sum + this.measure(run, size), 0);
      let x = align === 'center' ? box + (width - wide) / 2 : isRight ? box + width - wide : box;
      this.doc.fontSize(size).fillColor(color);
      // Only one weight of the font is on board. A thin line around the letters makes the other.
      if (bold) this.doc.lineWidth(size * 0.028).strokeColor(color);
      for (const run of runs) {
        this.doc.text(run, x, y + index * height, {
          lineBreak: false,
          features: ['kern'],
          ...(bold ? { fill: true, stroke: true } : {}),
        });
        x += this.measure(run, size);
      }
    });
    return lines.length * height;
  }

  /** A paragraph over the whole width that may go on to the next page. */
  say(text: string, options: Say & { gap?: number; auto?: boolean } = {}): void {
    const { size = 10, gap = 4, auto = false, ...rest } = options;
    for (const paragraph of text.split(/\r?\n/)) {
      const dir = (auto ? directionOfText(paragraph) : undefined) ?? rest.dir ?? this.dir;
      // A paragraph in the other direction begins on its own side.
      const align = rest.align ?? (dir === this.dir ? 'start' : 'end');
      for (const line of this.wrap(paragraph, this.width, size, dir)) {
        this.room(lineHeight(size));
        this.y += this.draw([line], 0, this.y, this.width, { ...rest, size, dir, align });
      }
    }
    this.y += gap;
  }

  /** Goes on to a new page when this does not fit any more. */
  room(height: number, onNew?: () => void): void {
    if (this.y + height <= PAGE.height - MARGIN - FOOT) return;
    this.doc.addPage({ size: 'A4', margin: 0 });
    this.y = MARGIN;
    onNew?.();
  }
  rule(color = RULE): void {
    this.doc
      .moveTo(MARGIN, this.y)
      .lineTo(PAGE.width - MARGIN, this.y)
      .lineWidth(0.7)
      .strokeColor(color)
      .stroke();
  }
  fill(at: number, y: number, width: number, height: number, color = FILL): void {
    const x = this.dir === 'rtl' ? PAGE.width - MARGIN - at - width : MARGIN + at;
    this.doc.rect(x, y, width, height).fill(color);
  }

  /** Writes the same line at the foot of every page and closes the file. */
  async end(foot: (page: number, pages: number) => [start: string, end: string]): Promise<Buffer> {
    const { count } = this.doc.bufferedPageRange();
    for (let page = 0; page < count; page += 1) {
      this.doc.switchToPage(page);
      const y = PAGE.height - MARGIN - 12;
      const [start, end] = foot(page + 1, count);
      const half = this.width / 2;
      const first = this.wrap(start, this.width * 0.75, 8).slice(0, 1);
      this.draw(first, 0, y, this.width * 0.75, { size: 8, color: PALE });
      this.draw([this.clean(end)], half, y, half, { size: 8, color: PALE, align: 'end' });
    }
    this.doc.end();
    return this.done;
  }
}
type Face = { hasGlyphForCodePoint: (code: number) => boolean };
export const lineHeight = (size: number): number => size * 1.75;
