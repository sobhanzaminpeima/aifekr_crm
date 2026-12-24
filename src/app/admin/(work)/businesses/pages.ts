/** Pages of the list by cursor. The address keeps the way, so that "previous" works without a script. */
const LONGEST_WAY = 40;

export type Way = { cursor?: string; previous?: string; next: (last: string) => string };

/** `way`: the ids at which the pages up to here began, for example "id1,id2". */
export function wayOf(path: string, filter: Record<string, string>, way = ''): Way {
  const steps = way.split(',').filter(Boolean).slice(-LONGEST_WAY);
  const href = (to: readonly string[]) => {
    const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
    if (to.length > 0) query.set('way', to.join(','));
    return query.size > 0 ? `${path}?${query}` : path;
  };
  return {
    cursor: steps.at(-1),
    previous: steps.length > 0 ? href(steps.slice(0, -1)) : undefined,
    next: (last) => href([...steps, last]),
  };
}

export type Query = Promise<Record<string, string | string[] | undefined>>;
/** One text of the address. Something else than one text counts as nothing. */
export const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';
