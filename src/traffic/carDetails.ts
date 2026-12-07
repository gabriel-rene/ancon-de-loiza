import * as THREE from 'three';
import type { CarModel } from '../data/eras';
import { bevelBox } from '../shape/bevelBox';
import { loft, type Ring } from '../shape/loft';
import { place, roundRect, type P3 } from '../shape/rings';
import { bodySectionAt, buildShell } from './carBody';
import type { CarPart, Silhouette } from './carKit';
import { rearOverhang, type MoverDims } from './models';
import { lathe, type Band } from './wheels';

/**
 * The near tier's trim (Look §8): wrap-around bumpers, a barred grille, headlights with a rim and a domed lens, tail
 * lights, door seams, handles, mirrors, wipers, a windshield frame and blank plates. Every piece is placed on the body's
 * real section (carBody's bodySectionAt: the nose and tail taper and round, the top has a crown), so nothing floats or
 * sinks. Model frame: x forward, y up, z across, the driver on −z. All sizes and colours inferred from period photos (L).
 */
const COL = { chrome: 0xd8d8d4, black: 0x1c1c1c, grille: 0x2a2a28, bar: 0x3c3c3a, lamp: 0xf2efe6, lens20: 0xd6dde2, tail: 0x8a1a14, seam: 0x161616, plate: 0xe6e2d4, plate50: 0x2b2d30 };
type Decade = '50' | '70' | 'van' | '80' | '20';
const DECADE: Partial<Record<CarModel, Decade>> = { sedan50: '50', publico: '50', sedan70: '70', wagon70: '70', tvVan: 'van', sedan80: '80', compact80: '80', suv20: '20', hatch20: '20' };
/** Bumper bar per decade: centre `y` above the sill, height, depth, corner radius, how far it wraps back along the sides (all m, L). */
const BUMPER: Record<Decade, { y: number; h: number; depth: number; r: number; wrap: number }> = {
  '50': { y: 0.13, h: 0.13, depth: 0.09, r: 0.035, wrap: 0.32 },
  '70': { y: 0.1, h: 0.11, depth: 0.07, r: 0.02, wrap: 0.26 },
  van: { y: 0.12, h: 0.12, depth: 0.07, r: 0.015, wrap: 0.14 },
  '80': { y: 0.13, h: 0.13, depth: 0.07, r: 0.025, wrap: 0.25 },
  '20': { y: 0.15, h: 0.13, depth: 0.05, r: 0.03, wrap: 0.28 },
};
const TIP = 0.022;    // the most any piece stands past the nose or the tail (m)
const SEAM = 0.0015;  // door seams stand this far proud of the body section

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
function tint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
/** A box from `a` to `b`, `h` thick toward `up` and `w` across (12 triangles, flat normals). */
function beam(a: P3, b: P3, h: number, w: number, up: P3, hex: number): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), x = B.clone().sub(A), len = x.length();
  x.normalize();
  const y = new THREE.Vector3(...up).projectOnPlane(x).normalize(), z = new THREE.Vector3().crossVectors(x, y);
  const m = new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(len, h, w)).setPosition(A.add(B).multiplyScalar(0.5));
  return tint(new THREE.BoxGeometry(1, 1, 1).applyMatrix4(m), hex);
}
/** A box spanning x0..x1, centred on (y, z), `h` × `w`; bevelled when `bevel` > 0. */
function slab(x0: number, x1: number, y: number, z: number, h: number, w: number, bevel: number, hex: number): THREE.BufferGeometry {
  const sx = Math.abs(x1 - x0), g = bevel > 0 ? bevelBox([sx, h, w], bevel) : new THREE.BoxGeometry(sx, h, w);
  return tint(g.translate((x0 + x1) / 2, y, z), hex);
}

