// Dev helper (not part of the app): the Look job's six comparison shots, 1440 × 900, frozen, High.
//   CHROME=<binary> PORT=5199 node scripts/dev/look-shots.mjs <outDir> [old]
// `old` uses the clock values of the timings before Look Task 1 (how tests/snapshots/look/before/ was taken).
//
// Ride shots stand at load + 0.45 × (castOff + cross + dock) of the era's own eraTimings (src/traffic/schedule.ts);
// the shore shot 2 s before cast-off (load − 2). Worked out once with a throw-away vitest:
//
//   era   old timings (castOff 8, cross 126, dock 10)    new timings (castOff 6, cross 46, dock 8)
//         load   ride c   shore c                          load   ride c   shore c
//   1900   43    107.8      —                               43     70        —
//   1935   30     94.8      —                               30     57        —
//   1975   45    109.8     43                               45     72       43
//   1984   50    114.8      —                               50     77        —
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [out = 'look-shots', which = 'new'] = process.argv.slice(2);
const C = {
  old: { '1900-ride': 107.8, '1935-ride': 94.8, '1975-ride': 109.8, '1984-ride': 114.8, '1975-shore': 43 },
  new: { '1900-ride': 70, '1935-ride': 57, '1975-ride': 72, '1984-ride': 77, '1975-shore': 43 },
}[which];
if (!C) throw new Error(`unknown table "${which}" (old | new)`);
const SHOTS = [
  ['1900-ride', `era=1900&cam=ride&c=${C['1900-ride']}`],
  ['1935-ride', `era=1935&cam=ride&c=${C['1935-ride']}`],
  ['1975-ride', `era=1975&cam=ride&c=${C['1975-ride']}`],
  ['1984-ride', `era=1984&cam=ride&c=${C['1984-ride']}`],
  ['1975-shore', `era=1975&cam=shore&c=${C['1975-shore']}`],
  ['2024-station', 'era=2024&cam=station&debug=1'],
];

mkdirSync(out, { recursive: true });
const base = `http://localhost:${process.env.PORT ?? 5173}/ancon-de-loiza/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] });
const logs = [];
for (const [name, q] of SHOTS) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${name}] [${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[${name}] [pageerror] ${e.message}`));
  await page.goto(`${base}?${q}&freeze=1&q=high`);
  await page.waitForFunction(() => window.__ANCON_READY__ === true, null, { timeout: 90000 }).catch(() => logs.push(`[${name}] [warn] ready flag not set`));
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
  console.log(`${out}/${name}.png`);
}
console.log(logs.length ? logs.join('\n') : 'no console errors/warnings');
await browser.close();
