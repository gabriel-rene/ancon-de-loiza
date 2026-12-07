import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartBuilder, WOOD } from '../ancon/vessels/common';
import { segmentMatrix, type V3 } from '../people/rig';
import { loft, type Ring } from '../shape/loft';
import type { P3 } from '../shape/rings';
import { skinGeometry, type SkinVertex } from '../shape/skin';
import { colored as tint } from './carKit';
import { DIMS } from './models';
import { lathe } from './wheels';

export type Species = 'ox' | 'horse';
/**
 * Joint layout (m, the animal's own frame): shoulder and hip joints [x, y], legs at ±legZ, upper and lower leg
 * lengths (upper + lower = joint height, so a straight leg stands on the ground), leg radius, stride length.
 * Criollo oxen and a small country horse, inferred (L).
 */
export interface Anatomy { length: number; shoulder: [number, number]; hip: [number, number]; legZ: number; upper: number; lower: number; r: number; rLower: number; stride: number }
export const ANATOMY: Record<Species, Anatomy> = {
  ox: { length: 2.3, shoulder: [0.65, 1.0], hip: [-0.65, 1.0], legZ: 0.2, upper: 0.45, lower: 0.55, r: 0.08, rLower: 0.05, stride: 1.4 },
  horse: { length: 2.4, shoulder: [0.6, 1.25], hip: [-0.6, 1.25], legZ: 0.17, upper: 0.55, lower: 0.7, r: 0.07, rLower: 0.042, stride: 1.6 },
};
/** Triangle ceilings (Look §4): an ox or a horse is one skinned mesh; carts, cart wheels and the bicycle as before. */
export const ANIMAL_TRIS = { ox: 4500, horse: 4000, cart: 2400, cartWheel: 600, bicycle: 700 };
/** Bones of an animal mesh: 0 body; 1–4 upper legs, 5–8 lower legs, in legMatrices order (RF, LF, RH, LH). */
export const ANIMAL_BONES = 9;
/** Colour slots of an animal mesh (one texel each in the BoneTexture row): 0 coat (the mover's tint), 1 horn, 2 hoof (and the eyes), 3 muzzle, 4 mane (tail hair). */
export const ANIMAL_SLOTS = 5;
/** sRGB hex of slots 1–4 per species (slot 0 is the coat, per mover). Inferred (L). */
export const ANIMAL_COLORS: Record<Species, [number, number, number, number]> = {
  ox: [0xe8dcc0, 0x2a2420, 0x3a2e28, 0x2a1f18],
  horse: [0xe8dcc0, 0x2a2420, 0x4a3c34, 0x2a1f18],
};
const COAT = 0, HORN = 1, HOOF = 2, MUZZLE = 3, MANE = 4;

/** A tapered limb from a to b (radius r0 at a, r1 at b; `open`: no end caps, for ends buried in another part): a unit-height cylinder (y 0 → −1; radiusTop lands on a) placed by segmentMatrix, which stretches y only. */
const limb = (a: V3, b: V3, r0: number, r1: number, seg = 6, open = false) =>
  new THREE.CylinderGeometry(r0, r1, 1, seg, 1, open).translate(0, -0.5, 0).applyMatrix4(segmentMatrix(a, b, 1, 1, new THREE.Matrix4()));
const boxy = (sx: number, sy: number, sz: number, x: number, y: number, z: number, rotZ: number) => new THREE.BoxGeometry(sx, sy, sz).rotateZ(rotZ).translate(x, y, z);
/** Merge non-indexed pieces; their own (smooth, matrix-transformed) normals are kept. */
const merge = (list: THREE.BufferGeometry[]) => { const m = mergeGeometries(list, false)!; list.forEach((g) => g.dispose()); return m; };

// ---------------------------------------------------------------------------------------------------------------------
// Animals: one skinned mesh per species. Every piece is an indexed loft with smooth normals, modelled in the standing
// rest pose (legMatrices at dist 0, amplitude 0: straight vertical legs); each vertex names its bones and colour slot.
// ---------------------------------------------------------------------------------------------------------------------

