import { cellRng } from '../vegetation/rng';

/*
 * Procedural vessel textures (browser-only: they need a 2D canvas). Painted near-neutral so the
 * per-plank vertex colours carry the tone; the maps add grain, knots and weathering, and the relief seams and nails.
 */

const SIZE = 1024;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Draw `fn` at every ±size offset so strokes crossing an edge wrap around (seamless tile). */
function wrapped(g: CanvasRenderingContext2D, fn: () => void, size = SIZE) {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    g.save(); g.translate(dx, dy); fn(); g.restore();
  }
}

/** The plank map's seeded layout (1024 px tile): drift bands, grain streaks and knots. Shared by the colour and the height painter. */
export function plankLayout(r: () => number) {
  const bands = Array.from({ length: 60 }, () => {
    const x = r() * SIZE, w = 20 + 120 * r(), a = 0.03 + 0.05 * r();
    return { x, w, a, dark: r() < 0.5 };
  });
  const streaks = Array.from({ length: 2000 }, () => {
    const x = r() * SIZE, y = r() * SIZE, len = 40 + 360 * r(), lw = 1 + r();
    const a = 0.05 + 0.13 * r(), amp = 0.6 + 2.2 * r(), freq = (2 * Math.PI) / (120 + 260 * r()), ph = r() * 6.3;
    return { x, y, len, lw, a, amp, freq, ph };
  });
  const knots = Array.from({ length: 25 }, () => {
    const x = r() * SIZE, y = r() * SIZE, rx = 3 + 4 * r(), ry = rx * (1.8 + 1.2 * r()), rings = 2 + (r() < 0.5 ? 1 : 0), tail = 30 + 60 * r();
    return { x, y, rx, ry, rings, tail };
  });
  return { bands, streaks, knots };
}

/**
 * Weathered plank detail map, 1024 × 1024 = TEX_M × TEX_M metres (a 0.25 m plank is 128 px). The
 * grain runs along the canvas v axis (worldUv puts v along each piece's grain). Near-white fill so
 * the WOOD vertex colours carry the albedo: 2 000 darker wavering grain streaks, 25 knots, soft pale
 * blotches, grey-white sun bleaching, water stains and drying checks. No nails or seams in the colour: they are in the
 * relief (paintPlanksHeight), on the same shared tile.
 */
