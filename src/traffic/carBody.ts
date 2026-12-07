import * as THREE from 'three';
import { circleHole, cutHole, extrudeLoop, type Hole } from '../shape/cutHole';
import { loft } from '../shape/loft';
import type { P3 } from '../shape/rings';
import type { CarPart, Detail, Silhouette } from './carKit';
import { rearOverhang, type MoverDims } from './models';

/**
 * The lofted shell of a car (Look §8): a body and a cabin, each one loft from tail to nose, with cut windows and wheel
 * arches on the near tier. Model frame: x forward, y up, z across; the tail at xt, the nose at xn. Every size here that
 * is not a Silhouette or MoverDims field is inferred (L).
 */
type Shape3d = Required<Pick<Silhouette, 'noseTaper' | 'tailTaper' | 'taperLen' | 'corner' | 'tumble' | 'crown' | 'lean' | 'pinch'>>;
/** The third dimension of a model, with the defaults of a plain three-box sedan (L). */
export function shape3d(s: Silhouette): Shape3d {
  return { noseTaper: s.noseTaper ?? 0.92, tailTaper: s.tailTaper ?? 0.94, taperLen: s.taperLen ?? 0.45, corner: s.corner ?? 0.05, tumble: s.tumble ?? 0.04, crown: s.crown ?? 0.02, lean: s.lean ?? 0.1, pinch: s.pinch ?? 0 };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The crown across a top: 1 on the centre line, 0 (and level) at the edge t = 1. */
const dome = (t: number) => { const u = 1 - t * t; return u > 0 ? u ** 1.5 : 0; };
const tips = (d: MoverDims) => { const wb2 = d.wheelbase / 2; return { xn: wb2 + d.front, xt: -(wb2 + rearOverhang(d)) }; };

/** Deck / belt / hood line at x: the top of the body's side profile (without the crown). */
export function bodyTop(s: Silhouette, d: MoverDims, x: number): number {
  const { xn, xt } = tips(d), cb = s.c0 - s.bw, cf = s.c1 + s.ws;
  if (x >= cb && x <= cf) return s.belt;
  if (x > cf) {
    const xh = Math.max(cf, xn - 0.14);
    if (x <= xh) return mix(s.belt, s.hoodY, (x - cf) / Math.max(1e-6, xh - cf));
    return mix(s.hoodY, s.noseY, clamp((x - xh) / Math.max(1e-6, xn - xh), 0, 1));
  }
  const xd = xt + 0.14;
  if (xd > cb - 0.01) return mix(s.tailY, s.belt, clamp((x - xt) / Math.max(1e-6, cb - xt), 0, 1));   // a wagon or hatch: the cabin reaches the tail
  if (x >= xd) return mix(s.deckY, s.belt, (x - xd) / (cb - xd));
  return mix(s.tailY, s.deckY, clamp((x - xt) / 0.14, 0, 1));
}
/** Cabin top at x (back window, roof, windshield; without the crown); null outside the cabin. */
export function roofLine(s: Silhouette, x: number): number | null {
  const cb = s.c0 - s.bw, cf = s.c1 + s.ws;
  if (x < cb || x > cf) return null;
  if (x < s.c0) return mix(s.belt, s.roof, (x - cb) / s.bw);
  if (x > s.c1) return mix(s.belt, s.roof, (cf - x) / s.ws);
  return s.roof;
}

const DUST: P3 = [0.8, 0.76, 0.68], DUST_H = 0.25;   // road dust on the paint: this tint at the sill, clean DUST_H above it
const LINING = 0x3a3632, LINER = 0x151515, BACKING = 0x101214;
const ARCH = 0.05, LINER_D = 0.25, ARCH_LIP: [number, number] = [0.006, 0.014];   // arch radius over the wheel's; liner depth; the rolled lip: toward the hub, into the well
const GLASS_IN = 0.004, FRAME = 0.03;                  // glass behind the paint; depth of a window frame (the lining sits this far inside)
const SKIRT = 0.08, PILLAR = { a: 0.07, b: 0.08, c: 0.11, face: 0.05 };   // the cabin's foot inside the body; pillar widths (side view; `face`: seen from the front)

/** Road dust in the paint's `color`: DUST at the sill, white DUST_H above it (also the vintage cars, carVintage). */
export function tint(g: THREE.BufferGeometry, sill: number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const t = clamp((p.getY(i) - sill) / DUST_H, 0, 1); for (let k = 0; k < 3; k++) c[i * 3 + k] = mix(DUST[k], 1, t); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function flat(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const col = new THREE.Color(hex), n = g.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/** A copy of `g` moved `depth` against its normals; `flip` turns it inside out (a lining). */
function inset(g: THREE.BufferGeometry, depth: number, flip = false): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), pos = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3), sg = flip ? -1 : 1;
  for (let i = 0; i < p.count; i++) {
    pos[i * 3] = p.getX(i) - depth * n.getX(i); pos[i * 3 + 1] = p.getY(i) - depth * n.getY(i); pos[i * 3 + 2] = p.getZ(i) - depth * n.getZ(i);
    nor[i * 3] = sg * n.getX(i); nor[i * 3 + 1] = sg * n.getY(i); nor[i * 3 + 2] = sg * n.getZ(i);
  }
  const ix = Array.from(g.index!.array);
  if (flip) for (let t = 0; t < ix.length; t += 3) { const b = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = b; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(ix);
  return out;
}

// Openings follow mesh lines: a hole is the set of loft vertices it takes. Its rim vertices are in the set and stay put;
// `moves` sends a vertex one cell inside a corner onto the corner's chamfer when the loft's diagonal leaves it on the rim.
const keyOf = (x: number, y: number, z: number) => `${Math.fround(x)},${Math.fround(y)},${Math.fround(z)}`;
interface Opening { marks: P3[]; moves: [P3, P3][]; centre?: P3 }
function meshHole(o: Opening): Hole {
  const set = new Set(o.marks.map((p) => keyOf(p[0], p[1], p[2]))), to = new Map(o.moves.map(([a, b]) => [keyOf(a[0], a[1], a[2]), b]));
  const c = o.centre;
  return {
    inside: (p) => set.has(keyOf(p.x, p.y, p.z)) || (c !== undefined && Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) < 1e-4),
    snap: (p, out) => { const t = to.get(keyOf(p.x, p.y, p.z)); return t ? out.set(t[0], t[1], t[2]) : out.copy(p); },
  };
}
const centroid = (pts: P3[]): P3 => { const c: P3 = [0, 0, 0]; for (const p of pts) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; c[2] += p[2] / pts.length; } return c; };
const mid = (a: P3, b: P3): P3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** The triangles of `g` that `take` picks and the rest, each as its own compact indexed geometry (far tier: glass bands without cutHole). */
function split(g: THREE.BufferGeometry, take: (a: number, b: number, c: number) => boolean): { rest: THREE.BufferGeometry; taken: THREE.BufferGeometry } {
  const ix = g.index!.array, a: number[] = [], b: number[] = [];
  for (let t = 0; t < ix.length; t += 3) (take(ix[t], ix[t + 1], ix[t + 2]) ? b : a).push(ix[t], ix[t + 1], ix[t + 2]);
  const sub = (tr: number[]) => {
    const remap = new Map<number, number>(), order: number[] = [];
    for (const i of tr) if (!remap.has(i)) { remap.set(i, order.length); order.push(i); }
    const out = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const src = attr as THREE.BufferAttribute, size = src.itemSize, arr = new Float32Array(order.length * size);
      for (let k = 0; k < order.length; k++) for (let c = 0; c < size; c++) arr[k * size + c] = src.array[order[k] * size + c];
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    out.setIndex(tr.map((i) => remap.get(i)!));
    return out;
  };
  return { rest: sub(a), taken: sub(b) };
}

