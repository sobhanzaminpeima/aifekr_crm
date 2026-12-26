// Which copies stay. SECURITY section 4: 35 daily and 12 monthly ones.
export const DAILY = 35;
export const MONTHLY = 12;
const DAY = 24 * 60 * 60 * 1000;

/** The name of a copy is its time, so that names sort like times: 20261226T031500Z. */
export const nameOf = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, '');
export const NAME = /^\d{8}T\d{6}Z$/;
export const timeOf = (name: string) =>
  new Date(name.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'));

/**
 * Which of these stand for one moment: the last one before it and the first one after it. What was
 * there at the moment is in one of the two, unless it came and went between them.
 */
export function around(names: readonly string[], time: Date): string[] {
  const sorted = names.filter((name) => NAME.test(name)).toSorted();
  const after = sorted.findIndex((name) => timeOf(name).getTime() > time.getTime());
  if (after === -1) return sorted.slice(-1);
  return sorted.slice(Math.max(after - 1, 0), after + 1);
}

/**
 * Daily: everything from the last 35 days. Monthly: the first copy of each of the last 12 months. The
 * newest one always stays, also when no copy has worked for a long time.
 */
export function sortOut(names: readonly string[], now: Date) {
  const sorted = names.filter((name) => NAME.test(name)).toSorted();
  const since = now.getTime() - DAILY * DAY;
  const daily = sorted.filter((name) => timeOf(name).getTime() >= since);
  const months = new Map<string, string>();
  for (const name of sorted) {
    const month = name.slice(0, 6);
    if (!months.has(month)) months.set(month, name);
  }
  const monthly = [...months.values()].slice(-MONTHLY);
  const keep = new Set([...daily, ...monthly, ...sorted.slice(-1)]);
  return {
    keep: sorted.filter((name) => keep.has(name)),
    drop: sorted.filter((name) => !keep.has(name)),
    /** Changes from before this time are not needed: older copies stand for their own moment only. */
    changesSince: daily[0] ? timeOf(daily[0]) : null,
  };
}