/** Catmull-Rom through rows of numbers (uniform in the row index), `per` samples per span; the keys themselves are kept. */
function smoothRows(keys: number[][], per: number): number[][] {
  const out: number[][] = [], n = keys.length, at = (i: number) => keys[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < per; s++) {
    const t = s / per, t2 = t * t, t3 = t2 * t, p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    out.push(p1.map((_, c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
  }
  out.push(keys[n - 1].slice());
  return out;
}
/** Knee and hock weight: three parts linear, one part smoothstep (a gentler middle than smoothstep alone, so the outside of a bent joint stretches less). */
const ramp = (t: number) => { const x = Math.min(1, Math.max(0, t)); return 0.75 * x + 0.25 * x * x * (3 - 2 * x); };
const smooth01 = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/**
 * n points of a section |x/w|^e + |y/h|^e = 1 whose half width shrinks toward the top by k (k < 0: toward the bottom),
 * counter-clockwise from +x. The lower half uses exponent `eb` (default e): a fuller, broader belly where it is larger.
 */
function section(w: number, top: number, bot: number, k: number, e: number, n: number, eb = e): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; j < n; j++) {
    const a = (2 * Math.PI * j) / n, c = Math.cos(a), s = Math.sin(a), p = 2 / (s < 0 ? eb : e);
    out.push([w * (1 - k * s) * Math.sign(c) * Math.abs(c) ** p, (s >= 0 ? top : bot) * Math.sign(s) * Math.abs(s) ** p]);
  }
  return out;
}

/**
 * Body and neck: vertical slices x = const from the buttock to the throat (keys [x, top, bottom, half width, k, e, eb?],
 * the top and bottom lines of the side view). Ring axes: u = −Z, v = +Y, so u × v = +X runs along the loft.
 * `bottom(x)`: the underside's height at x, so the legs can leave the barrel cleanly.
 */
function trunk(keys: number[][], n: number) {
  const rows = smoothRows(keys.map((k) => (k.length > 6 ? k : [...k, k[5]])), 2);
  const rings: Ring[] = rows.map(([x, top, bot, w, k, e, eb]) => {
    const cy = (top + bot) / 2, h = (top - bot) / 2;
    return { pts: section(w, h, h, k, e, n, eb).map(([u, v]): P3 => [x, cy + v, -u]) };
  });
  /** The barrel's underside at x (+Infinity outside it). */
  const bottom = (x: number) => {
    if (x <= rows[0][0] || x >= rows[rows.length - 1][0]) return Infinity;
    let i = 0;
    while (rows[i + 1][0] < x) i++;
    const f = (x - rows[i][0]) / (rows[i + 1][0] - rows[i][0]);
    return rows[i][2] + f * (rows[i + 1][2] - rows[i][2]);
  };
  return { g: loft(rings, { capStart: 'point', capEnd: 'point' }), bottom };
}

/**
 * A head: rings across an axis from `a` (poll) to `b` (muzzle) in the XY plane; keys [s along the axis 0..1, half width,
 * forehead side, jaw side, k, e]. Returns the geometry and the axis frame (for eyes, ears and horns).
 */
function head(a: [number, number], b: [number, number], keys: number[][], n: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), d: [number, number] = [dx / L, dy / L], v: [number, number] = [-d[1], d[0]];
  const at = (s: number, up: number, side: number): P3 => [a[0] + d[0] * s * L + v[0] * up, a[1] + d[1] * s * L + v[1] * up, side];
  const rings: Ring[] = smoothRows(keys, 2).map(([s, w, t, bt, k, e]) => ({ pts: section(w, t, bt, k, e, n).map(([x, y]) => at(s, y, -x)) }));
  return { g: loft(rings, { capStart: 'point', capEnd: 'point' }), at, d: new THREE.Vector3(d[0], d[1], 0) };
}

/**
 * A tube along a 3D path; rads[i] = [half size along u, along v] (0 = a point). v is `ref` made square to the path, u = v × t,
 * so u × v = t. Ends: 'point' caps unless the radius is already 0.
 */
function tube(path: P3[], rads: [number, number][], ref: P3, n: number): THREE.BufferGeometry {
  const t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), r = new THREE.Vector3(...ref);
  const rings: Ring[] = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    v.copy(r).addScaledVector(t, -r.dot(t)).normalize(); u.crossVectors(v, t);
    const [ru, rv] = rads[i], pts: P3[] = [];
    for (let j = 0; j < n; j++) {
      const q = (2 * Math.PI * j) / n, cu = Math.cos(q) * Math.max(ru, 1e-4), cv = Math.sin(q) * Math.max(rv, 1e-4);
      pts.push([p[0] + u.x * cu + v.x * cv, p[1] + u.y * cu + v.y * cv, p[2] + u.z * cu + v.z * cv]);
    }
    return { pts };
  });
  return loft(rings, { capStart: rads[0][0] > 1e-3 ? 'point' : 'open', capEnd: rads[rads.length - 1][0] > 1e-3 ? 'point' : 'open' });
}
/** A small ellipsoid (eye): a three-ring tube along z with point caps. */
const blob = (c: P3, rx: number, ry: number, rz: number) =>
  tube([[c[0], c[1], c[2] - rz], [c[0], c[1], c[2]], [c[0], c[1], c[2] + rz]], [[rx * 0.6, ry * 0.6], [rx, ry], [rx * 0.6, ry * 0.6]], [0, 1, 0], 8);

/**
 * Leg ring [y, depth (x half size), width (z half size), centre x offset, inset toward the midline]. Rest pose: the leg
 * is straight below its joint; its top, inside the body, leans in so no part of it shows through the flank.
 */
type LegRing = [number, number, number, number, number?];
/** `inset`: the whole leg is modelled this far inside its bone line (the legs swing about Z, so the bend is the same): a stance under the body, not at its edge. */
interface LegShape { fore: LegRing[]; hind: LegRing[]; bodyTop: number; cloven: boolean; inset: number }

