import { expect, test } from '@playwright/test';
import { MAIN, open, SIZES } from './screens';

/*
 * Until Vazirmatn has come, a font of the phone or computer is shown in its size (theme.css). This
 * measures our own texts in both, for every such font that this computer has. Windows has Tahoma,
 * GitHub has FreeSerif and Liberation Sans. The fonts of Android were measured by hand. The browser does
 * not tell the height of a font without a space, so tests/unit/look.test.ts checks the heights.
 */
const PAGES = ['home', 'approval', 'customer', 'till'];
/** How far the width of all texts together may be off. A line that is 5% longer breaks elsewhere. */
const WIDTH = 0.04;

test('the fonts shown until Vazirmatn comes have its size', async ({ page }) => {
  await page.setViewportSize(SIZES[360]);
  const texts: { text: string; weight: string }[] = [];
  for (const name of PAGES) {
    await open(page, MAIN[name]!);
    texts.push(
      ...(await page.evaluate(() =>
        [...document.querySelectorAll('body *')].flatMap((element) => {
          const { fontWeight: weight } = getComputedStyle(element);
          return [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE && element.getClientRects().length)
            .map((node) => ({ text: node.textContent!, weight }));
        }),
      )),
    );
  }
  expect(texts.length).toBeGreaterThan(100);

  const { found, missing } = await page.evaluate(async (texts) => {
    const pen = document.createElement('canvas').getContext('2d')!;
    const root = getComputedStyle(document.body);
    const nameOf = (family: string) => family.replace(/["']/g, '').split(',')[0]!;
    const scripts = {
      persian: {
        real: nameOf(root.getPropertyValue('--font-arabic')),
        part: /[\u0600-\u06ff\u200c]+/g,
      },
      latin: { real: nameOf(root.getPropertyValue('--font-latin')), part: /[ -~«»]+/g },
    };
    const measure = (family: string, weight: string, text: string) => {
      pen.font = `${weight} 100px "${family}"`;
      return pen.measureText(text);
    };
    // Each file holds all weights.
    for (const { real } of Object.values(scripts)) {
      await document.fonts.load(`100px "${real}"`, 'سلام a');
    }
    const found = [];
    const missing: string[] = [];
    const fitted = [...document.fonts].filter(({ family }) => family.includes('like Vazirmatn'));
    for (const face of fitted) {
      const family = nameOf(face.family);
      const name = `${family} ${face.weight}`;
      if (!(await face.load().catch(() => null))) {
        missing.push(name);
        continue;
      }
      const script = face.unicodeRange.toUpperCase().startsWith('U+6') ? 'persian' : 'latin';
      const { real, part } = scripts[script];
      // Medium text is drawn with the normal face, and bold text too where there is no bold one.
      const twins = fitted.filter((other) => nameOf(other.family) === family).length;
      const bold = Number(face.weight) >= 600;
      let [own, wanted] = [0, 0];
      for (const { text, weight } of texts) {
        if (twins > 1 && Number(weight) >= 600 !== bold) continue;
        for (const [piece] of text.matchAll(part)) {
          own += measure(family, weight, piece).width;
          wanted += measure(real, weight, piece).width;
        }
      }
      found.push({ name, script, width: own / wanted });
    }
    return { found, missing };
  }, texts);

  for (const { name, width } of found) console.log(`    ${name}: width ${width.toFixed(3)}`);
  if (missing.length) console.log(`    NOT MEASURED HERE, no such font: ${missing.join(', ')}`);
  // Otherwise nothing would be proven, and the speed test would measure an unfitted font.
  expect(found.filter(({ script }) => script === 'persian')).not.toEqual([]);
  for (const { name, width } of found) {
    expect.soft(Math.abs(width - 1), `width of ${name}`).toBeLessThan(WIDTH);
  }
});
