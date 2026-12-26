import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

const { showcase: texts, ui, validation } = messagesOf.fa;
const field = texts.fields;

test.use({ viewport: DESKTOP });

test('dialog: focus goes in, stays in, and returns', async ({ page }) => {
  await page.goto('/showcase');
  const opener = page.getByRole('button', { name: texts.overlays.dialog });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: texts.overlays.dialogTitle });
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('drawer: at the end side on a desktop, from the bottom on a phone', async ({ page }) => {
  await page.goto('/showcase');
  const opener = page.getByRole('button', { name: texts.overlays.drawer });
  const drawer = page.getByRole('dialog', { name: texts.overlays.drawerTitle });
  const settled = async () => {
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS('translate', /^(none|0px)$/);
    return (await drawer.boundingBox())!;
  };

  await opener.press('Enter');
  expect(await settled()).toMatchObject({ x: 0, y: 0, height: DESKTOP.height });
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();

  await page.setViewportSize(PHONE);
  await opener.click();
  const box = await settled();
  expect(box).toMatchObject({ x: 0, width: PHONE.width });
  expect(Math.round(box.y + box.height)).toBe(PHONE.height);
  // A list inside the drawer opens above it and can be used.
  await drawer.getByRole('combobox').fill('شیر');
  await page.getByRole('option', { name: field.cities.shiraz }).click();
  await expect(drawer.getByRole('combobox')).toHaveValue(field.cities.shiraz);
  await drawer.getByRole('button', { name: ui.close }).click();
  await expect(drawer).toBeHidden();
});

test('menu: arrows, Escape, choice', async ({ page }) => {
  await page.goto('/showcase');
  const opener = page.getByRole('button', { name: texts.overlays.menu });
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: texts.overlays.menuEdit })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: texts.overlays.menuPrint })).toBeFocused();
  await expectAccessible(page, '[role="menu"]');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(opener).toBeFocused();

  await page.keyboard.press('Enter');
  // The menu takes the keys only once it is there.
  await expect(page.getByRole('menuitem', { name: texts.overlays.menuEdit })).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page.getByText(texts.overlays.deleted)).toBeVisible();
});

test('confirm starts on the harmless answer; the toast offers undo', async ({ page }) => {
  await page.goto('/showcase');
  await page.getByRole('main').getByRole('button', { name: texts.overlays.confirm }).last().click();
  const dialog = page.getByRole('alertdialog', { name: texts.overlays.confirmTitle });
  await expect(dialog.getByRole('button', { name: ui.cancel })).toBeFocused();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: texts.overlays.confirm }).click();
  await expect(dialog).toBeHidden();
  const region = page.getByRole('region', { name: ui.toast.region });
  await expect(region).toHaveAttribute('aria-live', 'polite');
  await expect(region.getByText(texts.overlays.deleted)).toBeVisible();
  // On a narrow phone the word of the button stays in one piece.
  await page.setViewportSize(PHONE);
  expect(
    (await region.getByRole('button', { name: texts.overlays.undo }).boundingBox())!.height,
  ).toBeLessThan(50);
  await region.getByRole('button', { name: texts.overlays.undo }).click();
  await expect(region.getByText(texts.overlays.restored)).toBeVisible();
});

test('tabs: the arrow keys follow the direction of the page', async ({ page }) => {
  await page.goto('/showcase');
  await page.getByRole('tab', { name: texts.tabs.orders }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: texts.tabs.messages })).toBeFocused();
  await page.keyboard.press('Enter');
  // The panel before it is still there for a moment, but nobody can reach it any more.
  await expect(page.locator('[role="tabpanel"]:not([inert])')).toHaveText(texts.tabs.messagesText);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: texts.tabs.orders })).toBeFocused();
});

test('combobox: finds with other letter forms and works by keyboard', async ({ page }) => {
  await page.goto('/showcase');
  const city = page.getByRole('main').getByRole('combobox', { name: field.city });
  await city.focus();
  await page.keyboard.type('كرمان');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await expectAccessible(page, '[role="listbox"]');
  await page.keyboard.press('Enter');
  await expect(city).toHaveValue(field.cities.kermanshah);
  await expect(city).toBeFocused();
  await city.fill('zzz');
  await expect(page.getByText(ui.combobox.empty)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
});

test('form: errors of the server stand beside the fields, and nothing typed is lost', async ({
  page,
}) => {
  await page.goto('/showcase');
  const name = page.getByLabel(field.name);
  const phone = page.getByLabel(field.phone, { exact: true });
  const send = page.getByRole('button', { name: field.send });

  await phone.fill('۰۹۱۲');
  await page.getByLabel(field.note).fill('یادداشت من');
  await send.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(validation.required);
  await expect(phone).toHaveAccessibleDescription(`${field.phoneHint} ${validation.phone.invalid}`);
  await expect(phone).toHaveValue('۰۹۱۲');
  await expect(page.getByText('۴ مورد باید درست شود.')).toBeVisible();
  await expectAccessible(page);

  // The draft comes back after a reload.
  await page.reload();
  await expect(phone).toHaveValue('۰۹۱۲');
  await expect(page.getByLabel(field.note)).toHaveValue('یادداشت من');

  await name.fill('مریم');
  await phone.fill('۰۹۱۲۱۲۳۴۵۶۷');
  await page.getByLabel(field.amount).fill('۱۲٬۵۰۰٫۵');
  await page.getByRole('main').getByRole('combobox', { name: field.city }).fill('تبریز');
  await page.getByRole('option', { name: field.cities.tabriz }).click();
  await send.click();
  await expect(page.getByText('مشتری ثبت شد: ۰۹۱۲ ۱۲۳ ۴۵۶۷، ۱۲٬۵۰۰٫۵ تومان')).toBeVisible();
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);

  // After success there is no draft any more.
  await page.reload();
  await expect(name).toHaveValue('');
});