/**
 * Legs (keys from the top, inside the body, to the sole at y = 0). Knee (fore) and hock (hind) sit at the upper / lower
 * bone joint with a blend band of ±12 % of the upper segment; from bodyTop down to just below the belly the leg's top
 * blends from the body bone into the upper leg, so the shoulder and thigh stay on the body while the leg swings. The
 * rings inside the body are slim (they only carry the blend); the leg's own section starts at the belly. Below the hoof line
 * (HOOF_Y of the lower segment) the colour is hoof. Proportions from period photos of criollo cattle and horses (L).
 */
function legShape(sp: Species): LegShape {
  const A = ANATOMY[sp], K = A.shoulder[1] - A.upper, b = 0.12 * A.upper, hoof = A.lower * (1 + HOOF_Y);
  const band = (r: [number, number, number][]): LegRing[] => r.map(([rx, rz, dx], i) => [K + b - (i * b) / 2, rx, rz, dx]);
  if (sp === 'ox') {
    const foot: LegRing[] = [[0.36, 0.047, 0.044, 0], [0.21, 0.049, 0.045, 0], [0.15, 0.057, 0.052, -0.004], [0.1, 0.051, 0.048, 0.006],
      [hoof + 0.003, 0.054, 0.05, 0.013], [hoof - 0.003, 0.056, 0.052, 0.014], [0.03, 0.062, 0.056, 0.019], [0, 0.066, 0.058, 0.023]];
    return {
      bodyTop: 1.03, cloven: true, inset: 0.075,
      fore: [[1.06, 0.045, 0.045, 0, 0.09], [1.0, 0.05, 0.05, 0, 0.08], [0.92, 0.06, 0.055, 0.004, 0.06], [0.84, 0.075, 0.06, 0.008, 0.05], [0.75, 0.1, 0.07, 0.01, 0.03], [0.67, 0.088, 0.068, 0.008, 0.008],
        ...band([[0.06, 0.055, -0.004], [0.061, 0.057, -0.007], [0.06, 0.057, -0.008], [0.056, 0.052, -0.006], [0.05, 0.046, -0.003]]), ...foot],
      hind: [[1.06, 0.045, 0.045, 0.02, 0.09], [1.0, 0.05, 0.05, 0.02, 0.08], [0.92, 0.058, 0.055, 0.02, 0.06], [0.84, 0.07, 0.065, 0.018, 0.05], [0.75, 0.092, 0.075, 0.012, 0.03], [0.67, 0.082, 0.066, 0.004],
        [0.625, 0.07, 0.056, -0.002], ...band([[0.056, 0.052, 0], [0.056, 0.05, 0.006], [0.055, 0.049, 0.007], [0.052, 0.047, 0.005], [0.049, 0.044, 0.003]]), ...foot],
    };
  }
  const foot: LegRing[] = [[0.45, 0.034, 0.031, 0], [0.25, 0.035, 0.032, 0], [0.165, 0.047, 0.043, -0.004], [0.12, 0.042, 0.039, 0.002], [0.1, 0.038, 0.036, 0.01],
    [hoof + 0.003, 0.043, 0.041, 0.015], [hoof - 0.003, 0.046, 0.044, 0.016], [0.04, 0.055, 0.051, 0.02], [0, 0.06, 0.055, 0.023]];
  return {
    bodyTop: 1.28, cloven: false, inset: 0.055,
    fore: [[1.31, 0.045, 0.045, -0.01, 0.07], [1.25, 0.05, 0.05, -0.01, 0.065], [1.14, 0.065, 0.06, -0.008, 0.055], [1.02, 0.092, 0.068, -0.004, 0.04], [0.93, 0.092, 0.068, 0.002, 0.015], [0.85, 0.074, 0.058, 0.006],
      ...band([[0.056, 0.048, 0.004], [0.058, 0.051, 0.007], [0.058, 0.052, 0.009], [0.05, 0.046, 0.006], [0.04, 0.037, 0.003]]), ...foot],
    hind: [[1.31, 0.045, 0.045, 0.02, 0.08], [1.25, 0.055, 0.05, 0.015, 0.07], [1.14, 0.075, 0.07, 0.005, 0.05], [1.02, 0.11, 0.078, -0.01, 0.045], [0.93, 0.11, 0.072, -0.02, 0.02], [0.85, 0.088, 0.062, -0.024],
      [0.8, 0.07, 0.052, -0.026], ...band([[0.054, 0.046, -0.01], [0.056, 0.045, -0.008], [0.054, 0.044, -0.006], [0.046, 0.04, -0.004], [0.04, 0.035, -0.003]]), ...foot],
  };
}

const _v = new THREE.Vector3();
/**
 * EXIT: the body-to-leg blend runs on this far below where the leg leaves the barrel, so the leg's top does not swing
 * rigidly out past the chest or the rump. HAM: share of the hind leg's back (fore leg's front) above the belly that
 * stays with the body. FOLD: how much wider the leg's front and back flare into the belly.
 */
const EXIT = -0.04, HAM = 0.5, FOLD = 0.35;
interface Barrel { bottom: (x: number) => number }
interface Piece { g: THREE.BufferGeometry; skin: (p: THREE.Vector3, out: SkinVertex) => void }
const onBody = (color: number | ((p: THREE.Vector3) => number)) => (p: THREE.Vector3, o: SkinVertex) => { o.color = typeof color === 'number' ? color : color(p); };