/** Sorted stations through every break, no two closer than 2 mm, no gap wider than `gap(mid)`. */
function stations(breaks: number[], lo: number, hi: number, gap: (x: number) => number): number[] {
  const br = breaks.filter((x) => x > lo + 0.002 && x < hi - 0.002).sort((p, q) => p - q), kept = [lo];
  for (const x of br) if (x - kept[kept.length - 1] > 0.002) kept.push(x);
  kept.push(hi);
  const out: number[] = [];
  for (let i = 0; i < kept.length - 1; i++) {
    const p = kept[i], q = kept[i + 1], n = Math.max(1, Math.ceil((q - p) / gap((p + q) / 2) - 1e-6));
    for (let j = 0; j < n; j++) out.push(p + ((q - p) * j) / n);
  }
  out.push(hi);
  return out;
}

interface End { r: number; ry: number; rt: number; steps: number }   // the rounded end of the body: length and plan radius r, radius in side view at the sill (ry) and at the top (rt)
interface Frame {
  d: MoverDims; s: Silhouette; k: Shape3d; hi: boolean;
  xn: number; xt: number; hw: number; wb2: number;
  R: number; zin: number;                 // wheel-arch radius; |z| of the wheel wells' inner wall
  tuck: number; rl: number; yw: number;   // turn-under of the body side at the sill; sill radius; height of the widest line
  nose: End; tail: End;
  cw2: number; sweepF: number; sweepB: number;   // cabin half-width at the belt; how far the windshield and the back window sweep back at their sides (plan curve)
  room: [number, number];                 // the cabin floor's span (clear of both raked windows)
}
function frameOf(d: MoverDims, s: Silhouette, detail: Detail): Frame {
  const k = shape3d(s), hi = detail === 'hi', { xn, xt } = tips(d), hw = d.width / 2;
  const end = (top: number, flush: boolean): End => {   // flush: the cabin stands on this end (wagon, van), so its top edge stays up under the cabin's face
    const r = clamp(0.9 * k.corner, 0.03, 0.14), ry = Math.min(r, 0.3 * (top - s.sill - 0.12));
    return { r, ry, rt: flush ? 0 : ry, steps: hi ? (r > 0.08 ? 4 : 3) : 1 };
  };
  const sweepF = 0.03 + 0.5 * k.corner, sweepB = s.bw < 0.05 ? 0.02 : 0.8 * sweepF;
  return {
    d, s, k, hi, xn, xt, hw, wb2: d.wheelbase / 2, R: d.wheelR + ARCH, zin: hw - LINER_D,
    tuck: 0.02 + 0.12 * k.corner, rl: clamp(0.5 * k.corner, 0.02, 0.06), yw: mix(s.sill, s.belt, 0.5),
    nose: end(s.noseY, false), tail: end(bodyTop(s, d, xt), s.c0 - s.bw < xt + 0.1),
    cw2: (d.width * s.cabinW) / 2, sweepF, sweepB,
    room: [s.glass0 ?? s.c0 - s.bw + 0.05 + sweepB, s.c1 + s.ws - 0.06 - sweepF - (0.1 * s.ws) / (s.roof - s.belt)],   // the dash top (0.1 m over the belt) stays behind the glass
  };
}
/** Where the cabin floor, dash and seats fit (x from, x to): inside both raked, plan-curved windows; a van's starts at its cab wall. */
export function cabinRoom(d: MoverDims, s: Silhouette): [number, number] { return frameOf(d, s, 'hi').room; }
/** The near-tier body section at any x (clamped to the tips): a closed ring in the z–y plane, as the loft uses it (carDetails puts trim on it). */
export function bodySectionAt(d: MoverDims, s: Silhouette): (x: number) => P3[] {
  const f = frameOf(d, s, 'hi');
  return (x) => bodyRing(f, clamp(x, f.xt, f.xn));
}

