import type { TenantScope } from '@/lib/db';
import { currentPlan } from '@/lib/plans/current';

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
