import { authorize } from '@/lib/access';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { currentPlan } from '@/lib/plans/current';
import { authorizeAlone } from './lock';

/** The optional modules of SPEC section 2, and whether one is on until the business says otherwise. */
export const MODULES = {
  invoices: { startsOn: true },
  support: { startsOn: true },
  loyalty: { startsOn: true },
  campaigns: { startsOn: true },
  projects: { startsOn: true },
  shop: { startsOn: true },
  point_of_sale: { startsOn: true },
  branches: { startsOn: true },
  telephony: { startsOn: true },
  inventory: { startsOn: false },
  accounting: { startsOn: false },
  hr: { startsOn: false },
  production: { startsOn: false },
} as const;

export type ModuleName = keyof typeof MODULES;
/**
 * The modules that already have pages. The others can be chosen, but the page of the modules says
 * that they are not ready. A stage that builds a module adds it here.
 */
export const BUILT_MODULES: ReadonlySet<ModuleName> = new Set(['branches', 'invoices', 'shop']);
export const isModule = (name: string): name is ModuleName => Object.hasOwn(MODULES, name);

/** One row for each optional module: whether the plan has it, and whether it is on now. */
export async function moduleStates(scope: TenantScope) {
  const { tx } = scope;
  const { planId } = await currentPlan(scope);
  const inPlan = await tx.planModule.findMany({ where: { planId }, select: { module: true } });
  const switches = await tx.moduleSwitch.findMany({ select: { module: true, isOn: true } });
  const allowed = new Set(inPlan.map((row) => row.module));
  const chosen = new Map(switches.map((row) => [row.module, row.isOn]));
  return Object.entries(MODULES).map(([name, { startsOn }]) => ({
    name: name as ModuleName,
    inPlan: allowed.has(name),
    // A module that the plan does not have is off, whatever was chosen before.
    isOn: allowed.has(name) && (chosen.get(name) ?? startsOn),
  }));
}

/** The one answer to "is this module on": for the menu, the API, automations and agent tools. */
export async function modulesOn(scope: TenantScope): Promise<ReadonlySet<ModuleName>> {
  return new Set((await moduleStates(scope)).filter(({ isOn }) => isOn).map(({ name }) => name));
}

/**
 * Every service of an optional module calls it after authorize(). Off means refused for everybody;
 * the data stays.
 */
export async function requireModule(scope: TenantScope, name: ModuleName): Promise<void> {
  if (!(await modulesOn(scope)).has(name)) throw new AppError('module.off');
}

/** For the page of the modules: the states, and for each the plans that have it. */
export async function moduleChoices(scope: TenantScope) {
  await authorize(scope, 'module.switch');
  const states = await moduleStates(scope);
  const plans = await scope.tx.plan.findMany({
    where: { retiredAt: null },
    orderBy: { position: 'asc' },
    select: { nameFa: true, nameEn: true, modules: { select: { module: true } } },
  });
  return states.map((state) => ({
    ...state,
    isBuilt: BUILT_MODULES.has(state.name),
    plans: plans
      .filter(({ modules }) => modules.some(({ module }) => module === state.name))
      .map(({ nameFa, nameEn }) => ({ nameFa, nameEn })),
  }));
}

/** Switches a module of the plan on or off. It deletes nothing. */
export async function switchModule(
  scope: TenantScope,
  { module, isOn }: { module: string; isOn: boolean },
): Promise<void> {
  await authorizeAlone(scope, 'module.switch');
  if (!isModule(module)) throw new AppError('not_found');
  const now = (await moduleStates(scope)).find(({ name }) => name === module)!;
  if (!now.inPlan) throw new AppError('module.not_in_plan');
  if (now.isOn === isOn) return;
  const { tx, businessId } = scope;
  await tx.moduleSwitch.upsert({
    where: { businessId_module: { businessId, module } },
    create: { businessId, module, isOn },
    update: { isOn },
  });
  await writeAudit(scope, {
    action: 'module.switch',
    targetType: 'Module',
    targetId: module,
    before: { isOn: now.isOn },
    after: { isOn },
  });
}
