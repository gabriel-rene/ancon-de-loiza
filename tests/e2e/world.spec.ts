import { expect, test } from '@playwright/test';
import { getEra, type EraId } from '../../src/data/eras';
import { CROSSING_TIMINGS as T } from '../../src/ancon/crossing';
import { goldenHourAST } from '../../src/geo/sun';
import { DOCK_STOPS } from '../../src/traffic/dockStops';
import { fisherEvents } from '../../src/fauna/flyers';
import { MANATEE, manateeTime } from '../../src/fauna/waterLife';
import { MEMORY } from '../../src/ancon/memory';
import { MEMORIAL } from '../../src/infrastructure/memorial';

/** Output folder under tests/snapshots (SNAP_DIR=phase5-before for the baseline run). */
const DIR = `tests/snapshots/${process.env.SNAP_DIR ?? 'phase5'}`;

// Times follow the sun, not the clock: each era has its own calendar date, so a fixed
// hour is golden in February but mid-afternoon in July (research §1.3).
const golden = (era: EraId, side: 'am' | 'pm' = 'pm') => goldenHourAST(getEra(era).date, 6, side);
/**
 * Crossing clock at a moment of an era's leg 0: 40 % into boarding (the load on the ramp and deck; at 6 s it is still
 * up the road, out of frame — art gate), mid-crossing (the waiting line ahead), 6 s into unloading.
 */
const at = (era: EraId, when: 'board' | 'mid' | 'unload') => {
  const { load } = DOCK_STOPS[era], move = load + T.castOff + T.cross + T.dock;
  return when === 'board' ? Math.round(0.4 * load) : when === 'mid' ? Math.round(load + T.castOff + T.cross / 2) : Math.round(move + 6);
};
/**
 * Phase 5: `after` s after the ferry starts docking at the Loíza (east) landing on leg 1, when the landing's egrets and
 * herons fly across the front of the pad in the ride view (all four flushers are in the frustum 3–4 s after, in 1975
 * and 1840). 1975 uses 3 s: at 4 s two egrets cross right over the landing house's roof and the other two are behind
 * it (art gate, Task 11b).
 */
const flushAt = (era: EraId, after: number) => {
  const { load, unload } = DOCK_STOPS[era], leg = load + T.castOff + T.cross + T.dock + unload;
  return leg + load + T.castOff + T.cross + after;
};
/**
 * Manatee: the surfacing k = ceil(300 / period), at mid-roll (with its jitter it can start up to 7.5 s before 300).
 * Dive: pelican fisher 0's first impact after clock 300, + 0.3 s.
 */