/** The body's surface, sampled from its sections. */
function surface(d: MoverDims, s: Silhouette) {
  const section = bodySectionAt(d, s), wb2 = d.wheelbase / 2, xn = wb2 + d.front, xt = -(wb2 + rearOverhang(d)), memo = new Map<number, P3[]>();
  const ring = (x: number) => { const k = Math.round(x * 1e6); let r = memo.get(k); if (!r) memo.set(k, (r = section(x))); return r; };
  /** Where the section at x crosses the line `axis` = v: the other coordinate of each crossing (z for a y line, y for a z line). */
  const cuts = (x: number, axis: 1 | 2, v: number) => {
    const r = ring(x), out: number[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], pa = a[axis], pb = b[axis];
      if ((pa - v) * (pb - v) <= 0 && pa !== pb) { const t = (v - pa) / (pb - pa), o = axis === 1 ? 2 : 1; out.push(a[o] + t * (b[o] - a[o])); }
    }
    return out;
  };
  /** Half-width of the body at x, height y (0 off the section). */
  const half = (x: number, y: number) => Math.max(0, ...cuts(x, 1, y).map(Math.abs));
  /** Top of the body at x across z. */
  const top = (x: number, z: number) => Math.max(...cuts(x, 2, z));
  const inside = (x: number, y: number, z: number) => {
    const r = ring(x);
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [, yi, zi] = r[i], [, yj, zj] = r[j];
      if ((yi > y) !== (yj > y) && z < ((zj - zi) * (y - yi)) / (yj - yi) + zi) c = !c;
    }
    return c;
  };
  /** The nose (e = 1) or tail (e = −1) surface's x at (y, z); NaN where the end has no body. */
  const face = (e: 1 | -1, y: number, z: number) => {
    const tip = e > 0 ? xn : xt;
    if (inside(tip - e * 1e-4, y, z)) return tip;
    let a = tip - e * 0.6, b = tip;
    if (!inside(a, y, z)) return NaN;
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (inside(m, y, z)) a = m; else b = m; }
    return a;
  };
  return { ring, half, top, face, xn, xt, wb2 };
}
type Surf = ReturnType<typeof surface>;

/** A box on an end face, covering h × w around (y, z): its back inside the body everywhere, its face `proud` past the surface's outermost point. */
function onFace(S: Surf, e: 1 | -1, y: number, z: number, h: number, w: number, proud: number, bevel: number, hex: number): THREE.BufferGeometry | null {
  const tip = e > 0 ? S.xn : S.xt, q: number[] = [];
  for (const dy of [-0.5, 0, 0.5]) for (const dz of [-0.5, 0, 0.5]) { const x = S.face(e, y + dy * h, z + dz * w); if (!Number.isNaN(x)) q.push(e * (x - tip)); }
  if (!q.length) return null;
  const q0 = Math.min(...q) - 0.006, q1 = Math.min(Math.max(...q) + proud, TIP);
  return slab(tip + e * q0, tip + e * q1, y, z, h, w, bevel, hex);
}

/**
 * A round lamp facing out of end `e`: a housing and lip (`rim`, for the trim) standing just past the surface's outermost
 * point under it and reaching back into the body (on a rounded corner it shows as a pod), and a domed lens on the lip.
 */
function roundLamp(S: Surf, e: 1 | -1, y: number, z: number, R: number, rim: number, lens: number): { rim: THREE.BufferGeometry; lens: THREE.BufferGeometry } | null {
  const tip = e > 0 ? S.xn : S.xt, q: number[] = [];
  for (const f of [0, 0.5, 1]) for (let k = 0; k < (f ? 8 : 1); k++) {
    const a = (k / 8) * Math.PI * 2, x = S.face(e, y + f * R * Math.sin(a), z + f * R * Math.cos(a));
    q.push(Number.isNaN(x) ? -0.1 : e * (x - tip));
  }
  if (Math.max(...q) <= -0.1) return null;
  const front = Math.max(...q) + 0.004, back = front - (Math.min(...q) - 0.012);
  const at = (g: THREE.BufferGeometry) => g.rotateY((e * Math.PI) / 2).translate(tip + e * front, y, z);
  return {
    rim: at(lathe([
      { pts: [[0.8 * R, 0.008], [R, 0]], color: rim },
      { pts: [[R, 0], [R, -back]], color: rim, sharp: true },
      { pts: [[R, -back], [0, -back]], color: rim, sharp: true },
    ], 12)),
    lens: at(lathe([{ pts: [[0, 0.022], [0.5 * R, 0.019], [0.8 * R, 0.008]], color: lens }], 12)),
  };
}

