import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { itemClass } from '@/components/ui/popup';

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

it('an item chosen by keyboard has the focus mark in every menu and list', () => {
  const classes = itemClass.split(' ');
  // In a list with a search field the item has no focus of its own, only this attribute.
  expect(classes).toContain('data-highlighted:outline-2');
  expect(classes).toContain('data-highlighted:outline-accent');
  // Inside the item: the box around the list cuts off what is outside.
  expect(classes).toContain('-outline-offset-2');
  // This one takes the mark away, whatever stands beside it.
  expect(classes).not.toContain('outline-none');
  for (const theme of ['light', 'dark'] as const) {
    expect(colour('accent', theme)).toBe(colour('focus-ring', theme));
    expect(contrast(colour('accent', theme), colour('surface-2', theme))).toBeGreaterThanOrEqual(3);
  }
});

it('has the lapis colours of DESIGN section 2', () => {
  expect(tokens).toContain('--waiting: light-dark(#1d4f91, #8db4ea)');
  expect(tokens).toContain('--on-waiting: light-dark(#ffffff, #0f151c)');
  expect(tokens).toContain('--waiting-soft: light-dark(#e4ecf7, #1e2e44)');
  expect(tokens).not.toContain('glass');
});

/**
 * The fonts that are shown until Vazirmatn has come. No computer has all of them, so this checks the
 * sums for each; tests/e2e-preview/fonts.spec.ts measures those that the computer has.
 */
describe('fonts fitted to Vazirmatn', () => {
  const faces = [
    ...readFileSync('src/styles/theme.css', 'utf8').matchAll(/@font-face \{([^}]*)\}/g),
  ].map(([, body]) => {
    const value = (name: string) => new RegExp(`${name}: ([^;]+);`).exec(body!)?.[1] ?? '';
    return { family: value('font-family'), value };
  });
  const stack = /--font-body:([^;]*);/.exec(tokens)![1]!;

  it.each(faces)('$family is as high as Vazirmatn and in use', ({ family, value }) => {
    const size = parseFloat(value('size-adjust')) / 100;
    expect(Math.abs(parseFloat(value('ascent-override')) * size - 102.5)).toBeLessThan(0.2);
    expect(Math.abs(parseFloat(value('descent-override')) * size - 53.7)).toBeLessThan(0.2);
    // The Latin file of Vazirmatn comes before any font for Latin letters, and after all others.
    const latin = value('unicode-range').startsWith('U+0020');
    expect(stack).toContain(family);
    expect(stack.indexOf(family) > stack.indexOf('var(--font-latin)')).toBe(latin);
  });

  it('are there for Windows, Android and Linux', () => {
    const sources = faces.map(({ value }) => value('src')).join();
    for (const font of ['Tahoma', 'Noto Naskh Arabic UI', 'Noto Naskh Arabic UI Bold', 'Roboto']) {
      expect(sources).toContain(`local('${font}')`);
    }
    for (const font of ['DejaVu Sans', 'FreeSerif', 'FreeSerif Bold', 'Liberation Sans']) {
      expect(sources).toContain(`local('${font}')`);
    }
  });
});

const AGENTS = ['teal', 'olive', 'ochre', 'plum', 'rose', 'stone'];

it.each(AGENTS)('the seal colour %s is readable, and so are texts on it', (name) => {
  for (const theme of ['light', 'dark'] as const) {
    const soft = colour(`agent-${name}-soft`, theme);
    for (const text of [`agent-${name}`, 'text-primary', 'text-secondary']) {
      expect(contrast(colour(text, theme), soft), `${text}, ${theme}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

const RAW_COLOUR =
  /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i;
/** Sizes and fonts of text come from the tokens too: no text-[13px], and no style for it. */
const RAW_TYPE =
  /(?<![\w-])(?:text|font|leading|tracking)-\[|\b\d*\.?\d+(?:px|rem|em|pt)\b(?=['"`])/;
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
  return stringsOf(source).filter(
    (text) => RAW_COLOUR.test(text) || RAW_TYPE.test(text) || SIDE_CLASS.test(text),
  );
}

describe('files of the interface', () => {
  const files = globSync('src/{app,components,preview,styles}/**/*.{css,ts,tsx}').filter(
    // Input of the reseller colour, not colours of a component.
    (file) => !file.endsWith('samples.ts'),
  );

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
    ['a.tsx', `<p className="text-[13px]" />`],
    ['a.tsx', `<p className="font-[Arial]" />`],
    ['a.tsx', `<p style={{ fontSize: '13px' }} />`],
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

describe('lapis, only for work that waits for a decision', () => {
  /** The few files that may use the colour. A new one needs a reason here. */
  const ALLOWED = new Map([
    ['src/styles/tokens.css', 'the values'],
    ['src/styles/theme.css', 'the names of the classes'],
    ['src/components/ui/badge.tsx', 'the badge "waiting"'],
    ['src/app/(app)/showcase/page.tsx', 'shows every badge'],
    ['src/components/agents/waiting.tsx', 'edge, count and mark of a slip or a draft'],
    ['src/app/admin/(work)/approvals/page.tsx', 'edge of a request that waits for a second person'],
    ['src/app/app/support-access/page.tsx', 'edge of a request that waits for the owner'],
  ]);
  const LAPIS =
    /(?<![\w-])[a-z-]+-(?:on-)?waiting(?:-soft)?(?![\w-])|--(?:on-)?waiting\b|tone=\W*waiting|\btone:\s*'waiting'/;
  const uses = (source: string) => LAPIS.test(source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ''));

  it('is in no other file of the interface', () => {
    const found = globSync('src/{app,components,preview,styles}/**/*.{css,ts,tsx}')
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => !ALLOWED.has(file) && uses(readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });

  it.each([
    `<p className="p-2 text-waiting" />`,
    `<p className="hover:bg-waiting-soft" />`,
    `<p className="border-s-waiting" />`,
    `<Badge tone="waiting" />`,
    `p { color: var(--waiting); }`,
  ])('the check finds it in %s', (source) => expect(uses(source)).toBe(true));

  it.each([`const waiting = slips.length;`, `<WaitingCount count={1} />`, `t('home.waiting')`])(
    'the check accepts %s',
    (source) => expect(uses(source)).toBe(false),
  );
});

it('only the preview area knows the texts and parts of the prototypes', () => {
  const found = globSync('src/**/*.{ts,tsx,css}')
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !/^src\/(preview|app\/preview|messages\/preview)\//.test(file))
    .filter((file) =>
      /(?:from|import)\s*\(?['"][^'"]*\bpreview\b/.test(readFileSync(file, 'utf8')),
    );
  expect(found).toEqual([]);
});
