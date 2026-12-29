import { gridRows } from './table';
import { Unzip, UnzipInflate, zipSync } from 'fflate';
import readWorkbook, { type DetailedSheet } from 'read-excel-file/universal-single-thread';
import { SaxesParser } from 'saxes';
import { CSV_LIMITS } from './csv';
import type { Cell, Reason, SourceItem } from './types';

class Refusal extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}
function refuse(reason: Reason): never {
  throw new Refusal(reason);
}

const MAX_EXPANDED = 64 * 1024 * 1024;
const MAX_CELLS = 1000000;

// Check coordinates before the reader allocates missing rows or cells. All
// accepted XML stays in memory. No names from the archive become file paths.
function validateXml(bytes: Uint8Array, cost: { cells: number }) {
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parser = new SaxesParser({ xmlns: false });
  let depth = 0,
    row = 0,
    column = 0,
    width = 0;
  parser.on('doctype', () => refuse('file_binary'));
  parser.on('opentag', (tag) => {
    if (++depth > 64) refuse('file_binary');
    const name = tag.name.split(':').at(-1);
    const attrs = tag.attributes;
    if (name === 'Relationship' && attrs.TargetMode?.toLowerCase() === 'external')
      refuse('file_binary');
    if (name === 'row') {
      row = attrs.r === undefined ? row + 1 : Number(attrs.r);
      if (!Number.isSafeInteger(row) || row < 1 || row > CSV_LIMITS.rows) refuse('too_many_rows');
      column = 0;
    } else if (name === 'c') {
      if (attrs.r !== undefined) {
        const match = /^([A-Z]{1,3})([1-9][0-9]{0,6})$/.exec(attrs.r);
        if (!match || Number(match[2]) !== row) refuse('file_binary');
        column = [...match[1]!].reduce(
          (total, letter) => total * 26 + letter.charCodeAt(0) - 64,
          0,
        );
      } else column++;
      if (column > CSV_LIMITS.columns) refuse('too_many_columns');
      width = Math.max(width, column);
      if (++cost.cells > MAX_CELLS) refuse('file_too_large');
    }
    if (width * row > MAX_CELLS) refuse('file_too_large');
  });
  parser.on('closetag', () => {
    depth--;
  });
  parser.write(xml).close();
}

// Ignore the archive's reported sizes for the actual budget. Repackage only
// the checked XML so the reader cannot pick a different entry from the directory.
function boundedWorkbook(bytes: Uint8Array) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  const names = new Set<string>();
  const cost = { cells: 0 };
  let expanded = 0,
    active = 0,
    sheets = 0;
  const archive = new Unzip((file) => {
    const path = file.name;
    if (
      names.has(path) ||
      path.includes('..') ||
      path.includes('\\') ||
      path.startsWith('/') ||
      path.includes('\0')
    )
      refuse('file_binary');
    names.add(path);
    if (names.size > 256 || (file.originalSize ?? 0) > MAX_EXPANDED) refuse('file_too_large');
    if (/\.bin$|vbaProject|macrosheets|externalLinks|embeddings/i.test(path)) refuse('file_binary');
    if (
      !/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml))$/.test(
        path,
      )
    )
      return;
    if (path.startsWith('xl/worksheets/') && ++sheets > 16) refuse('file_too_large');
    const parts: Uint8Array[] = [];
    active++;
    file.ondata = (error, chunk, last) => {
      if (error) throw error;
      expanded += chunk.length;
      if (expanded > MAX_EXPANDED) refuse('file_too_large');
      parts.push(chunk.slice());
      if (last) {
        const xml = Buffer.concat(parts);
        validateXml(xml, cost);
        entries[path] = xml;
        active--;
      }
    };
    file.start();
  });
  archive.register(UnzipInflate);
  for (let at = 0; at < bytes.length; at += 4096)
    archive.push(bytes.subarray(at, at + 4096), at + 4096 >= bytes.length);
  if (active || !sheets || !entries['xl/workbook.xml'] || !entries['[Content_Types].xml'])
    refuse('file_binary');
  return zipSync(entries, { level: 0 });
}

function rowsOf({ cells, mergedCells }: DetailedSheet<string>): SourceItem[] {
  const rows: SourceItem[] = cells.map((line, i) => {
    const row = i + 1;
    const values: Cell[] = line.map((cell) => {
      const value = cell?.value ?? null;
      if (value instanceof Date) return value.toISOString().slice(0, 10);
      return value;
    });
    const formula = line.findIndex((cell) => cell?.formula !== undefined);
    if (formula >= 0)
      return { kind: 'refused', reason: 'excel_formula', row, column: formula, cells: values };
    const long = values.findIndex(
      (value) => typeof value === 'string' && value.length > CSV_LIMITS.field,
    );
    if (long >= 0)
      return { kind: 'refused', reason: 'field_too_long', row, column: long, cells: [] };
    return { kind: 'row', row, cells: values };
  });
  const merges = mergedCells.map(([[top, x], [bottom, y]]) => {
    if (
      top < 1 ||
      bottom < top ||
      bottom > CSV_LIMITS.rows ||
      x < 1 ||
      y < x ||
      y > CSV_LIMITS.columns
    )
      refuse('file_binary');
    return { top: top - 1, left: x - 1, bottom: bottom - 1, right: y - 1 };
  });
  const filled = gridRows({
    rows: rows.map((item) => (item.kind === 'row' ? item.cells : [])),
    merges,
  });
  return Array.from(filled, (item, i) => (rows[i]!.kind === 'refused' ? rows[i]! : item));
}

/** The caller can choose a worksheet by its one-based number. Read decimal
 * text directly, never an IEEE-754 approximation of a price or phone. */
export async function readExcel(bytes: Uint8Array, sheet = 1): Promise<SourceItem[]> {
  try {
    if (!bytes.length) refuse('file_empty');
    if (bytes.length > CSV_LIMITS.bytes) refuse('file_too_large');
    const sheets = await readWorkbook<string>(boundedWorkbook(bytes), {
      detailed: true,
      parseNumber: (text) => text,
      trim: false,
    });
    const selected = sheets[sheet - 1];
    if (!selected) refuse('file_binary');
    const rows = rowsOf(selected);
    if (!rows.length) refuse('file_empty');
    return rows;
  } catch (error) {
    return [
      { kind: 'stopped', row: 0, reason: error instanceof Refusal ? error.reason : 'file_binary' },
    ];
  }
}
