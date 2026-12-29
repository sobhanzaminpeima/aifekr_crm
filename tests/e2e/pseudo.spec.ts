import { expect, test, type Page } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { alive, choose, expectNoSideScroll, PHONE } from './support';

// The pseudo-language of src/lib/i18n/pseudo.ts: every text from the message files stands between
// ⟦ and ⟧ and is longer than the real one.

/** Runs in the page. Names of months and weekdays come from Intl and are given as `known`. */
function look(known: string[]) {
  const visible = (element: Element) =>
    element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !element.closest('.sr-only');
  const problems: string[] = [];

  // 1. Letters outside the marks are not from the message files.
  const strange = (text: string) => {
    let rest = text;
    while (/⟦[^⟦⟧]*⟧/.test(rest)) rest = rest.replace(/⟦[^⟦⟧]*⟧/g, ' ');
    for (const name of known) rest = rest.replaceAll(name, ' ');
    return /\p{L}/u.test(rest);
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const texts: { element: Element; boxes: DOMRect[] }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement!;
    const text = node.textContent!.trim();
    if (!text || element.closest('script, style, noscript, template')) continue;
    // A time and a code or phone number are data.
    // A text around a bold name has its two marks in two pieces, so then its whole line is read.
    const isPiece = /[⟦⟧]/.test(text) && !strange(element.textContent!);
    if (!element.closest('time, bdi') && strange(text) && !isPiece)
      problems.push(`hard-coded: ${text}`);
    if (!visible(element) || element.closest('option')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    texts.push({ element, boxes: [...range.getClientRects()].filter((box) => box.width > 1) });
  }
  for (const element of document.querySelectorAll('*')) {
    for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'aria-description']) {
      const text = element.getAttribute(name);
      if (text && strange(text)) problems.push(`hard-coded ${name}: ${text}`);
    }
  }

  // 2. No text leaves its box or the window, and none lies on another one.
  const floats = (element: Element) => {
    for (let each: Element | null = element; each; each = each.parentElement) {
      if (['fixed', 'sticky'].includes(getComputedStyle(each).position)) return true;
    }
    return false;
  };
  for (const { element, boxes } of texts) {
    const style = getComputedStyle(element);
    const cuts = style.overflowX !== 'visible' || style.overflowY !== 'visible';
    const tooWide = element.scrollWidth > element.clientWidth + 1;
    const tooHigh = element.scrollHeight > element.clientHeight + 1;
    if (cuts && style.display !== 'inline' && (tooWide || tooHigh)) {
      problems.push(`cut: ${element.textContent}`);
    }
    // A row that people can scroll sideways, such as tabs, is not a cut.
    if (element.closest('[role="tablist"]')) continue;
    if (boxes.some((box) => box.left < -1 || box.right > innerWidth + 1)) {
      problems.push(`outside the window: ${element.textContent}`);
    }
  }
  const still = texts.filter(
    ({ element }) => !floats(element) && !element.closest('[role="tablist"]'),
  );
  still.forEach((one, index) => {
    for (const other of still.slice(index + 1)) {
      if (one.element.contains(other.element) || other.element.contains(one.element)) continue;
      const overlap = one.boxes.some((a) =>
        other.boxes.some(
          (b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
            // Line boxes are higher than the letters.
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > a.height / 3,
        ),
      );
      if (overlap)
        problems.push(`overlap: ${one.element.textContent} / ${other.element.textContent}`);
    }
  });
  return problems;
}

