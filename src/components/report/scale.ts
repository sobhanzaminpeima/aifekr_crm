/**
 * Where a value stands on the chart, in percent of its height. Amounts are whole numbers that can be
 * larger than a float holds exactly, so the share is calculated with bigint, and only the finished
 * place on the screen is a normal number.
 */
export function scaleOf(values: readonly bigint[]) {
  // Zero is always on the chart, so that a bar never looks larger than it is.
  const top = values.reduce((most, value) => (value > most ? value : most), 0n);
  const bottom = values.reduce((least, value) => (value < least ? value : least), 0n);
  const range = top - bottom || 1n;
  /** The distance from the top edge, 0 to 100, with two digits after the point. */
  const place = (value: bigint) => Number(((top - value) * 10_000n) / range) / 100;
  return { place, zero: place(0n) };
}

/** The first of the largest values. */
export const peakOf = (values: readonly bigint[]): number =>
  values.reduce((best, value, index) => (value > values[best]! ? index : best), 0);
