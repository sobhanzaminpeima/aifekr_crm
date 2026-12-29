import { expect, test, type Page } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { addDays, dayIn, formatDay } from '../../src/lib/time';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

const { showcase, ui, holidays } = messagesOf.fa;
const texts = showcase.dates;
const date = ui.date;

// It is 00:30 on 2 Dey 1405 in Tehran, and still the day before in the zone of this browser.
test.use({ viewport: DESKTOP, timezoneId: 'Pacific/Honolulu' });
const MOMENT = new Date('2026-12-22T21:00:00Z');

const field = (page: Page, label: string) => page.getByRole('textbox', { name: label });
const button = (page: Page, label: string) =>
  page.getByRole('button', { name: date.open.replace('{label}', label) });
const popup = (page: Page, label: string) => page.getByRole('dialog', { name: label });
const focusedDay = (page: Page) => page.locator('[role="grid"] button:focus');

async function open(page: Page, label: string) {
  await button(page, label).click();
  await expect(popup(page, label)).toBeVisible();
  return popup(page, label);
}

test('keyboard: the arrows follow the reading direction, and the focus returns', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENT);
  await page.goto('/showcase');
  await button(page, texts.due).focus();
  await page.keyboard.press('Enter');
  const now = focusedDay(page);
  await expect(now).toHaveAccessibleName('چهارشنبه ۲ دی ۱۴۰۵');
  await expect(now).toHaveAttribute('aria-current', 'date');
  await expectAccessible(page, '[role="dialog"]');

  for (const [key, name] of [
    ['ArrowLeft', 'پنجشنبه ۳ دی ۱۴۰۵'],
    ['ArrowRight', 'چهارشنبه ۲ دی ۱۴۰۵'],
    ['ArrowDown', 'چهارشنبه ۹ دی ۱۴۰۵'],
    ['ArrowUp', 'چهارشنبه ۲ دی ۱۴۰۵'],
    ['ArrowUp', 'چهارشنبه ۲۵ آذر ۱۴۰۵'],
    ['Home', 'شنبه ۲۱ آذر ۱۴۰۵'],
    ['End', 'جمعه ۲۷ آذر ۱۴۰۵'],
    ['PageDown', 'یکشنبه ۲۷ دی ۱۴۰۵'],
    ['PageUp', 'جمعه ۲۷ آذر ۱۴۰۵'],
    ['Shift+PageDown', 'شنبه ۲۷ آذر ۱۴۰۶'],
    ['Shift+PageUp', 'جمعه ۲۷ آذر ۱۴۰۵'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(now, key).toHaveAccessibleName(name);
  }

  // The focus stays inside. The grid is one stop.
  for (let step = 0; step < 8; step++) {
    await page.keyboard.press('Tab');
    await expect(popup(page, texts.due).locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(popup(page, texts.due)).toBeHidden();
  await expect(button(page, texts.due)).toBeFocused();
  await expect(field(page, texts.due)).toHaveValue('');

  await page.keyboard.press('Enter');
  await expect(now).toHaveAccessibleName('چهارشنبه ۲ دی ۱۴۰۵');
  await page.keyboard.press('ArrowLeft');
  await expect(now).toHaveAccessibleName('پنجشنبه ۳ دی ۱۴۰۵');
  await page.keyboard.press('Enter');
  await expect(popup(page, texts.due)).toBeHidden();
  await expect(button(page, texts.due)).toBeFocused();
  await expect(field(page, texts.due)).toHaveValue('۱۴۰۵/۱۰/۰۳');
});

test('in English the week starts on Monday and ArrowRight is the next day', async ({
  page,
  context,
  baseURL,
}) => {
  await choose(context, baseURL, { locale: 'en' });
  await page.clock.setFixedTime(MOMENT);
  await page.goto('/showcase');
  const en = messagesOf.en;
  await page
    .getByRole('button', { name: en.ui.date.open.replace('{label}', en.showcase.dates.due) })
    .click();
  await expect(page.getByRole('columnheader').first()).toHaveAccessibleName('Monday');
  await expect(focusedDay(page)).toHaveAccessibleName('Wednesday 23 December 2026');
  await page.keyboard.press('ArrowRight');
  await expect(focusedDay(page)).toHaveAccessibleName('Thursday 24 December 2026');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: en.showcase.dates.due })).toHaveValue(
    '2026-12-24',
  );
});

