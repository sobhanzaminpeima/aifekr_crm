export type SlotResult<T> = { kind: 'done'; value: T } | { kind: 'busy' };

/**
 * At most `running` pieces of work at the same time and `waiting` more in a queue, first come first
 * served. Whoever comes after that hears "busy" at once instead of waiting for minutes.
 */
export function createSlots(running: number, waiting: number) {
  let active = 0;
  const queue: (() => void)[] = [];

  return async function run<T>(work: () => Promise<T>): Promise<SlotResult<T>> {
    if (active < running) active += 1;
    else if (queue.length < waiting) await new Promise<void>((start) => queue.push(start));
    else return { kind: 'busy' };
    try {
      return { kind: 'done', value: await work() };
    } finally {
      // The place goes straight to the next one, so nobody can slip in between.
      const next = queue.shift();
      if (next) next();
      else active -= 1;
    }
  };
}
