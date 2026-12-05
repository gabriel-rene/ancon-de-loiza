import { chromium, expect, test, type Page } from '@playwright/test';

const ready = (page: Page) => page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
/** Accessible-ish name of the focused element. */
const focused = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  return a ? (a.getAttribute('aria-label') ?? a.textContent ?? '').trim() : '';
});

/** The two story chapters get the same checks as the older eras. */
const STORY_ERAS: { era: string; key: 'ArrowLeft' | 'ArrowRight'; to: string }[] = [
  { era: '1821', key: 'ArrowRight', to: '1840' },   // 1821 is the first era, 2024 the last
  { era: '2024', key: 'ArrowLeft', to: '1986' },
];

for (const era of ['1925', '1821', '2024']) test(`tab order: skip link, toolbar, scene, timeline; the skip link lands on the chosen era (${era})`, async ({ page }) => {
  await page.goto(`?era=${era}&freeze=1&q=low&lang=en`);
  await ready(page);
  const seen: string[] = [];
  for (let i = 0; i < 24; i++) { await page.keyboard.press('Tab'); seen.push(await focused(page)); }
  expect(seen[0]).toBe('Skip to timeline');
  const at = (re: RegExp) => seen.findIndex((s) => re.test(s));
  expect(at(/^Facts$/)).toBeGreaterThan(0);
  expect(at(/^Sky$/)).toBeGreaterThan(at(/^Facts$/));
  expect(at(new RegExp(`^3D view of the ferry, ${era}`))).toBeGreaterThan(at(/^Sky$/));
  expect(at(/^1840 ·/)).toBeGreaterThan(at(/^3D view/));
  // Chrome keeps the sequential-focus start point on the last focused element, so start from a fresh load.
  await page.reload();
  await ready(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  expect(await focused(page)).toMatch(new RegExp(`^${era} ·`));
});

const ARROW_CASES = [{ era: '1975', key: 'ArrowRight', to: '1984' }, ...STORY_ERAS];
for (const { era, key, to } of ARROW_CASES) test(`arrows on the scene look around and leave the era; arrows elsewhere change it (${era})`, async ({ page }) => {
  await page.goto(`?cam=sky&era=${era}&freeze=1&q=low&lang=en`);
  await ready(page);
  const recenter = page.getByRole('button', { name: 'Recenter' });
  await expect(recenter).toBeHidden();
  const scene = page.getByRole('group', { name: /^3D view of the ferry/ });
  // Tab into the scene (keyboard focus, so :focus-visible applies) and check the gold ring is painted above the canvas.
  for (let i = 0; i < 24 && !(await scene.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(scene).toBeFocused();
  const ring = await scene.evaluate((el) => getComputedStyle(el, '::after').borderTopColor);
  expect(ring).toBe('rgb(242, 196, 109)');
  const vp = page.viewportSize()!;
  const shot = await page.screenshot({ clip: { x: 3, y: Math.round(vp.height / 2), width: 5, height: 1 } });
  const px = await page.evaluate(async (b64) => {
    const img = new Image();
    await new Promise<void>((res) => { img.onload = () => res(); img.src = `data:image/png;base64,${b64}`; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0);
    return Array.from({ length: img.width }, (_, x) => Array.from(ctx.getImageData(x, 0, 1, 1).data));
  }, shot.toString('base64'));
  expect(px.some(([r, g, b]) => r > 200 && g > 170 && b < 140), `ring pixels ${JSON.stringify(px)}`).toBe(true);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(recenter).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(new RegExp(`era=${era}`));
  await page.keyboard.press('r');
  await expect(recenter).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Facts' }).focus();
  await page.keyboard.press(key);
  await expect(page).toHaveURL(new RegExp(`era=${to}`));
});

for (const { era, key, to } of [{ era: '1975', key: 'ArrowRight', to: '1984' }, ...STORY_ERAS]) test(`a click on the scene does not take the era arrows from the page (${era})`, async ({ page }) => {
  await page.goto(`?era=${era}&freeze=1&q=low&lang=en`);
  await ready(page);
  await page.mouse.click(720, 300);
  await expect(page.getByRole('group', { name: /^3D view of the ferry/ })).not.toBeFocused();
  await page.keyboard.press(key);
  await expect(page).toHaveURL(new RegExp(`era=${to}`));
});

test('head: icons, share card and the 404 page are served', async ({ page, request }) => {
  await page.goto('?freeze=1&q=low');
  // vite preview answers any unknown path with 200 text/html (SPA fallback), so check the content type too.
  const files: Array<[string, RegExp]> = [
    ['favicon.svg', /image\/svg\+xml/],
    ['favicon-32.png', /image\/png/],
    ['apple-touch-icon.png', /image\/png/],
    ['share-card.jpg', /image\/jpeg/],
  ];
  for (const [f, type] of files) {
    const res = await request.get(f);
    expect(res.status(), f).toBe(200);
    expect(res.headers()['content-type'], f).toMatch(type);
  }
  const notFound = await request.get('404.html');
  expect(notFound.status(), '404.html').toBe(200);
  expect(await notFound.text(), '404.html').toContain('Esta página no existe.');
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/ancon-de-loiza/favicon.svg');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://gabriel-rene.github.io/ancon-de-loiza/share-card.jpg');
});

// Playwright forbids launchOptions inside a describe group (it forces a new worker), so this test launches its own browser.
test('without WebGL: the fallback shows, Facts opens by itself, and era changes are still announced', async ({ baseURL }) => {
  const browser = await chromium.launch({ args: ['--disable-webgl', '--disable-3d-apis'] });
  try {
    const page = await (await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto('?era=1975&lang=en');
    await expect(page.locator('.scene-fallback')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('navigation', { name: 'Choose an era' }).getByRole('button', { name: /^1984/ }).click();
    await expect(page.locator('[aria-live="polite"]', { hasText: 'Now showing: 1984' })).toHaveCount(1, { timeout: 10_000 });
  } finally {
    await browser.close();
  }
});

// Both story chapters load in every public view and both languages: no console error, and the title card names the era.
const LABELS: Record<string, Record<'es' | 'en', string>> = {
  '1821': { es: 'El primer dibujo', en: 'The first drawing' },
  '2024': { es: 'La memoria viva', en: 'Living memory' },
};
for (const era of ['1821', '2024']) test(`${era} loads in Ride, Shore and Sky, in Spanish and English, with its name on the title card`, async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  for (const lang of ['es', 'en'] as const) for (const cam of ['ride', 'shore', 'sky']) {
    await page.goto(`?era=${era}&cam=${cam}&lang=${lang}&freeze=1&q=low`);
    await ready(page);
    await expect(page.locator('.title-card__label'), `${era} ${cam} ${lang}`).toHaveText(LABELS[era][lang]);
  }
  expect(errors).toEqual([]);
});
