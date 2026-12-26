import { z } from 'zod';
import { authorize, allows, type Access } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import { isDay } from '@/lib/time';
import { parseMoney, toDecimalText } from '@/lib/money';
import { customerForWork } from './sales';

export const fieldTypes = [
  'text',
  'number',
  'money',
  'date',
  'choice',
  'relation',
  'file',
] as const;
const label = z.string().max(250).transform(cleanLine).pipe(z.string().min(1).max(80));
const definition = z
  .strictObject({
    label,
    type: z.enum(fieldTypes),
    restricted: z.boolean().default(false),
    choices: z.array(label).max(40).default([]),
  })
  .refine((f) =>
    f.type === 'choice'
      ? f.choices.length >= 2 && new Set(f.choices.map(searchText)).size === f.choices.length
      : !f.choices.length,
  );
const definitions = z
  .array(definition)
  .min(1)
  .max(32)
  .refine((fs) => new Set(fs.map((f) => searchText(f.label))).size === fs.length);
const kindSchema = z.strictObject({ name: label, single: z.boolean(), fields: definitions });
const values = z.record(z.string().regex(/^f\d{1,2}$/), z.string().max(1500));
const form = z
  .strictObject({
    kindId: z.uuid(),
    contactId: z.uuid(),
    data: values,
    id: z.uuid().optional(),
    version: z.int().min(1).optional(),
  })
  .refine((d) => !!d.id === !!d.version);
const filter = z.strictObject({
  kindId: z.uuid(),
  field: z.string().regex(/^f\d{1,2}$/),
  term: label,
});
type Field = z.output<typeof definition> & { key: string };