/** Top of the wheel arch at x; −∞ away from the wheels. */
function archLine(f: Frame, x: number): number {
  const dx = Math.min(Math.abs(x - f.wb2), Math.abs(x + f.wb2));
  return dx < f.R ? f.d.wheelR + Math.sqrt(f.R * f.R - dx * dx) : -Infinity;
}

// Body section, per side from the floor up. hi: 13 points (0 well wall, 1–3 sill radius, 4–7 side, 8–9 shoulder, 10 shoulder end,
// 11–12 top); lo: 5 (0 well wall, 1 sill, 2 widest, 3 shoulder, 4 shoulder end). A ring: floor centre, −z side up, top centre, +z side down
// (so u × v of the loft points forward and the normals face out).
const BODY_N = { hi: 13, lo: 5 }, TOP0 = 10;
function bodyRing(f: Frame, x: number): P3[] {
  const { s, d, k } = f, eN = f.xn - x, eT = x - f.xt, end = eN < f.nose.r ? f.nose : eT < f.tail.r ? f.tail : null, e = Math.min(eN, eT);
  const c = end ? 1 - Math.sqrt(Math.max(0, 1 - (1 - e / end.r) ** 2)) : 0;                       // 0 where the end rounding starts, 1 at the tip
  const un = clamp((x - (f.xn - k.taperLen)) / k.taperLen, 0, 1), ut = clamp((f.xt + k.taperLen - x) / k.taperLen, 0, 1);
  const waist = Math.abs(x) < f.wb2 ? k.pinch * (0.5 + 0.5 * Math.cos((Math.PI * x) / f.wb2)) : 0;
  const W = f.hw * (1 - (1 - k.noseTaper) * un * un - (1 - k.tailTaper) * ut * ut) - waist - (end ? end.r * c : 0);
  const yb = s.sill + 0.12 * clamp(1 - e / 0.08, 0, 1) + (end ? end.ry * c : 0), yt = bodyTop(s, d, x) - (end ? end.rt * c : 0), H = yt - yb;
  const cr = clamp(k.corner - (end ? end.r * c : 0), 0.012, 0.45 * H), tum = k.tumble * (1 - c), tuck = f.tuck * (1 - c), rl = Math.min(f.rl, 0.25 * H);
  const zs = W - tum - cr, ys = yt - cr, yl = yb + rl, yw = clamp(f.yw, mix(yl, ys, 0.25), mix(yl, ys, 0.75)), zi = Math.min(f.zin, W - tuck - rl - 0.03);
  let half: [number, number][];
  if (f.hi) {
    const top = (t: number): [number, number] => [t * zs, yt + k.crown * dome(t)], arc = (a: number): [number, number] => [zs + cr * Math.cos(a), ys + cr * Math.sin(a)];
    half = [
      [zi, yb], [W - tuck - rl, yb], [W - tuck - rl + rl * Math.SQRT1_2, yl - rl * Math.SQRT1_2], [W - tuck, yl],
      [W - tuck * 0.25, (yl + yw) / 2], [W, yw], [W - tum * 0.25, (yw + ys) / 2], [W - tum, ys],
      arc(Math.PI / 6), arc(Math.PI / 3), [zs, yt], top(0.75), top(0.4),
    ];
  } else {
    const notch = Math.min(archLine(f, x), ys - 0.06);                                               // over a wheel the sill rises to the arch line
    half = [[zi, Math.max(yb, notch)], [W - tuck, Math.max(yl, notch)], [W, Math.max(yw, Math.min(notch + 0.03, ys - 0.02))], [W - tum, ys], [zs, yt]];
  }
  return [[x, yb, 0], ...half.map(([z, y]): P3 => [x, y, -z]), [x, yt + k.crown, 0], ...half.reverse().map(([z, y]): P3 => [x, y, z])];
}

