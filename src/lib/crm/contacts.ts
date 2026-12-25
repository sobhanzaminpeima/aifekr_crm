import { recipientBranches } from './assignment';
import { z } from 'zod';
import { allows, authorize } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine, searchText } from '@/lib/text/normalize';

const line = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform(cleanLine)
    .pipe(z.string().min(1).max(max));
const fields = z.strictObject({
  name: line(200),
  tags: z.array(line(48)).max(40).default([]),
});
const input = fields.extend({
  kind: z.enum(['person', 'company']).default('person'),
  branchId: z.uuid(),
  ownerId: z.uuid().optional(),
  companyId: z.uuid().optional(),
  phones: z.array(line(64)).max(20).default([]),
  emails: z.array(z.email().max(320)).max(20).default([]),
});
const revision = z.strictObject({ id: z.uuid(), version: z.int().positive() });
const summary = {
  id: true,
  branchId: true,
  ownerId: true,
  kind: true,
  name: true,
  tags: true,
  version: true,
} as const;

function normalized(data: z.output<typeof fields>) {
  const searchName = searchText(data.name);
  if (!searchName || searchName.length > 300) throw new AppError('contact.invalid_name');
  return { name: data.name, searchName, tags: [...new Set(data.tags)] };
}

function channels(data: z.output<typeof input>) {
  const phones = data.phones.map((value) => {
    const phone = parsePhone(value);
    if (!phone.ok) throw new AppError('contact.invalid_phone');
    return phone.e164;
  });
  return [
    ...Array.from(new Set(phones), (value) => ({ channel: 'phone', value })),
    ...Array.from(new Set(data.emails.map((value) => value.toLowerCase())), (value) => ({
      channel: 'email',
      value,
    })),
  ];
}

export async function createContact(scope: TenantScope, raw: z.input<typeof input>) {
  const { access, grant } = await startWork(scope, 'customer.edit');
  const data = input.parse(raw);
  if (!allows(access, 'customer.view')) throw new AppError('access.denied');
  const { tx, businessId } = scope;
  const ownerId = data.ownerId ?? access.userId;
  const branchId = data.branchId;
  onlyAllowed(grant, { branchId, ownerId });
  if (!allows(access, 'customer.contact_details') && (data.phones.length || data.emails.length))
    throw new AppError('access.denied');
  if (
    !(await tx.branch.findFirst({ where: { id: branchId, deletedAt: null }, select: { id: true } }))
  )
    throw new AppError('not_found');
  const branches = await recipientBranches(scope, ownerId);
  if (branches !== 'all' && !branches.includes(branchId)) throw new AppError('not_found');
  if (data.companyId) {
    const read = await authorize(scope, 'customer.view');
    if (
      data.kind !== 'person' ||
      !(await tx.contact.findFirst({
        where: { ...limitTo(read), id: data.companyId, kind: 'company', deletedAt: null },
        select: { id: true },
      }))
    )
      throw new AppError('not_found');
  }
  const identities = channels(data);
  const row = await tx.contact.create({
    data: {
      businessId,
      branchId,
      ownerId,
      kind: data.kind,
      companyId: data.companyId ?? null,
      ...normalized(data),
      source: 'manual',
    },
    select: summary,
  });
  if (identities.length)
    await tx.contactIdentity.createMany({
      data: identities.map((item) => ({ ...item, businessId, contactId: row.id })),
    });
  await writeAudit(scope, {
    action: 'contact.create',
    targetType: 'Contact',
    targetId: row.id,
    after: { version: row.version, branchId, ownerId },
  });
  return row;
}

export async function contactById(scope: TenantScope, id: string) {
  const { access, grant } = await startReading(scope, 'customer.view');
  const details = allows(access, 'customer.contact_details');
  const row = await scope.tx.contact.findFirst({
    where: { ...limitTo(grant), id: z.uuid().parse(id), deletedAt: null },
    select: {
      ...summary,
      source: true,
      identities: details
        ? {
            where: { deletedAt: null },
            select: { channel: true, value: true },
            orderBy: { id: 'asc' },
          }
        : false,
    },
  });
  if (!row) throw new AppError('not_found');
  return row;
}

export async function contacts(scope: TenantScope, query = '', before?: string) {
  const { access, grant } = await startReading(scope, 'customer.view');
  const term = searchText(z.string().max(320).parse(query));
  const escaped = term.replace(/[\\%_]/g, '\\$&');
  const phone = term ? parsePhone(term) : null;
  const number = phone?.ok ? phone.e164 : term.replace(/[\s()+.-]/g, '');
  const match = allows(access, 'customer.contact_details')
    ? [
        {
          identities: {
            some: {
              deletedAt: null,
              OR: [
                { channel: 'email', value: { contains: escaped } },
                ...(/^\+?\d+$/.test(number)
                  ? [{ channel: 'phone', value: { contains: number } }]
                  : []),
              ],
            },
          },
        },
      ]
    : [];
  return scope.tx.contact.findMany({
    where: {
      ...limitTo(grant),
      deletedAt: null,
      ...(before ? { id: { lt: z.uuid().parse(before) } } : {}),
      ...(term ? { OR: [{ searchName: { contains: escaped } }, ...match] } : {}),
    },
    orderBy: { id: 'desc' },
    take: 50,
    select: summary,
  });
}

export async function editContact(
  scope: TenantScope,
  raw: z.input<typeof revision> & z.input<typeof fields>,
) {
  const { grant } = await startWork(scope, 'customer.edit');
  const { id, version, ...data } = revision.extend(fields.shape).parse(raw);
  const { tags, ...name } = normalized(data);
  const changed = await scope.tx.contact.updateMany({
    where: { ...limitTo(grant), id, version, deletedAt: null },
    data: { ...name, ...(raw.tags === undefined ? {} : { tags }), version: { increment: 1 } },
  });
  if (!changed.count) {
    const visible = await scope.tx.contact.count({
      where: { ...limitTo(grant), id, deletedAt: null },
    });
    throw new AppError(visible ? 'contact.conflict' : 'not_found');
  }
  await writeAudit(scope, {
    action: 'contact.update',
    targetType: 'Contact',
    targetId: id,
    before: { version },
    after: { version: version + 1 },
  });
  return version + 1;
}

export async function archiveContact(
  scope: TenantScope,
  raw: z.input<typeof revision>,
  archive: boolean,
  confirmed: boolean,
) {
  if (confirmed !== true || typeof archive !== 'boolean') throw new AppError('contact.confirm');
  const { grant } = await startWork(scope, 'customer.delete');
  const { id, version } = revision.parse(raw);
  const changed = await scope.tx.contact.updateMany({
    where: { ...limitTo(grant), id, version, deletedAt: archive ? null : { not: null } },
    data: { deletedAt: archive ? await databaseNow(scope.tx) : null, version: { increment: 1 } },
  });
  if (!changed.count) throw new AppError('not_found');
  await writeAudit(scope, {
    action: archive ? 'contact.archive' : 'contact.restore',
    targetType: 'Contact',
    targetId: id,
    before: { version },
    after: { version: version + 1 },
  });
  return version + 1;
}
