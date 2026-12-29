import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { readExcel } from '@/lib/import/xlsx';
import {
  applyMapping,
  cleanRows,
  readCards,
  readCsv,
  understandTable,
  suggestMapping,
  toMapping,
  saveMapping,
  inspectRows,
  FIELDS,
  MANY,
  SAMPLE_ROWS,
  REASONS,
  type Encoding,
  type Field,
  type SourceItem,
  type Problem,
  type CleanValues,
  type Cell,
  type ImportSettings,
  type Mapping,
  type Answers,
  type SavedMapping,
  type Question,
} from '@/lib/import';

export const problemsSchema = z.array(
  z.strictObject({
    row: z.int().positive(),
    column: z.int().nonnegative().nullable(),
    reason: z.enum(REASONS),
  }),
);
const contactName = z.string().min(1).max(200);
export const imported = z.strictObject({
  name: contactName,
  kind: z.enum(['company', 'person']),
  phones: z.array(z.string().regex(/^\+[0-9]{7,15}$/)).max(20),
  emails: z.array(z.email().max(320)).max(20),
  tags: z.array(z.string().max(48)).max(40),
  note: z.string().max(4000).optional(),
  details: z
    .partialRecord(
      z.enum(['company', 'jobTitle', 'city', 'address', 'birthday', 'date', 'amount', 'currency']),
      z.string(),
    )
    .optional(),
});
export type Candidate = z.output<typeof imported>;
export type PreviewLine = {
  row: number;
  data: Candidate | null;
  problems: Problem[];
  original: readonly Cell[];
};
export type ImportPreview = {
  headers: string[];
  mapping: SavedMapping | null;
  questions: Question[];
  lines: PreviewLine[];
  skipped: number;
};
export type SourceFile = {
  bytes: Uint8Array;
  format: 'csv' | 'vcf' | 'xlsx';
  encoding?: Encoding;
  sheet?: number;
};
export type ImportOptions = { mapping?: Mapping; saved?: SavedMapping; answers?: Answers };

function candidate(
  values: CleanValues,
  row: number,
  problems: Problem[],
  original: readonly Cell[],
): PreviewLine {
  const personal = cleanLine(
    values.fullName || [values.firstName, values.lastName].filter(Boolean).join(' '),
  );
  const name = personal || values.company || values.phones[0]?.e164 || values.emails[0];
  if (!name || !searchText(name)) {
    if (!problems.some((p) => p.reason === 'no_identity'))
      problems.push({ row, column: null, reason: 'no_identity' });
    return { row, problems, original, data: null };
  }
  const { company, jobTitle, city, address, birthday, date, amount } = values;
  const details = Object.fromEntries(
    Object.entries({
      company,
      jobTitle,
      city,
      address,
      birthday,
      date,
      amount: amount?.amount.toString(),
      currency: amount?.currency,
    }).filter(([, v]) => v !== undefined),
  );
  const parsed = imported.safeParse({
    name,
    kind: !personal && company ? 'company' : 'person',
    phones: [...new Set(values.phones.map((p) => p.e164))],
    emails: [...new Set(values.emails.map((e) => e.toLowerCase()))],
    tags: [...new Set(values.tags)],
    note: values.note,
    details,
  });
  if (!parsed.success) problems.push({ row, column: null, reason: 'too_many_values' });
  return { row, problems, original, data: parsed.success ? parsed.data : null };
}

function validateMapping(mapping: Mapping, width: number) {
  const once = new Set<Field>();
  for (const [column, field] of mapping) {
    if (
      !Number.isInteger(column) ||
      column < 0 ||
      column >= width ||
      !FIELDS.includes(field) ||
      (!MANY.has(field) && once.has(field))
    )
      throw new AppError('import.mapping');
    once.add(field);
  }
}

export async function prepareImport(
  file: SourceFile,
  settings: ImportSettings,
  options: ImportOptions = {},
): Promise<ImportPreview> {
  const { format, bytes, encoding } = file;
  const lines: PreviewLine[] = [];
  if (format === 'vcf') {
    for await (const card of readCards([bytes], {
      encoding,
      country: settings.country,
      rules: { today: settings.today, future: false },
    })) {
      if (card.kind === 'stopped') throw new AppError('import.' + card.reason);
      const { row } = card;
      if (card.kind === 'refused') {
        lines.push({
          row,
          data: null,
          problems: [{ row, column: null, reason: card.reason }],
          original: [],
        });
      } else {
        const values: CleanValues = { phones: card.phones, emails: card.emails, tags: card.tags };
        for (const key of [
          'fullName',
          'firstName',
          'lastName',
          'company',
          'jobTitle',
          'note',
        ] as const) {
          if (card[key]) values[key] = card[key]!;
        }
        if (card.birthday) values.birthday = card.birthday;
        lines.push(
          candidate(values, row, card.problems, [
            card.fullName,
            card.company,
            card.phones.map((p) => p.e164).join(', '),
            card.emails.join(', '),
          ]),
        );
      }
    }
    return {
      lines,
      questions: [],
      headers: ['FN', 'ORG', 'TEL', 'EMAIL'],
      mapping: null,
      skipped: 0,
    };
  }
  const source: SourceItem[] = format === 'xlsx' ? await readExcel(bytes, file.sheet) : [];
  if (format === 'csv') {
    for await (const item of readCsv([bytes], { encoding }))
      if (item.kind !== 'start') source.push(item);
  }
  const stopped = source.find((item) => item.kind === 'stopped');
  if (stopped) throw new AppError('import.' + stopped.reason);
  const table = understandTable(source.slice(0, SAMPLE_ROWS));
  if (!table.width) throw new AppError('import.file_empty');
  const matched = options.saved ? applyMapping(options.saved, table) : undefined;
  if (matched?.fit === 'different' && !options.mapping) throw new AppError('import.mapping');
  const mapping = options.mapping ?? matched?.mapping ?? toMapping(suggestMapping(table));
  validateMapping(mapping, table.width);
  const answers = options.answers ?? {};
  const { plan, questions } = await inspectRows(source, table, mapping, settings, answers);
  const headers = Array.from(
    { length: table.width },
    (_, i) => table.columns.find((c) => c.column === i)?.header ?? '',
  );
  let skipped = 0;
  for await (const item of cleanRows(source, plan, settings)) {
    if (item.kind === 'stopped') throw new AppError('import.' + item.reason);
    if (item.kind === 'skipped') {
      skipped++;
      continue;
    }
    if (item.kind === 'refused') {
      lines.push({
        row: item.row,
        data: null,
        problems: [{ row: item.row, column: item.column, reason: item.reason }],
        original: item.cells,
      });
    } else if (item.status === 'refused') {
      lines.push({ row: item.row, data: null, problems: item.problems, original: item.cells });
    } else {
      lines.push(candidate(item.values, item.row, item.problems, item.cells));
    }
  }
  return { lines, questions, headers, skipped, mapping: saveMapping(table, mapping, answers) };
}