const manateeAt = () => { const k = Math.ceil(300 / MANATEE.period); return Math.round((manateeTime(k) + 0.5 * MANATEE.dur) * 10) / 10; };
const diveAt = () => Math.round((fisherEvents(0, 300).impact + 0.3) * 10) / 10;
/** `heavy`: heavy on the software GPU (over 90 s to the ready flag, ~2 min alone); given test.slow() and a 300 s ready wait. */
const SHOTS: { era: EraId; cam: string; t: number; c: number; name?: string; heavy?: boolean }[] = [
  { era: '1935', cam: 'ride', t: golden('1935'), c: 95 },                        // 1-car platform on two taut ropes
  { era: '1975', cam: 'bank', t: golden('1975'), c: 95 },
  { era: '1984', cam: 'aerial', t: +(golden('1984') - 1).toFixed(2), c: 95 },     // wake from above
  { era: '1986', cam: 'mouth', t: golden('1986', 'am'), c: 0 },
  { era: '1840', cam: 'bank', t: golden('1840'), c: 95 },
  { era: '1975', cam: 'ride', t: golden('1975'), c: 95 },
  // Phase 3: one shot per vessel kind, plus docked-with-slack-ropes and moored.
  { era: '1840', cam: 'ride', t: golden('1840'), c: 95 },                        // timber barge, polers, helmsman, Lombera shore rope
  { era: '1925', cam: 'bank', t: golden('1925'), c: 70 },                        // plank platform, push + steer poles
  { era: '1959', cam: 'bank', t: golden('1959'), c: 5, name: '1959-bank-docked' }, // loading, ropes sagging into the water
  { era: '1984', cam: 'ride', t: golden('1984'), c: 95 },                        // steel pontoon, the anconera hauling
  { era: '1986', cam: 'bank', t: golden('1986'), c: 0 },                         // moored and idle
  // Phase 2b: noon, where the new species, ground cover and the noon grade read best.
  { era: '1975', cam: 'bank', t: 12, c: 95, name: '1975-bank-noon' },
  { era: '1840', cam: 'bank', t: 12, c: 95, name: '1840-bank-noon' },
  // Phase 2c: cane fields, farm blocks, palm age.
  { era: '1900', cam: 'fields', t: 12, c: 95, name: '1900-fields-noon' },
  { era: '1840', cam: 'fields', t: 12, c: 95, name: '1840-fields-noon' },
  { era: '1925', cam: 'fields', t: 12, c: 95, name: '1925-fields-noon' },
  { era: '1975', cam: 'fields', t: 12, c: 95, name: '1975-fields-noon' },
  { era: '1900', cam: 'aerial', t: 12, c: 95, name: '1900-aerial-noon' },
  { era: '1975', cam: 'aerial', t: 12, c: 95, name: '1975-aerial-noon' },
  { era: '1900', cam: 'ride', t: golden('1900'), c: 95 },
  { era: '1925', cam: 'bank', t: 12, c: 70, name: '1925-bank-noon' },
  { era: '1900', cam: 'farm', t: 12, c: 95, name: '1900-farm-noon' },           // young palms in 8 m rows
  { era: '1935', cam: 'farm', t: 12, c: 95, name: '1935-farm-noon' },           // the same block, full-grown
  // Phase 4a: landings, station, roads, bridge.
  { era: '1900', cam: 'station', t: 12, c: 95, name: '1900-station-noon' },     // shelter, bare bank, sand road
  { era: '1925', cam: 'station', t: 12, c: 95, name: '1925-station-noon' },     // wooden Cortijo house, thatch
  { era: '1959', cam: 'station', t: 12, c: 5, name: '1959-station-docked' },    // timber landing, zinc roofs, ferry docked
  { era: '1975', cam: 'station', t: golden('1975'), c: 95, name: '1975-station' }, // concrete house + bar terrace
  { era: '1984', cam: 'station', t: 12, c: 95, name: '1984-station-noon' },     // neighbour's house gone
  { era: '1984', cam: 'bridge', t: 12, c: 95, name: '1984-bridge-noon' },       // bridge being built, gap, crane
  { era: '1986', cam: 'bridge', t: golden('1986'), c: 0, name: '1986-bridge' }, // bridge open
  // Phase 4b: the town from the river.
  { era: '1840', cam: 'town', t: 12, c: 95, name: '1840-town-noon' },          // thatched huts round the church
  { era: '1925', cam: 'town', t: 12, c: 95, name: '1925-town-noon' },          // wood on zocos, thatch and zinc
  { era: '1959', cam: 'town', t: golden('1959'), c: 95, name: '1959-town' },   // zinc roofs, first concrete
  { era: '1986', cam: 'town', t: 12, c: 95, name: '1986-town-noon' },          // mostly concrete
  // Phase 4c: the load driving on, riding, driving off; the waiting line; the 1986 bridge traffic.
  { era: '1840', cam: 'ride', t: golden('1840'), c: at('1840', 'board'), name: '1840-ride-board' },
  { era: '1900', cam: 'ride', t: golden('1900'), c: at('1900', 'mid'), name: '1900-ride-cane' },
  { era: '1925', cam: 'bank', t: 12, c: at('1925', 'board'), name: '1925-bank-board' },
  { era: '1935', cam: 'ride', t: golden('1935'), c: at('1935', 'mid'), name: '1935-ride-car' },
  { era: '1959', cam: 'ride', t: golden('1959'), c: at('1959', 'unload'), name: '1959-ride-unload' },
  { era: '1975', cam: 'ride', t: golden('1975'), c: at('1975', 'mid'), name: '1975-ride-line' },
  { era: '1975', cam: 'bank', t: golden('1975'), c: at('1975', 'board'), name: '1975-bank-board' },
  { era: '1984', cam: 'ride', t: golden('1984'), c: at('1984', 'board'), name: '1984-ride-board' },
  { era: '1984', cam: 'ride', t: golden('1984'), c: at('1984', 'unload'), name: '1984-ride-unload' },
  { era: '1986', cam: 'bridge', t: golden('1986'), c: 40, name: '1986-bridge-traffic' },
  // Phase 5: waders flushing at the Loíza landing, the manatee surfacing, a pelican-fisher dive.
  { era: '1975', cam: 'ride', t: golden('1975'), c: flushAt('1975', 3), name: '1975-ride-flush', heavy: true },
  { era: '1840', cam: 'ride', t: golden('1840'), c: flushAt('1840', 4), name: '1840-ride-flush', heavy: true },
  { era: '1975', cam: 'ride', t: golden('1975'), c: manateeAt(), name: '1975-ride-manatee', heavy: true },
  { era: '1975', cam: 'ride', t: golden('1975'), c: diveAt(), name: '1975-ride-dive', heavy: true },
];

