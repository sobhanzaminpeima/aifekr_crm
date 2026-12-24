/**
 * The currencies we accept. `decimals` says how many digits of the stored whole number are behind
 * the point: 1250 USD cents are 12.50. The rial has none; it is shown in toman (see format.ts).
 */
export const CURRENCIES = {
  IRR: { decimals: 0 },
  USD: { decimals: 2 },
  EUR: { decimals: 2 },
  AED: { decimals: 2 },
  TRY: { decimals: 2 },
  JPY: { decimals: 0 },
  KWD: { decimals: 3 },
  OMR: { decimals: 3 },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

export const isCurrency = (code: string): code is CurrencyCode => Object.hasOwn(CURRENCIES, code);

/**
 * Digits behind the point when people read or type an amount. One toman is ten rials, so an amount
 * in toman has one such digit: 125 rials are 12.5 toman, half a toman is 5 rials.
 */
export const shownDecimals = (currency: CurrencyCode): number =>
  currency === 'IRR' ? 1 : CURRENCIES[currency].decimals;
