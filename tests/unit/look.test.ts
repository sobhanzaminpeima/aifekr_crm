import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync('src/styles/tokens.css', 'utf8');
const themes = { light: 2, dark: 3 } as const;
type Theme = keyof typeof themes;

const pairs = new Map(
  [...tokens.matchAll(/--([\w-]+):\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\)/g)].map(
    (match) => [match[1]!, match],
  ),
);
const colour = (name: string, theme: Theme) => {
  const pair = pairs.get(name);
  if (!pair) throw new Error(`No colour --${name}`);
  return pair[themes[theme]]!;
};

/** WCAG 2.2, relative luminance and contrast. */
const luminance = (hex: string) =>
  [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index]!, 0);
function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const surfaces = ['surface-0', 'surface-1', 'surface-2'];
const texts: [text: string, backgrounds: string[]][] = [
  ['text-primary', [...surfaces, 'surface-3', 'accent-soft']],
  ['text-secondary', [...surfaces, 'surface-3']],
  ['text-muted', [...surfaces, 'surface-3']],
  ['accent', [...surfaces, 'accent-soft']],
  ['danger', surfaces],
  ['action-text', ['action-bg', 'action-hover']],
  ['on-waiting', ['waiting']],
  ['on-danger', ['danger']],
  ...['waiting', 'success', 'warning', 'danger', 'info'].map((tone): [string, string[]] => [
    tone,
    [`${tone}-soft`],
  ]),
];
const controls: [part: string, backgrounds: string[]][] = [
  ['field-border', surfaces],
  ['focus-ring', surfaces],
  ['action-bg', surfaces],
  ['danger', surfaces],
  ['waiting', surfaces],
];

describe.each(['light', 'dark'] as const)('contrast in the %s theme', (theme) => {
  it.each(texts)('text %s is at least 4.5:1', (text, backgrounds) => {
    for (const background of backgrounds) {
      const value = contrast(colour(text, theme), colour(background, theme));
      expect(value, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it.each(controls)('control %s is at least 3:1', (part, backgrounds) => {
    for (const background of backgrounds) {
      const value = contrast(colour(part, theme), colour(background, theme));
      expect(value, `${part} on ${background}`).toBeGreaterThanOrEqual(3);
    }
  });
});

it('has the lapis colours of DESIGN section 2', () => {
  expect(tokens).toContain('--waiting: light-dark(#1d4f91, #8db4ea)');
  expect(tokens).toContain('--on-waiting: light-dark(#ffffff, #0f151c)');
  expect(tokens).toContain('--waiting-soft: light-dark(#e4ecf7, #1e2e44)');
  expect(tokens).not.toContain('glass');
});

const RAW_COLOUR =
  /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i;
/** Tailwind classes with a side of the screen. `-translate-x` and `scale-x` have no logical twin. */
const SIDE_CLASS =
  /(?<![\w-])-?(?:[mp][lr]|left|right|border-[lr]|rounded-(?:[lr]|[tb][lr])|scroll-[mp][lr])(?=-|\s|['"`]|$)|(?<![\w-])(?:text|float|clear|object|bg|origin)-(?:left|right)\b/;
const SIDE_PROPERTY =
  /(?:^|[;{\s])(?:(?:margin|padding|border)-(?:left|right)[\w-]*|left|right|border-(?:top|bottom)-(?:left|right)-radius)\s*:|(?:text-align|float|clear)\s*:\s*(?:left|right)/m;

const stringsOf = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').match(/(['"`])(?:(?!\1)[^\\]|\\.)*\1/g) ??
  [];

/** What breaks the rules in one file. */
function problems(file: string, source: string): string[] {
  if (file.endsWith('.css')) {
    const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
    const colours = file.endsWith('tokens.css') ? null : RAW_COLOUR.exec(css);
    return [colours, SIDE_PROPERTY.exec(css)].flatMap((match) => (match ? [match[0].trim()] : []));
  }
  return stringsOf(source).filter((text) => RAW_COLOUR.test(text) || SIDE_CLASS.test(text));
}

describe('files of the interface', () => {
  const files = globSync('src/{app,components,styles}/**/*.{css,ts,tsx}');

  it('use only tokens for colours, and start and end instead of left and right', () => {
    expect(files.length).toBeGreaterThan(30);
    const found = files.flatMap((file) =>
      problems(file, readFileSync(file, 'utf8')).map((problem) => `${file}: ${problem}`),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['a.tsx', `<p className="p-2 ml-4" />`],
    ['a.tsx', `<p className="sm:-mr-2" />`],
    ['a.tsx', `<p className={cx('text-right')} />`],
    ['a.tsx', `<p className="absolute left-0" />`],
    ['a.tsx', `<p className="rounded-tl-md" />`],
    ['a.tsx', `<p className="border-l" />`],
    ['a.tsx', `<p className="bg-[#fff]" />`],
    ['a.tsx', `<p style={{ color: 'rgb(0, 0, 0)' }} />`],
    ['a.css', `p { color: #ff0000; }`],
    ['a.css', `p { margin-left: 1rem; }`],
    ['a.css', `p { text-align: right; }`],
  ])('the check finds the problem in %s: %s', (file, source) =>
    expect(problems(file, source)).toHaveLength(1),
  );

  it.each([
    ['a.tsx', `<p className="ms-4 pe-2 start-0 rounded-s-md text-start bg-action" />`],
    ['src/styles/tokens.css', `:root { --a: #fff; }`],
    ['a.css', `p { margin-inline-start: 1rem; color: var(--accent); }`],
  ])('the check accepts %s: %s', (file, source) => expect(problems(file, source)).toEqual([]));
});
