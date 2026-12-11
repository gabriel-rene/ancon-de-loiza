// src/people/body.ts
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loft } from '../shape/loft';
import type { P3 } from '../shape/rings';
import { skinGeometry } from '../shape/skin';
import type { Detail } from './geometry';
import type { FigureLook } from './palettes';
import { createFigurePose, PART_INDEX as B, restFigure, SKIRT_LAP } from './rig';

/**
 * The body: one skinned mesh per detail tier (Look §7), modelled on the rig's rest figure (height 1, build 1, standing
 * straight, arms down) in figure space, and skinned to the 17 part matrices with `skinGeometry`. Every piece is an
 * indexed loft with smooth normals; a hard edge exists only at a marked crease (a hem, the belt line, the collar's
 * edge, a hat's brim).
 *
 *  - Trunk: one loft from the crotch to the collar. The waist blends `hips` into `torso`. Shoulders and hips are not
 *    blended. The seat reaches round the tops of the thighs, whose rounded tops turn inside it and are never seen.
 *    A shoulder is the arm's own top, a ball about the joint, half sunk in the trunk's end: the trunk ends inside
 *    the ball and takes its normals there, and nothing of the trunk lies over the arm.
 *  - Arm, leg: one loft each, blended across the elbow / knee and into the hand / foot (± 12 % of the segment).
 *    The near hand (`hi`) is one solid loose fist (a palm, four fingers as one curled group, a thumb, the inside
 *    filled) closed round the rig's grip point, its hollow along GRIP_AXIS; the far hand (`lo`) is a mitten.
 *  - Head and neck: one loft on `head`; the base of the neck, inside the collar, blends into `torso`. On `hi` the
 *    head carries a simple face (brow, eye sockets, nose, mouth line, chin, jaw, ears: planes and shadow) and the two
 *    face morphs, `morphA` (the nose's width) and `morphB` (the jaw's); `lo` is a plain egg and its morphs are zero.
 *  - Shirt tail and skirt: open lofts, their tops tucked into the trunk. The tail is on its own bone; the rig hides
 *    it under a dress (and the thighs under a skirt, unless seated) with an all-zero matrix, and that skin
 *    collapses. The skirt is on its bone below the knees' depth and blends to `hips` above; it is an optional piece.
 *  - Optional pieces (OPT): trouser legs below the knee (flared or straight hems, over a bare lower leg that is always
 *    there: a dress wears neither), shoes or bare feet, four hats and three kinds of hair on `head`.
 * Colour slots are the part indices, then hat and hair; a hem takes its garment's slot.
 */

/** Optional-piece ids (bit i of the row's flags = piece i is worn). */
export const OPT = { flare: 1, straight: 2, shoe: 3, bare: 4, straw: 5, fedora: 6, cap: 7, wrap: 8, crop: 9, close: 10, bun: 11, skirt: 12 } as const;
/** Colour slots of a row: 0–16 = PARTS order, 17 hat, 18 hair. */
export const COLOR_SLOTS = 19;
const HAT = 17, HAIR = 18;

/** The row flags of a look: which optional pieces it wears. A dress wears its skirt and no trouser hem (its lower legs are bare). */
export function wornPieces(look: Pick<FigureLook, 'dress' | 'flare' | 'barefoot' | 'hat' | 'hair'>): number {
  let m = 1 << (look.barefoot ? OPT.bare : OPT.shoe);
  m |= 1 << (look.dress ? OPT.skirt : look.flare ? OPT.flare : OPT.straight);
  if (look.hat !== 'none') m |= 1 << OPT[look.hat];
  if (look.hair !== 'none') m |= 1 << OPT[look.hair];
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pieces: a loft whose rings each say what their vertices carry.
// ---------------------------------------------------------------------------------------------------------------------

/** What a vertex carries: bones a and b, the weight of b, its colour slot and its baked occlusion. */
interface Vert { a: number; b: number; w: number; color: number; ao: number }
/**
 * One ring of a piece. `split` doubles the ring: 'crease' breaks the normal there (a hem's edge), 'color' keeps it
 * smooth (a sharp colour boundary); `v2` is what the second copy (the side toward the next ring) carries. `ao` adds
 * occlusion by position and by point (j: its place in the ring, − 1 for a cap's point); `shade` may turn a vertex's
 * normal (given its place and the normal the faces gave it). `morphA` / `morphB`: each point's offset at morph 1.
 */
export interface Station {
  pts: P3[]; v: Vert; split?: 'crease' | 'color'; v2?: Vert; ao?: (p: P3, j: number) => number; shade?: (p: P3, n: P3) => P3;
  morphA?: P3[]; morphB?: P3[];
}
interface Piece { g: THREE.BufferGeometry; verts: Vert[]; opt: number }

const on = (bone: number, ao = 0, color = bone): Vert => ({ a: bone, b: bone, w: 0, color, ao });
const mix = (a: number, b: number, w: number, color: number, ao = 0): Vert => ({ a, b, w, color, ao });
const STILL: P3 = [0, 0, 0];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Joint weight across a band: three parts linear, one part smoothstep (the outside of a bent joint stretches less than with smoothstep alone). */
const ramp = (t: number) => { const x = clamp01(t); return 0.75 * x + 0.25 * x * x * (3 - 2 * x); };
/** The rows of a table for a tier, by each row's last number: 0 = `hi` only, − 1 = `lo` only, else both. */
const rows = (table: number[][], hi: boolean) => table.filter((r) => (hi ? r[r.length - 1] >= 0 : r[r.length - 1] !== 0));

/**
 * A piece from its rings: `loft`, then the cap points moved to `start` / `end` (a rounded or pointed end instead of a flat
 * fan), normals summed again over the whole loft, and only the triangles between rings `keep[0]` and `keep[1]` kept
 * (pieces cut from one loft share a ring and its normals, so the skin runs smoothly from one into the next).
 * `turn(j)`: the quads between points j and j + 1 are cut along their other diagonal (a piece that is its own mirror
 * image turns one side's, so its two halves are triangulated as mirror images too).
 */
function tube(st: Station[], o: { start?: P3; end?: P3; opt?: number; keep?: [number, number]; turn?: (j: number) => boolean } = {}): Piece {
  const m = st.length, n = st[0].pts.length;
  const g = loft(st.map((s) => ({ pts: s.pts, crease: !!s.split })), { capStart: o.start ? 'point' : 'open', capEnd: o.end ? 'point' : 'open' });
  const pos = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute, index = g.index!;
  if (o.turn) {
    // loft's index order: ring by ring, point by point, a quad as (a, a', b), (a', b', b): turned, (a, a', b'), (a, b', b).
    const ix = index.array;
    for (let q = 0; q < (m - 1) * n; q++) if (o.turn(q % n)) { const k = q * 6, a = ix[k], a1 = ix[k + 1], b = ix[k + 2], b1 = ix[k + 4]; ix[k + 2] = b1; ix[k + 3] = a; ix[k + 4] = b1; ix[k + 5] = b; }
  }
  // loft's vertex order: each ring's points, a split ring twice over; then the start cap's centre, then the end cap's.
  const verts: Vert[] = [], ring: number[] = [], twins: number[] = [], morphs: [number[], number[]] = [[], []];
  const put = (s: Station, i: number, second: boolean) => s.pts.forEach((p, j) => {
    const v = second && s.v2 ? s.v2 : s.v;
    verts.push(s.ao ? { ...v, ao: clamp01(v.ao + s.ao(p, j)) } : v); ring.push(i);
    morphs[0].push(...(s.morphA?.[j] ?? STILL)); morphs[1].push(...(s.morphB?.[j] ?? STILL));
  });
  st.forEach((s, i) => {
    const first = verts.length;
    put(s, i, false);
    if (s.split && i > 0 && i < m - 1) {
      put(s, i, true);
      if (s.split === 'color') for (let j = 0; j < n; j++) twins.push(first + j, first + n + j);
    }
  });
  for (const [cap, s, i] of [[o.start, st[0], 0], [o.end, st[m - 1], m - 1]] as const) {
    if (!cap) continue;
    pos.setXYZ(verts.length, cap[0], cap[1], cap[2]);
    verts.push(s.ao ? { ...s.v, ao: clamp01(s.v.ao + s.ao(cap, -1)) } : s.v); ring.push(i);
    morphs[0].push(...STILL); morphs[1].push(...STILL);
  }
  if (verts.length !== pos.count) throw new Error('tube: loft changed its vertex order');
  const p = pos.array as Float32Array, acc = new Float32Array(p.length);
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t) * 3, b = index.getX(t + 1) * 3, c = index.getX(t + 2) * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;   // area-weighted
    for (const i of [a, b, c]) { acc[i] += fx; acc[i + 1] += fy; acc[i + 2] += fz; }
  }
  for (let k = 0; k < twins.length; k += 2) for (let c = 0; c < 3; c++) {
    const s = acc[twins[k] * 3 + c] + acc[twins[k + 1] * 3 + c];
    acc[twins[k] * 3 + c] = s; acc[twins[k + 1] * 3 + c] = s;
  }
  for (let i = 0; i < pos.count; i++) {
    const l = Math.hypot(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]);
    if (l > 0) nor.setXYZ(i, acc[i * 3] / l, acc[i * 3 + 1] / l, acc[i * 3 + 2] / l); else nor.setXYZ(i, 0, 1, 0);
    const shade = st[ring[i]].shade;
    if (shade) nor.setXYZ(i, ...shade([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], [nor.getX(i), nor.getY(i), nor.getZ(i)]));
  }
  if (o.keep) {
    const [k0, k1] = o.keep, idx: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
      if (Math.min(ring[a], ring[b], ring[c]) >= k0 && Math.max(ring[a], ring[b], ring[c]) <= k1) idx.push(a, b, c);
    }
    g.setIndex(idx);
  }
  g.setAttribute('occlusion', new THREE.BufferAttribute(Float32Array.from(verts, (v) => v.ao), 1));
  if (st.some((s) => s.morphA || s.morphB)) ['morphA', 'morphB'].forEach((name, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(morphs[k], 3)));
  return { g, verts, opt: o.opt ?? 0 };
}