for (const s of SHOTS) {
  test(`renders ${s.era} ${s.cam} @${s.t} c=${s.c}`, async ({ page }) => {
    // Station and town shots are too slow on the software GPU (close water reflection); taken with scripts/dev/shot.mjs (phase-4a-rulings.md, phase-4b-rulings.md).
    test.skip((s.cam === 'station' || s.cam === 'town') && !s.heavy, 'station and town shots use the real GPU');
    if (s.heavy) test.slow();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`?era=${s.era}&cam=${s.cam}&t=${s.t}&c=${s.c}&freeze=1&q=medium`);
    await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: s.heavy ? 300_000 : 90_000 });
    await page.screenshot({ path: `${DIR}/${s.name ?? `${s.era}-${s.cam}`}.png` });
    expect(errors).toEqual([]);
  });
}

/**
 * Story chapters (1821 and 2024): their own folder, plain screenshots like the rest (no toHaveScreenshot baselines);
 * regenerate by running these tests. The ferry is frozen mid-crossing (`at(era, 'mid')`; in 2024 that is c=49, the
 * memory ferry mid-river, fade 1). `sketch` pins the 1821 ink amount (1 = all ink, 0.5 = half way; none = settled
 * colour). The 2024 station shot is heavy (software GPU, close water reflection).
 */
const STORY_DIR = 'tests/snapshots/story-chapters';
const STORY: { era: EraId; cam: string; name: string; sketch?: number; heavy?: boolean }[] = [
  { era: '1821', cam: 'ride', name: '1821-ride-sketch1', sketch: 1 },
  { era: '1821', cam: 'ride', name: '1821-ride-sketch05', sketch: 0.5 },
  { era: '1821', cam: 'ride', name: '1821-ride' },
  { era: '1821', cam: 'shore', name: '1821-shore' },
  { era: '1821', cam: 'sky', name: '1821-sky' },
  { era: '2024', cam: 'ride', name: '2024-ride' },
  { era: '2024', cam: 'shore', name: '2024-shore' },
  { era: '2024', cam: 'sky', name: '2024-sky' },
  { era: '2024', cam: 'station', name: '2024-station', heavy: true },
  { era: '2024', cam: 'bridge', name: '2024-bridge' },
];
for (const s of STORY) {
  test(`story chapters: ${s.name}`, async ({ page }) => {
    if (s.heavy) test.slow();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const pin = s.sketch === undefined ? '' : `&sketch=${s.sketch}`;
    await page.goto(`?era=${s.era}&cam=${s.cam}&t=${golden(s.era)}&c=${at(s.era, 'mid')}&freeze=1&q=medium${pin}`);
    await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: s.heavy ? 300_000 : 90_000 });
    await page.screenshot({ path: `${STORY_DIR}/${s.name}.png` });
    expect(errors).toEqual([]);
  });
}

test('default view: ride camera at golden hour, the ferry running', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('?freeze=1&q=medium&debug=1');
  await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
  await page.screenshot({ path: `${DIR}/default.png` });
  expect(await page.evaluate(() => window.__ANCON_ANCON__?.frames ?? 0)).toBeGreaterThan(0);   // the ferry's frame loop runs
  expect(errors).toEqual([]);
});

declare global { interface Window { __SCENES__?: unknown[] } }
/** three announces every Scene to a devtools hook; collect them to inspect the live materials. */
const collectScenes = (page: import('@playwright/test').Page) => page.addInitScript(() => {
  const w = window as unknown as { __SCENES__: unknown[]; __THREE_DEVTOOLS__: EventTarget };
  w.__SCENES__ = []; w.__THREE_DEVTOOLS__ = new EventTarget();
  w.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { const d = (e as CustomEvent).detail; if (d?.isScene) w.__SCENES__.push(d); });
});

