import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { FLAG_NAME } from '@/lib/flags';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { cleanLine } from '@/lib/text/normalize';

/** So many of the chosen businesses are named on the page. The number is always whole. */
const NAMED = 20;

export async function listFlags(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'flag.view');
  const { tx } = scope;
  const flags = await tx.featureFlag.findMany({ orderBy: { name: 'asc' } });
  const counts = await tx.featureFlagChoice.groupBy({ by: ['flag', 'isOn'], _count: true });
  const rows = [];
  for (const { name, percent, updatedAt } of flags) {
    const chosen = await tx.featureFlagChoice.findMany({
      where: { flag: name },
      orderBy: { updatedAt: 'desc' },
      take: NAMED,
      select: { businessId: true, isOn: true, business: { select: { name: true } } },
    });
    const count = (isOn: boolean) =>
      counts.find((row) => row.flag === name && row.isOn === isOn)?._count ?? 0;
    rows.push({
      name,
      percent,
      updatedAt,
      on: count(true),
      off: count(false),
      chosen: chosen.map(({ business, ...row }) => ({ ...row, name: business.name })),
    });
  }
  return { canEdit: mayPlatform(me.role, 'flag.edit'), rows };
}
export type FlagRow = Awaited<ReturnType<typeof listFlags>>['rows'][number];

/** The share of all businesses. `isNew`: the name must be free, otherwise it must exist. */
export async function saveFlag(
  scope: PlatformScope,
  { name: typed, percent, isNew }: { name: string; percent: number; isNew: boolean },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'flag.edit', proof);
  const name = cleanLine(typed);
  if (!FLAG_NAME.test(name)) throw new AppError('flag.name');
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new AppError('flag.percent');
  }
  const { featureFlag } = scope.tx;
  const updatedById = me.staffId;
  const now = await featureFlag.findUnique({ where: { name } });
  if (isNew) {
    // Also for two at once: only one of them adds the row.
    const { count } = await featureFlag.createMany({
      data: [{ name, percent, updatedById }],
      skipDuplicates: true,
    });
    if (count === 0) throw new AppError('flag.taken');
  } else {
    if (!now) throw new AppError('not_found');
    if (now.percent === percent) return;
    await featureFlag.update({ where: { name }, data: { percent, updatedById } });
  }
  await writePlatformAudit(scope, {
    action: 'flag.save',
    targetType: 'FeatureFlag',
    targetId: name,
    before: now && { percent: now.percent },
    after: { percent },
  });
}
