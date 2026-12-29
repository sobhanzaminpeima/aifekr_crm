import { expect, test, type Page } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { DESKTOP, PHONE } from './support';

const { showcase, ui, home } = messagesOf.fa;
const PAGES = ['/', '/pricing', '/showcase', '/showcase/broken', '/no-such-page'];

/** Everything that the policy of the page has refused, also inside a page that is gone by now. */
function refusedBy(page: Page): string[] {
  const refused: string[] = [];
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) refused.push(message.text());
  });
  return refused;
}

const nonceOf = (policy: string | undefined) => /'nonce-([^']+)'/.exec(policy ?? '')?.[1];

test('every kind of answer has the security headers', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const script = /\/_next\/static\/[^"]+\.js/.exec(html)![0];
  const evil = { headers: { origin: 'https://evil.example' } };
  const answers = [
    [200, await request.get('/')],
    [404, await request.get('/no-such-page')],
    [500, await request.get('/showcase/broken')],
    [200, await request.get('/api/health/live')],
    [200, await request.get('/api/health/ready')],
    [404, await request.get('/api/no-such-address')],
    [405, await request.post('/api/health/live')],
    [403, await request.post('/', evil)],
    [200, await request.get(script)],
    [404, await request.get('/_next/static/no-such-file.js')],
  ] as const;
  for (const [status, answer] of answers) {
    const headers = answer.headers();
    const what = `${answer.url()} ${status}`;
    expect(answer.status(), what).toBe(status);
    expect(headers, what).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
      'permissions-policy': expect.stringContaining('camera=()'),
      'content-security-policy': expect.stringMatching(
        /default-src 'none'.*frame-ancestors 'none'/,
      ),
    });
    expect(headers['content-security-policy'], what).not.toMatch(/unsafe-(inline|eval)/);
    expect(headers, what).not.toHaveProperty('x-powered-by');
    // This server has no https, so it must not ask browsers for it.
    expect(headers, what).not.toHaveProperty('strict-transport-security');
    if (!answer.url().endsWith(script)) expect(headers['cache-control'], what).toMatch(/no-store/);
  }
  expect((await request.get(script)).headers()['cache-control']).toContain('immutable');
});

test('each page has a new nonce, and every script in its HTML carries it', async ({ request }) => {
  const seen = new Set<string>();
  for (const path of [...PAGES, ...PAGES]) {
    // A visitor cannot choose the nonce.
    const answer = await request.get(path, {
      headers: { 'x-nonce': 'mine', 'content-security-policy': "script-src 'nonce-mine'" },
    });
    const nonce = nonceOf(answer.headers()['content-security-policy'])!;
    seen.add(nonce);
    const html = await answer.text();
    const scripts = html.match(/<script\b[^>]*>/g)!;
    expect(scripts.length).toBeGreaterThan(3);
    for (const tag of scripts) expect(tag, path).toContain(`nonce="${nonce}"`);
    expect(html, path).not.toMatch(/<[a-z][^>]*\son[a-z]+="/);
  }
  expect(seen.size).toBe(PAGES.length * 2);
});

test('the policy refuses nothing that the pages need, with every popup open', async ({ page }) => {
  const refused = refusedBy(page);
  await page.setViewportSize(DESKTOP);
  for (const path of PAGES) await page.goto(path, { waitUntil: 'networkidle' });

  await page.goto('/showcase');
  const main = page.getByRole('main');
  const { overlays, fields, dates } = showcase;
  const close = async () => {
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"], [role="alertdialog"], [role="menu"]')).toHaveCount(
      0,
    );
  };
  for (const [name, role] of [
    [overlays.dialog, 'dialog'],
    [overlays.drawer, 'dialog'],
    [overlays.menu, 'menu'],
    [ui.date.open.replace('{label}', dates.due), 'dialog'],
    [ui.date.open.replace('{label}', dates.period), 'dialog'],
  ] as const) {
    await main.getByRole('button', { name }).click();
    await expect(page.getByRole(role)).toBeVisible();
    await close();
  }
  await main.getByRole('button', { name: overlays.confirm }).last().click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await close();
  await main.getByRole('combobox', { name: fields.city }).fill('ت');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await main.getByRole('button', { name: showcase.buttons.icon }).hover();
  await expect(page.getByText(showcase.buttons.icon, { exact: true })).toBeVisible();
  await main.getByRole('button', { name: overlays.problem }).click();
  await expect(page.getByText(overlays.problemText)).toBeVisible();

  await page.setViewportSize(PHONE);
  await page.goto('/showcase');
  await page.getByRole('button', { name: ui.nav.more }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(refused).toEqual([]);
});

test('a script or style that somebody puts into the page does nothing', async ({ page }) => {
  const refused = refusedBy(page);
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const bad =
      '<script>window.hacked = 1</script><script nonce="guess">window.hacked = 2</script>' +
      '<script src="https://evil.example/x.js"></script>' +
      '<img src="/none" onerror="window.hacked = 3">' +
      '<style>h1 { color: rgb(1, 2, 3) !important }</style>' +
      '<p id="styled" style="color: rgb(1, 2, 3)">x</p><base href="https://evil.example/">';
    await route.fulfill({
      response,
      body: (await response.text()).replace(/<body[^>]*>/, (tag) => tag + bad),
    });
  });
  await page.goto('/');
  await expect(page.locator('#styled')).toBeAttached();
  const found = await page.evaluate(() => ({
    hacked: 'hacked' in window,
    colours: ['h1', '#styled'].map((one) => getComputedStyle(document.querySelector(one)!).color),
    base: document.baseURI,
  }));
  expect(found.hacked).toBe(false);
  expect(found.colours).not.toContain('rgb(1, 2, 3)');
  expect(found.base).not.toContain('evil');
  expect(refused.length).toBeGreaterThanOrEqual(6);
});

