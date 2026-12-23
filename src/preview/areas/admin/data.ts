import { money, type Money } from '@/lib/money';
import { admin } from '@/messages/preview';
import type { Model, Provider, Region, Route } from './policy';

const { provider: words, model: modelWords, tasks } = admin.models;
const toman = (amount: number): Money => money(BigInt(amount) * 10n, 'IRR');

export type Task = keyof typeof tasks;
export const TASKS = Object.keys(tasks) as readonly Task[];

export type ProviderRow = Provider & { data: string; key: 'none' | 'own' | 'new' | string };
/** The addresses end in .example, which never exists. */
export const startProviders: readonly ProviderRow[] = [
  {
    id: 'own',
    name: words.names.own,
    kind: 'own',
    address: 'https://models.internal.example',
    regions: { iran: words.sources.own, abroad: words.sources.own },
    condition: 'on',
    data: words.dataText.own,
    key: 'own',
  },
  {
    id: 'anthropic',
    name: words.names.anthropic,
    kind: 'anthropic',
    address: 'https://anthropic.example',
    regions: { abroad: words.sources.anthropic },
    condition: 'on',
    data: words.dataText.anthropic,
    key: words.days.anthropic,
  },
  {
    id: 'textyar',
    name: words.names.textyar,
    kind: 'compatible',
    address: 'https://textyar.example/v1',
    regions: { abroad: words.sources.textyar },
    condition: 'on',
    data: words.dataText.textyar,
    key: words.days.textyar,
  },
];

export type ModelRow = Model & { input: Money; output: Money };
const { names } = modelWords;
export const startModels: readonly ModelRow[] = [
  {
    id: 'large',
    provider: 'own',
    name: names.large,
    stage: 'all',
    input: toman(42_000),
    output: toman(126_000),
  },
  {
    id: 'small',
    provider: 'own',
    name: names.small,
    stage: 'all',
    input: toman(9_000),
    output: toman(27_000),
  },
  {
    id: 'strong',
    provider: 'anthropic',
    name: names.strong,
    stage: 'all',
    input: toman(310_000),
    output: toman(1_550_000),
  },
  {
    id: 'light',
    provider: 'anthropic',
    name: names.light,
    stage: 'part',
    input: toman(84_000),
    output: toman(420_000),
  },
  {
    id: 'text',
    provider: 'textyar',
    name: names.text,
    stage: 'all',
    input: toman(95_000),
    output: toman(380_000),
  },
  {
    id: 'fresh',
    provider: 'textyar',
    name: names.fresh,
    stage: 'test',
    input: toman(88_000),
    output: toman(350_000),
  },
];

export type RouteRow = Route & {
  seconds: number;
  cost: Money;
  /** A changed route works for a part first, and remembers the one before it. */
  before?: Route;
};
export type Routes = Readonly<Record<Region, Readonly<Record<Task, RouteRow>>>>;
export const startRoutes: Routes = {
  iran: {
    answer: { main: 'large', spare: 'small', seconds: 20, cost: toman(900) },
    record: { main: 'small', spare: 'large', seconds: 15, cost: toman(200) },
    write: { main: 'large', seconds: 40, cost: toman(1_500) },
    report: { main: 'large', spare: 'small', seconds: 60, cost: toman(2_000) },
  },
  abroad: {
    answer: { main: 'strong', spare: 'text', seconds: 20, cost: toman(4_500) },
    record: { main: 'light', spare: 'text', seconds: 15, cost: toman(700) },
    write: { main: 'strong', spare: 'text', seconds: 40, cost: toman(6_000) },
    report: { main: 'text', spare: 'large', seconds: 60, cost: toman(5_000) },
  },
};

export type LimitId = keyof typeof admin.models.limit.names;
export type Limit = { spent: Money; limit: Money };
export const startLimits: Readonly<Record<LimitId, Limit>> = {
  platform: { spent: toman(2_860_000), limit: toman(6_000_000) },
  responder: { spent: toman(1_710_000), limit: toman(3_000_000) },
  clinic: { spent: toman(73_600), limit: toman(80_000) },
  shop: { spent: toman(38_200), limit: toman(120_000) },
};

export type AlertId = keyof typeof admin.home.alerts;
export const alertsOf = (busy: boolean): readonly { id: AlertId; urgent: boolean }[] => [
  { id: 'sms', urgent: true },
  ...(busy ? [{ id: 'long', urgent: true } as const] : []),
  { id: 'budget', urgent: false },
  { id: 'backup', urgent: false },
  { id: 'settle', urgent: false },
];

/** Answered messages of the last seven days, and the income of five months in million toman. */
export const WEEK = [4_640, 4_920, 5_310, 6_880, 7_640, 6_120, 5_490] as const;
export const MONTHS = [268, 301, 344, 381, 412] as const;