test('form: without internet the text stays and the reason is shown', async ({ page, context }) => {
  await page.goto('/showcase');
  await page.getByLabel(field.name).fill('مریم');
  await context.setOffline(true);
  await page.getByRole('button', { name: field.send }).click();
  await expect(page.getByText(ui.form.failed)).toBeVisible();
  await expect(page.getByLabel(field.name)).toHaveValue('مریم');
});

test('the tooltip opens with the keyboard', async ({ page }) => {
  await page.goto('/showcase');
  await page.getByRole('link', { name: texts.buttons.link }).first().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: texts.buttons.icon })).toBeFocused();
  await expect(page.getByText(texts.buttons.icon, { exact: true })).toBeVisible();
});

test('on a phone everything a finger needs is at least 44 px', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/showcase');
  const small = await page.evaluate(() => {
    const controls = document.querySelectorAll<HTMLElement>(
      'button, a[href], select, textarea, input:not([type="hidden"])',
    );
    return [...controls].flatMap((control) => {
      if (!control.checkVisibility() || control.matches('[aria-hidden="true"], [href="#content"]'))
        return [];
      // For a checkbox or radio the whole label is the target. A link in a sentence is an exception.
      const target = control.matches('[type="checkbox"], [type="radio"]')
        ? control.closest('label')!
        : control;
      if (getComputedStyle(target).display === 'inline') return [];
      const { width, height } = target.getBoundingClientRect();
      return width < 43.9 || height < 43.9
        ? [`${target.outerHTML.slice(0, 90)} ${width}x${height}`]
        : [];
    });
  });
  expect(small).toEqual([]);
});

test('a negative amount reads: minus, number, toman', async ({ page }) => {
  await page.goto('/showcase');
  const amount = page.locator('bdi', { hasText: '۲۵۰٬۰۰۰ تومان' }).last();
  await expect(amount).toHaveCSS('direction', 'rtl');
  // The unit stands at the left of the number.
  const [number, unit] = await amount.evaluate((element) => {
    const node = element.firstChild as Text;
    const x = (from: number) => {
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, from + 1);
      return range.getBoundingClientRect().x;
    };
    return [x(node.data.indexOf('۲')), x(node.data.indexOf('ت'))];
  });
  expect(unit).toBeLessThan(number!);
});

test('reduced motion turns movement off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/showcase');
  const button = page.getByRole('button', { name: texts.buttons.primary });
  await expect(button).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('.animate-spin')).toHaveCSS('animation-name', 'none');
});

for (const theme of ['light', 'dark']) {
  for (const [size, viewport] of Object.entries({ 360: PHONE, 1280: DESKTOP })) {
    test(`all pages are accessible and fit: ${theme}, ${size} px`, async ({
      page,
      context,
      baseURL,
    }) => {
      await choose(context, baseURL, { theme });
      await page.setViewportSize(viewport);
      for (const path of ['/', '/pricing', '/showcase', '/showcase/broken', '/no-such-page']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectAccessible(page);
        await expectNoSideScroll(page);
        if (path === '/showcase/broken') {
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(ui.pageError.title);
          await expect(page.getByRole('button', { name: ui.retry })).toBeVisible();
        }
      }
      const problems: string[] = [];
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      await page.goto('/showcase', { waitUntil: 'networkidle' });
      expect(problems).toEqual([]);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `test-results/look/showcase-${size}-${theme}.png`,
        fullPage: true,
      });
    });
  }
}

test('the showcase also works in English, left to right', async ({ page, context, baseURL }) => {
  await choose(context, baseURL, { locale: 'en' });
  await page.setViewportSize(PHONE);
  await page.goto('/showcase');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByText('12.5 toman')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/[۰-۹]/);
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.screenshot({ path: 'test-results/look/showcase-360-en.png', fullPage: true });
});

test('dates in the browser are the same as in Node', async ({ page }) => {
  await page.goto('/');
  const run = () => {
    const options = { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' } as const;
    const formats = ['fa-u-ca-persian', 'en-u-ca-persian', 'fa-u-ca-gregory'].map(
      (id) => new Intl.DateTimeFormat(id, { ...options, weekday: 'long' }),
    );
    // Every 97 days, so all months and weekdays, from 1821 to 2122.
    const days = Array.from({ length: 1133 }, (_, n) => new Date(Date.UTC(1821, 2, 21 + n * 97)));
    return days.map((day) =>
      formats.map((format) =>
        format
          .formatToParts(day)
          .filter(({ type }) => type !== 'literal' && type !== 'era')
          .map(({ value }) => value)
          .join(' '),
      ),
    );
  };
  expect(await page.evaluate(run)).toEqual(run());
});

test('without the setting the showcase does not exist', async () => {
  const child = spawn(
    process.execPath,
    ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', '127.0.0.1', '-p', '3112'],
    { env: { ...process.env, CRM_SHOWCASE: '' }, stdio: 'ignore' },
  );
  try {
    await expect(async () => {
      expect((await fetch('http://127.0.0.1:3112/api/health/live')).status).toBe(200);
    }).toPass({ timeout: 20_000 });
    for (const path of ['/showcase', '/showcase/broken']) {
      const response = await fetch(`http://127.0.0.1:3112${path}`);
      expect(response.status, path).toBe(404);
      expect(await response.text()).not.toContain(texts.values.halfToman);
    }
  } finally {
    child.kill();
    await once(child, 'exit');
  }
});
