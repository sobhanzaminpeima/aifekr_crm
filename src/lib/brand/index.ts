import { contrast, difference, hexOf, oklchOf, type Oklch } from './oklch';

/**
 * A reseller gives one colour. This makes the action tones of tokens.css from it, for light and dark,
 * and keeps the hue. A tone that is hard to read is moved until it is readable. A colour is refused
 * when the result would no longer look like it, or would look like one of our fixed signals.
 */
export type BrandTones = Record<
  'accent' | 'accent-soft' | 'action-bg' | 'action-hover' | 'action-text' | 'focus-ring',
  string
>;
export type BrandProblem = 'format' | 'grey' | 'too_light' | 'like_waiting' | 'like_danger';
export type Brand =
  { ok: true; light: BrandTones; dark: BrandTones } | { ok: false; problem: BrandProblem };

/** Copies from tokens.css, because this also runs without a style file. A test compares them. */
export const FIXED = {
  light: {
    surfaces: ['#f8f9fb', '#ffffff', '#eef0f4'],
    primary: '#19202a',
    waiting: '#1d4f91',
    danger: '#a62e35',
  },
  dark: {
    surfaces: ['#111214', '#191b1f', '#23262c'],
    primary: '#f5f6f8',
    waiting: '#8db4ea',
    danger: '#ffa3a3',
  },
} as const;
type Theme = keyof typeof FIXED;

const TEXT_CONTRAST = 4.5;
/** A little more than needed, so that rounding never ends below it. */
const WANTED = 4.6;
const STEP = 0.005;
/** From here on people would no longer say that it is the same colour. */
const MAX_MOVE = 0.17;
const MIN_STRENGTH = 0.04;
/** Our own orange and red are 0.055 apart; closer than that, people mix up action and signal. */
const MIN_DIFFERENCE = 0.05;

function tones(brand: Oklch, theme: Theme): { tones: BrandTones; l: number } | null {
  const light = theme === 'light';
  const { surfaces, primary } = FIXED[theme];
  const soft = hexOf({ ...brand, l: light ? 0.95 : 0.27, c: Math.min(brand.c, 0.04) });
  // Text on a button: white in light, nearly black in dark.
  const text = hexOf({ ...brand, l: light ? 1 : 0.2, c: light ? 0 : Math.min(brand.c, 0.04) });
  const c = light ? brand.c : Math.min(brand.c, 0.15);
  const direction = light ? -STEP : STEP;
  for (let l = light ? brand.l : Math.max(brand.l, 0.76); l > 0.2 && l < 0.97; l += direction) {
    const action = hexOf({ ...brand, c, l });
    const hover = hexOf({ ...brand, c, l: l + (light ? -0.06 : 0.05) });
    const readable =
      [...surfaces, soft, text].every((other) => contrast(action, other) >= WANTED) &&
      contrast(hover, text) >= TEXT_CONTRAST &&
      contrast(primary, soft) >= TEXT_CONTRAST;
    if (!readable) continue;
    return {
      l,
      tones: {
        accent: action,
        'accent-soft': soft,
        'action-bg': action,
        'action-hover': hover,
        'action-text': text,
        'focus-ring': action,
      },
    };
  }
  return null;
}

export function brandFrom(input: string): Brand {
  const refuse = (problem: BrandProblem): Brand => ({ ok: false, problem });
  const hex = input.trim().toLowerCase();
  if (!/^#[\da-f]{6}$/.test(hex)) return refuse('format');
  const brand = oklchOf(hex);
  if (brand.c < MIN_STRENGTH) return refuse('grey');

  const [light, dark] = [tones(brand, 'light'), tones(brand, 'dark')];
  if (!light || !dark || brand.l - light.l > MAX_MOVE) return refuse('too_light');
  for (const signal of ['waiting', 'danger'] as const) {
    const near =
      difference(light.tones.accent, FIXED.light[signal]) < MIN_DIFFERENCE ||
      difference(dark.tones.accent, FIXED.dark[signal]) < MIN_DIFFERENCE;
    if (near) return refuse(`like_${signal}`);
  }
  return { ok: true, light: light.tones, dark: dark.tones };
}

/** For a <style> element with the nonce of the page, after the tokens. */
export function brandCss({ light, dark }: Extract<Brand, { ok: true }>): string {
  const rule = (theme: string, set: BrandTones) =>
    `[data-theme='${theme}']{${Object.entries(set)
      .map(([name, value]) => `--${name}:${value}`)
      .join(';')}}`;
  return [
    rule('light', light),
    rule('dark', dark),
    rule('system', light),
    `@media (prefers-color-scheme:dark){${rule('system', dark)}}`,
  ].join('');
}
