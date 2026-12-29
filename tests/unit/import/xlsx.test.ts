import { it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { readExcel } from '@/lib/import/xlsx';

function fixture(xml: string, more: Record<string, Uint8Array> = {}) {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="مشتری" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(
      `<styleSheet xmlns="${main}"><cellXfs count="2"><xf numFmtId="0" /><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${main}">${xml}</worksheet>`),
    ...more,
  });
}
it('reads merged company names and Excel dates, preserving decimal text and rejecting formulas', async () => {
  const file = fixture(`<sheetData>
 <row r="1"><c r="A1" t="inlineStr"><is><t>فهرست فروش</t></is></c></row>
 <row r="2"><c r="A2" t="inlineStr"><is><t>شرکت</t></is></c><c r="B2" t="inlineStr"><is><t>نام</t></is></c></row>
 <row r="3"><c r="A3" t="inlineStr"><is><t>نمونه</t></is></c><c r="B3" t="inlineStr"><is><t>مریم</t></is></c><c r="C3"><v>9007199254740993</v></c><c r="D3" s="1"><v>45292</v></c></row>
 <row r="4"><c r="B4" t="inlineStr"><is><t>طناز</t></is></c></row>
 <row r="5"><c r="A5"><f>1+1</f><v>2</v></c></row>
 </sheetData><mergeCells count="2"><mergeCell ref="A1:D1"/><mergeCell ref="A3:A4"/></mergeCells>`);
  const rows = await readExcel(file);
  expect(rows[2]).toMatchObject({
    kind: 'row',
    row: 3,
    cells: ['نمونه', 'مریم', '9007199254740993', '2024-01-01'],
  });
  expect(rows[3]).toMatchObject({ kind: 'row', row: 4, copied: new Set([0]) });
  expect(rows[3]?.kind === 'row' && rows[3].cells.slice(0, 2)).toEqual(['نمونه', 'طناز']);
  expect(rows[4]).toMatchObject({ kind: 'refused', reason: 'excel_formula', column: 0 });
});
it('bounds the input before allocating the sheet and refuses macro archives and malformed XML', async () => {
  for (const file of [
    new Uint8Array([1, 2, 3]),
    fixture('<sheetData/>', { 'xl/vbaProject.bin': new Uint8Array([1]) }),
    fixture('<sheetData>'),
    fixture('<sheetData><row r="1"><c r="A1"/></row></sheetData>', {
      'xl/sharedStrings.xml': strToU8('<!DOCTYPE sst><sst/>'),
    }),
  ])
    expect(await readExcel(file)).toMatchObject([{ kind: 'stopped', reason: 'file_binary' }]);
  expect(await readExcel(fixture('<sheetData><row r="100001"/></sheetData>'))).toMatchObject([
    { kind: 'stopped', reason: 'too_many_rows' },
  ]);
  expect(
    await readExcel(fixture('<sheetData><row r="1"><c r="ZZ1"/></row></sheetData>')),
  ).toMatchObject([{ kind: 'stopped', reason: 'too_many_columns' }]);
});