/**
 * A bumper: a rounded bar (roundRect section) swept along the body's outline at its height, from one side across the
 * end and back along the other side; flat ends. Its back sinks into the body; at the tip it stands at most TIP proud.
 */
function bumper(S: Surf, d: MoverDims, e: 1 | -1, y: number, b: { h: number; depth: number; r: number; wrap: number }, hex: number): { g: THREE.BufferGeometry; front: number } {
  const tip = e > 0 ? S.xn : S.xt, arch = S.wb2 + d.wheelR + 0.05;   // the wheel arch's edge (carBody ARCH)
  const wrap = Math.max(0.08, Math.min(b.wrap, e > 0 ? S.xn - arch - 0.04 : -arch - S.xt - 0.04)), corner = Math.min(0.2, 0.75 * wrap);
  const x0 = tip - e * wrap, xc = tip - e * corner, Wc = S.half(xc, y) * 0.999, path: [number, number][] = [];
  const NS = 3, NF = 9;
  for (let i = 0; i < NS; i++) { const x = x0 + ((xc - x0) * i) / NS; path.push([x, -e * S.half(x, y)]); }
  for (let i = 0; i <= NF; i++) { const z = e * Wc * Math.sin(-Math.PI / 2 + (Math.PI * i) / NF), x = S.face(e, y, z); path.push([Number.isNaN(x) ? xc : x, z]); }
  for (let i = NS - 1; i >= 0; i--) { const x = x0 + ((xc - x0) * i) / NS; path.push([x, e * S.half(x, y)]); }
  // Sink it so its middle stands no more than TIP past the tip.
  const reach = Math.max(...path.map(([x]) => e * (x - tip)));
  const embed = Math.max(0.015, reach + b.depth - TIP), off = b.depth / 2 - embed, sect = roundRect(b.depth, b.h, b.r, 12);
  const rings: Ring[] = path.map(([x, z], i) => {
    const p = path[Math.max(0, i - 1)], q = path[Math.min(path.length - 1, i + 1)], tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1;
    const n: P3 = [tz / l, 0, -tx / l];
    return { pts: place(sect, [x + n[0] * off, y, z + n[2] * off], n, [0, 1, 0]) };
  });
  return { g: tint(loft(rings, { capStart: 'flat', capEnd: 'flat' }), hex), front: tip + e * (reach + b.depth - embed) };
}

/** A sheet over the nose between z = ±zg and y0..y1, 2 mm proud of the surface (the grille's dark backing). */
function grilleSheet(S: Surf, y0: number, y1: number, zg: number, hex: number): THREE.BufferGeometry {
  const NY = 4, NZ = 4, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NY; i++) for (let j = 0; j <= NZ; j++) {
    const y = y0 + ((y1 - y0) * i) / NY, z = -zg + (2 * zg * j) / NZ, x = S.face(1, y, z);
    pos.push((Number.isNaN(x) ? S.xn : x) + 0.002, y, z);
  }
  const at = (i: number, j: number) => i * (NZ + 1) + j;
  for (let i = 0; i < NY; i++) for (let j = 0; j < NZ; j++) idx.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));   // y × z: faces +x
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tint(g, hex);
}