function buildBody(f: Frame, out: Record<CarPart, THREE.BufferGeometry[]>): void {
  const { s, hi, xn, xt, wb2, R } = f, n = hi ? BODY_N.hi : BODY_N.lo;
  const br: number[] = [xn - 0.14, s.c0 - s.bw, s.c1 + s.ws];
  if (xt + 0.14 <= s.c0 - s.bw - 0.01) br.push(xt + 0.14);
  for (const [tip, dir, e] of [[xt, 1, f.tail], [xn, -1, f.nose]] as const) for (let i = 0; i < e.steps; i++) br.push(tip + dir * e.r * (1 - Math.sin(((i / e.steps) * Math.PI) / 2)));
  const hole: [number, number] = [f.room[0] + 0.05, f.room[1] - 0.06];                              // the body's top is open under the cabin floor
  if (hi) br.push(xt + 0.08, xn - 0.08, ...hole, ...[-wb2, wb2].flatMap((cx) => [cx - R - 0.02, cx + R + 0.02]));
  else br.push(...[-wb2, wb2].flatMap((cx) => [cx - R, cx - 0.55 * R, cx, cx + 0.55 * R, cx + R]));
  const inArch = (x: number) => Math.min(Math.abs(x - wb2), Math.abs(x + wb2)) < R + 0.02;
  const xs = stations(br, xt, xn, (x) => (hi ? (inArch(x) ? 0.07 : 0.125) : 0.45)), rings = xs.map((x) => bodyRing(f, x));
  let body = loft(rings.map((pts) => ({ pts })), { capStart: 'point', capEnd: 'point' });
  if (!hi) { out.paint.push(tint(body, s.sill)); return; }

  // Under the cabin floor the top is cut away: its crown would stand in the cabin, and nobody sees it.
  const at = (r: P3[], side: number, j: number) => r[side < 0 ? 1 + j : 2 * n + 1 - j];
  const zsMid = Math.abs(at(bodyRing(f, (hole[0] + hole[1]) / 2), 1, TOP0)[2]), edge = zsMid < f.cw2 - 0.04 ? TOP0 : TOP0 + 1;
  const marks: P3[] = [];
  xs.forEach((x, i) => { if (x > hole[0] - 1e-6 && x < hole[1] + 1e-6) { marks.push(rings[i][n + 1]); for (const side of [-1, 1]) for (let j = edge; j < n; j++) marks.push(at(rings[i], side, j)); } });
  body = cutHole(body, meshHole({ marks, moves: [] })).geometry;

  // Wheel arches: a round hole through the side and the strip of floor outside the well's inner wall, a rolled lip, a dark liner.
  for (const cx of [-wb2, wb2]) for (const side of [-1, 1]) {
    const circle = circleHole(cx, f.d.wheelR, R, (p) => p.z * side >= f.zin - 1e-4), onWall = (p: THREE.Vector3) => Math.abs(p.z * side - f.zin) < 1e-4;
    const cut = cutHole(body, { inside: circle.inside, snap: (p, o) => (onWall(p) ? o.copy(p) : circle.snap(p, o)) });
    body = cut.geometry;
    const pos = body.getAttribute('position'), v = new THREE.Vector3();
    for (const loop of cut.loops) {
      // The rim on the body side (not along the inner wall) takes the lip.
      const start = loop.findIndex((i, q) => !onWall(v.fromBufferAttribute(pos, i)) && onWall(v.fromBufferAttribute(pos, loop[(q + loop.length - 1) % loop.length])));
      const rim = (start < 0 ? loop : [...loop.slice(start), ...loop.slice(0, start)]).filter((i) => !onWall(v.fromBufferAttribute(pos, i)));
      if (rim.length > 1) out.paint.push(extrudeLoop(body, rim, (p, o) => {
        const dx = p.x - cx, dy = p.y - f.d.wheelR, l = Math.hypot(dx, dy) || 1;
        return o.set(p.x - (dx / l) * ARCH_LIP[0], p.y - (dy / l) * ARCH_LIP[0], p.z - side * ARCH_LIP[1]);
      }, { open: start >= 0 }));
      out.dark.push(flat(extrudeLoop(body, loop, (p, o) => o.set(p.x, p.y, side * f.zin), { cap: true }), LINER));
    }
  }
  out.paint.splice(0, 0, body);
  for (const g of out.paint) tint(g, s.sill);
}