/**
 * The leg's keys with rings added close around the point where it leaves the barrel (`yb`, the underside over the leg),
 * between `lo` and `hi`, so the leg's section changes gently there.
 */
function exitKeys(src: LegRing[], jx: number, body: Barrel, lo: number, hi: number): { keys: LegRing[]; yb: number } {
  const at = (y: number): LegRing => {
    let i = 0;
    while (i < src.length - 2 && src[i + 1][0] > y) i++;
    const a = src[i], c = src[i + 1], f = (a[0] - y) / (a[0] - c[0]);
    return [y, a[1] + f * (c[1] - a[1]), a[2] + f * (c[2] - a[2]), a[3] + f * (c[3] - a[3]), (a[4] ?? 0) + f * ((c[4] ?? 0) - (a[4] ?? 0))];
  };
  const yb = body.bottom(jx + at(hi)[3]), keys = [...src];
  for (const dy of [0.05, 0.022, -0.012, -0.04]) {
    const y = yb + dy;
    if (y > lo + 0.01 && y < hi - 0.01 && keys.every((r) => Math.abs(r[0] - y) > 0.02)) keys.push(at(y));
  }
  return { keys: keys.sort((a, c) => c[0] - a[0]), yb };
}

/** Leg i (legMatrices order) as a piece: rings around (joint x + offset, y, ±legZ), u = +X, v = +Z (u × v = −Y, down the leg). */
function legPiece(sp: Species, i: number, shape: LegShape, body: Barrel): Piece {
  const A = ANATOMY[sp], fore = i < 2, side = i % 2 === 0 ? 1 : -1, jx = (fore ? A.shoulder : A.hip)[0], z = side * A.legZ;
  const K = A.shoulder[1] - A.upper, b = 0.12 * A.upper, hoof = A.lower * (1 + HOOF_Y), U = 1 + i, Lo = 5 + i, n = 10;
  const { keys, yb } = exitKeys(fore ? shape.fore : shape.hind, jx, body, K + b, shape.bodyTop);
  const pts: P3[][] = keys.map(([y, rx, rz, dx, inset = 0]) => Array.from({ length: n }, (_, j): P3 => {
    const q = (2 * Math.PI * j) / n, notch = shape.cloven && j === 0 && y < hoof ? 0.8 : 1;   // the cleft between the two claws, at the toe
    // Front and back, the leg flares into the belly where it leaves it (a fold, not a corner), but only under the
    // barrel: never in front of the chest or behind the buttock.
    const cx = jx + dx, r0 = rx * notch * Math.cos(q) * (1 + FOLD * smooth01((y - yb + 0.04) / 0.08));
    let t = 1;
    while (y > yb - 0.04 && t > 0.2 && body.bottom(cx + r0 * t) > yb + 0.01) t -= 0.02;
    const px = cx + r0 * t;
    return [px, y, z - side * (shape.inset + inset) + rz * Math.sin(q)];
  }));
  // Above the belly no point of the leg stands further out from the midline than the leg does where it leaves the
  // barrel: its sides run up into the barrel's rounded underside and stay inside it (the barrel only widens upward), so
  // no plate, collar or knob of leg shows on the flank, at the shoulder or at the haunch, standing or swung.
  const exit = keys.findIndex(([y]) => y <= yb), cap = pts[Math.max(0, exit)].map((p) => Math.abs(p[2]));
  for (let r = exit - 1; r >= 0; r--) pts[r].forEach((p, j) => { cap[j] = Math.min(cap[j], Math.abs(p[2])); p[2] = Math.sign(p[2]) * cap[j]; });
  const rings: Ring[] = pts.map((p) => ({ pts: p }));
  const { bodyTop } = shape, bodyBot = Math.max(K + b + 0.02, yb + EXIT);
  return {
    g: loft(rings, { capStart: 'open', capEnd: 'flat' }),
    skin: (p, o) => {
      const y = p.y;
      // Above the belly the back of a hind leg (the hamstring, running on from the buttock) and the front of a fore leg
      // (the breast) keep partly to the body, so the leg's top does not push out behind the rump or before the chest.
      const back = HAM * smooth01((fore ? p.x - jx : jx - p.x) / 0.09) * smooth01((y - yb) / 0.12);
      if (y >= bodyTop) { o.a = 0; o.b = 0; o.wB = 0; }
      else if (y > bodyBot) { o.a = 0; o.b = U; o.wB = smooth01((bodyTop - y) / (bodyTop - bodyBot)) * (1 - back); }
      else if (y >= K + b - 1e-5) { o.a = U; o.b = U; o.wB = 0; }   // 1e-5: positions arrive as float32
      else if (y > K - b + 1e-5) { o.a = U; o.b = Lo; o.wB = ramp((K + b - y) / (2 * b)); }
      else { o.a = Lo; o.b = Lo; o.wB = 0; }
      o.color = y < hoof ? HOOF : COAT;
    },
  };
}

