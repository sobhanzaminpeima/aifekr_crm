import { strToU8, Zip, ZipDeflate } from 'fflate';

// A small writer for Excel files. Every cell is plain text or a number and never a formula, so
// nothing that a customer wrote can run.

const MAX_CELL = 32_767;
const MAX_ROWS = 1_048_575;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const escape = (text: string) =>
  text
    // XML has no place for these signs at all.
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .slice(0, MAX_CELL)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function cell(value: unknown): string {
  if (value === null || value === undefined) return '<c/>';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c><v>${value}</v></c>`;
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `<c t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
}

type Row = Record<string, unknown>;

/** A ZIP that gives its pieces as they come. After `zip.end()` the last ones come only with `whole`. */
export function openZip(out: (piece: Uint8Array) => void) {
  const zip = new Zip();
  const whole = new Promise<void>((resolve, reject) => {
    zip.ondata = (error, piece, isLast) => {
      if (error) return reject(error);
      out(piece);
      if (isLast) resolve();
    };
  });
  return { zip, whole };
}

/**
 * Writes a book piece by piece, so that a large business never stands in the memory as a whole. All
 * rows of one sheet have the same columns, the ones of the first row.
 */
export function createBook(out: (piece: Uint8Array) => void) {
  const { zip, whole } = openZip(out);
  const names: string[] = [];
  const open = (path: string, xml: string, last = false) => {
    const file = new ZipDeflate(path);
    zip.add(file);
    file.push(strToU8(HEAD + xml), last);
    return file;
  };
  return {
    sheet(name: string) {
      const path = `xl/worksheets/sheet${names.push(name)}.xml`;
      const file = open(path, `<worksheet xmlns="${MAIN}"><sheetData>`);
      let columns: string[] | undefined;
      let count = 0;
      const add = (lines: unknown[][]) =>
        file.push(strToU8(lines.map((line) => `<row>${line.map(cell).join('')}</row>`).join('')));
      return {
        add(rows: readonly Row[]) {
          if (!columns && rows[0]) add([(columns = Object.keys(rows[0]))]);
          const kept = rows.slice(0, MAX_ROWS - count);
          count += kept.length;
          add(kept.map((row) => columns!.map((key) => row[key])));
        },
        end() {
          file.push(strToU8('</sheetData></worksheet>'), true);
        },
      };
    },
    end(): Promise<void> {
      const list = names.map((name, i) => ({ name: escape(name).slice(0, 31), id: i + 1 }));
      open(
        'xl/workbook.xml',
        `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${list
          .map(({ name, id }) => `<sheet name="${name}" sheetId="${id}" r:id="rId${id}"/>`)
          .join('')}</sheets></workbook>`,
        true,
      );
      open(
        'xl/_rels/workbook.xml.rels',
        `<Relationships xmlns="${PACKAGE}/relationships">${list
          .map(
            ({ id }) =>
              `<Relationship Id="rId${id}" Type="${REL}/worksheet" Target="worksheets/sheet${id}.xml"/>`,
          )
          .join('')}</Relationships>`,
        true,
      );
      open(
        '_rels/.rels',
        `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        true,
      );
      open(
        '[Content_Types].xml',
        `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${list
          .map(
            ({ id }) =>
              `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="${TYPE}.worksheet+xml"/>`,
          )
          .join('')}</Types>`,
        true,
      );
      zip.end();
      return whole;
    },
  };
}