/** One point of a section at angle `th` (from +X toward +Z): half width wx, depth zf in front and zb behind, superellipse exponent e. */
function sectionPoint(c: P3, wx: number, zf: number, zb: number, e: number, th: number, r = 1): P3 {
  const co = Math.cos(th), si = Math.sin(th), k = 2 / e;
  const sx = Math.sign(co) * Math.abs(co) ** k, sz = Math.sign(si) * Math.abs(si) ** k;
  return [c[0] + wx * sx * r, c[1], c[2] + (sz >= 0 ? zf : zb) * sz * r];
}
/**
 * n points of a horizontal section round c. `up`: the loft climbs through it (else it descends), which sets the way the
 * points run so that normals face out. `phase` turns the first point (in steps); `fold(th)` scales the radius by angle.
 */
function section(c: P3, wx: number, zf: number, zb: number, e: number, n: number, up: boolean, phase = 0, fold?: (th: number) => number): P3[] {
  const out: P3[] = [];
  for (let j = 0; j < n; j++) {
    const th = ((2 * Math.PI * (j + phase)) / n) * (up ? -1 : 1);
    out.push(sectionPoint(c, wx, zf, zb, e, th, fold ? fold(th) : 1));
  }
  return out;
}
/**
 * n points of a section standing on the side profile: from `bot` to `top` (each [y, z]) and wx wide in x, the points
 * running as `section` runs them going down. With bot behind and top in front it is a section of the ankle; with bot on
 * the sole and top on the instep, one of the foot.
 */
function span(cx: number, top: [number, number], bot: [number, number], wx: number, eTop: number, eBot: number, n: number, phase: number): P3[] {
  const out: P3[] = [], my = (top[0] + bot[0]) / 2, mz = (top[1] + bot[1]) / 2, hy = (top[0] - bot[0]) / 2, hz = (top[1] - bot[1]) / 2;
  for (let j = 0; j < n; j++) {
    const th = (2 * Math.PI * (j + phase)) / n, co = Math.cos(th), si = Math.sin(th), k = 2 / (si >= 0 ? eTop : eBot);
    const sx = Math.sign(co) * Math.abs(co) ** k, sb = Math.sign(si) * Math.abs(si) ** k;
    out.push([cx + wx * sx, my + hy * sb, mz + hz * sb]);
  }
  return out;
}
/**
 * Rings of n points round a path; rad[i] = half sizes along u and v, where v is `ref` made square to the path and
 * u = v × t, so u × v runs along the path.
 */
function along(path: P3[], rad: [number, number][], ref: P3, n: number): P3[][] {
  const t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), r = new THREE.Vector3(...ref);
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    v.copy(r).addScaledVector(t, -r.dot(t)).normalize(); u.crossVectors(v, t);
    const pts: P3[] = [];
    for (let j = 0; j < n; j++) {
      const q = (2 * Math.PI * j) / n, cu = Math.cos(q) * rad[i][0], cv = Math.sin(q) * rad[i][1];
      pts.push([p[0] + u.x * cu + v.x * cv, p[1] + u.y * cu + v.y * cv, p[2] + u.z * cu + v.z * cv]);
    }
    return pts;
  });
}

// Left ↔ right: limbs are modelled on the left (+X) and mirrored.
const SWAP: Record<number, number> = {};
for (const [l, r] of [[B.upperArmL, B.upperArmR], [B.foreArmL, B.foreArmR], [B.handL, B.handR], [B.thighL, B.thighR], [B.shinL, B.shinR], [B.footL, B.footR]]) { SWAP[l] = r; SWAP[r] = l; }
const flipVert = (v: Vert): Vert => ({ ...v, a: SWAP[v.a] ?? v.a, b: SWAP[v.b] ?? v.b, color: SWAP[v.color] ?? v.color });
const flipPoint = (p: P3): P3 => [-p[0], p[1], p[2]];
/**
 * Mirror in x; the points of each ring run the other way round (point j is the mirror of point n − j), so the surface
 * still faces out. What a station carries by place or by point is mirrored with it: `ao`, `shade` (asked at the
 * mirrored place with the mirrored normal, its answer mirrored back) and the morph offsets.
 */
export const flip = (st: Station[]): Station[] => st.map((s) => {
  const n = s.pts.length, turned = (a: P3[]) => a.map((_, j) => flipPoint(a[(n - j) % n]));
  return {
    pts: turned(s.pts), v: flipVert(s.v), split: s.split, v2: s.v2 && flipVert(s.v2),
    ao: s.ao && ((p: P3, j: number) => s.ao!(flipPoint(p), j < 0 ? j : (n - j) % n)),
    shade: s.shade && ((p: P3, nrm: P3) => flipPoint(s.shade!(flipPoint(p), flipPoint(nrm)))),
    morphA: s.morphA && turned(s.morphA), morphB: s.morphB && turned(s.morphB),
  };
});
/** `tube` on the left (side 1) or mirrored onto the right (−1). */
const sided = (side: number) => (st: Station[], o: Parameters<typeof tube>[1] = {}) =>
  (side > 0 ? tube(st, o) : tube(flip(st), { ...o, start: o.start && flipPoint(o.start), end: o.end && flipPoint(o.end) }));

// ---------------------------------------------------------------------------------------------------------------------
// The rest figure (m, figure space): where the rig puts the joints of the canonical body.
// ---------------------------------------------------------------------------------------------------------------------

const REST_POSE = restFigure(createFigurePose()), REST = REST_POSE.parts;
const origin = (part: number): P3 => [REST[part * 16 + 12], REST[part * 16 + 13], REST[part * 16 + 14]];
const SHOULDER = origin(B.upperArmL), ELBOW = origin(B.foreArmL), WRIST = origin(B.handL);
const HIP = origin(B.thighL), KNEE = origin(B.shinL), ANKLE = origin(B.footL), HEAD = origin(B.head), HEAD_R = REST[B.head * 16];
/** The left hand's grip point (the rig's `handL`): where a rope or a pole runs through the fist. */
const GRIP: P3 = [REST_POSE.handL[0], REST_POSE.handL[1], REST_POSE.handL[2]];
/** A joint's blend band: ± this share of the segment. */
const BAND = 0.12;

// ---------------------------------------------------------------------------------------------------------------------
// Trunk, shirt tail, skirt
// ---------------------------------------------------------------------------------------------------------------------