/**
 * Ox (criollo, L): a deep straight-backed barrel with a low hump over the withers, a short thick neck with a deep dewlap,
 * the head carried low and forward under a head yoke (the cart's yoke sits on the poll, behind the horns), a broad flat
 * forehead, horns out then up, ears out sideways, a dark broad muzzle, a thin tail with a dark switch.
 */
function oxPieces(): Piece[] {
  const body = trunk([
    [-0.765, 1.3, 0.98, 0.03, 0, 2], [-0.755, 1.33, 0.75, 0.1, 0.1, 2.2, 2.6], [-0.73, 1.35, 0.67, 0.165, 0.1, 2.3, 3], [-0.68, 1.365, 0.67, 0.215, 0.05, 2.4, 5], [-0.56, 1.37, 0.655, 0.26, 0, 2.4, 5],
    [-0.35, 1.36, 0.71, 0.28, 0.05, 2.3, 3], [-0.1, 1.35, 0.64, 0.3, 0.0, 2.2, 2.8], [0.15, 1.37, 0.63, 0.3, 0.0, 2.2, 2.8], [0.38, 1.44, 0.66, 0.28, 0.0, 2.3, 3],
    [0.52, 1.47, 0.66, 0.25, 0.05, 2.3, 5], [0.68, 1.37, 0.63, 0.22, 0.05, 2.3, 5], [0.8, 1.28, 0.66, 0.17, -0.1, 2.1, 2.6], [0.92, 1.22, 0.74, 0.145, -0.35, 2],
    [1.02, 1.19, 0.85, 0.125, -0.35, 2], [1.1, 1.18, 0.95, 0.1, -0.25, 2], [1.16, 1.16, 1.03, 0.05, 0, 2],
  ], 20);
  const h = head([1.12, 1.13], [1.545, 0.87], [
    [-0.14, 0.05, 0.05, 0.05, 0, 2], [0, 0.11, 0.115, 0.12, -0.1, 2.4], [0.16, 0.12, 0.115, 0.13, -0.15, 2.6], [0.36, 0.1, 0.095, 0.1, -0.1, 2.4],
    [0.56, 0.08, 0.08, 0.08, 0, 2.3], [0.72, 0.074, 0.074, 0.074, 0, 2.3], [0.86, 0.082, 0.074, 0.08, 0, 2.5], [0.96, 0.074, 0.06, 0.064, 0, 2.3], [1, 0.045, 0.035, 0.04, 0, 2],
  ], 16);
  const muzzleFrom = new THREE.Vector3(...h.at(0.82, 0, 0));
  const pieces: Piece[] = [
    { g: body.g, skin: onBody(COAT) },
    { g: h.g, skin: onBody((p) => (_v.subVectors(p, muzzleFrom).dot(h.d) > 0 ? MUZZLE : COAT)) },
  ];
  for (const s of [-1, 1]) {
    const base = h.at(0.02, 0.07, s * 0.07), bend = h.at(0.07, 0.11, s * 0.24);
    pieces.push({ g: tube([base, [base[0] + 0.01, base[1] + 0.04, s * 0.15], bend, [bend[0] + 0.02, bend[1] + 0.08, s * 0.3], [bend[0] + 0.045, bend[1] + 0.18, s * 0.32], [bend[0] + 0.06, bend[1] + 0.23, s * 0.31]],
      [[0.04, 0.04], [0.038, 0.036], [0.03, 0.028], [0.022, 0.02], [0.013, 0.012], [0, 0]], [1, 0, 0], 8), skin: onBody(HORN) });       // horns: out, then up
    const ear = h.at(0.1, 0.02, s * 0.1);
    pieces.push({ g: tube([ear, [ear[0] - 0.01, ear[1] - 0.02, s * 0.18], [ear[0] - 0.02, ear[1] - 0.04, s * 0.26], [ear[0] - 0.025, ear[1] - 0.05, s * 0.3]],
      [[0.014, 0.03], [0.014, 0.05], [0.012, 0.035], [0, 0]], [0, 1, 0], 6), skin: onBody(COAT) });                                      // ears, out sideways
    const eye = h.at(0.2, 0.035, s * 0.112);
    pieces.push({ g: blob(eye, 0.022, 0.017, 0.012), skin: onBody(HOOF) });
  }
  pieces.push({ g: tube([[-0.74, 1.31, 0], [-0.76, 1.24, 0], [-0.762, 1.05, 0], [-0.758, 0.8, 0], [-0.755, 0.62, 0], [-0.755, 0.55, 0], [-0.755, 0.48, 0], [-0.755, 0.42, 0]],
    [[0.03, 0.03], [0.026, 0.026], [0.022, 0.022], [0.018, 0.018], [0.018, 0.018], [0.038, 0.034], [0.04, 0.036], [0, 0]], [0, 0, 1], 6),
  skin: onBody((p) => (p.y < 0.6 ? MANE : COAT)) });                                                                                  // tail and its switch
  const shape = legShape('ox');
  for (let i = 0; i < 4; i++) pieces.push(legPiece('ox', i, shape, body));
  return pieces;
}