function visible(raw: unknown, access: Access) {
  return definitions
    .parse(raw)
    .map((f, i) => ({ ...f, key: 'f' + i }))
    .filter((f) => !f.restricted || allows(access, 'field.edit'));
}
export async function defineKind(s: TenantScope, raw: z.input<typeof kindSchema>) {
  await startWork(s, 'field.edit');
  const data = kindSchema.parse(raw);
  const row = await s.tx.recordKind.create({
    data: { ...data, businessId: s.businessId },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'contact.define',
    targetType: 'RecordKind',
    targetId: row.id,
    after: { count: data.fields.length, single: data.single },
  });
  return row;
}
export async function kinds(s: TenantScope) {
  const { access } = await startReading(s, 'customer.view');
  const rows = await s.tx.recordKind.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true, name: true, single: true, fields: true },
  });
  return rows
    .map((r) => ({ ...r, fields: visible(r.fields, access) }))
    .filter((r) => r.fields.length);
}
async function kindOf(s: TenantScope, id: string) {
  const kind = (await kinds(s)).find((k) => k.id === id);
  if (!kind) throw new AppError('not_found');
  return kind;
}
async function validate(s: TenantScope, contactId: string, f: Field, raw: string) {
  const v = cleanLine(raw);
  if (!v) return '';
  switch (f.type) {
    case 'text':
      return v;
    case 'number':
      return z
        .string()
        .regex(/^-?\d{1,24}(\.\d{1,8})?$/)
        .parse(toLatinDigits(v).replace('٫', '.'));
    case 'money': {
      const price = parseMoney(v, 'IRR');
      if (!price.ok) throw new AppError('crm.invalid');
      return price.money.amount.toString();
    }
    case 'date':
      if (!isDay(v)) throw new AppError('crm.invalid');
      return v;
    case 'choice':
      if (!f.choices.includes(v)) throw new AppError('crm.invalid');
      return v;
    case 'relation':
      await customerForWork(s, v);
      return v;
    case 'file':
      if (
        !(await s.tx.customerFile.count({
          where: { id: z.uuid().parse(v), contactId, status: 'clean', deletedAt: null },
        }))
      )
        throw new AppError('not_found');
      return v;
  }
}
function human(f: Field, value: string) {
  return value && f.type === 'money'
    ? toDecimalText({ currency: 'IRR', amount: BigInt(value) })
    : value;
}
export async function saveEntry(s: TenantScope, raw: z.input<typeof form>) {
  const { grant } = await startWork(s, 'customer.edit');
  const { kindId, contactId, id, version, data } = form.parse(raw);
  onlyAllowed(grant, await customerForWork(s, contactId));
  const kind = await kindOf(s, kindId);
  const { tx, businessId } = s;
  const old =
    id || kind.single
      ? await tx.customerEntry.findFirst({
          where: { kindId, contactId, deletedAt: null, ...(id ? { id } : {}) },
        })
      : null;
  if (id && !old) throw new AppError('not_found');
  if (old && old.version !== version) throw new AppError('crm.conflict');
  const result = values.parse(old?.data ?? {});
  const index = z.record(z.string(), z.string()).parse(old?.search ?? {});
  for (const [key, value] of Object.entries(data)) {
    const field = kind.fields.find((f) => f.key === key);
    if (!field) throw new AppError('access.denied');
    const stored = await validate(s, contactId, field, value);
    if (stored) {
      result[key] = stored;
      index[key] = searchText(human(field, stored));
    } else {
      delete result[key];
      delete index[key];
    }
  }
  if (!Object.keys(result).length) throw new AppError('crm.invalid');
  let targetId = id;
  if (old) {
    const change = await tx.customerEntry.updateMany({
      where: { id: old.id, version, deletedAt: null },
      data: { data: result, search: index, version: { increment: 1 } },
    });
    if (!change.count) throw new AppError('crm.conflict');
  } else {
    targetId = (
      await tx.customerEntry.create({
        data: { businessId, kindId, contactId, data: result, search: index },
        select: { id: true },
      })
    ).id;
  }
  await writeAudit(s, {
    action: old ? 'contact.revise' : 'contact.entry',
    targetType: 'CustomerEntry',
    targetId: targetId!,
    before: old ? { version } : undefined,
    after: { version: (version ?? 0) + 1, kindId, contactId },
  });
  return targetId!;
}
async function permittedFilter(s: TenantScope, raw: z.input<typeof filter>) {
  const input = filter.parse(raw);
  const kind = await kindOf(s, input.kindId);
  const f = kind.fields.find((f) => f.key === input.field);
  if (!f || f.type === 'file' || f.type === 'relation') throw new AppError('access.denied');
  if (!searchText(input.term)) throw new AppError('crm.invalid');
  return input;
}
export async function rememberView(s: TenantScope, raw: z.input<typeof filter>, name: string) {
  await startWork(s, 'customer.view');
  const input = await permittedFilter(s, raw);
  const row = await s.tx.entryView.create({
    data: { ...input, name: label.parse(name), businessId: s.businessId, userId: s.actor.id },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'contact.view',
    targetType: 'EntryView',
    targetId: row.id,
    after: { kindId: input.kindId, field: input.field },
  });
  return row.id;
}
export async function myViews(s: TenantScope) {
  const types = await kinds(s);
  const rows = await s.tx.entryView.findMany({
    where: { userId: s.actor.id, deletedAt: null },
    orderBy: { id: 'desc' },
    take: 100,
  });
  return rows.filter((r) =>
    types.find((t) => t.id === r.kindId)?.fields.some((f) => f.key === r.field),
  );
}
export async function findEntries(s: TenantScope, raw: z.input<typeof filter>) {
  const { kindId, field, term } = await permittedFilter(s, raw);
  const grant = await authorize(s, 'customer.view');
  return s.tx.contact.findMany({
    where: {
      ...limitTo(grant),
      deletedAt: null,
      mergedIntoId: null,
      customerEntries: {
        some: {
          deletedAt: null,
          kindId,
          search: { path: [field], string_contains: searchText(term).replace(/[\\%_]/g, '\\$&') },
        },
      },
    },
    orderBy: { id: 'desc' },
    take: 100,
    select: { id: true, name: true },
  });
}
export async function recordSheet(s: TenantScope, contactId: string) {
  await customerForWork(s, contactId);
  const types = await kinds(s);
  const grant = await authorize(s, 'customer.view');
  const rows = await s.tx.customerEntry.findMany({
    where: {
      contact: { deletedAt: null, OR: [{ id: contactId }, { mergedIntoId: contactId }] },
      deletedAt: null,
      kindId: { in: types.map((k) => k.id) },
    },
    orderBy: { id: 'desc' },
    take: 100,
  });
  const targets = new Set<string>(),
    files = new Set<string>();
  const projected = rows.map((r) => {
    const kind = types.find((k) => k.id === r.kindId)!;
    const data = values.parse(r.data);
    const fields: Record<string, string> = {};
    for (const f of kind.fields) {
      const v = data[f.key];
      if (!v) continue;
      if (f.type === 'relation') targets.add(v);
      if (f.type === 'file') files.add(v);
      fields[f.key] = human(f, v);
    }
    return { id: r.id, kindId: r.kindId, version: r.version, fields };
  });
  const people = targets.size
    ? await s.tx.contact.findMany({
        where: { ...limitTo(grant), id: { in: [...targets] }, deletedAt: null, mergedIntoId: null },
        select: { id: true, name: true },
      })
    : [];
  const attachments = files.size
    ? await s.tx.customerFile.findMany({
        where: { id: { in: [...files] }, contactId, status: 'clean', deletedAt: null },
        select: { id: true, name: true },
      })
    : [];
  for (const entry of projected) {
    const kind = types.find((k) => k.id === entry.kindId)!;
    for (const f of kind.fields) {
      const id = entry.fields[f.key];
      if (
        (f.type === 'relation' && !people.some((p) => p.id === id)) ||
        (f.type === 'file' && !attachments.some((p) => p.id === id))
      )
        delete entry.fields[f.key];
    }
  }
  return { types, entries: projected, people, attachments };
}
