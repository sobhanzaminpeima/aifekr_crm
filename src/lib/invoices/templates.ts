import { z } from 'zod';
import type { Action } from '@/lib/access';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type Prisma, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { line, lines } from '@/lib/shop/common';
import { cleanText } from '@/lib/text/normalize';
import { begin, goods, look, todayOf } from './common';
import { STARTERS } from '@/messages/contracts';
import { readLines } from './quotes';

const RIGHT = { quote: 'quote.edit', contract: 'contract.edit' } as const satisfies Record<
  string,
  Action
>;
const MOST = 100;
const contract = z.strictObject({
  kind: z.literal('contract'),
  name: line(120),
  body: z.string().max(120_000).transform(cleanText).pipe(z.string().min(1).max(60_000)),
});
const quote = z.strictObject({
  kind: z.literal('quote'),
  name: line(120),
  lines: goods,
  note: lines(2000).default(''),
});
const template = z.discriminatedUnion('kind', [contract, quote]);

/** The own templates of a business. A contract also has the texts to begin with. */
export async function quoteTemplates(scope: TenantScope) {
  await look(scope, 'quote.view');
  const rows = await list(scope, 'quote');
  return rows.map(({ id, name, data }) => {
    const saved = z.object({ lines: z.unknown(), note: z.string() }).parse(data);
    return { id, name, lines: readLines(saved.lines), note: saved.note };
  });
}
export async function contractTemplates(scope: TenantScope) {
  await look(scope, 'contract.view');
  const { region } = await todayOf(scope);
  const rows = await list(scope, 'contract');
  return {
    own: rows.map(({ id, name, data }) => ({
      id,
      name,
      body: z.object({ body: z.string() }).parse(data).body,
    })),
    starters: STARTERS[region === 'iran' ? 'iran' : 'other'],
  };
}
const list = ({ tx }: TenantScope, kind: string) =>
  tx.moneyTemplate.findMany({
    where: { kind, deletedAt: null },
    orderBy: { name: 'asc' },
    take: MOST,
  });

/** With an id it changes that one. Papers that were made of it before stay as they are. */
export async function saveTemplate(
  scope: TenantScope,
  raw: z.input<typeof template>,
  id?: string,
): Promise<string> {
  const data = template.parse(raw);
  await begin(scope, RIGHT[data.kind]);
  const { tx, businessId } = scope;
  const saved = (
    data.kind === 'contract'
      ? { body: data.body }
      : {
          note: data.note,
          lines: data.lines.map((one) => ({ ...one, unitPrice: one.unitPrice.toString() })),
        }
  ) as Prisma.InputJsonObject;
  let row: { id: string };
  if (id) {
    const { count } = await tx.moneyTemplate.updateMany({
      where: { id: z.uuid().parse(id), kind: data.kind, deletedAt: null },
      data: { name: data.name, data: saved, version: { increment: 1 } },
    });
    if (!count) throw new AppError('not_found');
    row = { id };
  } else {
    if ((await tx.moneyTemplate.count({ where: { kind: data.kind, deletedAt: null } })) >= MOST)
      throw new AppError('invoice.too_many');
    row = await tx.moneyTemplate.create({
      data: { businessId, kind: data.kind, name: data.name, data: saved },
      select: { id: true },
    });
  }
  await writeAudit(scope, {
    action: 'template.save',
    targetType: 'MoneyTemplate',
    targetId: row.id,
    after: { name: data.name },
  });
  return row.id;
}
export async function dropTemplate(scope: TenantScope, kind: 'quote' | 'contract', id: string) {
  await begin(scope, RIGHT[kind]);
  const { tx } = scope;
  const where = { id: z.uuid().parse(id), kind, deletedAt: null };
  const row = await tx.moneyTemplate.findFirst({ where });
  if (!row) throw new AppError('not_found');
  await tx.moneyTemplate.updateMany({ where, data: { deletedAt: await databaseNow(tx) } });
  await writeAudit(scope, {
    action: 'template.drop',
    targetType: 'MoneyTemplate',
    targetId: id,
    before: { name: row.name },
  });
}