/** The belt line (the shirt's edge over the waistband; the waist blend starts here) and the waist (where it ends). */
const BELT_Y = 0.5385, WAIST_Y = 0.607;
// Trunk sections, bottom to top: [y, half width, depth in front, behind, exponent, lo]. The seat holds the tops of the
// thighs (hip joints ± 0.055, 0.53) and no more: a skirt's top has to cover it (the old hips part was as slim). The
// trunk ends at each side inside the ball of the shoulder (the arm's own top: a sphere SHOULDER_R about the joint
// ± 0.108, 0.795, see `arm`): the line from the collar runs out to the ball's top (within 3 mm) and dives into it there, and the chest
// meets it from in front and behind, so the two skins cross steeply, in a groove like a sleeve's seam. Nothing of the
// trunk lies over the arm: a shoulder end that reached over it (a lip the arm left by) let the arm through as teeth
// once it swung 25° or more. Widths and depths start from the old torso part (L).
const SEAT = [
  [0.459, 0.036, 0.027, 0.030, 2.0, 0], [0.484, 0.090, 0.044, 0.047, 2.5, 0], [0.506, 0.098, 0.046, 0.050, 2.6, 1], [0.536, 0.098, 0.048, 0.050, 2.5, 0],
];
const SHIRT = [
  [0.553, 0.1065, 0.0700, 0.0660, 2.5, 0], [0.572, 0.1000, 0.0660, 0.0610, 2.45, 0], [WAIST_Y, 0.0885, 0.0580, 0.0520, 2.35, 1],
  [0.705, 0.0895, 0.0685, 0.0560, 3, 1], [0.752, 0.0960, 0.0705, 0.0580, 2.7, 0], [0.786, 0.1040, 0.0700, 0.0590, 2.4, 1],
  [0.808, 0.1080, 0.0660, 0.0580, 2.2, 0], [0.8195, 0.1020, 0.0600, 0.0550, 2, -1], [0.8236, 0.1060, 0.0610, 0.0555, 2, 0], [0.8306, 0.0990, 0.0575, 0.0535, 2, 0],
  [0.836, 0.0820, 0.0510, 0.0495, 2, 0], [0.842, 0.0640, 0.0435, 0.0448, 2, 0],
];
/** Occlusion on the trunk: its side under the arm, and the crotch. */
const trunkAo = (p: P3) => 0.3 * smooth(0.078, 0.095, Math.abs(p[0])) * smooth(0.69, 0.72, p[1]) * smooth(0.775, 0.755, p[1]) + 0.3 * smooth(0.5, 0.46, p[1]);
/**
 * Where the trunk's skin runs into the ball of a shoulder it takes the ball's normals (those of a sphere about the
 * joint), fading out over 12 mm outside it: lit alike on both sides of the seam, the two read as one shoulder and the
 * groove between them as no more than a sleeve's seam.
 */
const trunkShade = (p: P3, n: P3): P3 => {
  const d = [Math.abs(p[0]) - SHOULDER[0], p[1] - SHOULDER[1], p[2]], l = Math.hypot(d[0], d[1], d[2]), k = smooth(SHOULDER_R + 0.012, SHOULDER_R + 0.002, l);
  if (k === 0 || l === 0) return n;
  const m = [lerp(n[0], (Math.sign(p[0]) * d[0]) / l, k), lerp(n[1], d[1] / l, k), lerp(n[2], d[2] / l, k)], ml = Math.hypot(m[0], m[1], m[2]);
  return [m[0] / ml, m[1] / ml, m[2] / ml];
};

function trunk(hi: boolean): Piece {
  const n = hi ? 18 : 8, T = B.torso, H = B.hips;
  const ring = (r: number[]) => section([0, r[0], 0], r[1], r[2], r[3], r[4], n, true);
  const st: Station[] = rows(SEAT, hi).map((r) => ({ pts: ring(r), v: on(H), ao: trunkAo }));
  // The belt line: the shirt's lower edge stands proud of the waistband (a lip; `lo`: only the colour changes).
  if (hi) st.push({ pts: ring([BELT_Y, 0.1075, 0.0700, 0.0670, 2.5]), v: on(H, 0.45, T), split: 'crease', v2: on(H, 0.08, T) });
  else st.push({ pts: ring([BELT_Y, 0.104, 0.066, 0.064, 2.5]), v: on(H), split: 'color', v2: on(H, 0, T) });
  for (const r of rows(SHIRT, hi)) {
    st.push({ pts: ring(r), v: mix(H, T, ramp((r[0] - BELT_Y) / (WAIST_Y - BELT_Y)), T), ao: trunkAo, shade: trunkShade });
  }
  if (hi) {
    // The collar: a low band round the neck, its edge turned in and down inside.
    st.push({ pts: ring([0.851, 0.0470, 0.0395, 0.0415, 2]), v: on(T, 0.05) });
    st.push({ pts: ring([0.857, 0.0395, 0.0370, 0.0380, 2]), v: on(T), split: 'crease', v2: on(T, 0.4) });
    st.push({ pts: ring([0.840, 0.0340, 0.0332, 0.0338, 2]), v: on(T, 0.5) });
  } else st.push({ pts: ring([0.852, 0.0370, 0.0350, 0.0360, 2]), v: on(T) });
  return tube(st, { start: [0, 0.453, 0] });
}

/**
 * Shirt tail: an open tube on `tail`, its top tucked up inside the trunk above the belt line (`lo`: it starts at the belt),
 * flaring to a hem with soft folds. The hem stands TAIL_HEM from the body line: the rig spreads the tail once a thigh
 * swings further than its own hem figure (TAIL_Z × the tail's radius = 0.093), and this thigh is 0.007 slimmer in front
 * than the rig's (0.043 against 0.05), so a hem that much closer still clears it, and hangs straighter. Seated, the rig does not spread it: the tail stays
 * round the hips and the thighs come out through its front.
 */
const TAIL_HEM = 0.086, LO_TAIL_Z = 0.072;
function tail(hi: boolean): Piece {
  const n = 24, T = B.tail;
  // [y, half width, depth in front, behind, fold (share of the hem's), lo]
  const table = [
    [0.556, 0.0970, 0.0580, 0.0540, 0, 0], [BELT_Y, 0.1062, 0.0688, 0.0658, 0, 1], [0.5, 0.1120, 0.0790, 0.0775, 0.6, 0],
    [0.470, 0.1160, TAIL_HEM, TAIL_HEM, 1, 1],
  ];
  const ring = (r: number[]) => section([0, r[0], 0], r[1], r[2], r[3], 2.2, n, false, 0, hi ? (th) => 1 + 0.025 * r[4] * Math.cos(4 * th) : undefined);
  const st: Station[] = rows(table, hi).map((r) => ({ pts: ring(r), v: on(T, 0.12 * smooth(0.5, 0.47, r[0])) }));
  if (!hi) st[0].pts = ring([BELT_Y + 0.003, 0.1075, LO_TAIL_Z, LO_TAIL_Z, 0]);
  if (hi) {
    st[st.length - 1].split = 'crease'; st[st.length - 1].v2 = on(T, 0.45);
    st.push({ pts: ring([0.4765, 0.1125, TAIL_HEM - 0.0035, TAIL_HEM - 0.0035, 1]), v: on(T, 0.5) });   // the hem's inner lip
  }
  return tube(st);
}

/**
 * Skirt (optional piece OPT.skirt): an open cone with soft folds. Below the depth SKIRT_LAP (0 top … 1 hem) it is on
 * `skirt` alone and has the profile the rig fits round the legs (rig.ts skirtX, skirtZ: in hem radii x 0.55 + 0.45 t
 * and z that × (0.62 + 0.38 t), less the folds, − 4 % … + 10 %). Above, its skin blends toward `hips`, and its top, tucked
 * up inside the blouse, is on `hips` alone: the rig widens the skirt bone about 1.3 × in x and 1 – 2.5 × in z with the
 * stride, and a waist on that bone widened with it into a hoop. The top band is modelled as it hangs on a standing
 * figure (the bone at SKIRT_STAND), so there it runs straight into the cone. Seated, the rig takes the bone to the
 * knees: the band then lies from the waist along the thighs, which a seated dress wears, as the cloth over the lap.
 * (As an optional piece the skirt collapses whole on a figure in trousers: skin blended to a dead bone would follow the
 * live one.)
 */
const SKIRT_STAND = [1.28, 1.06];
function skirt(hi: boolean): Piece {
  const n = hi ? 20 : 14, S = B.skirt, y0 = REST[S * 16 + 13], R = REST[S * 16], len = REST[S * 16 + 5];
  const cone = (t: number) => [0.55 + 0.45 * t, (0.55 + 0.45 * t) * (0.62 + 0.38 * t)];
  const weight = (t: number) => clamp01(t / SKIRT_LAP) ** 1.5;   // slow from the waist: the top stays the body's
  /** Radii at depth t (hem radii, rest): the cone, and above SKIRT_LAP what stands as a straight line from the waist (0.77, 0.405) into it. */
  const radii = (t: number) => cone(t).map((c, k) => {
    if (t >= SKIRT_LAP) return c;
    const w = weight(t), stand = lerp([0.77, 0.405][k], cone(SKIRT_LAP)[k] * SKIRT_STAND[k], clamp01(t / SKIRT_LAP));
    return stand / (1 - w + w * SKIRT_STAND[k]);
  });
  const ring = (t: number, k = 1, [x, z] = radii(t)) => section([0, y0 - t * len, 0], R * x * k, R * z * k, R * z * k, 2, n, false, 0, hi ? (th) => 1 + (0.03 + 0.07 * Math.sin(5 * th)) * clamp01(t) : undefined);
  const ao = (t: number) => 0.25 * smooth(0.15, 0, t) + 0.1 * smooth(0.8, 1, t);
  const st: Station[] = (hi ? [-0.006, 0.1, 0.27, SKIRT_LAP, 0.62, 0.81, 1] : [-0.02, SKIRT_LAP, 0.72, 1]).map((t) => ({ pts: ring(t), v: mix(B.hips, S, weight(t), S, ao(t)) }));
  if (hi) {
    st.unshift({ pts: ring(-0.014, 0.42), v: on(B.hips, 0.25, S) });   // the top closes inward, inside the blouse
    st[st.length - 1].split = 'crease'; st[st.length - 1].v2 = on(S, 0.45);
    st.push({ pts: ring(0.985, 0.975), v: on(S, 0.5) });   // the hem's inner lip
  }
  return tube(st, { opt: OPT.skirt });
}