test('typed dates are read in every form, and a wrong one is explained', async ({ page }) => {
  await page.goto('/showcase');
  const due = field(page, texts.due);
  for (const typed of ['1405/10/2', '۱۴۰۵-۱۰-۰۲', '١٤٠٥.١٠.٢', '14051002', '۲ دی ۱۴۰۵']) {
    await due.fill(typed);
    await due.blur();
    await expect(due).toHaveValue('۱۴۰۵/۱۰/۰۲');
    await expect(due).not.toHaveAttribute('aria-invalid');
  }
  const example = '۱۴۰۵/۱۰/۰۲';
  for (const [typed, problem] of [
    ['۰۵/۱۰/۰۲', date.problems.format.replace('{example}', example)],
    ['2026-12-23', date.problems.year.jalali.replace('{example}', example)],
    ['۱۴۰۴/۱۲/۳۰', date.problems.no_such_day],
  ] as const) {
    await due.fill(typed);
    await due.blur();
    await expect(due).toHaveValue(typed);
    await expect(due).toHaveAccessibleDescription(`${texts.dueHint} ${problem}`);
  }
  await expectAccessible(page);

  // The calendar opens at the typed day, here the last one of a leap year.
  await due.fill('۱۴۰۳/۱۲/۳۰');
  const dialog = await open(page, texts.due);
  await expect(focusedDay(page)).toHaveAccessibleName('پنجشنبه ۳۰ اسفند ۱۴۰۳');
  await expect(dialog.getByRole('gridcell', { selected: true })).toHaveText('۳۰');
  await dialog.getByRole('button', { name: date.clear }).click();
  await expect(due).toHaveValue('');
});

test('month, year and holidays', async ({ page }) => {
  await page.clock.setFixedTime(MOMENT);
  await page.goto('/showcase');
  const dialog = await open(page, texts.due);
  const month = dialog.getByRole('combobox', { name: date.month });
  await month.focus();
  await month.selectOption('بهمن');
  await expect(month).toBeFocused();
  const day = dialog.getByRole('button', { name: `۲۲ بهمن ۱۴۰۵، ${holidays.revolution}` });
  await expect(day).toBeVisible();
  await expect(dialog.getByRole('list', { name: date.holidays })).toContainText(
    holidays.revolution,
  );
  await dialog.getByRole('combobox', { name: date.year }).selectOption('۱۴۰۴');
  await expect(dialog.getByRole('button', { name: /۲۲ بهمن ۱۴۰۴/ })).toBeVisible();
  await dialog.getByRole('button', { name: date.nextMonth }).click();
  await dialog.getByRole('button', { name: date.nextMonth }).click();
  await expect(month).toHaveValue('1');
  await expect(dialog.getByRole('button', { name: holidays.nature })).toBeVisible();
  await dialog.getByRole('button', { name: date.today }).click();
  await expect(field(page, texts.due)).toHaveValue('۱۴۰۵/۱۰/۰۲');
});

