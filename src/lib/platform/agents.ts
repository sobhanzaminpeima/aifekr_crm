import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { agents } from '@/lib/agents/actions';
import { provider } from '@/lib/agents/gateway';
import { published } from '@/lib/agents/release';
import { LEVELS, limitsOf, RULES, type AgentRules } from '@/lib/agents/rules';
import { writePlatformAudit } from '@/lib/audit';
import { isIndustry, INDUSTRIES } from '@/lib/business/industries';
import { databaseNow, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { addDays, dayIn, startOfDay } from '@/lib/time';
import { mayPlatform } from './actions';
import { authorizePlatform } from './authorize';
import { isId } from './business/open';
import type { PlatformProof } from './proof';

// The assistants of all businesses: what they did, in numbers, and the buttons that stop them. What a
// button changes is read again right before an assistant does anything, also for work that waits.
// Nothing here can raise the level that a business has chosen.

const DAYS = 30;
const PLACE = 'Asia/Tehran';
export const AGENTS = ['all', ...agents.options] as const;
export const PROVIDERS = provider.options;
const LISTS = { agent: 'agents', provider: 'providers', business: 'businesses' } as const;
type Target = { kind: keyof typeof LISTS; name: string };

export async function readAgents(scope: PlatformScope, businessId?: string) {
  const me = await authorizePlatform(scope, 'agent.view');
  const { tx } = scope;
  const now = await databaseNow(tx);
  const from = startOfDay(addDays(dayIn(now, PLACE), -DAYS), PLACE);
  const numbers = await scope.agentNumbers(from);
  const rows = await tx.platformSetting.findMany({ where: { name: { startsWith: 'agents.' } } });
  const rules = limitsOf(rows.find(({ name }) => name === RULES)?.value);
  // A version can be stopped in its own editor too.
  const isStopped = (agent: string) =>
    rules.agents.includes(agent) ||
    published.safeParse(rows.find(({ name }) => name === `agents.${agent}`)?.value).data?.current
      .stopped === true;
  const plans = await tx.plan.findMany({
    where: { retiredAt: null },
    orderBy: [{ position: 'asc' }, { code: 'asc' }],
    select: { id: true, nameFa: true, nameEn: true },
  });
  const businesses = await tx.business.findMany({
    where: {
      id: { in: [...rules.businesses, ...(businessId && isId(businessId) ? [businessId] : [])] },
    },
    select: { id: true, name: true },
    orderBy: { id: 'asc' },
  });
  return {
    days: DAYS,
    canStop: mayPlatform(me.role, 'agent.stop'),
    rows: agents.options.map((name) => ({
      name,
      ...(numbers.find(({ agent }) => agent === name) ?? {
        ...{ runs: 0, helped: 0, handed: 0, cost: 0n, asked: 0, refused: 0 },
      }),
      isStopped: isStopped(name),
    })),
    allStopped: isStopped('all'),
    objections: await tx.creditDispute.count({ where: { createdAt: { gte: from } } }),
    rules,
    plans,
    industries: INDUSTRIES,
    stopped: businesses.filter(({ id }) => rules.businesses.includes(id)),
    asked: businesses.find(({ id }) => id === businessId && !rules.businesses.includes(id)) ?? null,
  };
}
export type AgentsPage = Awaited<ReturnType<typeof readAgents>>;

/** One lock for all of these settings: two people cannot overwrite each other. */
const lock = ({ tx }: PlatformScope) =>
  tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended('agents.settings', 0))::text`;

export async function stopAgents(
  scope: PlatformScope,
  target: Target,
  isStopped: boolean,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'agent.stop', proof);
  await lock(scope);
  const { kind, name } = target;
  const isKnown =
    kind === 'agent'
      ? (AGENTS as readonly string[]).includes(name)
      : kind === 'provider'
        ? (PROVIDERS as readonly string[]).includes(name)
        : isId(name) && (await scope.tx.business.count({ where: { id: name } })) > 0;
  if (!isKnown) throw new AppError('not_found');
  const rules = await rulesNow(scope);
  const list: readonly string[] = rules[LISTS[kind]];
  const restarted = kind === 'agent' && !isStopped && (await startVersion(scope, name, me.staffId));
  if (list.includes(name) === isStopped && !restarted) throw new AppError('agent.already');
  const rest = list.filter((one) => one !== name);
  await saveRules(scope, me.staffId, {
    ...rules,
    [LISTS[kind]]: isStopped ? [...rest, name] : rest,
  });
  await writePlatformAudit(scope, {
    action: isStopped ? 'agent.stop' : 'agent.start',
    targetType: target.kind === 'business' ? 'Business' : 'PlatformSetting',
    targetId: target.name,
    after: { kind: target.kind, isStopped },
  });
}

/** Starts a version that was stopped in its editor. false: it was not. */
async function startVersion({ tx }: PlatformScope, agent: string, updatedById: string) {
  const name = `agents.${agent}`;
  // The editor of the versions waits for the same row.
  await tx.$queryRaw`select name from "PlatformSetting" where name = ${name} for update`;
  const row = await tx.platformSetting.findUnique({ where: { name } });
  if (!row) return false;
  const old = published.parse(row.value);
  if (!old.current.stopped && !old.previous.stopped) return false;
  const value = {
    current: { ...old.current, stopped: false },
    previous: { ...old.previous, stopped: false },
    revision: randomUUID(),
  };
  await tx.platformSetting.update({ where: { name }, data: { value, updatedById } });
  return true;
}

async function rulesNow({ tx }: PlatformScope): Promise<AgentRules> {
  return limitsOf((await tx.platformSetting.findUnique({ where: { name: RULES } }))?.value);
}
async function saveRules({ tx }: PlatformScope, updatedById: string, value: AgentRules) {
  await tx.platformSetting.upsert({
    where: { name: RULES },
    create: { name: RULES, value, updatedById },
    update: { value, updatedById },
  });
}

const input = z.strictObject({
  kind: z.enum(['plans', 'industries']),
  id: z.string(),
  level: z.enum(LEVELS),
});
/** The highest level for one plan or one industry. It only lowers: the lowest of all counts. */
export async function saveCeiling(
  scope: PlatformScope,
  raw: z.input<typeof input>,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'agent.stop', proof);
  const { kind, id, level } = input.parse(raw);
  await lock(scope);
  const isKnown =
    kind === 'plans'
      ? isId(id) && (await scope.tx.plan.count({ where: { id } })) > 0
      : isIndustry(id);
  if (!isKnown) throw new AppError('not_found');
  const rules = await rulesNow(scope);
  const before = rules[kind][id] ?? 'auto';
  if (before === level) return;
  await saveRules(scope, me.staffId, { ...rules, [kind]: { ...rules[kind], [id]: level } });
  await writePlatformAudit(scope, {
    action: 'agent.ceiling',
    targetType: 'PlatformSetting',
    targetId: RULES,
    before: { [kind]: id, level: before },
    after: { [kind]: id, level },
  });
}
