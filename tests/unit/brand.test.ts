import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { brandCss, brandFrom, FIXED, type Brand } from '@/lib/brand';
import { contrast } from '@/lib/brand/oklch';

const tokens = readFileSync('src/styles/tokens.css', 'utf8');

function accepted(colour: string): Extract<Brand, { ok: true }> {
  const brand = brandFrom(colour);
  if (!brand.ok) throw new Error(`${colour}: ${brand.problem}`);
  return brand;
}

it('knows the same fixed colours as tokens.css', () => {
  const names = { primary: 'text-primary', waiting: 'waiting', danger: 'danger' } as const;
  const pair = (name: string, light: string, dark: string) =>
    expect(tokens).toContain(`--${name}: light-dark(${light}, ${dark})`);
  for (const [key, name] of Object.entries(names)) {
    pair(name, FIXED.light[key as keyof typeof names], FIXED.dark[key as keyof typeof names]);
  }
  FIXED.light.surfaces.forEach((light, n) => pair(`surface-${n}`, light, FIXED.dark.surfaces[n]!));
});

/** Every 30 degrees of hue, in five lightnesses and two strengths. */
const many = Array.from({ length: 12 }, (_, hue) =>
  [0.2, 0.35, 0.5, 0.65, 0.8].flatMap((l) => [0.6, 1].map((s) => fromHsl(hue * 30, s, l))),
).flat();
function fromHsl(h: number, s: number, l: number): string {
  const part = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}

it('every accepted colour is readable everywhere it is used, in both themes', () => {
  let count = 0;
  for (const colour of many) {
    const brand = brandFrom(colour);
    if (!brand.ok) continue;
    count++;
    for (const theme of ['light', 'dark'] as const) {
      const tones = brand[theme];
      const { surfaces, primary } = FIXED[theme];
      const pairs: [string, string][] = [
        ...surfaces.map((surface): [string, string] => [tones.accent, surface]),
        [tones.accent, tones['accent-soft']],
        [primary, tones['accent-soft']],
        [tones['action-text'], tones['action-bg']],
        [tones['action-text'], tones['action-hover']],
        ...surfaces.map((surface): [string, string] => [tones['focus-ring'], surface]),
      ];
      for (const [text, background] of pairs) {
        const value = contrast(text, background);
        expect(value, `${colour} ${theme}: ${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
  expect(count).toBeGreaterThan(30);
});

describe('one colour', () => {
  it('stays as it is when it is readable', () => {
    expect(accepted('#0f766e').light.accent).toBe('#0f766e');
    expect(accepted(' #AE3D09 ').light['action-bg']).toBe('#ae3d09');
  });

  it('is made darker when it is a little too light', () => {
    const { accent } = accepted('#f97316').light;
    expect(accent).not.toBe('#f97316');
    expect(contrast(accent, '#ffffff')).toBeGreaterThan(4.5);
  });

  it.each([
    ['red', 'format'],
    ['#12345', 'format'],
    ['#ae3d09;}body{display:none', 'format'],
    ['#777777', 'grey'],
    ['#ffd400', 'too_light'],
    ['#1d4f91', 'like_waiting'],
    ['#2563eb', 'like_waiting'],
    ['#a62e35', 'like_danger'],
  ])('%s is refused: %s', (colour, problem) =>
    expect(brandFrom(colour)).toEqual({ ok: false, problem }),
  );
});

it('the style changes the action tones and nothing else', () => {
  const css = brandCss(accepted('#0f766e'));
  const names = new Set([...css.matchAll(/--([\w-]+):/g)].map((match) => match[1]));
  expect([...names].sort()).toEqual(
    ['accent', 'accent-soft', 'action-bg', 'action-hover', 'action-text', 'focus-ring'].sort(),
  );
  for (const name of names) expect(tokens).toContain(`--${name}: light-dark(`);
});