// ---------------------------------------------------------------------------------------------------------------------
// Head and neck; hats and hair
// ---------------------------------------------------------------------------------------------------------------------

// Head sections, bottom to top: [y, half width, depth in front, behind, exponent, lo]: the neck from inside the collar,
// the jaw and chin, an egg-shaped skull with a calm front. `lo` is this egg; on `hi` the face is raised from it (FACE).
const SKULL = [
  [0.826, 0.0297, 0.0300, 0.0307, 2, 1],
  [0.858, 0.0302, 0.0305, 0.0315, 2, 1], [0.868, 0.0308, 0.0318, 0.0325, 2, 0], [0.874, 0.0335, 0.0425, 0.0345, 1.9, 0],
  [0.881, 0.0395, 0.0520, 0.0420, 1.9, 0], [0.893, 0.0455, 0.0565, 0.0510, 1.95, 1], [0.910, 0.0500, 0.0585, 0.0580, 2, 0],
  [0.931, 0.0528, 0.0592, 0.0625, 2, 1], [0.950, 0.0532, 0.0582, 0.0635, 2, 0], [0.967, 0.0510, 0.0548, 0.0610, 2, 1],
  [0.983, 0.0440, 0.0462, 0.0530, 2, 1], [0.994, 0.0295, 0.0305, 0.0355, 2, 0],
];
const CROWN: P3 = [0, 1, -0.002];
/** The head's sides on `lo` (as the limbs'); its hair and the hats that fit over it take the same. */
const HEAD_LO = 6;
/** The neck blends from `torso` (below) into `head` (above) between these heights, either side of the neck's pivot (0.83). */
const NECK_Y0 = 0.826, NECK_Y1 = 0.858;
/** The skull's section at height y (between the table's rows, as the mesh runs). */
function skullAt(y: number): number[] {
  let i = 0;
  while (i < SKULL.length - 2 && SKULL[i + 1][0] < y) i++;
  const a = SKULL[i], b = SKULL[i + 1], f = clamp01((y - a[0]) / (b[0] - a[0]));
  return a.map((x, k) => lerp(x, b[k], f));
}
/** A point about the head's centre, scaled by f: a shell over the skull. */
const shell = (p: P3, f: number): P3 => [HEAD[0] + (p[0] - HEAD[0]) * f, HEAD[1] + (p[1] - HEAD[1]) * f, HEAD[2] + (p[2] - HEAD[2]) * f];
/** The skull's ring at height y as a shell, n points. */
const skullRing = (y: number, f: number, n: number) => { const r = skullAt(y); return section([0, y, 0], r[1], r[2], r[3], r[4], n, true).map((p) => shell(p, f)); };

/** Head units (head radius 1, origin at the head's centre) → figure space. */
const hu = (p: P3): P3 => [HEAD[0] + p[0] * HEAD_R, HEAD[1] + p[1] * HEAD_R, HEAD[2] + p[2] * HEAD_R];

// The face (`hi`): the skull's skin, displaced. Planes and shadow only: a brow ridge over two eye sockets, a nose, a mouth
// line between the lips, a chin, the jaw, ears. Eyes are a dark inset (occlusion 1 at the bottom of the socket): no
// whites, no pupils. Nobody's likeness: every number here is a guess at a calm, generic face (L).
/**
 * The head's columns, one side, in degrees round from straight ahead; the other side mirrors them. Six cross the face
 * (at eye level about 0, 0.1, 0.2, 0.36, 0.52 and 0.67 of a head radius from the centre line: the nose's ridge and its side,
 * the inner corner of the eye, the eye, its outer corner, the temple), then the cheek's side, the ear's root, its rim,
 * behind the ear, and two for the back.
 */
const FACE_COLS = [0, 6.6, 13.3, 24, 36, 50, 68, 88, 104, 118, 148, 180];
/** Relief of the face: 1 as modelled. (Art check: if a face reads uncanny, lower this before anything else.) */
const RELIEF = 1;
// The face's rows, bottom to top: [y, then how far columns 0 – 5 stand in front of the skull, in head radii], and the
// occlusion they carry. Rows between the skull's own take its section at their height (`skullAt`), so the head keeps
// its shape under every hat and hair.
const FACE = [
  [0.874, 0.060, 0.055, 0.035, 0.010, 0, 0],             // under the chin
  [0.881, 0.078, 0.073, 0.050, 0.020, 0, 0],             // the chin
  [0.8878, 0.022, 0.018, 0.010, 0, 0, 0],                // the fold between chin and lip
  [0.893, 0.052, 0.046, 0.024, 0, 0, 0],                 // the lower lip
  [0.8962, 0.028, 0.023, 0.008, -0.010, 0, 0],           // the mouth line, to its corner at column 3
  [0.8995, 0.058, 0.054, 0.036, 0.005, 0, 0],            // the upper lip
  [0.9058, 0.115, 0.115, 0.055, 0, 0, 0],                // under the nose: the nostrils and the wings' sides
  [0.910, 0.245, 0.195, 0.070, 0, 0, 0],                 // the nose's tip, and the wings
  [0.9238, 0.130, 0.065, 0, -0.005, 0.020, 0.015],       // the bridge; the cheekbones
  [0.9352, 0.020, 0, -0.075, -0.100, -0.060, 0],         // the root of the nose; the eye sockets
  [0.943, 0.045, 0.050, 0.060, 0.065, 0.050, 0.020],     // the brow ridge
];
/** Occlusion by face row: [y, then columns 0 – 5]. 1 is the bottom of the eye socket: the eye is that dark inset. */
const FACE_AO = [
  [0.874], [0.881], [0.8878, 0.15, 0.13, 0.08], [0.893], [0.8962, 0.50, 0.50, 0.45, 0.30], [0.8995],
  [0.9058, 0, 0.25, 0.10], [0.910], [0.9238, 0, 0, 0.15], [0.9352, 0, 0.25, 0.60, 1, 0.60, 0.10], [0.943],
];
/** The mouth's corners (column 3 of the mouth line) sit a little in and a little up: a mouth at rest, not a frown. */
const MOUTH_Y = 0.8962, MOUTH_CORNER: P3 = [-0.03, 0.012, 0];
/**
 * Under the nose (columns 0 – 2 of that row: within NOSE_BASE[1]° of the front) the normals keep only NOSE_BASE[2] of
 * their downward lean: the nose's underside is a few millimetres deep, and shaded as it leans it darkens the whole
 * upper lip under a high sun, which reads as a moustache.
 */
const NOSE_BASE = [0.9058, 18, 0.25];
/** The nose's wings: column 1 stands this much further out at the tip's row and under the nose (head radii). */
const WINGS = [[0.9058, 0.04], [0.910, 0.03]];
/** The jaw: from the cheekbones down the head's sides (columns 4 – 9) come in by this much (head radii), so the face narrows to the chin. */
const JAW_IN = [[0.874, 0.05], [0.881, 0.08], [0.8878, 0.075], [0.893, 0.07], [0.8962, 0.06], [0.8995, 0.05], [0.9058, 0.035], [0.910, 0.03]];
const JAW_IN_COLS = [0, 0, 0, 0, 0.5, 1, 1, 1, 1, 0.5];
/** Ears: how far the rim (column 8) stands out from the skull at each of their rows (head radii); it also sits back by EAR_BACK of that. The root (column 7) and the skin behind (column 9) are shaded. */
const EARS = [[0.9058, 0.02], [0.910, 0.08], [0.9238, 0.14], [0.9352, 0.14], [0.943, 0.03]], EAR_BACK = 0.5;
/** Morph A, the nose's width: [y, then the sideways offset of columns 1 and 2 at morph 1 (head radii)]. */
const NOSE_WIDE = [[0.9058, 0.035, 0.050], [0.910, 0.030, 0.045], [0.9238, 0.012, 0]];
/** Morph B, the jaw's width: by row [y, share] and by column (3 – 9), × JAW_WIDE head radii sideways at morph 1. */
const JAW_ROWS = [[0.874, 0.6], [0.881, 1], [0.8878, 1], [0.893, 0.9], [0.8962, 0.75], [0.8995, 0.55], [0.9058, 0.3], [0.910, 0.12]];
const JAW_COLS = [0, 0, 0, 0.25, 0.5, 0.8, 1, 1, 0.8, 0.4], JAW_WIDE = 0.06;
/** The heights of the head's rings on `hi`: the skull's own, with the face's rows in place of its row at the head's centre. */
const HEAD_Y = [...SKULL.map((r) => r[0]).filter((y) => y !== 0.931), ...FACE.map((r) => r[0])].filter((y, i, a) => a.indexOf(y) === i).sort((a, b) => a - b);
const rowOf = (table: number[][], y: number) => table.find((r) => r[0] === y);