/** Horse (small criollo, L): a lighter barrel, a long neck rising to the poll with a mane, a long head at about 40°, upright ears, a full tail. */
function horsePieces(): Piece[] {
  const crest: number[][] = [
    [-0.87, 1.38, 1.18, 0.03, 0, 2], [-0.855, 1.43, 1.04, 0.11, 0.15, 2.2, 2.6], [-0.8, 1.46, 0.94, 0.18, 0.15, 2.3, 3], [-0.66, 1.47, 0.9, 0.225, 0.15, 2.3, 5],
    [-0.42, 1.45, 0.93, 0.25, 0.2, 2.2, 3], [-0.15, 1.41, 0.87, 0.265, 0.15, 2.15, 2.8], [0.12, 1.42, 0.85, 0.265, 0.15, 2.15, 2.8], [0.35, 1.5, 0.86, 0.245, 0.15, 2.2, 3],
    [0.55, 1.57, 0.89, 0.215, 0.1, 2.2, 5], [0.72, 1.67, 1.0, 0.17, 0.2, 2.1, 2.6], [0.84, 1.76, 1.22, 0.125, 0.35, 2], [0.94, 1.83, 1.46, 0.105, 0.35, 2],
    [1.02, 1.88, 1.6, 0.09, 0.3, 2], [1.09, 1.89, 1.7, 0.06, 0.2, 2], [1.12, 1.87, 1.76, 0.03, 0, 2],
  ];
  const body = trunk(crest, 18);
  const h = head([1.07, 1.83], [1.5, 1.475], [
    [-0.12, 0.05, 0.05, 0.07, 0, 2], [0, 0.085, 0.075, 0.13, 0, 2.2], [0.15, 0.095, 0.085, 0.15, 0, 2.4], [0.3, 0.09, 0.08, 0.115, 0, 2.4],
    [0.5, 0.072, 0.068, 0.072, 0.1, 2.3], [0.7, 0.058, 0.058, 0.058, 0.1, 2.2], [0.85, 0.064, 0.058, 0.064, 0, 2.2], [0.95, 0.058, 0.048, 0.054, 0, 2.2], [1, 0.038, 0.03, 0.034, 0, 2],
  ], 16);
  const muzzleFrom = new THREE.Vector3(...h.at(0.8, 0, 0));
  const pieces: Piece[] = [
    { g: body.g, skin: onBody(COAT) },
    { g: h.g, skin: onBody((p) => (_v.subVectors(p, muzzleFrom).dot(h.d) > 0 ? MUZZLE : COAT)) },
  ];
  for (const s of [-1, 1]) {
    const ear = h.at(0.03, 0.06, s * 0.05);
    pieces.push({ g: tube([ear, [ear[0] + 0.005, ear[1] + 0.05, s * 0.06], [ear[0] + 0.01, ear[1] + 0.1, s * 0.068], [ear[0] + 0.015, ear[1] + 0.14, s * 0.072]],
      [[0.012, 0.03], [0.014, 0.033], [0.01, 0.02], [0, 0]], [-1, 0, 0], 6), skin: onBody(COAT) });                                    // ears, upright
    pieces.push({ g: blob(h.at(0.3, 0.045, s * 0.088), 0.02, 0.016, 0.011), skin: onBody(HOOF) });
  }
  // Mane: a thin blade along the crest from the withers to the poll, its root buried in the neck; a forelock on the brow.
  const topAt = (x: number) => { const r = smoothRows(crest, 8); let k = 0; while (k < r.length - 2 && r[k + 1][0] < x) k++; const f = (x - r[k][0]) / (r[k + 1][0] - r[k][0]); return r[k][1] + f * (r[k + 1][1] - r[k][1]); };
  const mane: P3[] = [0.34, 0.48, 0.62, 0.76, 0.88, 0.98, 1.06].map((x) => [x, topAt(x) + 0.02, 0]);
  pieces.push({ g: tube(mane, mane.map((_, i) => [0.024, i === 0 ? 0.03 : 0.075] as [number, number]), [0, 1, 0], 6), skin: onBody(MANE) });
  const fl = h.at(0.02, 0.06, 0);
  pieces.push({ g: tube([fl, [fl[0] + 0.07, fl[1] - 0.01, 0], [fl[0] + 0.13, fl[1] - 0.07, 0]], [[0.04, 0.02], [0.035, 0.018], [0, 0]], [0, 1, 0], 6), skin: onBody(MANE) });
  pieces.push({ g: tube([[-0.84, 1.42, 0], [-0.92, 1.35, 0], [-0.96, 1.2, 0], [-0.97, 1.0, 0], [-0.96, 0.82, 0], [-0.95, 0.72, 0]],
    [[0.04, 0.04], [0.05, 0.045], [0.07, 0.05], [0.075, 0.05], [0.06, 0.04], [0, 0]], [0, 0, 1], 8), skin: onBody(MANE) });                  // tail
  const shape = legShape('horse');
  for (let i = 0; i < 4; i++) pieces.push(legPiece('horse', i, shape, body));
  return pieces;
}

