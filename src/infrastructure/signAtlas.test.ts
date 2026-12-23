import { expect, test } from 'vitest';
import { ATLAS, PAD, REGIONS, type SignRegion } from './signAtlas';

const ids = Object.keys(REGIONS) as SignRegion[];

test('regions lie inside the atlas', () => {
  for (const id of ids) {
    const [x, y, w, h] = REGIONS[id];
    expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0);
    expect(x + w).toBeLessThanOrEqual(ATLAS.w); expect(y + h).toBeLessThanOrEqual(ATLAS.h);
  }
});

// Far away the GPU reads small copies of the atlas (mipmaps): one texel of copy 4 is 16 px wide. A region's own
// colour must reach that far past its edge, or the neighbour (or the gap) shows as a line that comes and goes.
test('each region has room for PAD px of its own colour on every side: no two padded regions meet', () => {
  expect(PAD).toBeGreaterThanOrEqual(16);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const [ax, ay, aw, ah] = REGIONS[ids[i]], [bx, by, bw, bh] = REGIONS[ids[j]];
    const gapX = Math.max(bx - (ax + aw), ax - (bx + bw)), gapY = Math.max(by - (ay + ah), ay - (by + bh));
    expect(Math.max(gapX, gapY), `${ids[i]} / ${ids[j]}`).toBeGreaterThanOrEqual(2 * PAD);
  }
});
