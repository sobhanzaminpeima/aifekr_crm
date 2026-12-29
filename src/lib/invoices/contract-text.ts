// Texts of contracts with places like {{customer}}. What has no value stays visible: a mistake in a
// template must be seen, not become an empty place in a contract.

/** Filled in by the program. Every other name is asked for in the form. */
export const KNOWN = [
  'customer',
  'customer_phone',
  'customer_id',
  'customer_address',
  'business',
  'business_phone',
  'business_id',
  'business_address',
  'number',
  'date',
  'amount',
  'start',
  'end',
] as const;
export type Known = (typeof KNOWN)[number];

const PLACE = /\{\{\s*([\p{L}\p{N}_‌ ]{1,60}?)\s*\}\}/gu;
export const placesOf = (body: string): string[] => [
  ...new Set([...body.matchAll(PLACE)].map(([, name]) => name!)),
];
export const fill = (body: string, values: Readonly<Record<string, string>>): string =>
  body.replace(PLACE, (place, name: string) =>
    Object.hasOwn(values, name) && values[name]!.trim() ? values[name]! : place,
  );
/** A short place can stand in a text thousands of times, so the filled text has its own limit. */
export const MOST_FILLED = 100_000;
/** Counted without writing the text. */
export const filledLength = (body: string, values: Readonly<Record<string, string>>): number =>
  [...body.matchAll(PLACE)].reduce(
    (sum, [place, name]) =>
      Object.hasOwn(values, name!) && values[name!]!.trim()
        ? sum + values[name!]!.length - place.length
        : sum,
    body.length,
  );
export const missingIn = (body: string, values: Readonly<Record<string, string>>): string[] =>
  placesOf(body).filter((name) => !Object.hasOwn(values, name) || !values[name]!.trim());
