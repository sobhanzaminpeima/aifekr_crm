import type { CleanValues } from './rows';

export type DuplicateGroup = {
  /** In the order of the file. */
  rows: number[];
  /** What two or more of the rows have in common. */
  phones: string[];
  emails: string[];
};

/**
 * Finds rows of one file that share a phone or an email. Rows are joined over others: A and B by
 * phone, B and C by email is one group. An office number of many people also makes a group, so a
 * person decides; nothing is merged here.
 */
export function duplicateFinder() {
  const parent = new Map<number, number>();
  const firstRow = new Map<string, number>();
  const shared = new Set<string>();

  const root = (row: number): number => {
    let top = row;
    while (parent.get(top)! !== top) top = parent.get(top)!;
    while (row !== top) {
      const next = parent.get(row)!;
      parent.set(row, top);
      row = next;
    }
    return top;
  };

  return {
    add(row: number, values: Pick<CleanValues, 'phones' | 'emails'>): void {
      parent.set(row, row);
      const keys = [
        ...values.phones.map(({ e164 }) => `p${e164}`),
        ...values.emails.map((e) => `e${e}`),
      ];
      for (const key of keys) {
        const first = firstRow.get(key);
        if (first === undefined) firstRow.set(key, row);
        else if (first !== row) {
          shared.add(key);
          const [a, b] = [root(first), root(row)];
          parent.set(Math.max(a, b), Math.min(a, b));
        }
      }
    },
    groups(): DuplicateGroup[] {
      const groups = new Map<number, DuplicateGroup>();
      const groupOf = (row: number) => {
        const top = root(row);
        let group = groups.get(top);
        if (!group) groups.set(top, (group = { rows: [], phones: [], emails: [] }));
        return group;
      };
      for (const row of parent.keys()) groupOf(row).rows.push(row);
      for (const key of shared) {
        const group = groupOf(firstRow.get(key)!);
        (key.startsWith('p') ? group.phones : group.emails).push(key.slice(1));
      }
      return [...groups.values()]
        .filter(({ rows }) => rows.length > 1)
        .map((group) => ({ ...group, rows: group.rows.sort((a, b) => a - b) }));
    },
  };
}