test('the edges: no day before 1200 and after 1500', async ({ page }) => {
  await page.goto('/showcase');
  for (const [typed, key, name, end] of [
    ['۱۲۰۰/۰۱/۰۱', 'ArrowRight', /^\S+ ۱ فروردین ۱۲۰۰/, date.previousMonth],
    ['۱۵۰۰/۱۲/۲۹', 'PageDown', /(۲۹|۳۰) اسفند ۱۵۰۰$/, date.nextMonth],
  ] as const) {
    await field(page, texts.due).fill(typed);
    const dialog = await open(page, texts.due);
    await page.keyboard.press(key);
    await expect(focusedDay(page)).toHaveAccessibleName(name);
    await expect(dialog.getByRole('button', { name: end })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Escape');
  }
});

test('limits and full days cannot be chosen, by mouse, keyboard or typing', async ({ page }) => {
  await page.goto('/showcase');
  // The page takes today from the server, so this test uses the real clock.
  const today = dayIn(new Date(), 'Asia/Tehran');
  const tomorrow = addDays(today, 1);
  const visit = field(page, texts.visit);
  await open(page, texts.visit);
  await page.keyboard.press('ArrowLeft');
  await expect(focusedDay(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(focusedDay(page)).toHaveAccessibleName(
    new RegExp(`^${formatDay(tomorrow, 'fa', 'long')}`),
  );
  await page.keyboard.press('Enter');
  await expect(popup(page, texts.visit)).toBeVisible();
  // The keys stop at the last allowed day.
  for (let step = 0; step < 3; step++) await page.keyboard.press('PageDown');
  await expect(focusedDay(page)).toHaveAccessibleName(
    new RegExp(`^${formatDay(addDays(today, 30), 'fa', 'long')}`),
  );
  await page.keyboard.press('Escape');

  for (const [day, problem] of [
    [tomorrow, date.problems.not_available],
    [addDays(today, -1), date.problems.too_early.replace('{day}', formatDay(today, 'fa'))],
    [
      addDays(today, 31),
      date.problems.too_late.replace('{day}', formatDay(addDays(today, 30), 'fa')),
    ],
  ] as const) {
    await visit.fill(formatDay(day, 'fa', 'short'));
    await visit.blur();
    await expect(visit).toHaveAccessibleDescription(`${texts.visitHint} ${problem}`);
  }
});

test('range: ready ranges, two clicks in any order, typing and the server', async ({ page }) => {
  await page.clock.setFixedTime(MOMENT);
  await page.goto('/showcase');
  const group = page.getByRole('group', { name: texts.period, exact: true });
  const from = group.getByRole('textbox', { name: date.from });
  const to = group.getByRole('textbox', { name: date.to });

  for (const [name, first, last] of [
    ['yesterday', '۱۴۰۵/۱۰/۰۱', '۱۴۰۵/۱۰/۰۱'],
    ['thisWeek', '۱۴۰۵/۰۹/۲۸', '۱۴۰۵/۱۰/۰۴'],
    ['lastMonth', '۱۴۰۵/۰۹/۰۱', '۱۴۰۵/۰۹/۳۰'],
    ['thisYear', '۱۴۰۵/۰۱/۰۱', '۱۴۰۵/۱۲/۲۹'],
  ] as const) {
    const dialog = await open(page, texts.period);
    await dialog.getByRole('button', { name: date.ranges[name], exact: true }).click();
    await expect(from).toHaveValue(first);
    await expect(to).toHaveValue(last);
  }

  // From the field with the first of Farvardin: choose the 10th, then the 5th.
  let dialog = await open(page, texts.period);
  await expect(dialog.getByRole('button', { name: date.ranges.thisYear })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: '۱۰ فروردین ۱۴۰۵' }).click();
  await expect(dialog.getByText(date.pickTo)).toBeVisible();
  await expectAccessible(page, '[role="dialog"]');
  await dialog.getByRole('button', { name: /^\S+ ۵ فروردین ۱۴۰۵/ }).click();
  await expect(dialog).toBeHidden();
  await expect(from).toHaveValue('۱۴۰۵/۰۱/۰۵');
  await expect(to).toHaveValue('۱۴۰۵/۰۱/۱۰');
  dialog = await open(page, texts.period);
  await expect(dialog.getByRole('gridcell', { selected: true })).toHaveCount(6);
  await expect(dialog.getByRole('button', { name: date.ranges.custom })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');

  await to.fill('۱۴۰۴/۱/۱');
  await to.blur();
  await expect(to).toHaveAccessibleDescription(date.problems.order);
  // The server reads the same text and refuses it too.
  const send = page.getByRole('button', { name: texts.send });
  await send.click();
  await expect(field(page, texts.due)).toBeFocused();
  await expect(field(page, texts.due)).toHaveAccessibleDescription(
    `${texts.dueHint} ${messagesOf.fa.validation.required}`,
  );
  await field(page, texts.due).fill('۲ دی ۱۴۰۵');
  await to.fill('14050131');
  await send.click();
  await expect(
    page.getByText('گزارش از ۵ فروردین ۱۴۰۵ تا ۳۱ فروردین ۱۴۰۵ است؛ موعد پیگیری ۲ دی ۱۴۰۵.'),
  ).toBeVisible();
});

test('the Gregorian calendar inside a Persian page', async ({ page }) => {
  await page.clock.setFixedTime(MOMENT);
  await page.goto('/showcase');
  const dialog = await open(page, texts.gregorian);
  await expect(focusedDay(page)).toHaveAccessibleName('چهارشنبه ۲۳ دسامبر ۲۰۲۶');
  await expect(page.getByRole('columnheader').first()).toHaveAccessibleName('شنبه');
  await dialog.getByRole('button', { name: '۲۵ دسامبر ۲۰۲۶' }).click();
  await expect(field(page, texts.gregorian)).toHaveValue('۲۰۲۶/۱۲/۲۵');
  await expect(button(page, texts.disabled)).toBeDisabled();
});

for (const theme of ['light', 'dark']) {
  for (const [size, viewport] of Object.entries({ 360: PHONE, 1280: DESKTOP })) {
    test(`the calendars are accessible and fit: ${theme}, ${size} px`, async ({
      page,
      context,
      baseURL,
    }) => {
      await choose(context, baseURL, { theme });
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(new Date('2027-02-10T08:00:00Z')); // 21 Bahman 1405
      await page.goto('/showcase');
      for (const [name, label] of [
        ['day', texts.due],
        ['range', texts.period],
      ] as const) {
        const dialog = await open(page, label);
        if (name === 'range') {
          await dialog.getByRole('button', { name: '۱۵ بهمن ۱۴۰۵' }).click();
          await dialog.getByRole('button', { name: '۲۰ بهمن ۱۴۰۵' }).focus();
        }
        await expectAccessible(page, '[role="dialog"]');
        await expectNoSideScroll(page);
        const box = (await dialog.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        if (viewport === PHONE) {
          // A sheet from the bottom, as wide as the phone, where everything is large enough.
          expect(Math.round(box.y + box.height)).toBe(viewport.height);
          expect(box.width).toBe(viewport.width);
          const small = await dialog.locator('button, select').evaluateAll((all) =>
            all
              .map((one) => ({
                name: one.outerHTML.slice(0, 80),
                box: one.getBoundingClientRect(),
              }))
              .filter((one) => one.box.width < 43.9 || one.box.height < 43.9)
              .map((one) => `${one.name} ${one.box.width}x${one.box.height}`),
          );
          expect(small).toEqual([]);
        }
        await page.screenshot({ path: `test-results/look/date-${name}-${size}-${theme}.png` });
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
      }
    });
  }
}
