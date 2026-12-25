import { fromHead } from '../import/decode';

/**
 * What may be chosen, checked in the browser: the ending of the name, the size, and the first bytes,
 * so that a renamed program is found before anything is sent. It only saves people time. The server
 * must check every file again when it arrives.
 */
type Kind = { endings: readonly string[]; types: readonly string[]; starts: readonly string[] };

/** `starts`: the first bytes, two characters for each; `.` is any. Empty: the file is plain text. */
const KINDS = {
  image: {
    endings: ['jpg', 'jpeg', 'png', 'webp'],
    types: ['image/jpeg', 'image/png', 'image/webp'],
    starts: ['ffd8ff', '89504e470d0a1a0a', '52494646........57454250'],
  },
  sheet: {
    endings: ['xlsx', 'csv'],
    types: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'],
    starts: ['504b0304'],
  },
  contacts: { endings: ['vcf', 'vcard'], types: ['text/vcard', 'text/x-vcard'], starts: [] },
  pdf: { endings: ['pdf'], types: ['application/pdf'], starts: ['255044462d'] },
} as const satisfies Record<string, Kind>;

export type FileKind = keyof typeof KINDS;
export type FileProblem = 'type' | 'content' | 'large' | 'empty' | 'many' | 'twice';

const endingOf = (name: string) => /\.([a-z\d]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** For the `accept` attribute, so that the window of the device already leaves out the rest. */
export const acceptOf = (kinds: readonly FileKind[]): string =>
  kinds
    .flatMap((kind) => [...KINDS[kind].endings.map((e) => `.${e}`), ...KINDS[kind].types])
    .join();

async function startOf(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export type FileRules = { kinds: readonly FileKind[]; maxBytes: number };

export async function checkFile(file: File, rules: FileRules): Promise<FileProblem | null> {
  const ending = endingOf(file.name);
  const kind = rules.kinds.find((name) =>
    (KINDS[name].endings as readonly string[]).includes(ending),
  );
  if (!kind) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > rules.maxBytes) return 'large';
  if (ending === 'csv' || kind === 'contacts') {
    const bytes = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    const encoding = fromHead(bytes);
    if (encoding === null) return 'content';
    if (encoding === 'utf-16le' || encoding === 'utf-16be') {
      if (file.size % 2 !== 0) return 'content';
      const text = new TextDecoder(encoding).decode(bytes, { stream: file.size > bytes.length });
      if (text.includes('\0') || text.includes('\ufffd')) return 'content';
      // Without a mark, require a delimiter or line break as evidence of a table.
      if (bytes[0] !== 0xff && bytes[0] !== 0xfe && !/[\r\n\t,;]/.test(text)) return 'content';
      return null;
    }
    return bytes.includes(0) ? 'content' : null;
  }
  const start = await startOf(file);
  return KINDS[kind].starts.some((bytes) => new RegExp(`^${bytes}`).test(start)) ? null : 'content';
}

/**
 * Checks new files next to those that are already chosen. The first ones win when there are too many.
 */
export async function chooseFiles(
  chosen: readonly File[],
  added: readonly File[],
  rules: FileRules & { max: number },
): Promise<{ files: File[]; refused: { name: string; problem: FileProblem }[] }> {
  const files = [...chosen];
  const refused: { name: string; problem: FileProblem }[] = [];
  for (const file of added) {
    const same = files.some(
      (one) =>
        one.name === file.name && one.size === file.size && one.lastModified === file.lastModified,
    );
    let problem: FileProblem | null = same ? 'twice' : await checkFile(file, rules);
    // One place and another choice: the new file replaces the old one.
    if (!problem && rules.max === 1) files.length = 0;
    if (!problem && files.length >= rules.max) problem = 'many';
    if (problem) refused.push({ name: file.name, problem });
    else files.push(file);
  }
  return { files, refused };
}