const namesOf = (locale: 'fa' | 'en') => {
  const calendars = ['persian', 'gregory'];
  const days = Array.from({ length: 366 }, (_, index) => new Date(Date.UTC(2024, 0, 1 + index)));
  const names = calendars.flatMap((calendar) =>
    (['month', 'weekday'] as const).flatMap((part) => {
      const format = new Intl.DateTimeFormat(`${locale}-u-ca-${calendar}`, {
        timeZone: 'UTC',
        [part]: 'long',
      });
      return days.flatMap((day) =>
        format.formatToParts(day).flatMap(({ type, value }) => (type === part ? [value] : [])),
      );
    }),
  );
  const all = [...new Set(names)];
  // The heads of the calendar show the first letters of a weekday.
  return [...all, ...all.map((name) => name.slice(0, locale === 'fa' ? 1 : 2))].sort(
    (a, b) => b.length - a.length,
  );
};

const check = async (page: Page, locale: 'fa' | 'en') => {
  // The short heads are allowed only in the calendar.
  const inCalendar = (await page.getByRole('grid').count()) > 0;
  const known = namesOf(locale).filter((name) => inCalendar || name.length > 2);
  expect(await page.evaluate(look, known)).toEqual([]);
  await expectNoSideScroll(page);
};

for (const locale of ['fa', 'en'] as const) {
  test(`long and accented texts fit on a phone, and none is hard-coded: ${locale}`, async ({
    page,
    context,
    baseURL,
  }) => {
    await choose(context, baseURL, { locale, pseudo: 'on' });
    await page.setViewportSize(PHONE);
    for (const path of ['/', '/no-such-page', '/showcase/broken', '/showcase']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { level: 1 })).toContainText('⟧');
      await check(page, locale);
    }
    await page.screenshot({ path: `test-results/look/pseudo-360-${locale}.png`, fullPage: true });

    // The popups, one after the other.
    const { overlays, dates } = messagesOf[locale].showcase;
    const { nav } = messagesOf[locale].ui;
    const triggers = [
      ...(await page.locator('main button[aria-haspopup]').all()),
      page.locator('nav:visible button').last(),
    ];
    expect(triggers.length).toBeGreaterThanOrEqual(8);
    expect([overlays.dialog, dates.due, nav.more].every(Boolean)).toBe(true);
    for (const trigger of triggers) {
      if (await trigger.isDisabled()) continue;
      if ((await trigger.getAttribute('aria-haspopup')) === 'listbox') continue;
      await trigger.click();
      const popup = page.locator('[role="dialog"], [role="alertdialog"], [role="menu"]');
      await expect(popup).toBeVisible();
      await popup.evaluate((element) =>
        Promise.all(element.getAnimations().map((animation) => animation.finished)),
      );
      const problems = (await page.evaluate(look, namesOf(locale))).filter(
        // The page behind an open popup lies below it by design.
        (problem) => !problem.startsWith('overlap'),
      );
      expect(problems).toEqual([]);
      await expectNoSideScroll(page);
      await page.keyboard.press('Escape');
      await expect(popup).toHaveCount(0);
    }
  });
}

test('the check itself finds a hard-coded, a cut and an overlapping text', async ({
  page,
  context,
  baseURL,
}) => {
  await choose(context, baseURL, { locale: 'en', pseudo: 'on' });
  await page.setViewportSize(PHONE);
  await page.goto('/', { waitUntil: 'networkidle' });
  await alive(page.locator('main'));
  await page.evaluate(() => {
    const add = (text: string, change: (style: CSSStyleDeclaration) => void) => {
      const element = document.createElement('p');
      element.textContent = text;
      change(element.style);
      document.querySelector('main')!.append(element);
    };
    add('Forgotten', () => {});
    add('⟦Much too long for this box⟧', (style) => {
      Object.assign(style, { width: '40px', overflow: 'hidden', whiteSpace: 'nowrap' });
    });
    add('⟦Over⟧', (style) => Object.assign(style, { marginTop: '-1.8em' }));
  });
  const problems = (await page.evaluate(look, [])).join('\n');
  expect(problems).toContain('hard-coded: Forgotten');
  expect(problems).toContain('cut: ⟦Much too long');
  expect(problems).toContain('overlap: ⟦Much too long for this box⟧ / ⟦Over⟧');
});
