import { evaluate } from './evaluate';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { personSecrets } from '@/lib/crypto';
import { writePlatformAudit } from '@/lib/audit';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { toLatinDigits } from '@/lib/text/digits';
import { agents } from './actions';
import { endpoints, provider, region } from './gateway';
import { baseline, published, release } from './release';

export const targets = ['all', ...agents.options] as const;
const target = z.enum(targets);
const digits = z
  .string()
  .transform(toLatinDigits)
  .pipe(z.string().regex(/^\d+$/))
  .transform(Number);
const form = z.strictObject({
  target,
  revision: z.union([z.uuid(), z.literal('')]),
  op: z.literal('save'),
  version: release.shape.version,
  model: release.shape.route.shape.model,
  provider,
  region,
  source: release.shape.route.shape.source,
  price: digits,
  budget: digits,
  percent: digits,
  ceiling: release.shape.ceiling,
  state: z.enum(['on', 'stop']),
  key: z.string().trim().max(512),
});
const rollback = form.pick({ target: true, revision: true }).extend({ op: z.literal('rollback') });
function visible({ box, ...rest }: typeof baseline) {
  return { ...rest, hasKey: !!box };
}
export async function releases(s: PlatformScope) {
  await authorizePlatform(s, 'setting.view');
  const rows = await s.tx.platformSetting.findMany({
    where: { name: { in: targets.map((t) => 'agents.' + t) } },
  });
  return targets.map((target) => {
    const row = rows.find((r) => r.name === 'agents.' + target);
    const v = row ? published.parse(row.value) : null;
    return {
      target,
      revision: v?.revision ?? '',
      previous: v?.previous.version,
      ...visible(v?.current ?? baseline),
    };
  });
}
export async function publish(s: PlatformScope, input: unknown, proof?: PlatformProof) {
  const me = await authorizePlatform(s, 'setting.edit', proof);
  const v = z.union([form, rollback]).safeParse(input).data;
  if (!v) throw new AppError('crm.conflict');
  const name = 'agents.' + v.target;
  await s.tx.$queryRaw`select name from "PlatformSetting" where name=${name} for update`;
  const table = s.tx.platformSetting;
  const row = await table.findUnique({ where: { name } });
  const old = row ? published.parse(row.value) : null;
  if ((old?.revision ?? '') !== v.revision) throw new AppError('crm.conflict');
  const previous =
    old?.current.report && old.current.report.passed !== old.current.report.total
      ? old.previous
      : (old?.current ?? baseline);
  let current = old ? { ...old.previous, percent: 100 } : undefined;
  if (v.op === 'save') {
    const route = {
      ...baseline.route,
      address: endpoints[v.provider],
      provider: v.provider,
      model: v.model,
      source: v.source,
      price: v.price,
      regions: [v.region],
    };
    if (v.provider !== 'local' && v.region === 'iran') throw new AppError('crm.conflict');
    const box =
      v.provider === 'local'
        ? null
        : v.key
          ? await personSecrets().encrypt(s, { purpose: 'agent.provider', rowId: name }, v.key)
          : old?.current.route.provider === v.provider
            ? old.current.box
            : null;
    current = release.safeParse({
      version: v.version,
      route,
      budget: v.budget,
      percent: v.percent,
      ceiling: v.ceiling,
      stopped: v.state === 'stop',
      box,
    }).data;
  }
  if (!current) throw new AppError('crm.conflict');
  // No live network transport is installed on the platform transaction.
  current.report = await evaluate(current.route, current.budget);
  const value = { current, previous, revision: randomUUID() };
  const data = { value, updatedById: me.staffId };
  if (row) await table.update({ where: { name }, data });
  else if (!(await table.createMany({ data: [{ name, ...data }], skipDuplicates: true })).count)
    throw new AppError('crm.conflict');
  await writePlatformAudit(s, {
    action: 'setting.save',
    targetType: 'PlatformSetting',
    targetId: name,
    before: { version: previous.version },
    after: {
      version: current.version,
      operation: v.op,
      revision: value.revision,
      stopped: current.stopped,
    },
  });
}