/** The head on `hi`: one ring per HEAD_Y height, FACE_COLS on each side, with the face, the ears and the two face morphs. */
function face(): Piece {
  const Hd = B.head, C = FACE_COLS.length - 1, n = 2 * C;
  /** Column of a ring's point j (0 = straight ahead … C = straight behind), and its side (1 = +x). */
  const col = (j: number) => (j <= C ? j : n - j), side = (j: number) => (j > C ? -1 : 1);
  const ao = (y: number) => 0.3 * smooth(0.877, 0.823, y) + 0.12 * smooth(0.885, 0.872, y);   // inside the collar, under the jaw
  const st: Station[] = HEAD_Y.map((y) => {
    const r = skullAt(y), f = rowOf(FACE, y), shade = rowOf(FACE_AO, y), ear = rowOf(EARS, y), nose = rowOf(NOSE_WIDE, y), jaw = rowOf(JAW_ROWS, y);
    const wing = rowOf(WINGS, y), inward = rowOf(JAW_IN, y);
    const pts: P3[] = [], morphA: P3[] = [], morphB: P3[] = [];
    for (let j = 0; j < n; j++) {
      const c = col(j), sd = side(j), p = sectionPoint([0, y, 0], r[1], r[2], r[3], r[4], Math.PI / 2 - (FACE_COLS[c] * Math.PI) / 180);
      let x = c === 0 || c === C ? 0 : p[0], py = y, z = p[2];
      if (f && c <= 5) z += RELIEF * f[1 + c] * HEAD_R;
      if (y === MOUTH_Y && c === 3) { x += MOUTH_CORNER[0] * HEAD_R; py += MOUTH_CORNER[1] * HEAD_R; }
      if (wing && c === 1) x += wing[1] * HEAD_R;
      if (inward) x -= inward[1] * (JAW_IN_COLS[c] ?? 0) * HEAD_R;
      if (ear && c === 8) { x += ear[1] * HEAD_R; z -= EAR_BACK * ear[1] * HEAD_R; }
      pts.push([sd * x, py, z]);
      morphA.push([sd * (nose && (c === 1 || c === 2) ? nose[c] * HEAD_R : 0), 0, 0]);
      morphB.push([sd * (jaw ? jaw[1] * (JAW_COLS[c] ?? 0) * JAW_WIDE * HEAD_R : 0), 0, 0]);
    }
    return {
      pts, morphA, morphB, v: mix(Hd, B.torso, 1 - ramp((y - NECK_Y0) / (NECK_Y1 - NECK_Y0)), Hd, ao(y)),
      ao: (_p: P3, j: number) => (j < 0 ? 0 : (shade?.[1 + col(j)] ?? 0) + (ear ? (col(j) === 7 ? 0.5 : col(j) === 9 ? 0.4 : 0) : 0)),
      shade: y !== NOSE_BASE[0] ? undefined : (p: P3, nrm: P3): P3 => {
        if (nrm[1] >= 0 || Math.atan2(Math.abs(p[0]), p[2]) > (NOSE_BASE[1] * Math.PI) / 180) return nrm;
        const ny = nrm[1] * NOSE_BASE[2], l = Math.hypot(nrm[0], ny, nrm[2]);
        return [nrm[0] / l, ny / l, nrm[2] / l];
      },
    };
  });
  return tube(st, { end: CROWN, turn: (j) => j >= C });
}

function head(hi: boolean): Piece {
  if (hi) return face();
  const n = HEAD_LO, Hd = B.head;
  const ao = (y: number) => 0.3 * smooth(0.877, 0.823, y) + 0.12 * smooth(0.901, 0.877, y);   // inside the collar, under the jaw
  const st: Station[] = rows(SKULL, hi).map((r) => ({
    pts: section([0, r[0], 0], r[1], r[2], r[3], r[4], n, true), v: mix(Hd, B.torso, 1 - ramp((r[0] - NECK_Y0) / (NECK_Y1 - NECK_Y0)), Hd, ao(r[0])),
  }));
  return tube(st, { end: CROWN });
}
/** A round ring in head units: radius r (z × zs) at height y. */
const round = (r: number, y: number, n: number, zs = 1) => section(hu([0, y, 0]), r * HEAD_R, r * HEAD_R * zs, r * HEAD_R * zs, 2, n, true);
/** A small ellipsoid in head units, as a piece on the head. */
function knob(c: P3, r: number, ry: number, n: number, color: number, opt: number): Piece {
  const v = on(B.head, 0.1, color), st: Station[] = [-0.6, 0, 0.6].map((k) => ({ pts: round(r * Math.sqrt(1 - k * k), c[1] + k * ry, n).map((p): P3 => [p[0] + c[0] * HEAD_R, p[1], p[2] + c[2] * HEAD_R]), v }));
  return tube(st, { start: hu([c[0], c[1] - ry, c[2]]), end: hu([c[0], c[1] + ry, c[2]]), opt });
}

/**
 * Hats in head units, as today's (crown top near y = 1.3 – 1.4, the straw brim 1.9 wide): a brimmed straw hat, a fedora
 * with a dented crown, a baseball cap with its bill, a head wrap with its knot. A brim's underside runs in to inside the
 * head, so nothing shows under it.
 */
function hats(hi: boolean): Piece[] {
  const n = hi ? 14 : HEAD_LO, Hd = B.head, under = on(Hd, 0.35, HAT), top = on(Hd, 0, HAT), out: Piece[] = [];
  // A brimmed hat's profile, from under the brim to the crown: [radius, y, kind, lo]; kind 0 the underside (it starts
  // inside the head), 1 the brim's edge (a crease), 2 the foot of the crown (a crease), 3 the crown (z × zs).
  const brimmed = (prof: number[][], apex: number, zs: number, opt: number) => {
    const st = rows(prof, hi).map(([r, y, kind]): Station => ({
      pts: round(r, y, n, kind >= 2 ? zs : 1), v: kind <= 1 ? under : top, split: kind === 1 || kind === 2 ? 'crease' : undefined, v2: top,
    }));
    out.push(tube(st, { end: hu([0, apex, 0]), opt }));
  };
  brimmed([[0.62, 0.715, 0, 1], [1.9, 0.725, 1, 1], [1.06, 0.775, 2, 1], [0.94, 1.27, 3, 1], [0.78, 1.335, 3, 0]], 1.35, 1, OPT.straw);
  brimmed([[0.62, 0.765, 0, 1], [1.45, 0.785, 1, 1], [1.02, 0.815, 2, 1], [0.86, 1.34, 3, 1], [0.66, 1.4, 3, 0]], 1.33, 0.9, OPT.fedora);
  // Cap: a shell over the skull from above the ears, its edge turned in; the bill is a flat tongue from the brow.
  const capY = hi ? [0.95, 0.967, 0.983, 0.994] : [0.95, 0.983], dome: Station[] = capY.map((y) => ({ pts: skullRing(y, 1.075, n), v: top }));
  if (hi) { dome.unshift({ pts: skullRing(0.95, 0.985, n), v: under }); dome[1].split = 'crease'; dome[1].v = under; dome[1].v2 = top; }
  out.push(tube(dome, { end: shell(CROWN, 1.075), opt: OPT.cap }));
  const bill = along(hi ? [[0, 0.44, 0.8], [0, 0.43, 1.2], [0, 0.41, 1.5], [0, 0.4, 1.68]] : [[0, 0.44, 0.8], [0, 0.41, 1.5]],
    hi ? [[0.62, 0.03], [0.6, 0.03], [0.48, 0.028], [0.25, 0.022]] : [[0.62, 0.03], [0.48, 0.028]], [0, 1, 0], hi ? 6 : 4);
  out.push(tube(bill.map((pts) => ({ pts: pts.map(hu), v: top, ao: (p: P3) => 0.3 * smooth(HEAD[1] + 0.42 * HEAD_R, HEAD[1] + 0.39 * HEAD_R, p[1]) })), { end: hu([0, 0.395, 1.75]), opt: OPT.cap }));
  // Wrap: a full cloth dome, wider than the skull and low on the brow, its edge turned in; the knot sits behind the crown.
  // (`lo`: two rings span what three do on `hi`, so the dome is a little fuller to clear the skull between them.)
  const full = hi ? 1.1 : 1.16, wrapRing = (a: number, k = 1) => round(full * Math.sin(a) * k, 0.25 + 0.99 * Math.cos(a), n, 1.05);
  const wrap: Station[] = (hi ? [0.55, 0.38, 0.19] : [0.55, 0.28]).map((a) => ({ pts: wrapRing(a * Math.PI), v: top }));
  if (hi) { wrap.unshift({ pts: wrapRing(0.55 * Math.PI, 0.88), v: under }); wrap[1].split = 'crease'; wrap[1].v = under; wrap[1].v2 = top; }
  out.push(tube(wrap, { end: hu([0, 1.24, 0]), opt: OPT.wrap }));
  if (hi) out.push(knob([0, 1.05, -0.6], 0.35, 0.35, 6, HAT, OPT.wrap));
  return out;
}