/** A seam: a 1 cm dark strip (a finer one breaks into dashes a few metres away) up the body side at x (sill radius to the shoulder), SEAM proud of the section, on side `sg`. */
function seam(S: Surf, x: number, sg: -1 | 1): THREE.BufferGeometry {
  const r = S.ring(x), n = (r.length - 2) / 2, pts: [number, number][] = [];   // (z, y) up the side, from the sill radius to the shoulder
  for (let j = 2; j <= 9; j++) { const p = r[sg < 0 ? 1 + j : 2 * n + 1 - j]; pts.push([p[2], p[1]]); }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  pts.forEach(([z, y], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty) || 1;
    let nz = ty / l, ny = -tz / l;
    if (nz * sg < 0) { nz = -nz; ny = -ny; }
    for (const dx of [-0.005, 0.005]) { pos.push(x + dx, y + ny * SEAM, z + nz * SEAM); nor.push(0, ny, nz); }
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = 2 * i, quad = sg > 0 ? [a, a + 1, a + 3, a, a + 3, a + 2] : [a, a + 3, a + 1, a, a + 2, a + 3];
    idx.push(...quad);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return tint(g, COL.seam);
}

/** The windshield's opening (the shell's last glass pane, its open border) as a frame bar on the paint around it. */
function windshieldFrame(glass: THREE.BufferGeometry, hex: number): THREE.BufferGeometry | null {
  const p = glass.getAttribute('position'), nr = glass.getAttribute('normal'), ix = glass.index!, key = (i: number) => `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
  const id = new Map<string, number>(), rep: number[] = [], of = (i: number) => { const k = key(i); let v = id.get(k); if (v === undefined) { id.set(k, (v = rep.length)); rep.push(i); } return v; };
  const use = new Map<string, number>(), next = new Map<number, number>();
  for (let t = 0; t < ix.count; t += 3) for (let e = 0; e < 3; e++) {
    const a = of(ix.getX(t + e)), b = of(ix.getX(t + ((e + 1) % 3))), k = a < b ? `${a},${b}` : `${b},${a}`;
    use.set(k, (use.get(k) ?? 0) + 1);
  }
  for (let t = 0; t < ix.count; t += 3) for (let e = 0; e < 3; e++) {
    const a = of(ix.getX(t + e)), b = of(ix.getX(t + ((e + 1) % 3)));
    if (use.get(a < b ? `${a},${b}` : `${b},${a}`) === 1) next.set(a, b);
  }
  if (next.size < 4) return null;
  const loop: number[] = [], start = next.keys().next().value!;
  for (let v = start; loop.length <= next.size; ) { loop.push(v); v = next.get(v)!; if (v === start || v === undefined) break; }
  const P = loop.map((v) => new THREE.Vector3().fromBufferAttribute(p, rep[v])), N = loop.map((v) => new THREE.Vector3().fromBufferAttribute(nr, rep[v]).normalize());
  const rings: Ring[] = P.map((pt, i) => {
    const t = P[(i + 1) % P.length].clone().sub(P[(i + P.length - 1) % P.length]).normalize(), n = N[i];
    const u = new THREE.Vector3().crossVectors(n, t).normalize(), o = pt.clone().addScaledVector(n, 0.004 + 0.003);
    return { pts: place([[0.008, 0.004], [-0.008, 0.004], [-0.008, -0.004], [0.008, -0.004]], [o.x, o.y, o.z], [u.x, u.y, u.z], [n.x, n.y, n.z]) };
  });
  rings.push({ pts: rings[0].pts });
  return tint(loft(rings), hex);
}

/**
 * Trim and dark detail meshes of a modern car on the near tier (Look §8). The first two pieces of the bumpers' list
 * (`trim` on chrome cars, `dark` on the others) are the front and the rear bumper. `shell`: the car's hi shell, if the
 * caller has it (the windshield frame follows its glass); otherwise one is built and dropped.
 */
export function buildDetails(model: CarModel, d: MoverDims, s: Silhouette, shell?: Record<CarPart, THREE.BufferGeometry[]>): { trim: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } {
  const dec = DECADE[model] ?? '80', S = surface(d, s), hw = d.width / 2, trim: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const chromeOr = (alt: number) => (s.chrome ? COL.chrome : alt), push = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry | null) => { if (g) list.push(g); };
  const hwN = S.half(S.xn - 0.05, s.noseY - 0.1) || hw * 0.85, hwT = S.half(S.xt + 0.05, s.tailY - 0.1) || hw * 0.85;

  // Bumpers, front then rear, at the head of their list; a plate on the front one.
  const B = BUMPER[dec], yb = s.sill + B.y, bars = s.chrome ? trim : dark;
  const fb = bumper(S, d, 1, yb, B, chromeOr(COL.black)), rb = bumper(S, d, -1, yb, B, chromeOr(COL.black));
  bars.push(fb.g, rb.g);
  const plate = dec === '50' ? COL.plate50 : COL.plate;
  dark.push(slab(fb.front - 0.002, Math.min(fb.front + 0.004, S.xn + TIP + 0.006), yb, 0, 0.15, 0.3, 0, plate));
  push(dark, onFace(S, -1, yb + B.h / 2 + 0.085, 0, 0.15, 0.3, 0.004, 0, plate));

  // Headlights and grille, between the bumper's top and the end face's top (a lamp may rise onto the rounded edge as a pod).
  const top = Math.min(s.noseY, s.hoodY) - 0.035, low = yb + B.h / 2 + 0.012, rimC = chromeOr(COL.black), faceTop = (e: 1 | -1, z: number) => S.top(e > 0 ? S.xn : S.xt, z);
  let zg: number, gy0 = low, gy1 = top, hBars = 3, vBars = 0;
  if (dec === '50' || dec === 'van' || dec === '70') {
    const R = dec === '70' ? 0.055 : dec === '50' ? 0.075 : 0.08, zs = dec === '70' ? [hwN - 0.09, hwN - 0.22] : [hwN - R - 0.05];
    for (const z of zs) for (const sg of [-1, 1]) {
      const lamp = roundLamp(S, 1, Math.max(faceTop(1, z) - 0.5 * R, low + R + 0.005), sg * z, R, rimC, COL.lamp);
      if (lamp) { trim.push(lamp.rim); dark.push(lamp.lens); }
    }
    zg = Math.min(...zs) - R - 0.035;
    if (dec === '50') hBars = 4;
    if (dec === '70') { hBars = 2; vBars = 7; }
  } else {
    const w = dec === '20' ? 0.3 : 0.22, h = dec === '20' ? 0.07 : 0.1, lz = hwN - w / 2 - 0.05, ly = Math.max(faceTop(1, lz) - 0.6 * h, low + h / 2 + 0.01);
    for (const sg of [-1, 1]) {
      push(trim, onFace(S, 1, ly, sg * lz, h + 0.02, w + 0.02, 0.004, 0, rimC));                                  // the lamp's surround
      push(dark, onFace(S, 1, ly, sg * lz, h, w, 0.012, 0.008, dec === '20' ? COL.lens20 : COL.lamp));          // its lens
    }
    zg = lz - w / 2 - 0.04;
    if (dec === '20') { gy0 = Math.max(low, ly - 0.05); gy1 = ly + 0.035; hBars = 2; } else hBars = 4;
  }
  if (gy1 - gy0 > 0.04 && zg > 0.1) {
    const barC = chromeOr(COL.bar), barList = s.chrome ? trim : dark;
    dark.push(grilleSheet(S, gy0, gy1, zg, COL.grille));
    for (let i = 0; i < hBars; i++) {
      const y = gy0 + ((gy1 - gy0) * (i + 0.5)) / hBars, x = Math.max(...[-zg, 0, zg].map((z) => S.face(1, y, z)).filter((v) => !Number.isNaN(v)));
      barList.push(slab(x - 0.004, Math.min(x + 0.009, S.xn + TIP), y, 0, 0.012, 2 * zg + 0.02, 0, barC));
    }
    for (let j = 0; j < vBars; j++) {
      const z = -zg + (2 * zg * (j + 0.5)) / vBars, f = (y: number) => S.face(1, y, z) + 0.004;
      barList.push(beam([f(gy0), gy0, z], [f(gy1), gy1, z], 0.012, 0.01, [1, 0, 0], barC));
    }
  }

  // Tail lights, below the tail face's top.
  const tl = (y: number, z: number, h: number, w: number) => { for (const sg of [-1, 1]) push(dark, onFace(S, -1, Math.min(y, faceTop(-1, z) - 0.6 * h), sg * z, h, w, 0.01, 0.01, COL.tail)); };
  if (dec === '50') for (const sg of [-1, 1]) {
    const z = hwT - 0.11, lamp = roundLamp(S, -1, Math.max(faceTop(-1, z) - 0.025, low + 0.06), sg * z, 0.05, chromeOr(COL.black), COL.tail);
    if (lamp) { trim.push(lamp.rim); dark.push(lamp.lens); }
  } else if (dec === '70') tl(s.tailY - 0.1, hwT - 0.22, 0.1, 0.34);
  else if (dec === 'van') tl(s.tailY - 0.28, hwT - 0.08, 0.24, 0.1);
  else if (dec === '80') tl(s.tailY - 0.11, hwT - 0.24, 0.12, 0.4);
  else tl(s.tailY - 0.08, hwT - 0.23, 0.08, 0.42);

  // Door seams and handles: doors run from the front arch's edge back to the pillars (vans: the cab doors only).
  const R = d.wheelR + 0.05, xF = Math.min(s.c1 + s.ws - 0.08, S.wb2 - R - 0.04), xB = -S.wb2 + R + 0.04, L = s.c1 - s.c0;
  const seams = s.glass0 !== undefined ? [xF, s.glass0] : L > 1.9 ? [xF, s.c1 - 0.21 * L, Math.max(s.c1 - 0.6 * L, xB)] : [xF, (s.c0 + s.c1) / 2, Math.max(s.c0 + 0.1, xB)];
  for (const x of seams) for (const sg of [-1, 1] as const) dark.push(seam(S, x, sg));
  for (let k = 1; k < seams.length; k++) {
    const x = seams[k] + 0.1, r = S.ring(x), y = Math.min(s.belt - 0.06, r[8][1] - 0.01), W = S.half(x, y);   // r[8]: the top of the straight side
    for (const sg of [-1, 1]) trim.push(beam([x - 0.06, y, sg * (W + 0.002)], [x + 0.06, y, sg * (W + 0.002)], 0.02, 0.016, [0, 1, 0], chromeOr(COL.black)));
  }

  // Mirrors: the driver's (−z) on the door by the windshield; the 2024 cars have two, large and black.
  const xm = Math.min(s.c1 + s.ws - 0.12, xF - 0.04), Wt = S.half(xm, s.belt - 0.03), big = dec === '20';
  for (const sg of big ? [-1, 1] : [-1]) {
    const outer = Math.min(hw + 0.115, big ? Wt + 0.19 : Math.max(Wt + 0.12, hw + 0.065)), hz = big ? 0.08 : 0.045, hc = outer - hz, my = s.belt + (big ? 0.07 : 0.08);
    trim.push(beam([xm, s.belt - 0.015, sg * (Wt - 0.02)], [xm, my - 0.02, sg * hc], 0.02, 0.02, [1, 0, 0], chromeOr(COL.black)));
    trim.push(tint(bevelBox(big ? [0.06, 0.1, 2 * hz] : [0.025, 0.065, 2 * hz], 0.01).translate(xm, my, sg * hc), chromeOr(COL.black)));
  }

  // Wipers, parked on the cowl just ahead of the windshield's foot; lifted over the crown.
  const cf = s.c1 + s.ws, xw = Math.min(cf + 0.05, S.xn - 0.2), cw2 = (d.width * s.cabinW) / 2;
  for (const [z0, z1] of [[-0.85, -0.15], [-0.05, 0.65]]) {
    const za = z0 * cw2, zb = z1 * cw2, ya = S.top(xw, za), yb2 = S.top(xw, zb);
    let lift = 0;
    for (let i = 1; i < 6; i++) { const t = i / 6; lift = Math.max(lift, S.top(xw, za + (zb - za) * t) - (ya + (yb2 - ya) * t)); }
    dark.push(beam([xw, ya + lift + 0.008, za], [xw, yb2 + lift + 0.008, zb], 0.01, 0.014, [0, 1, 0], COL.black));
  }

  // The windshield frame, from the shell's windshield pane (its last glass piece).
  const own = shell ?? buildShell(d, s, 'hi');
  push(trim, windshieldFrame(own.glass[own.glass.length - 1], chromeOr(COL.black)));
  if (!shell) for (const p of Object.values(own)) for (const g of p) g.dispose();
  return { trim, dark };
}