test('2024 with ?ancon=0: no ferry, no errors, the memorial still builds (its glow mesh is in the scene)', async ({ page }) => {
  await collectScenes(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('?era=2024&ancon=0&cam=ride&freeze=1&q=low');
  await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
  await page.evaluate(() => new Promise<void>((r) => { let i = 0; const f = () => (++i >= 10 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const found = await page.evaluate(() => {
    type M = { alphaHash: boolean; isMeshBasicMaterial?: boolean; vertexColors?: boolean; toneMapped?: boolean; side?: number };
    type G = { index: { count: number } | null; attributes: { position: { count: number } } };
    type O = { isMesh?: boolean; material: M | M[]; geometry: G };
    const seen = new Set<M>(), glowMeshes = new Set<O>();
    // The infrastructure `glow` material (bulbs, candle): the only unlit, vertex-coloured, double-sided, un-tonemapped one.
    const isGlow = (m: M) => !!m.isMeshBasicMaterial && !!m.vertexColors && m.toneMapped === false && m.side === 2;
    for (const s of window.__SCENES__ as { traverse(f: (o: O) => void): void }[]) s.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [o.material].flat()) seen.add(m);
      if ([o.material].flat().some(isGlow)) glowMeshes.add(o);
    });
    const all = [...seen];
    const glowTris = [...glowMeshes].map((o) => (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3);
    return { memory: all.filter((m) => m.alphaHash).length, glow: all.filter(isGlow).length, glowTris };
  });
  expect(found.memory).toBe(0);   // no ferry, so nothing is in the memory look
  expect(found.glow).toBe(1);     // the memorial's string lights and the museum candle
  // One glow mesh, and the memorial's bulbs are in it: 8 triangles per bulb (the museum candle alone is 4).
  expect(found.glowTris).toHaveLength(1);
  expect(found.glowTris[0]).toBeGreaterThanOrEqual(MEMORIAL.bulbs * 8);
  expect(errors).toEqual([]);
});

test('2024 → 1975: the memory look stays in 2024; the 1975 ferry is solid again', async ({ page }) => {
  await collectScenes(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('?era=2024&cam=shore&c=50&freeze=1&q=low');   // mid-crossing (on the water 26–72 s): the memory ferry at full fade
  await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
  /** Materials still in the memory look: alpha-hashed, gold-glowing, or opaque with opacity < 1. */
  const memoryLike = () => page.evaluate((gold) => {
    type M = { alphaHash: boolean; transparent: boolean; opacity: number; emissive?: { getHex(): number } };
    type O = { isMesh?: boolean; material: M | M[] };
    const seen = new Set<M>();
    for (const s of window.__SCENES__ as { traverse(f: (o: O) => void): void }[]) s.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) seen.add(m); });
    return [...seen].filter((m) => m.alphaHash || m.emissive?.getHex() === gold || (!m.transparent && m.opacity < 1)).length;
  }, MEMORY.gold);
  expect(await memoryLike()).toBeGreaterThan(0);   // 2024: the golden ferry is there
  for (const id of ['1986', '1984', '1975']) { await page.keyboard.press('ArrowLeft'); await page.waitForURL(new RegExp(`era=${id}`)); }
  await page.evaluate(() => new Promise<void>((r) => { let i = 0; const f = () => (++i >= 10 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  expect(await memoryLike()).toBe(0);
  expect(errors).toEqual([]);
});

/**
 * Screenshots compared in the page (no image deps), over the scene above the UI band (title card and timeline sit over
 * the bottom quarter): each shot's mean luma (0..255) and HSV saturation (0..1), and each shot's difference from the first
 * (mean per channel, and the share of channels off by more than 8).
 */
type Shot = { luma: number; sat: number; diff: number; big: number };
const measure = (page: import('@playwright/test').Page, shots: Buffer[]): Promise<Shot[]> => page.evaluate(async (b64s) => {
  const px: Uint8ClampedArray[] = [];
  for (const b64 of b64s) {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!;
    g.drawImage(bmp, 0, 0);
    px.push(g.getImageData(0, 0, bmp.width, Math.round(bmp.height * 0.7)).data);
  }
  return px.map((p) => {
    let luma = 0, sat = 0, diff = 0, big = 0;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], gr = p[i + 1], b = p[i + 2];
      luma += 0.2126 * r + 0.7152 * gr + 0.0722 * b; const mx = Math.max(r, gr, b); sat += mx ? (mx - Math.min(r, gr, b)) / mx : 0;
      for (let k = 0; k < 3; k++) { const d = Math.abs(p[i + k] - px[0][i + k]); diff += d; if (d > 8) big++; }
    }
    const n = p.length / 4;
    return { luma: luma / n, sat: sat / n, diff: diff / (3 * n), big: big / (3 * n) };
  });
}, shots.map((s) => s.toString('base64')));

test('1821 sketch: ?sketch=1, 0.5 and none render differently; ink and paper are brighter and paler than colour', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shots: Buffer[] = [];
  for (const pin of ['&sketch=1', '&sketch=0.5', '']) {
    await page.goto(`?era=1821&cam=shore&c=95&freeze=1&q=medium${pin}`);
    await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
    shots.push(await page.screenshot());
  }
  const [one, half, none] = await measure(page, shots);
  expect(one.luma).toBeGreaterThan(none.luma + 10);   // warm paper over the golden-hour scene
  expect(one.sat).toBeLessThan(none.sat);
  expect(half.diff).toBeGreaterThan(5); expect(none.diff).toBeGreaterThan(5);   // three different pictures
  expect(Math.abs(half.luma - none.luma)).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('1821 live (q=medium, not frozen): the sketch plays, ends with its pass off; leaving mid-sketch leaves no paper tint', async ({ page }) => {
  // The lines variant's own pass and the clock that drives it, un-frozen: arm → play → 0 → pass disabled, and the
  // driver's cancel when the era leaves 1821 mid-sketch. Polls the ?debug=1 read-out (window.__ANCON_SKETCH__), so
  // a slow software GPU only makes it slower (the clock advances ≤ 0.1 s per frame).
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  type Sk = { amount: number; pass: boolean | null } | null;
  const sketch = () => page.evaluate((): Sk => (window.__ANCON_SKETCH__ ? { ...window.__ANCON_SKETCH__ } : null));
  const frames = (n: number) => page.evaluate((n) => new Promise<void>((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const ready = () => page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 300_000 });
  const url = '?era=1821&cam=shore&c=95&q=medium&debug=1';

  // 1. On after the load card, in its own pass; paler and brighter than the settled chapter.
  await page.goto(url);
  await ready();
  const s0 = await sketch();
  expect(s0?.amount).toBeGreaterThan(0);
  expect(s0?.pass).toBe(true);
  const on = await page.screenshot();
  const sOn = await sketch();   // the amount only falls, so the shot was taken at ≥ this
  test.info().annotations.push({ type: 'sketch amount after the first shot', description: String(sOn?.amount) });
  await page.waitForFunction(() => window.__ANCON_SKETCH__?.amount === 0, null, { timeout: 300_000, polling: 250 });
  await frames(3);
  expect(await sketch()).toEqual({ amount: 0, pass: false });   // settled: the sketch pass is disabled
  const off = await page.screenshot();
  const [mOn, mOff] = await measure(page, [on, off]);
  if (sOn!.amount >= 0.5) {
    expect(mOn.luma).toBeGreaterThan(mOff.luma + 5);   // paper over the golden-hour scene
    expect(mOn.sat).toBeLessThan(mOff.sat);
  }

  // 2. Step to 1840 while the sketch plays: at the bottom of the dip the sketch is gone, and 1840 shows no paper tint.
  await page.goto(url);
  await ready();
  await page.waitForFunction(() => { const s = window.__ANCON_SKETCH__; return !!s && s.amount > 0 && s.amount < 0.95; }, null, { timeout: 300_000, polling: 100 });
  await page.keyboard.press('ArrowRight');
  await page.waitForURL(/era=1840/);
  await page.waitForFunction(() => window.__ANCON_SKETCH__ === undefined, null, { timeout: 300_000, polling: 250 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.era-dip')!).visibility === 'hidden', null, { timeout: 300_000, polling: 250 });
  await frames(3);
  const left = await page.screenshot();
  await page.goto(page.url());   // the same 1840 view, loaded fresh (no sketch can exist here)
  await ready();
  expect(await sketch()).toBeNull();
  const fresh = await page.screenshot();
  const [mFresh, mLeft] = await measure(page, [fresh, left]);
  expect(Math.abs(mLeft.luma - mFresh.luma)).toBeLessThan(5);
  expect(mLeft.sat).toBeGreaterThan(mFresh.sat * 0.9);
  expect(errors).toEqual([]);
});

test('outside 1821 the sketch does not exist: ?era=1840&sketch=1 renders like ?era=1840', async ({ page }) => {
  const shots: Buffer[] = [];
  for (const pin of ['&sketch=1', '']) {
    await page.goto(`?era=1840&cam=shore&c=95&freeze=1&q=medium${pin}`);
    await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90_000 });
    shots.push(await page.screenshot());
  }
  // Film grain (Noise) is time-based, so frames differ by a code value or two; the sketch would move every pixel.
  const [, b] = await measure(page, shots);
  expect(b.diff).toBeLessThan(1);
  expect(b.big).toBeLessThan(0.001);
});