/**
 * Hair: shells over the skull from the crown down to a hairline that is low at the nape, at the temples on the sides and
 * high on the forehead (`f`: how far the shell stands off): a short crop, a close cap, a close cap with a bun. The shell
 * has the skull's own columns and, over the crown, its own rings: a shell with fewer lets the skull through.
 */
function hair(hi: boolean): Piece[] {
  const n = hi ? 16 : HEAD_LO, Hd = B.head, v = on(Hd, 0, HAIR), edge = on(Hd, 0.2, HAIR);
  /** The skull's ring the hairline hangs from: the last one above it all the way round. */
  const BROW = 0.983;
  /** The hairline's height toward the front (sz 1), a side (0) and the back (−1). */
  const line = (sz: number) => (sz >= 0 ? lerp(0.957, 0.979, smooth(0, 0.6, sz)) : lerp(0.957, 0.913, smooth(0, 0.8, -sz)));
  /** A ring s of the way from BROW down to the hairline, standing f off the skull. */
  const ring = (s: number, f: number) => Array.from({ length: n }, (_, j): P3 => {
    const th = -(2 * Math.PI * j) / n, y = lerp(BROW, line(Math.sin(th)), s), r = skullAt(y);
    return shell(sectionPoint([0, y, 0], r[1], r[2], r[3], r[4], th), f);
  });
  const cap = (f: number, opt: number) => {
    const st: Station[] = [1, 0.5, 0].map((s) => ({ pts: ring(s, f), v: s === 1 ? edge : v }));
    if (hi) { st.unshift({ pts: ring(1, 0.985), v: edge }); st.push({ pts: skullRing(0.994, f, n), v }); }   // the edge turns in to the scalp
    return tube(st, { end: shell(CROWN, f), opt });
  };
  const out = [cap(1.075, OPT.crop), cap(1.06, OPT.close), cap(1.06, OPT.bun)];
  if (hi) out.push(knob([0, 0.5175, -1.02], 0.36, 0.31, 6, HAIR, OPT.bun));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Arms and legs (modelled on the left, mirrored onto the right)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A hinge's band (elbow, knee): [place across the band −1 … 1, weight of the lower bone]. The weight climbs slowest in
 * the middle, and the inside of the joint is hollowed a little (ELBOW_IN, KNEE_IN): bent to a right angle, the skin on
 * the inside folds without turning over (it would where the band is shorter than the limb is thick).
 */
const hinge = (hi: boolean) => (hi ? [[-1, 0], [-0.5, 0.3], [0, 0.5], [0.5, 0.7], [1, 1]] : [[-1, 0], [0, 0.5], [1, 1]]);
const ELBOW_IN = 0.004, KNEE_IN = 0.005;

// The hand on `hi` (left; the right mirrors it): one solid, loosely closed fist. It is modelled closed on what it
// holds: the rig puts the hand's grip point on the rope or the pole, which then runs through the middle of the fist
// along GRIP_AXIS. The hand's width lies along the bone's X, the palm is on the + z side of the grip point (at rest:
// the palm faces backward; on a rope held in front, down onto it), the wrist bent back enough for the palm to lie
// beside the grip point, not through it. The fingers leave the palm at the knuckles, go round under the grip point,
// up its − z side and over the top until their tips press into the palm; the thumb lies over them; the inside of the
// curl is filled, so nothing shows through an empty hand from any side. Sizes (L).
/**
 * The fist's hollow in the hand bone's unit space (the same for both hands): a rope or a pole held in the fist runs
 * along `dir` (the bone's X: across the palm, under the knuckles) through `at`, the rig's grip point (`handL` / `handR`:
 * on the forearm's line, half a hand below the wrist). The palm lies on the + Z side of that line, the fingers go round
 * under it and up the − Z side.
 */
export const GRIP_AXIS: { at: readonly [number, number, number]; dir: readonly [number, number, number] } = { at: [0, -0.5, 0], dir: [1, 0, 0] };
/** The occlusion of the skin that fills the inside of the fist (`fill`): no other skin of the hand is this dark. */
export const FIST_FILL_AO = 0.8;
/** The hollow of the fist: no finger is nearer the grip point than this. At 1.74 m it is 2.2 cm, the ferry rope's radius: the rope touches the fingers. */
const HOLLOW = 0.0125;
/** The palm below the wrist: [how far below, the back of the hand (z), the palm's face (z), half width]; then where it ends (below, z). */
const PALM = [[0.016, 0.0205, -0.0050, 0.0222], [0.034, 0.0265, 0.0075, 0.0236], [0.054, 0.0285, 0.0125, 0.0234]], PALM_END = [0.062, 0.0225];
/** A point of the hand's side profile at x: r from the grip point's line, at angle a (°): 0 toward the back of the hand (+ z), − 90 straight down, ± 180 toward the body's back, − 270 up toward the wrist. */
const about = (x: number, r: number, a: number): P3 => [x, GRIP[1] + r * Math.sin((a * Math.PI) / 180), GRIP[2] + r * Math.cos((a * Math.PI) / 180)];
/**
 * The four fingers as one curled group: from the knuckles (FINGERS[0]°) round the grip point to where the tips of the
 * longest press into the palm (FINGERS[1]°), half FINGER_T thick, on a middle line HOLLOW + FINGER_T from the grip
 * point, bent at FINGER_JOINTS (the knuckles, four bends, the tips). A section has 12 points: an edge, the four
 * fingers' backs with the three grooves between them, the other edge, three across the pads.
 */
const FINGERS = [-25, -285], FINGER_T = 0.006, FINGER_W = 0.0232, FINGER_JOINTS = [0, 0.2, 0.4, 0.6, 0.8, 1];
/** A section's points: [across (− 1 the forefinger's edge … 1 the little finger's), through (1 the back, − 1 the pad; 0.5 marks a groove), occlusion]. */
const FINGER_SECTION = [[1, 0, 0.15], [0.75, 1, 0.03], [0.5, 0.5, 0.5], [0.25, 1, 0.03], [0, 0.5, 0.5], [-0.25, 1, 0.03], [-0.5, 0.5, 0.5], [-0.75, 1, 0.03], [-1, 0, 0.15], [-0.6, -1, 0.5], [0, -1, 0.55], [0.6, -1, 0.5]];
/** How far round each finger goes, of the longest, by its place across the hand: fore, middle, ring and little finger. */
const fingerLength = (u: number) => (u <= -0.75 ? 0.97 : u <= -0.25 ? lerp(0.97, 1, (u + 0.75) / 0.5) : u <= 0.25 ? lerp(1, 0.98, (u + 0.25) / 0.5) : u <= 0.75 ? lerp(0.98, 0.93, (u - 0.25) / 0.5) : 0.93);
/** A point of the finger group: s along the fingers (0 the knuckles … 1 the tips; below 0, inside the palm), u across, v through. */
function fingerPoint(s: number, u: number, v: number): P3 {
  const k = clamp01(s), t = FINGER_T * lerp(1, 0.85, k), w = FINGER_W * lerp(1, 0.92, k);
  const through = Math.abs(v) === 0.5 ? lerp(0.5, 0.15, k) : v === 1 && s === 0 ? 1.15 : v;   // the grooves deepen toward the tips; the knuckles stand out
  return about(GRIP[0] + u * w, HOLLOW + FINGER_T + through * t, FINGERS[0] + (FINGERS[1] - FINGERS[0]) * s * (s > 0 ? fingerLength(u) : 1));
}
/** The finger group's rings. (It starts at a point inside the palm, FINGER_ROOT, and ends at one inside it, FINGER_END.) */
const FINGER_ROOT = -0.2, FINGER_END = 1.06;
const fingers = (): Station[] => FINGER_JOINTS.map((s) => ({
  pts: FINGER_SECTION.map(([u, v]) => fingerPoint(s, u, v)), v: on(B.handL), ao: (_p: P3, j: number) => (j < 0 ? 0.3 : FINGER_SECTION[j][2] * (s <= 0 ? 0.5 : 1)),
}));
/** The thumb: from inside the heel of the hand at its inner edge, out over the top of the curled fingers and down across the forefinger, pressed a little into them. [x from the hand's middle, below the wrist, z, radius] */
const THUMB = [[-0.015, 0.014, 0.004, 0.0072], [-0.0205, 0.0245, -0.0105, 0.0070], [-0.0175, 0.038, -0.0248, 0.0064], [-0.011, 0.050, -0.0275, 0.0058]];
const thumbPoint = (x: number, d: number, z: number): P3 => [GRIP[0] + x, WRIST[1] - d, z];
const THUMB_ENDS = [thumbPoint(-0.013, 0.008, 0.008), thumbPoint(-0.0085, 0.0545, -0.0266)];
const thumb = (): Station[] => along(THUMB.map(([x, d, z]) => thumbPoint(x, d, z)), THUMB.map((r) => [r[3], r[3]]), [1, 0, 0], 6).map((pts) => ({ pts, v: on(B.handL, 0.1) }));
/**
 * The inside of the curl, filled: a plug along the hollow, dark as the inside of a closed hand is. [x from the hand's
 * middle, radius]: its two ends are flat discs set a little into the fist's two sides (their normals along the hollow:
 * a flat, shaded middle inside the curled fingers' rim); between them its wall stays inside the fingers. A rope through
 * the fist runs through it.
 */
const FILL = [[-0.018, 0.016], [-0.014, 0.0145], [0.014, 0.0145], [0.018, 0.016]];
const fillEnd = (e: number): P3 => [GRIP[0] + e * FILL[3][0], GRIP[1], GRIP[2]];
const fill = (): Station[] => along(FILL.map(([x]): P3 => [GRIP[0] + x, GRIP[1], GRIP[2]]), FILL.map(([, r]) => [r, r]), [0, 1, 0], 8).map((pts, i) => ({
  pts, v: on(B.handL, FIST_FILL_AO), shade: i === 0 || i === FILL.length - 1 ? (): P3 => [Math.sign(FILL[i][0]), 0, 0] : undefined,
}));

/** The ball of the shoulder: the radius of the arm's top about its joint (L: 4 mm more than the rig's upper arm). */
const SHOULDER_R = 0.032;
/**
 * An arm: the ball of the shoulder, the sleeve to its hem above the elbow (a lip: the edge turns under and in to the
 * arm), the elbow, the forearm, the wrist and the hand: on `hi` one solid loose fist (a palm, four fingers as one
 * curled group, a thumb over them, the inside filled) closed round the grip point (see GRIP_AXIS); on `lo` a mitten
 * whose fingers curl toward the palm (which faces the body).
 * Above the hem the colour is the upper arm's, below it the forearm's, below the wrist the hand's.
 * The arm's top is the deltoid: a sphere about the joint, from its top to below its middle, half sunk in the trunk's
 * end. However the arm turns, the trunk meets the same sphere, so the shoulder keeps its shape and nothing comes
 * through anything; below the ball the sleeve tapers to the upper arm. (The shoulder is not blended.)
 */
function arm(hi: boolean, side: number): Piece[] {
  const n = hi ? 10 : 6, T = sided(side), U = B.upperArmL, F = B.foreArmL, Hn = B.handL;
  const [sx, sy] = SHOULDER, ey = ELBOW[1], wy = WRIST[1], up = BAND * (sy - ey), down = BAND * (ey - wy);
  const ring = (y: number, rx: number, zf = rx, zb = rx, e = 2) => section([sx, y, 0], rx, zf, zb, e, n, false);
  /** `lo`: the mitten's fingers curl ~30° toward the palm (−x on the left) below the knuckles. */
  const pivot = wy - 0.045, curl = (p: P3): P3 => {
    if (p[1] >= pivot) return p;
    const dy = p[1] - pivot, x = p[0] - sx, phi = 0.52 * Math.min(1, -dy / 0.055);
    return [sx + x * Math.cos(phi) + dy * Math.sin(phi), pivot - x * Math.sin(phi) + dy * Math.cos(phi), p[2]];
  };
  // The ball of the shoulder: rings of a sphere about the joint, by their angle from its top (°); then the deltoid's taper.
  const st: Station[] = (hi ? [24, 48, 72, 96, 114] : [58, 106]).map((a) => ({ pts: ring(sy + SHOULDER_R * Math.cos((a * Math.PI) / 180), SHOULDER_R * Math.sin((a * Math.PI) / 180)), v: on(U) }));
  if (hi) {
    st.push({ pts: ring(sy - 0.032, 0.029), v: on(U) });
    st.push({ pts: ring(sy - 0.07, 0.0284), v: on(U) });
    st.push({ pts: ring(ey + 0.032, 0.0256), v: on(U, 0.08), split: 'crease', v2: on(U, 0.4) });   // the sleeve's hem
    st.push({ pts: ring(ey + 0.038, 0.0234), v: on(U, 0.4, F) });
  }
  // Elbow: its point stands a little proud behind.
  for (const [u, w] of hinge(hi)) {
    const k = 1 - Math.abs(u), s: Station = { pts: ring(ey - u * (u < 0 ? up : down), 0.0216, 0.0216 - ELBOW_IN * k, 0.0216 + 0.0016 * k), v: mix(U, F, w, F, 0.14 * k) };
    if (!hi && u === -1) { s.split = 'color'; s.v = mix(U, F, 0, U); s.v2 = mix(U, F, 0, F); }
    st.push(s);
  }
  if (hi) for (const [d, r] of [[0.05, 0.0234], [0.095, 0.0212]]) st.push({ pts: ring(ey - d, r), v: on(F) });
  st.push({ pts: ring(wy + down, 0.017), v: mix(F, Hn, 0, F) });
  const start: P3 = [sx, sy + SHOULDER_R, 0];
  if (!hi) {
    // `lo`: a mitten, its palm toward the body. Hand: [below the wrist, half thickness, half width]
    st.push({ pts: ring(wy, 0.0128, 0.0172, 0.0172, 2.4), v: mix(F, Hn, 1, F), split: 'color', v2: on(Hn, 0.15) });
    st.push({ pts: ring(wy - 0.06, 0.011, 0.025, 0.025, 2.6).map(curl), v: on(Hn) });
    return [T(st, { start, end: curl([sx, wy - 0.0985, 0]) })];
  }
  // `hi`: the wrist is flat the way the palm lies, then the palm; the fingers, the thumb and the fist's filling are pieces of their own.
  st.push({ pts: ring(wy, 0.0172, 0.0128, 0.0128, 2.4), v: mix(F, Hn, 1, F), split: 'color', v2: on(Hn, 0.15) });
  for (const [d, back, palm, w] of PALM) {
    const c = (back + palm) / 2, t = (back - palm) / 2;
    st.push({ pts: section([sx, wy - d, c], w, t, t, 2.6, n, false), v: on(Hn), ao: (p) => 0.3 * smooth(c, c - t, p[2]) + 0.15 * smooth(0.03, 0, d) });
  }
  return [
    T(st, { start, end: [sx, wy - PALM_END[0], PALM_END[1]] }), T(fingers(), { start: fingerPoint(FINGER_ROOT, 0, 0), end: fingerPoint(FINGER_END, -0.25, 0) }),
    T(thumb(), { start: THUMB_ENDS[0], end: THUMB_ENDS[1] }), T(fill(), { start: fillEnd(-1), end: fillEnd(1) }),
  ];
}

/** The bare lower leg's ring where a trouser hem closes onto it, inside the cuff; and the ankle's top, where the foot begins. */
const CLOSE_Y = 0.1, CLOSE_R = 0.0222, ANKLE_R = 0.0205;
// Feet from the ankle's blend down, as sections standing on the side profile: [top y, top z, bottom y, bottom z, half
// width, exponent above, below, lo]. The first is the ankle (level), the next turns round the heel, the rest stand across
// the foot to the toe. Sizes follow the old shoe and bare-foot parts (heel 0.042 behind the ankle, toe 0.108 ahead) (L).
const SHOE = [
  [0.046, 0.0235, 0.046, -0.027, 0.0235, 2, 2, 1],
  // `hi`: round the back of the heel and under it, up the instep (the tops climb in a curve to the ankle), over the ball
  // of the foot and round a toe cap that is domed from the side and round from above
  [0.0455, 0.0300, 0.0260, -0.0395, 0.0245, 2, 2.2, 0], [0.0435, 0.0400, 0.0020, -0.0370, 0.0255, 2, 2.6, 0], [0.0405, 0.0520, 0, -0.0100, 0.0272, 2, 3, 0],
  [0.034, 0.076, 0, -0.008, 0.0285, 2, 3, -1],
  [0.0365, 0.0660, 0, 0.0300, 0.0288, 2.1, 3, 0], [0.0325, 0.0800, 0, 0.0620, 0.0295, 2.2, 3, 0], [0.0280, 0.0920, 0.0005, 0.0830, 0.0272, 2.2, 3, 0],
  [0.0215, 0.1010, 0.0020, 0.0960, 0.0208, 2.2, 2.6, 0], [0.0158, 0.1056, 0.0040, 0.1030, 0.0122, 2, 2.2, 0],
];
const BARE = [
  [0.046, 0.021, 0.046, -0.022, 0.021, 2, 2, 1], [0.041, 0.033, 0.003, -0.036, 0.022, 2, 2.8, 0],
  [0.03, 0.062, 0, 0.024, 0.027, 2, 3, 0], [0.027, 0.074, 0, -0.006, 0.0275, 2, 3, -1], [0.021, 0.083, 0, 0.064, 0.0305, 2, 3, 0], [0.014, 0.099, 0.001, 0.093, 0.028, 2, 2.6, 0],
];

/**
 * A leg: a rounded top inside the seat, the thigh, the knee and, below it, a bare lower leg down to the ankle that is
 * always there. Over it, as optional pieces, a trouser leg with a straight or a flared hem (a lip: the edge turns in and
 * closes onto the leg inside the cuff); below it a shoe or a bare foot, blended in at the ankle. The pieces are cut from
 * shared lofts, so the skin is smooth from the knee into a trouser leg and from the ankle into a foot.
 */
function leg(hi: boolean, side: number): Piece[] {
  const n = hi ? 10 : 6, ph = 0.5, T = sided(side), Th = B.thighL, Sh = B.shinL, Ft = B.footL;
  const hx = HIP[0], hy = HIP[1], ky = KNEE[1], ay = ANKLE[1], band = BAND * (hy - ky);
  const ring = (y: number, rx: number, zf = rx, zb = rx) => section([hx, y, 0], rx, zf, zb, 2, n, false, ph);
  const top: Station[] = [];
  if (hi) top.push({ pts: ring(hy + 0.02, 0.028, 0.0266, 0.0266), v: on(Th, 0.2) });
  top.push({ pts: ring(hy + 0.002, 0.0405, 0.0385, 0.0385), v: on(Th, 0.12) });
  if (hi) for (const [d, r] of [[0.04, 0.0448], [0.11, 0.0448], [0.18, 0.039]]) top.push({ pts: ring(hy - d, r, 0.95 * r, 0.95 * r), v: on(Th) });
  // Knee: the kneecap stands a little proud in front.
  for (const [u, w] of hinge(hi)) {
    const r = lerp(0.0345, 0.0305, (u + 1) / 2), k = 1 - Math.abs(u);
    top.push({ pts: ring(ky - u * band, r, r + 0.003 * k, r - KNEE_IN * k), v: mix(Th, Sh, w, u < 0 ? Th : Sh, 0.14 * k) });
  }
  const seam = top.length - 1, shared: Station = { pts: ring(ky - band - 0.02, 0.0303), v: on(Sh) };
  // Trouser legs below the knee: [y, radius, lo], the last row the hem; then its lip, closing onto the bare leg inside.
  const trouser = (table: number[][], lip: [number, number]) => {
    const st = [...top, ...(hi ? [shared] : []), ...rows(table, hi).map(([y, r]): Station => ({ pts: ring(y, r), v: on(Sh, 0.12 * smooth(0.09, 0.03, y)) }))];
    if (hi) {
      st[st.length - 1].split = 'crease'; st[st.length - 1].v2 = on(Sh, 0.45);
      st.push({ pts: ring(lip[0], lip[1]), v: on(Sh, 0.5) }, { pts: ring(CLOSE_Y, CLOSE_R), v: on(Sh, 0.5) });
    }
    return st;
  };
  const straight = trouser([[0.12, 0.0284, 0], [0.052, 0.0272, 1]], [0.061, 0.0246]);
  const flare = trouser([[0.14, 0.0304, 0], [0.075, 0.0342, 0], [0.03, 0.0405, 1]], [0.041, 0.0368]);
  const start: P3 = [hx, hy + 0.032, 0];
  const out = [T(straight, { start, keep: [0, seam] }), T(straight, { start, keep: [seam, straight.length - 1], opt: OPT.straight }), T(flare, { start, keep: [seam, flare.length - 1], opt: OPT.flare })];
  // The bare lower leg, then a foot. The ankle blends over the last of the shin; the foot itself is rigid.
  const core: Station[] = [{ pts: top[seam].pts, v: on(Sh, 0.3) }];
  if (hi) core.push({ pts: ring(ky - band - 0.02, 0.0268), v: on(Sh, 0.3) }, { pts: ring(CLOSE_Y, CLOSE_R), v: on(Sh, 0.1) });
  core.push({ pts: ring(ay + 0.035, ANKLE_R), v: mix(Sh, Ft, 0, Sh) });
  const sole = (p: P3) => 0.35 * smooth(0.012, 0, p[1]);
  const foot = (table: number[][], toe: P3, crease: boolean) => {
    const st = [...core];
    if (hi) st.push({ pts: ring(ay + 0.02, ANKLE_R, ANKLE_R + 0.0003, ANKLE_R + 0.0007), v: mix(Sh, Ft, ramp(0.5), Sh) });
    rows(table, hi).forEach(([ty, tz, by, bz, wx, eT, eB], i) => {
      const s: Station = { pts: span(hx, [ty, tz], [by, bz], wx, eT, eB, n, ph), v: on(Ft), ao: sole };
      if (i === 0) { s.v = mix(Sh, Ft, 1, Sh); s.split = crease && hi ? 'crease' : 'color'; s.v2 = on(Ft, crease ? 0.1 : 0); }
      st.push(s);
    });
    return { st, toe };
  };
  const shoe = foot(SHOE, [hx, hi ? 0.0095 : 0.008, 0.108], true), bare = foot(BARE, [hx, 0.006, 0.107], false), k = core.length - 1;
  out.push(T(shoe.st, { end: shoe.toe, keep: [0, k] }), T(shoe.st, { end: shoe.toe, keep: [k, shoe.st.length - 1], opt: OPT.shoe }), T(bare.st, { end: bare.toe, keep: [k, bare.st.length - 1], opt: OPT.bare }));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------

/**
 * The whole figure as one skinned, indexed mesh (see `skinGeometry` for its attributes; it also carries `occlusion`).
 * Bones: the 17 parts, rest pose `restFigure`. Colour slots: COLOR_SLOTS. Optional pieces: OPT.
 */
export function buildBody(detail: Detail): THREE.BufferGeometry {
  const hi = detail === 'hi';
  const pieces = [trunk(hi), tail(hi), skirt(hi), head(hi), ...arm(hi, 1), ...arm(hi, -1), ...leg(hi, 1), ...leg(hi, -1), ...hats(hi), ...hair(hi)];
  // Morph offsets: only the face has any; where one piece carries them, the others carry zeros (one merged attribute).
  if (pieces.some((p) => p.g.getAttribute('morphA'))) for (const { g } of pieces) for (const name of ['morphA', 'morphB']) {
    if (!g.getAttribute(name)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
  }
  const merged = mergeGeometries(pieces.map((p) => p.g), false)!;
  // skinGeometry visits the vertices once each, in order: hand each its own record.
  const verts = pieces.flatMap((p) => p.verts.map((v) => ({ v, opt: p.opt })));
  let k = 0;
  const out = skinGeometry(merged, REST, (_p, _n, sv) => {
    const { v, opt } = verts[k++];
    sv.a = v.a; sv.b = v.b; sv.wB = v.w; sv.color = v.color; sv.opt = opt;
  });
  if (k !== verts.length) throw new Error(`buildBody: skinGeometry visited ${k} vertices, the pieces have ${verts.length}`);
  merged.dispose();
  for (const p of pieces) p.g.dispose();
  return out;
}