export function paintPlanks(): HTMLCanvasElement {
  const c = canvas(SIZE, SIZE), g = c.getContext('2d')!;
  const r = cellRng(0, 0, 7101), L = plankLayout(r);
  g.fillStyle = '#f4f1ec';
  g.fillRect(0, 0, SIZE, SIZE);

  // Broad tonal drift along the grain: slow bands so the base is never flat.
  for (const { x, w, a, dark } of L.bands) {
    const col = dark ? `rgba(120,112,100,${a})` : `rgba(255,255,255,${a})`;
    wrapped(g, () => { g.fillStyle = col; g.fillRect(x - w / 2, 0, w, SIZE); });
  }

  // Grain streaks: long thin strokes along v with a slight sinusoidal waver.
  for (const { x, y, len, lw, a, amp, freq, ph } of L.streaks) {
    const col = `rgba(118,108,96,${a.toFixed(3)})`;
    wrapped(g, () => {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round';
      g.beginPath();
      for (let s = 0; s <= len; s += 8) {
        const px = x + amp * Math.sin(ph + s * freq), py = y + s;
        if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    });
  }

  // Knots: small dark cores stretched along the grain, faint growth rings, a dark tail of
  // disturbed grain running away from them in both directions.
  for (const { x, y, rx, ry, rings, tail } of L.knots) {
    wrapped(g, () => {
      const tg = g.createLinearGradient(x, y - tail, x, y + tail);
      tg.addColorStop(0, 'rgba(96,80,64,0)'); tg.addColorStop(0.5, 'rgba(96,80,64,0.22)'); tg.addColorStop(1, 'rgba(96,80,64,0)');
      g.fillStyle = tg; g.fillRect(x - rx * 1.6, y - tail, rx * 3.2, 2 * tail);
      for (let k = rings; k >= 1; k--) {
        g.strokeStyle = `rgba(92,76,60,${0.1 + 0.05 * k})`; g.lineWidth = 1;
        g.beginPath(); g.ellipse(x, y, rx + 2 * k, ry + 5 * k, 0, 0, 2 * Math.PI); g.stroke();
      }
      g.save(); g.translate(x, y); g.scale(1, ry / rx);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, 'rgba(48,36,27,0.8)'); grad.addColorStop(0.75, 'rgba(70,56,43,0.55)'); grad.addColorStop(1, 'rgba(70,56,43,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, rx, 0, 2 * Math.PI); g.fill(); g.restore();
    });
  }

  // Weathering: soft light blotches, then silver-grey bleaching (sun + rain on exposed timber).
  for (let i = 0; i < 70; i++) {
    const x = r() * SIZE, y = r() * SIZE, rad = 30 + 110 * r();
    wrapped(g, () => {
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, 'rgba(255,255,255,0.08)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
    });
  }
  for (let i = 0; i < 40; i++) {
    const x = r() * SIZE, y = r() * SIZE, w = 30 + 90 * r(), h = 120 + 400 * r();
    wrapped(g, () => {
      g.save(); g.translate(x, y); g.scale(w / h, 1);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, h / 2);
      grad.addColorStop(0, 'rgba(236,238,238,0.35)'); grad.addColorStop(1, 'rgba(236,238,238,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, h / 2, 0, 2 * Math.PI); g.fill(); g.restore();
    });
  }
  // Water staining: long soft dark streaks along the grain where rain and bilge water run.
  for (let i = 0; i < 26; i++) {
    const x = r() * SIZE, y = r() * SIZE, w = 8 + 30 * r(), h = 200 + 500 * r(), a = 0.05 + 0.07 * r();
    wrapped(g, () => {
      const grad = g.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, 'rgba(80,66,52,0)'); grad.addColorStop(0.5, `rgba(80,66,52,${a.toFixed(3)})`); grad.addColorStop(1, 'rgba(80,66,52,0)');
      g.fillStyle = grad; g.fillRect(x - w / 2, y, w, h);
    });
  }
  // Fine dark checks (drying cracks) along the grain.
  for (let i = 0; i < 160; i++) {
    const x = r() * SIZE, y = r() * SIZE, len = 10 + 50 * r(), dx = (r() - 0.5) * 1.5;
    wrapped(g, () => {
      g.strokeStyle = 'rgba(60,48,38,0.35)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + len); g.stroke();
    });
  }

  return c;
}

/** Plate-edge rows of the steel map (fractions of the tile; they fall on the hull's deck edge at y ≈ 0.7 m and 1.7 m). */
const STEEL_EDGES = [0.15, 0.65];

/** The steel map's seeded layout (1024 px tile): wear, washes, drips, edge rust, pits and scratches. Shared by the colour and the height painter. */
export function steelLayout(r: () => number) {
  const edges = STEEL_EDGES.map((e) => SIZE * e);
  const blotches = Array.from({ length: 400 }, () => {
    const x = r() * SIZE, y = r() * SIZE, rad = 12 + 90 * r(), a = 0.04 + 0.06 * r();
    return { x, y, rad, a, dark: r() < 0.55 };
  });
  const washes = Array.from({ length: 30 }, () => {
    const x = r() * SIZE, y = r() * SIZE, w = 20 + 40 * r(), len = 100 + 200 * r(), a = 0.05 + 0.05 * r();
    return { x, y, w, len, a };
  });
  const drips = Array.from({ length: 120 }, (_, i) => {
    const x = r() * SIZE, y = i % 2 === 0 ? edges[i % 4 === 0 ? 0 : 1] + 4 * r() : r() * SIZE;
    const w = 2 + 3 * r(), len = 30 + 170 * r(), a = 0.15 + 0.3 * r(), ph = r() * 6.3, amp = 0.5 + 1.5 * r();
    return { x, y, w, len, a, ph, amp };
  });
  const edgeRust = edges.flatMap((ey) => Array.from({ length: 40 }, () => {
    const x = r() * SIZE, w = 10 + 50 * r(), a = 0.08 + 0.12 * r(), h = 2 + 2 * r();
    return { ey, x, w, a, h };
  }));
  const pits = Array.from({ length: 3000 }, () => {
    const x = Math.floor(r() * SIZE), y = Math.floor(r() * SIZE), a = 0.2 + 0.4 * r();
    return { x, y, a };
  });
  const scratches = Array.from({ length: 24 }, () => {
    const x = r() * SIZE, y = r() * SIZE, len = 20 + 80 * r(), ang = r() * Math.PI;
    return { x, y, len, ang };
  });
  return { edges, blotches, washes, drips, edgeRust, pits, scratches };
}