// Cabin section, per side from its foot up. hi: 10 points (0–1 foot, 2 glass sill, 3, 4, 5 glass top, 6–7 roof rail, 8 rail end, 9 roof);
// lo: 4 (0 foot, 1 glass sill, 2 glass top, 3 rail end). w: 0 on the side, 1 on the roof (the header's rounding rides on it).
interface SectPt { z: number; y: number; w: number }
interface Stn { x0: number; m: number; sw: number; shS?: number; shT?: number; dz?: number; top?: number; bot?: number; lift?: number }
const SIDE = { hi: { n: 10, sill: 2, top: 5 }, lo: { n: 4, sill: 1, top: 2 } };

function buildCabin(f: Frame, out: Record<CarPart, THREE.BufferGeometry[]>): void {
  const { s, k, hi, cw2 } = f, h = s.roof - s.belt, van = s.glass0 !== undefined, T = hi ? SIDE.hi : SIDE.lo;
  const rr = Math.min(clamp(0.9 * k.corner, 0.04, 0.15), 0.3 * h, 0.4 * (cw2 - k.lean));              // roof-rail radius
  const a = Math.atan2(k.lean, h), yc = s.roof - rr, yA = yc + rr * Math.sin(a), zc = cw2 - (k.lean * (yA - s.belt)) / h - rr * Math.cos(a);
  const yS = s.belt - SKIRT, y0 = s.belt + 0.04, y1 = Math.min(s.roof - 0.06, s.belt + 0.7);         // foot; glass sill; glass top (a tall van's glass stops 0.7 m up)
  const wr = clamp(0.45 * k.corner, 0.025, 0.07);                                                      // window corner
  const side = (y: number): SectPt => ({ z: y <= s.belt ? cw2 : y <= yA ? cw2 - (k.lean * (y - s.belt)) / h : zc + Math.sqrt(Math.max(0, rr * rr - (y - yc) ** 2)), y, w: 0 });
  const phi0 = y1 > yA ? Math.asin((y1 - yc) / rr) : a, rail = (t: number): SectPt => { const p = mix(phi0, Math.PI / 2, t); return { z: zc + rr * Math.cos(p), y: yc + rr * Math.sin(p), w: t }; };
  const half: SectPt[] = hi
    ? [{ z: cw2 - 0.05, y: yS, w: 0 }, { z: cw2, y: yS + 0.05, w: 0 }, side(y0), side(y0 + wr), side(y1 - wr), side(y1), rail(1 / 3), rail(2 / 3), { z: zc, y: s.roof, w: 1 }, { z: zc * 0.5, y: s.roof, w: 1 }]
    : [{ z: cw2, y: yS, w: 0 }, side(y0), side(y1), { z: zc, y: s.roof, w: 1 }];
  const ring = (st: Stn): P3[] => {
    const { shS = 0, shT = 0, dz = 0, top = s.roof, bot = yS, lift = SKIRT - 0.03 } = st;
    const pt = (q: SectPt, sg: number): P3 => {
      const z = q.z * (1 - dz / cw2), y = bot + ((q.y - yS) * (top - bot)) / (s.roof - yS);
      return [st.x0 + st.m * Math.max(0, y - s.belt) + st.sw * (z / cw2) ** 2 + shS + q.w * shT, y + k.crown * dome(z / zc), sg * z];   // under the belt the foot drops straight
    };
    const r = [...half.map((q) => pt(q, -1)), pt({ z: 0, y: s.roof, w: 1 }, 1), ...[...half].reverse().map((q) => pt(q, 1))];
    return hi ? [pt({ z: 0, y: yS + lift, w: 0 }, 1), ...r] : r;   // the foot's centre stays just under the hood's crown
  };
  const at = (r: P3[], sg: number, j: number) => r[(hi ? 1 : 0) + (sg < 0 ? j : 2 * T.n - j)];

  // Stations, tail → nose. Each end: glass, its frame, the rounded edge (near tier), the tube. Between: the pillars' edges.
  const B = { x0: s.c0 - s.bw, m: s.bw / h, sw: f.sweepB }, F = { x0: s.c1 + s.ws, m: -s.ws / h, sw: -f.sweepF };
  const tS = clamp(0.3 * k.corner, 0.012, 0.035), tT = clamp(0.8 * k.corner, 0.02, 0.13);              // rounding of the pillar's edge and of the header
  const rings: P3[][] = [], openings: Opening[] = [];
  const face = (L: Stn, dir: number, glass: boolean): P3[][] => {
    const sin = h / Math.hypot(h, L.m * h), steps = hi ? (tT > 0.07 ? 3 : 2) : 0, list: P3[][] = [];
    for (let i = 0; i < steps; i++) {                                                                   // the edge, from the tube to the face's rim
      const th = ((i / steps) * Math.PI) / 2, u = 1 - Math.sin(th), c = 1 - Math.cos(th);
      list.push(ring({ ...L, shS: dir * tS * u, shT: dir * (tT - tS) * u, dz: tS * c, top: s.roof - tT * sin * c }));
    }
    const rim: Stn = hi ? { ...L, dz: tS, top: s.roof - tT * sin } : L;
    list.push(ring(rim));
    if (glass) {
      const o = { dz: (rim.dz ?? 0) + PILLAR.face, top: Math.min(y1, (rim.top ?? s.roof) - 0.03), bot: y0, lift: 0 }, open = ring({ ...L, ...o });
      list.push(open);
      const marks = [...open];
      if (hi) {                                                                                         // one more ring inside, so the glass keeps the crown
        const ym = (o.top + o.bot) / 2, in2 = ring({ ...L, dz: cw2 - 0.45 * (cw2 - o.dz), top: mix(ym, o.top, 0.45), bot: mix(ym, o.bot, 0.45), lift: 0 });
        list.push(in2); marks.push(...in2);
      }
      openings.push({ marks, moves: [], centre: centroid(list[list.length - 1]) });
    }
    return list;
  };
  /** A side window between two edge stations: `i0`, `i1` are their ring numbers; the near tier has a corner ring just inside each. */
  const sideWindow = (i0: number, i1: number) => {
    for (const sg of [-1, 1]) {
      const marks: P3[] = [], moves: [P3, P3][] = [], P = (i: number, j: number) => at(rings[i], sg, j);
      for (let i = i0; i <= i1; i++) for (let j = T.sill; j <= T.top; j++) if (!hi || !((i === i0 || i === i1) && (j === T.sill || j === T.top))) marks.push(P(i, j));
      if (hi) for (const [e, c] of [[i0, i0 + 1], [i1, i1 - 1]]) { moves.push([P(c, T.sill + 1), mid(P(c, T.sill), P(e, T.sill + 1))]); moves.push([P(c, T.top - 1), mid(P(c, T.top), P(e, T.top - 1))]); }
      openings.push({ marks, moves });
    }
  };
  const edge = (st: Stn, cornerDir: number): number => {                                                // an edge station; near tier: its corner ring on the glass side
    const list = hi ? (cornerDir > 0 ? [st, { ...st, x0: st.x0 + wr }] : [{ ...st, x0: st.x0 - wr }, st]) : [st];
    for (const q of list) rings.push(ring(q));
    return rings.length - (hi && cornerDir > 0 ? 2 : 1);
  };

  rings.push(...face(B, 1, !van).reverse());
  const L = s.c1 - s.c0, mids = van ? [] : L > 1.9 ? [s.c1 - 0.6 * L, s.c1 - 0.21 * L] : [(s.c0 + s.c1) / 2];
  let from = van ? edge({ x0: s.glass0!, m: 0, sw: 0 }, 1) : edge({ ...B, x0: B.x0 + PILLAR.c, shT: tT - tS }, 1);
  for (const xp of mids) {
    sideWindow(from, edge({ x0: xp - PILLAR.b / 2, m: 0, sw: 0 }, -1));
    from = edge({ x0: xp + PILLAR.b / 2, m: 0, sw: 0 }, 1);
  }
  sideWindow(from, edge({ ...F, x0: F.x0 - PILLAR.a, shT: -(tT - tS) }, -1));
  rings.push(...face(F, -1, true));

  const shellAll = loft(rings.map((pts) => ({ pts })), { capStart: 'point', capEnd: 'point' });
  if (!hi) {
    // Far tier: the glass is a band of the same surface, with a dark sheet just behind it.
    const pos = shellAll.getAttribute('position'), v = new THREE.Vector3(), holes = openings.map(meshHole);
    const inWin = holes.map((hole) => Array.from({ length: pos.count }, (_, i) => hole.inside(v.fromBufferAttribute(pos, i))));
    const { rest, taken } = split(shellAll, (p, q, r) => inWin.some((w) => w[p] && w[q] && w[r]));
    out.paint.push(tint(rest, s.sill)); out.glass.push(taken); out.dark.push(flat(inset(taken, 0.012), BACKING));
    return;
  }
  let shell = shellAll;
  const lips: THREE.BufferGeometry[] = [];
  for (const o of openings) {
    const cut = cutHole(shell, meshHole(o));
    shell = cut.geometry;
    out.glass.push(inset(cut.removed, GLASS_IN));
    const nor = shell.getAttribute('normal');
    for (const loop of cut.loops) { let q = 0; lips.push(extrudeLoop(shell, loop, (p, o2) => { const i = loop[q++]; return o2.set(p.x - FRAME * nor.getX(i), p.y - FRAME * nor.getY(i), p.z - FRAME * nor.getZ(i)); })); }
  }
  out.paint.push(tint(shell, s.sill), ...lips.map((g) => tint(g, s.sill)));
  // The lining: walls and roof only. A lining under the cabin's foot would stand on the body's crown and above the cabin floor.
  const sp = shell.getAttribute('position'), foot = (i: number) => sp.getY(i) - k.crown * dome(Math.abs(sp.getZ(i)) / zc) < yS + 0.051;
  out.dark.push(flat(inset(split(shell, (p, q, r) => foot(p) && foot(q) && foot(r)).rest, FRAME, true), LINING));
}

/** The closed shell of any car-like body (also the memorial car, Task 17). Lists of indexed pieces per part: `paint` starts with the body, then the cabin. */
export function buildShell(d: MoverDims, s: Silhouette, detail: Detail): Record<CarPart, THREE.BufferGeometry[]> {
  const f = frameOf(d, s, detail), out: Record<CarPart, THREE.BufferGeometry[]> = { paint: [], glass: [], trim: [], dark: [] };
  buildBody(f, out);
  const body = out.paint.length;
  buildCabin(f, out);
  out.paint.splice(1, 0, ...out.paint.splice(body, 1));   // the cabin right after the body
  return out;
}
