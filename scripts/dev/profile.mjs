// scripts/dev/profile.mjs — dev helper (not part of the app): where a frame's time goes.
//   npm run build && npm run preview   (serves :4173)
//   node scripts/dev/profile.mjs "<query>" [seconds=4] [dpr=2]
// Vsync off. Prints draw calls and triangles per frame, then the frame time with one part switched off at a time.
import { chromium } from '@playwright/test';

const [query = '', secs = '4', dpr = '2'] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:4173/ancon-de-loiza/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: Number(process.env.W ?? 1440), height: Number(process.env.H ?? 900) }, deviceScaleFactor: Number(dpr) });
await page.goto(`${base}${query}${query.includes('?') ? '&' : '?'}perf=1`);
await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90000 });
await page.waitForTimeout(3000);

const sample = async () => {
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.__ANCON_PERF__.frames.length = 0; });
  await page.waitForTimeout(Number(secs) * 1000);
  return page.evaluate(() => {
    const f = window.__ANCON_PERF__.frames.slice().sort((a, b) => a - b);
    return +(f.reduce((a, b) => a + b, 0) / f.length).toFixed(2);
  });
};

// Counts: every gl.render() in one frame (main view, mirror, shadow, post passes).
const counts = await page.evaluate(() => new Promise((resolve, reject) => {
  const { gl } = window.__ANCON_THREE__, info = gl.info;
  info.autoReset = false;
  const render = gl.render.bind(gl);
  let passes = [], cpu = 0;
  gl.render = (s, c) => { const c0 = info.render.calls, t0 = info.render.triangles, a = performance.now(); render(s, c); cpu += performance.now() - a; passes.push({ target: gl.getRenderTarget()?.texture?.name || (gl.getRenderTarget() ? `${gl.getRenderTarget().width}x${gl.getRenderTarget().height}` : 'screen'), calls: info.render.calls - c0, tris: info.render.triangles - t0 }); };
  let n = 0; const frames = [];
  const tick = () => {
    if (n > 0) frames.push({ calls: info.render.calls, tris: info.render.triangles, cpuMs: +cpu.toFixed(2), passes });
    info.reset(); passes = []; cpu = 0;
    if (++n < 12) requestAnimationFrame(tick);
    else { gl.render = render; info.autoReset = true; resolve({ last: frames[frames.length - 1], cpuMs: frames.map((f) => f.cpuMs), size: [gl.domElement.width, gl.domElement.height], mem: info.memory, programs: info.programs.length }); }
  };
  requestAnimationFrame(tick);
  setTimeout(() => reject(new Error('counts: no frames')), 20000);
}));
console.log(JSON.stringify({ ...counts, last: { ...counts.last, passes: counts.last.passes.filter((p) => p.calls > 1) } }));

const baseMs = await sample();
console.log('baseline ms', baseMs);

const passNames = await page.evaluate(() => window.__ANCON_COMPOSER__.passes.map((p, i) => `${i}:${p.name}${p.effects ? '[' + p.effects.map((e) => e.name).join(',') + ']' : ''}${p.enabled ? '' : ' (off)'}`));
console.log('passes', passNames);

// One part off at a time. Each sets window.__undo.
const off = (sel) => `{ const { scene } = window.__ANCON_THREE__; const s = []; scene.traverse((o) => { if ((${sel}) && o.visible) s.push(o); }); s.forEach((o) => (o.visible = false)); window.__undo = () => s.forEach((o) => (o.visible = true)); }`;
const parts = {
  shadowUpdate: `{ const { gl } = window.__ANCON_THREE__; gl.shadowMap.autoUpdate = false; window.__undo = () => { gl.shadowMap.autoUpdate = true; }; }`,
  mirror: `{ const { scene } = window.__ANCON_THREE__; let m; scene.traverse((o) => { if (o.type === 'Reflector') m = o; }); const f = m.onBeforeRender; m.onBeforeRender = () => {}; window.__undo = () => { m.onBeforeRender = f; }; }`,
  water: off(`o.type === 'Reflector'`),
  instanced: off(`o.isInstancedMesh`),
  allMeshes: off(`(o.isMesh || o.isLine || o.isPoints) && o.type !== 'Reflector'`),
  everything: off(`o.isMesh || o.isLine || o.isPoints`),
};
const np = passNames.length;
for (let i = 0; i < np; i++) parts[`pass${i}`] = `{ const p = window.__ANCON_COMPOSER__.passes[${i}]; const was = p.enabled; p.enabled = false; window.__undo = () => { p.enabled = was; }; }`;
parts.allPost = `{ const ps = window.__ANCON_COMPOSER__.passes.slice(1, -1); const was = ps.map((p) => p.enabled); ps.forEach((p) => (p.enabled = false)); window.__undo = () => ps.forEach((p, i) => (p.enabled = was[i])); }`;
const only = process.env.ONLY?.split(',');
for (const [name, code] of Object.entries(parts)) {
  if (only && !only.includes(name)) continue;
  await page.evaluate(code);
  const ms = await sample();
  await page.evaluate(() => { window.__undo(); delete window.__undo; });
  console.log(name.padEnd(13), 'off →', ms, 'ms  (saves', +(baseMs - ms).toFixed(2), ')');
}
console.log('baseline again', await sample());
await browser.close();