test('with all outside addresses blocked, every page loads completely', async ({
  page,
  context,
  baseURL,
}) => {
  const ours = new URL(baseURL!).host;
  const outside: string[] = [];
  const failed: string[] = [];
  await context.route(
    (url) => url.host !== ours,
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    },
  );
  page.on('requestfailed', (request) => {
    // Next.js cancels a prefetch when the page changes.
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') failed.push(request.url());
  });
  for (const path of PAGES) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((font) => font.status === 'loaded').length;
    });
    expect(fonts, path).toBeGreaterThan(0);
  }
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(home.heading);
  expect(outside).toEqual([]);
  expect(failed).toEqual([]);
});

test('another site cannot send something with the cookies of a visitor', async ({
  request,
  baseURL,
}) => {
  const post = async (headers: Record<string, string>) =>
    (await request.post('/api/health/live', { headers })).status();
  // 405 comes from the address itself, so the request has passed the check.
  expect(await post({ origin: baseURL! })).toBe(405);
  expect(await post({})).toBe(405);
  expect(await post({ origin: 'https://evil.example' })).toBe(403);
  // The Host header changes nothing: only CRM_APP_URL counts.
  expect(await post({ origin: 'https://evil.example', 'x-forwarded-host': 'evil.example' })).toBe(
    403,
  );
  expect(await post({ cookie: '__Host-crm-theme=dark' })).toBe(403);
  const large = await request.post('/api/health/live', {
    headers: { origin: baseURL! },
    data: 'x'.repeat(1024 * 1024 + 1),
  });
  expect(large.status()).toBe(413);
});

test('no answer sets a cookie for another host, and ours are host-only', async ({
  page,
  context,
}) => {
  const set: string[] = [];
  page.on('response', async (response) => {
    for (const { name, value } of await response.headersArray()) {
      if (name.toLowerCase() === 'set-cookie') set.push(value);
    }
  });
  await page.setViewportSize(DESKTOP);
  for (const path of [...PAGES, '/api/health/live', '/api/health/ready']) await page.goto(path);
  await page.goto('/showcase');
  await page.getByRole('radio', { name: ui.theme.dark }).check({ force: true });
  await page.getByRole('button', { name: ui.nav.collapse }).click();

  for (const cookie of set) {
    expect(cookie).toMatch(/^__Host-crm-[a-z]+=/);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).not.toMatch(/; Domain=/i);
  }
  const cookies = await context.cookies();
  expect(cookies.length).toBeGreaterThanOrEqual(2);
  for (const cookie of cookies) {
    expect(cookie.name).toMatch(/^__Host-crm-/);
    // A cookie for a domain and its subdomains starts with a dot.
    expect(cookie).toMatchObject({ secure: true, path: '/', domain: '127.0.0.1' });
    expect(cookie.sameSite).toBe('Lax');
  }
});