/**
 * Painted steel plate detail map, 1024 × 1024 = TEX_M × TEX_M metres. Light neutral fill so the
 * STEEL vertex colours carry the tone: mottled paint wear, rust drip streaks running down canvas v
 * (half start on two plate-edge lines per tile), pitting and a few bright scratches.
 */
export function paintSteel(): HTMLCanvasElement {
  const c = canvas(SIZE, SIZE), g = c.getContext('2d')!;
  const L = steelLayout(cellRng(0, 0, 7202));
  g.fillStyle = '#c9c9c2';
  g.fillRect(0, 0, SIZE, SIZE);

  // Mottled paint wear: soft darker and lighter blotches.
  for (const { x, y, rad, a, dark } of L.blotches) {
    const rgb = dark ? '70,68,62' : '245,245,240';
    wrapped(g, () => {
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`); grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
    });
  }

  // Broad faint rust washes (rain carrying rust down the plate).
  for (const { x, y, w, len, a } of L.washes) {
    wrapped(g, () => {
      const grad = g.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, 'rgba(138,74,34,0)'); grad.addColorStop(0.25, `rgba(138,74,34,${a.toFixed(3)})`); grad.addColorStop(1, 'rgba(138,74,34,0)');
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(x, y + len / 2, w / 2, len / 2, 0, 0, 2 * Math.PI); g.fill();
    });
  }
  // Rust drips: run down canvas v (down the hull: plates map v upward), tapering and wandering, from a
  // source; half of them start on the two plate-edge lines per tile (rows 0.15 and 0.65 fall on the
  // hull's deck edge at y ≈ 0.7 m and 1.7 m).
  for (const { x, y, w, len, a, ph, amp } of L.drips) {
    const pts: [number, number][] = [];
    for (let s = 0; s <= 12; s++) { const t = s / 12; pts.push([x + amp * Math.sin(ph + t * 5) * t, y + t * len]); }
    wrapped(g, () => {
      const grad = g.createLinearGradient(x, y, x, y + len);
      grad.addColorStop(0, `rgba(138,74,34,${a.toFixed(3)})`); grad.addColorStop(0.4, `rgba(138,74,34,${(a * 0.6).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(138,74,34,0)');
      g.fillStyle = grad;
      g.beginPath();
      pts.forEach(([px, py], k) => { const hw = (w / 2) * (1 - 0.7 * (k / 12)); if (k === 0) g.moveTo(px - hw, py); else g.lineTo(px - hw, py); });
      for (let k = 12; k >= 0; k--) { const [px, py] = pts[k], hw = (w / 2) * (1 - 0.7 * (k / 12)); g.lineTo(px + hw, py); }
      g.closePath(); g.fill();
    });
  }
  // Rust along the plate-edge lines themselves (the seam weeps where the paint cracked).
  for (const { ey, x, w, a, h } of L.edgeRust) {
    wrapped(g, () => { g.fillStyle = `rgba(120,62,28,${a.toFixed(3)})`; g.fillRect(x, ey - 1, w, h); });
  }

  // Pitting: one-pixel dark pits.
  for (const { x, y, a } of L.pits) {
    g.fillStyle = `rgba(52,44,38,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1);
  }

  // A few bright scratches (bare steel through the paint).
  for (const { x, y, len, ang } of L.scratches) {
    wrapped(g, () => {
      g.strokeStyle = 'rgba(250,250,245,0.25)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len * Math.cos(ang), y + len * Math.sin(ang)); g.stroke();
    });
  }
  return c;
}

// ---- height maps for the relief (normal) maps: 512 px = the same TEX_M metres as the 1024 px colour tiles ----
const H = 512, HK = H / SIZE;

/** A flat 512² height canvas (mid grey: 128). */
function heightCanvas() {
  const c = canvas(H, H), g = c.getContext('2d')!;
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, H, H);
  return [c, g] as const;
}
const dark = (a: number) => `rgba(0,0,0,${a.toFixed(3)})`;
const light = (a: number) => `rgba(255,255,255,${a.toFixed(3)})`;

/**
 * Plank relief: the colour map's grain streaks and knots as fine grooves, a seam between 0.25 m planks (64 px) and a
 * nail head (small dome) beside each seam every 0.5 m. Grain runs along v, as in the colour map.
 */
export function paintPlanksHeight(): HTMLCanvasElement {
  const [c, g] = heightCanvas(), L = plankLayout(cellRng(0, 0, 7101)), r = cellRng(0, 0, 7103);
  for (const { x, y, len, lw, a, amp, freq, ph } of L.streaks) {
    if (a < 0.1) continue;   // the fainter half is colour only
    wrapped(g, () => {
      g.strokeStyle = dark(a * 1.6); g.lineWidth = Math.max(1, lw * HK * 1.4); g.lineCap = 'round';
      g.beginPath();
      for (let s = 0; s <= len; s += 8) {
        const px = (x + amp * Math.sin(ph + s * freq)) * HK, py = (y + s) * HK;
        if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    }, H);
  }
  for (const { x, y, rx, ry, rings } of L.knots) {
    wrapped(g, () => {
      for (let k = rings; k >= 1; k--) {
        g.strokeStyle = dark(0.25); g.lineWidth = 1;
        g.beginPath(); g.ellipse(x * HK, y * HK, (rx + 2 * k) * HK, (ry + 5 * k) * HK, 0, 0, 2 * Math.PI); g.stroke();
      }
      g.fillStyle = light(0.35);
      g.beginPath(); g.ellipse(x * HK, y * HK, rx * HK, ry * HK, 0, 0, 2 * Math.PI); g.fill();
    }, H);
  }
  const PLANK = 64;
  for (let u = 0; u < H; u += PLANK) {
    const grd = g.createLinearGradient(u - 2.5, 0, u + 2.5, 0);
    grd.addColorStop(0, dark(0)); grd.addColorStop(0.5, dark(0.85)); grd.addColorStop(1, dark(0));
    g.fillStyle = grd; g.fillRect(u - 2.5, 0, 5, H);
    for (let v = 0; v < H; v += 128) {   // nails, a little off the seam and out of step
      const nx = u + 7 + 2 * r() - 1, ny = v + 12 + 40 * r();
      const dome = g.createRadialGradient(nx, ny, 0, nx, ny, 3);
      dome.addColorStop(0, light(0.95)); dome.addColorStop(0.7, light(0.5)); dome.addColorStop(1, light(0));
      g.fillStyle = dome; g.fillRect(nx - 3, ny - 3, 6, 6);
    }
  }
  return c;
}

/**
 * Steel relief: the plate seams (the colour map's edge rows) as grooves with a weld bead, a rippled ridge, along each
 * one; the colour map's pits as dents.
 */
export function paintSteelHeight(): HTMLCanvasElement {
  const [c, g] = heightCanvas(), L = steelLayout(cellRng(0, 0, 7202));
  for (const ey of L.edges) {
    const y = ey * HK;
    const grd = g.createLinearGradient(0, y - 4, 0, y + 4);
    grd.addColorStop(0, dark(0)); grd.addColorStop(0.5, dark(0.7)); grd.addColorStop(1, dark(0));
    g.fillStyle = grd; g.fillRect(0, y - 4, H, 8);
    for (let x = 0; x < H; x += 3) {   // bead: overlapping ripples with a slow wander
      const by = y + 4 + 0.8 * Math.sin(x * 0.11), grdB = g.createRadialGradient(x, by, 0, x, by, 3);
      grdB.addColorStop(0, light(0.8)); grdB.addColorStop(1, light(0));
      g.fillStyle = grdB; g.fillRect(x - 3, by - 3, 6, 6);
    }
  }
  for (const { x, y, a } of L.pits) { g.fillStyle = dark(a); g.fillRect(x * HK, y * HK, 1, 1); }
  return c;
}
