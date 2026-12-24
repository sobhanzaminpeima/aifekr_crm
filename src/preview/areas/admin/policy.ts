/**
 * The rule of CLAUDE.md for AI providers, as the prototype shows it: a tenant or an end user in Iran
 * never reaches Anthropic or a provider without a recorded permission for the region. Without a
 * permitted provider AI is off and the work goes to a person. The real rule comes with its own tests
 * in stage 05, in the domain service and in the settings of the deployment.
 */
export type Region = 'iran' | 'abroad';
export type Whereabouts = Region | 'unknown';

export type Provider = {
  id: string;
  name: string;
  kind: 'own' | 'anthropic' | 'compatible';
  address: string;
  /** Where the source of the permission is written down. A region that is missing is not permitted. */
  regions: Readonly<Partial<Record<Region, string>>>;
  condition: 'on' | 'stopped' | 'broken';
};
export type Stage = 'draft' | 'test' | 'part' | 'all';
export type Model = { id: string; provider: string; name: string; stage: Stage };
export type Route = { main: string; spare?: string };

/** Also when it hides behind another address, a gateway or the name of a model. */
export const isAnthropic = (provider: Provider, model?: Model): boolean =>
  provider.kind === 'anthropic' ||
  /anthropic|claude/i.test(`${provider.name} ${provider.address} ${model?.name ?? ''}`);

export const permits = (provider: Provider, region: Region, model?: Model): boolean =>
  !(region === 'iran' && isAnthropic(provider, model)) && provider.regions[region] !== undefined;

/** One side in Iran, or a side that is not known, is enough for the strict route. */
export const regionOf = (business: Whereabouts, person: Whereabouts): Region =>
  business === 'abroad' && person === 'abroad' ? 'abroad' : 'iran';

export type Refusal = 'anthropic' | 'region' | 'draft' | 'stopped' | 'broken' | 'missing';
export function refusalOf(
  id: string,
  region: Region,
  providers: readonly Provider[],
  models: readonly Model[],
): Refusal | undefined {
  const model = models.find((one) => one.id === id);
  const provider = providers.find((one) => one.id === model?.provider);
  if (!model || !provider) return 'missing';
  if (!permits(provider, region, model)) {
    return region === 'iran' && isAnthropic(provider, model) ? 'anthropic' : 'region';
  }
  if (model.stage === 'draft' || model.stage === 'test') return 'draft';
  return provider.condition === 'on' ? undefined : provider.condition;
}

export type Result = { way: 'main' | 'spare'; model: string } | { way: 'off' };
export function resultOf(
  { main, spare }: Route,
  region: Region,
  providers: readonly Provider[],
  models: readonly Model[],
): Result {
  if (!refusalOf(main, region, providers, models)) return { way: 'main', model: main };
  if (spare && !refusalOf(spare, region, providers, models)) return { way: 'spare', model: spare };
  return { way: 'off' };
}