const _rest = Array.from({ length: 8 }, () => new THREE.Matrix4());
/** Rest bone matrices (ANIMAL_BONES × 16): identity body, legs standing (legMatrices at dist 0, amplitude 0). */
export function animalRest(sp: Species): Float32Array {
  const r = new Float32Array(ANIMAL_BONES * 16);
  new THREE.Matrix4().toArray(r, 0);
  legMatrices(sp, 0, 0, new THREE.Matrix4(), _rest);
  _rest.forEach((m, i) => m.toArray(r, (i + 1) * 16));
  return r;
}

/**
 * The animal as one skinned, indexed, smooth mesh (skinGeometry): bones per ANIMAL_BONES, colour slots per ANIMAL_SLOTS.
 * Rest pose = the standing pose; the animal's frame as legMatrices' (hooves on y = 0, +X forward).
 */
export function buildAnimal(sp: Species): THREE.BufferGeometry {
  const pieces = sp === 'ox' ? oxPieces() : horsePieces(), data: SkinVertex[] = [], pos: number[] = [], p = new THREE.Vector3();
  for (const pc of pieces) {
    const a = pc.g.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i); pos.push(p.x, p.y, p.z);
      const sv: SkinVertex = { a: 0, b: 0, wB: 0, color: COAT, opt: 0 };
      pc.skin(p, sv); data.push(sv);
    }
  }
  const merged = mergeGeometries(pieces.map((pc) => pc.g), false)!;
  pieces.forEach((pc) => pc.g.dispose());
  // skinGeometry visits the vertices once each, in order: hand each its own record (checked against the position).
  let k = 0;
  const out = skinGeometry(merged, animalRest(sp), (q, _n, sv) => {
    if (Math.abs(q.x - pos[k * 3]) + Math.abs(q.y - pos[k * 3 + 1]) + Math.abs(q.z - pos[k * 3 + 2]) > 1e-6) throw new Error(`buildAnimal: vertex ${k} out of order`);
    Object.assign(sv, data[k++]);
  });
  merged.dispose();
  return out;
}

/**
 * Unit leg band height of the hoof (lower-segment unit space, y 0 → −1): below it (the lowest 12 % of the lower leg) the
 * leg is hoof-coloured. buildAnimal places the hoof line at this height in the rest pose.
 */
export const HOOF_Y = -0.88;

/**
 * Lateral-sequence walk: right hind, right fore, left hind, left fore, a quarter stride apart (+Z is the right-hand side in the mover frame).
 * Order of `out`: RF, LF, RH, LH (upper), then the same four lower. `moving` is a gait amplitude 0..1 (true = 1, false = 0) scaling swing and lift,
 * so a mover easing between walk and stand does not snap its legs.
 */
const OFF = [0.25, 0.75, 0, 0.5];
const _j: V3 = [0, 0, 0], _k: V3 = [0, 0, 0], _f: V3 = [0, 0, 0], _m = new THREE.Matrix4();
export function legMatrices(sp: Species, dist: number, moving: boolean | number, world: THREE.Matrix4, out: THREE.Matrix4[]) {
  const A = ANATOMY[sp], ph = dist / A.stride, amp = moving === true ? 1 : moving === false ? 0 : Math.min(1, Math.max(0, moving));
  for (let i = 0; i < 4; i++) {
    const fore = i < 2, side = i % 2 === 0 ? 1 : -1, [jx, jy] = fore ? A.shoulder : A.hip;
    const c = Math.sin(2 * Math.PI * (ph + OFF[i]));
    const swing = 0.32 * c * amp, lift = amp * Math.max(0, Math.sin(2 * Math.PI * (ph + OFF[i]) + 0.9));
    const bend = (fore ? 1 : -1) * 0.9 * lift;   // fore knees fold back, hocks forward
    _j[0] = jx; _j[1] = jy; _j[2] = side * A.legZ;
    _k[0] = jx + A.upper * Math.sin(swing); _k[1] = jy - A.upper * Math.cos(swing); _k[2] = _j[2];
    const lo = swing - bend;
    _f[0] = _k[0] + A.lower * Math.sin(lo); _f[1] = Math.max(0, _k[1] - A.lower * Math.cos(lo)); _f[2] = _j[2];
    out[i].copy(segmentMatrix(_j, _k, A.r, A.r, _m)).premultiply(world);
    out[i + 4].copy(segmentMatrix(_k, _f, A.rLower, A.rLower, _m)).premultiply(world);
  }
}

/** The two yoked oxen stand side by side at ±OXEN_Z, their front hooves on the cart mover's front contact. */
export const OXEN_Z = 0.42;
export const oxenCentreX = (kind: 'oxCart' | 'caneCart') => DIMS[kind].wheelbase / 2 - ANATOMY.ox.shoulder[0];

/**
 * Cart (mover frame: origin between the oxen's front hooves and the cart axle, +X toward the oxen): a floor of bevelled
 * planks on two bearers, plank sides and tail board, a round axle, the tongue and the head yoke (it rests on the oxen's
 * polls, behind the horns); cane: stakes and a load.
 */
export function buildCart(kind: 'oxCart' | 'caneCart'): THREE.BufferGeometry {
  const d = DIMS[kind], b = new PartBuilder(), ax = -d.wheelbase / 2, bedY = d.wheelR + 0.25, bedL = 2.4, bedW = d.width - 0.3;
  const tone = WOOD.base.getHex(), dark = WOOD.dark.getHex(), bev = { bevel: 0.008 };
  const planks = 5, pw = bedW / planks;
  for (let i = 0; i < planks; i++) b.box([bedL, 0.06, pw - 0.012], [ax, bedY + 0.01, -bedW / 2 + pw * (i + 0.5)], tone, 0, 0, bev);
  for (const x of [-0.8, 0.8]) b.box([0.1, 0.08, bedW], [ax + x, bedY - 0.06, 0], dark, 0, 0, bev);             // bearers under the floor
  for (let k = 0; k < 2; k++) {
    const y = bedY + 0.115 + k * 0.15;
    for (const s of [-1, 1]) b.box([bedL, 0.14, 0.05], [ax, y, s * (bedW / 2)], tone, 0, 0, bev);                // side boards
    b.box([0.05, 0.14, bedW], [ax - bedL / 2, y, 0], tone, 0, 0, bev);                                           // tail board
  }
  b.box([0.14, 0.14, 0.2], [ax, d.wheelR, 0], dark, 0, 0, bev);                                                    // axle block
  b.cylinder(0.045, 0.045, 2 * d.track + 0.12, [ax, d.wheelR, 0], dark, 'z', 10);                                 // round axle through both hubs
  const yokeX = oxenCentreX(kind) + 1.05, yokeY = 1.18, tongue0 = ax + bedL / 2;
  b.add(limb([tongue0 - 0.1, bedY, 0], [yokeX, yokeY, 0], 0.05, 0.05, 8), dark, { grain: 'x' });   // tongue, sloping from the bed up to the yoke, ends buried in both
  b.box([0.12, 0.1, 2 * OXEN_Z + 0.5], [yokeX, yokeY, 0], dark, 0, 0, bev);                          // head yoke across both polls
  if (kind === 'caneCart') {
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.cylinder(0.025, 0.025, 1.0, [ax - bedL / 2 + 0.2 + i * 0.5, bedY + 0.55, s * (bedW / 2)], dark, 'y', 6);
    for (let i = 0; i < 3; i++) b.box([bedL - 0.1, 0.28, bedW - 0.1], [ax, bedY + 0.2 + i * 0.3, 0], [0x7c6a3a, 0x6f7a3a, 0x8a7440][i], 0, 0, { bevel: 0.04 });
  }
  return b.build();
}
/** Country cart wheel (unit radius, axle along z): an iron tyre on a rounded wooden felloe, ten spokes, a turned hub. */
export function buildCartWheel(): THREE.BufferGeometry {
  const b = new PartBuilder(), tone = WOOD.base.getHex(), dark = WOOD.dark.getHex(), iron = WOOD.iron.getHex();
  b.add(lathe([{ pts: [[0.93, 0.07], [0.985, 0.055], [1, 0], [0.985, -0.055], [0.93, -0.07]], color: iron }], 18), iron);
  b.add(lathe([{ pts: [[0.93, -0.07], [0.87, -0.075], [0.81, -0.062], [0.785, 0], [0.81, 0.062], [0.87, 0.075], [0.93, 0.07]], color: tone }], 18), tone);
  b.add(lathe([{ pts: [[0, 0.17], [0.1, 0.16], [0.16, 0.1], [0.18, 0], [0.16, -0.1], [0.1, -0.16], [0, -0.17]], color: dark }], 8), dark);
  for (let k = 0; k < 10; k++) {
    const a = (2 * Math.PI * k) / 10, c = Math.cos(a), s = Math.sin(a);
    b.add(limb([0.14 * c, 0.14 * s, 0], [0.8 * c, 0.8 * s, 0], 0.03, 0.022, 6, true), tone, { grain: 'y' });
  }
  return b.build();
}
/** Bicycle (mover frame, +X forward): two wheels, diamond frame, seat, handlebar. White frame (instance tint), dark tyres and seat. */
export function buildBicycle(): THREE.BufferGeometry {
  const d = DIMS.bicycle, wx = d.wheelbase / 2, r = d.wheelR, frame = 0xffffff, dark = 0x1a1a1a;
  const tube2 = (a: V3, b: V3, rad = 0.018) => tint(limb(a, b, rad, rad, 5), frame);
  const wheel = (x: number) => tint(new THREE.TorusGeometry(r, 0.02, 5, 20).translate(x, r, 0), dark);
  const bb: V3 = [0, 0.32, 0], seat: V3 = [-0.18, 0.88, 0], head2: V3 = [0.42, 0.9, 0];
  return merge([
    wheel(-wx), wheel(wx),
    tube2(bb, seat), tube2(seat, head2), tube2(bb, head2), tube2(bb, [-wx, r, 0]), tube2(seat, [-wx, r, 0]), tube2(head2, [wx, r, 0]),
    tint(boxy(0.22, 0.05, 0.1, -0.2, 0.93, 0, 0), dark),
    tint(limb([0.45, 0.98, 0.26], [0.45, 0.98, -0.26], 0.012, 0.012, 5), dark),
  ]);
}
