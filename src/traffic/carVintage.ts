import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bevelBox } from '../shape/bevelBox';
import { loft, type Cap, type Ring } from '../shape/loft';
import { place, roundRect, type P3 } from '../shape/rings';
import { tint } from './carBody';
import { colored, interior, SILHOUETTES, type CarPart, type Detail } from './carKit';
import { DIMS, rearOverhang } from './models';
import { lathe, type Band } from './wheels';

/**
 * The vintage cars (Look §8): a Ford Model T (1925 era) and a Model A (1935 era), built from lofts like the modern cars
 * but to their own recipe. One loft runs from the rounded tail over the upright body and the curved cowl into a hood that
 * tapers to the radiator; the crescent fenders are lofted along a path round each wheel with a crowned, lipped section
 * and come down onto the running boards; the radiator shell has a dark core; drum headlamps stand on stems (T) or a tie
 * bar (A). Above the belt the near tier keeps the hollow cabin of before (posts, panes, a small rear window, seats and
 * wheel; spec 4c §5) under a crowned roof; the far tier is one solid cabin. Model frame: x forward, y up, z across, the
 * driver on −z. Every size here that is not a Silhouette or MoverDims field is inferred from period photos (L).
 */
type Vintage = 'modelT' | 'modelA';
interface Recipe {
  hood: [number, number];       // hood half-width at the cowl and at the radiator (the taper)
  hoodBot: number;              // the hood's lower edge
  hoodR: number; crown: number; // hood shoulder radius; crown of the cowl, hood, deck and roof
  cowl: number;                 // length over which the body narrows into the hood
  tail: [number, number];       // the tail's plan radius and the radius of its top edge
  rad: { half: number; y0: number; y1: number; back: number; depth: number; r: number; chrome: boolean };   // back: front face this far behind the nose
  // fender: clearance over the tyre, width, thickness, crown, outer lip; the front fender's back end and the rear one's span (deg
  // round the wheel, 0 = forward); how far the boards start from the arcs; tipAngle: the front end's angle (deg) when the arc is
  // stretched forward to meet the nose (A), else the arc ends at the nose (T).
  fender: { gap: number; w: number; t: number; crown: number; lip: number; frontEnd: number; rear: [number, number]; sweep: number; tipAngle?: number };
  board: number;                // running board top
  lamp: { r: number; y: number; z: number; bar: boolean };   // bar: on a tie bar in front of the radiator (A); else on stems to the fenders (T)
  louvers: number; visor: number; split: boolean;           // hood louvers per side; roof visor over the windshield; two-pane windshield (T)
}
const RECIPE: Record<Vintage, Recipe> = {
  // 1925 Model T Tudor (L): narrow tall hood level with the belt, a tall flat-topped radiator, thin crescent fenders.
  modelT: {
    hood: [0.29, 0.25], hoodBot: 0.72, hoodR: 0.05, crown: 0.025, cowl: 0.22, tail: [0.2, 0.14],
    rad: { half: 0.27, y0: 0.64, y1: 1.25, back: 0.12, depth: 0.09, r: 0.05, chrome: false },
    fender: { gap: 0.1, w: 0.24, t: 0.02, crown: 0.03, lip: 0.045, frontEnd: 150, rear: [40, 160], sweep: 0.08 },
    board: 0.47, lamp: { r: 0.1, y: 0.98, z: 0.42, bar: false }, louvers: 12, visor: 0.1, split: true,
  },
  // 1928–31 Model A Tudor (L): lower and longer, a wider hood, a chrome radiator with round shoulders, deep round fenders
  // that sweep a long way down into the boards, bowl lamps on a tie bar.
  modelA: {
    hood: [0.32, 0.27], hoodBot: 0.66, hoodR: 0.07, crown: 0.03, cowl: 0.28, tail: [0.28, 0.2],
    rad: { half: 0.285, y0: 0.58, y1: 1.17, back: 0.16, depth: 0.08, r: 0.08, chrome: true },
    fender: { gap: 0.09, w: 0.28, t: 0.02, crown: 0.04, lip: 0.05, frontEnd: 140, rear: [45, 195], sweep: 0.22, tipAngle: 10 },
    board: 0.43, lamp: { r: 0.11, y: 0.98, z: 0.43, bar: true }, louvers: 16, visor: 0.05, split: false,
  },
};
const COL = { chrome: 0xd8d8d4, black: 0x1c1c1c, core: 0x1e1e1c, lamp: 0xf2efe6, tail: 0x8a1a14, seam: 0x161616, board: 0x1c1c1c, under: 0x151515, glass: 0x101214 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const dome = (t: number) => { const u = 1 - t * t; return u > 0 ? u ** 1.5 : 0; };
type P2 = [number, number];

// ---- sections and lofts ------------------------------------------------------------------------------------------

/** A body section: half-width W, bottom yb, top edge yt (the centre rises `crown` above it), bottom and top corner radii. */
interface Sect { W: number; yb: number; yt: number; rb: number; rt: number; crown: number }
/**
 * The section as (z, y) points, the ring order of carBody: bottom centre, −z side up, top centre, +z side down (a loft
 * from tail to nose then faces out). hi: 22 points (two corners of 3 and 4 points, mid points on the flats); lo: 8.
 */
function outline(q: Sect, hi: boolean): P2[] {
  const H = q.yt - q.yb, rb = Math.min(q.rb, 0.45 * H, 0.9 * q.W), rt = Math.min(q.rt, 0.45 * H, 0.9 * q.W), half: P2[] = [];
  const arc = (cz: number, cy: number, r: number, a0: number, a1: number, k: number) => {
    for (let i = 0; i < k; i++) { const a = k === 1 ? (a0 + a1) / 2 : a0 + ((a1 - a0) * i) / (k - 1); half.push([cz + r * Math.cos(a), cy + r * Math.sin(a)]); }
  };
  if (hi) half.push([(q.W - rb) / 2, q.yb]);
  arc(q.W - rb, q.yb + rb, rb, -Math.PI / 2, 0, hi ? 3 : 1);
  if (hi) half.push([q.W, (q.yb + rb + q.yt - rt) / 2]);
  arc(q.W - rt, q.yt - rt, rt, 0, Math.PI / 2, hi ? 4 : 2);
  if (hi) half.push([(q.W - rt) / 2, q.yt + q.crown * dome(0.5)]);
  return [[0, q.yb], ...half.map(([z, y]): P2 => [-z, y]), [0, q.yt + q.crown], ...[...half].reverse()];
}
const ringAt = (x: number, q: Sect, hi: boolean): P3[] => outline(q, hi).map(([z, y]): P3 => [x, y, z]);
/** Round off an end: `e` m from the tip of an end of plan radius r and edge radii ryT (top), ryB (bottom). */
function rounded(q: Sect, e: number, r: number, ryT: number, ryB: number): Sect {
  if (e >= r) return q;
  const c = 1 - Math.sqrt(Math.max(0, 1 - (1 - e / r) ** 2));
  return { ...q, W: q.W - r * c, yt: q.yt - ryT * c, yb: q.yb + ryB * c, rt: Math.max(0.012, q.rt - ryT * c), crown: q.crown * (1 - c) };
}
/** Sorted stations through every break, no gap wider than `gap`. */
function stations(breaks: number[], lo: number, hi: number, gap: number): number[] {
  const kept = [lo, ...breaks.filter((x) => x > lo + 0.004 && x < hi - 0.004).sort((a, b) => a - b), hi].filter((x, i, a) => i === 0 || x - a[i - 1] > 0.004), out: number[] = [];
  for (let i = 0; i < kept.length - 1; i++) { const n = Math.max(1, Math.ceil((kept[i + 1] - kept[i]) / gap - 1e-6)); for (let j = 0; j < n; j++) out.push(kept[i] + ((kept[i + 1] - kept[i]) * j) / n); }
  out.push(hi);
  return out;
}
/** End-rounding stations from a tip inward (e = r … ≈ 0). */
const tipSteps = (tip: number, dir: number, r: number, n: number) => Array.from({ length: n }, (_, i) => tip + dir * r * (1 - Math.sin(((i / n) * Math.PI) / 2)));
/** A loft along x through `xs` of the sections `at(x)`; closed with smooth point caps. */
/**
 * A loft along x through `xs` of the sections `at(x)`, closed with smooth point caps. `faces`: the first and/or last section
 * also gets two smaller copies in its own plane, so that end is a flat face with a rounded rim (a bare cap fan shades as an X).
 */
function sweepX(xs: number[], at: (x: number) => Sect, hi: boolean, faces: { start?: boolean; end?: boolean } = {}): THREE.BufferGeometry {
  const face = (x: number, k: number): Ring => { const q = at(x), ym = (q.yb + q.yt) / 2; return { pts: ringAt(x, q, hi).map(([px, y, z]): P3 => [px, ym + (y - ym) * k, z * k]) }; };
  const rings: Ring[] = xs.map((x) => ({ pts: ringAt(x, at(x), hi) })), x0 = xs[0], x1 = xs[xs.length - 1];
  if (faces.start) rings.unshift(face(x0, 0.35), face(x0, 0.7));
  if (faces.end) rings.push(face(x1, 0.7), face(x1, 0.35));
  return loft(rings, { capStart: 'point', capEnd: 'point' });
}
/** A rounded bar from a to b: a w × h rounded rectangle (h toward `up`), n points round; smooth point caps unless asked. */
function rod(a: P3, b: P3, w: number, h: number, r: number, up: P3, n: number, cap: Cap = 'point'): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), t = new THREE.Vector3(...b).sub(A).normalize(), v = new THREE.Vector3(...up).projectOnPlane(t).normalize(), u = new THREE.Vector3().crossVectors(v, t);
  const sect = roundRect(w, h, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3), n), U = u.toArray() as P3, V = v.toArray() as P3;
  return loft([{ pts: place(sect, a, U, V) }, { pts: place(sect, b, U, V) }], { capStart: cap, capEnd: cap });
}
/** Non-indexed copies of indexed or plain pieces, keeping their normals and colours, merged (trim, dark, glass). */
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose();
    for (const a of ['uv', 'tintable']) if (n.getAttribute(a)) n.deleteAttribute(a);
    return n;
  });
  const m = mergeGeometries(flat, false)!; flat.forEach((g) => g.dispose());
  return m;
}
/** A one-sided quad a→b→c→d, wound to face `nrm`, one colour (louvers, door seams). */
function quad(p: [P3, P3, P3, P3], nrm: P3, hex: number): THREE.BufferGeometry {
  const v = p.map((q) => new THREE.Vector3(...q)), f = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
  const order = f.dot(new THREE.Vector3(...nrm)) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2], pos: number[] = [], nor: number[] = [];
  for (const i of order) { pos.push(...p[i]); nor.push(...nrm); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return colored(g, hex);
}
const boxAt = (sx: number, sy: number, sz: number, x: number, y: number, z: number, hex: number) => colored(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), hex);

// ---- the car's frame -------------------------------------------------------------------------------------------------

function frameOf(model: Vintage, detail: Detail) {
  const d = DIMS[model], s = SILHOUETTES[model], k = RECIPE[model], wb2 = d.wheelbase / 2, hi = detail === 'hi';
  const xn = wb2 + d.front, xt = -(wb2 + rearOverhang(d)), cw = d.width * s.cabinW, bw = cw / 2;
  const radF = xn - k.rad.back, radB = radF - k.rad.depth, hood0 = s.c1 + k.cowl;
  return { d, s, k, wb2, hi, xn, xt, cw, bw, radF, radB, hood0, xEnd: radB + 0.03 };
}
type Frame = ReturnType<typeof frameOf>;

/** The body's section at x: the rounded tail, the deck, the upright body (flat at the belt under the cabin floor), the cowl, the hood. */
function bodyAt(f: Frame, x: number): Sect {
  const { s, k, bw } = f;
  let q: Sect;
  if (x < s.c0) {                                                       // the deck behind the cabin, down to the tail
    const u = smooth((x - (s.c0 - 0.15)) / 0.15), top = mix(mix(s.tailY, s.deckY, smooth((x - f.xt) / 0.3)), s.belt, u);
    q = { W: bw, yb: s.sill, yt: top - k.crown * (1 - u), rb: 0.03, rt: mix(0.08, 0.03, u), crown: k.crown * (1 - u) };
  } else if (x <= s.c1) q = { W: bw, yb: s.sill, yt: s.belt, rb: 0.03, rt: 0.03, crown: 0 };
  else {                                                                // the cowl curves in to the hood, which tapers to the radiator
    const u = smooth((x - s.c1) / k.cowl), h = clamp((x - f.hood0) / (f.radB - f.hood0), 0, 1), bump = Math.sin(Math.PI * clamp((x - s.c1) / k.cowl, 0, 1));
    const W = mix(bw, mix(k.hood[0], k.hood[1], h), u), crown = mix(0, k.crown, u) + 0.02 * bump;
    q = { W, yb: mix(s.sill, k.hoodBot, u), yt: mix(s.belt, s.hoodY, u) - crown, rb: 0.03, rt: mix(0.03, k.hoodR, u) + 0.05 * bump, crown };
  }
  return rounded(q, x - f.xt, k.tail[0], k.tail[1], 0.04);
}
function buildBody(f: Frame): THREE.BufferGeometry {
  const { s, k, hi } = f;
  const br = [...tipSteps(f.xt, 1, k.tail[0], hi ? 4 : 1), s.c0 - 0.15, s.c0, s.c1, s.c1 + k.cowl / 2, f.hood0, f.radB];
  return sweepX(stations(br, f.xt, f.xEnd, hi ? 0.12 : 0.5), (x) => bodyAt(f, x), hi, { start: true });
}

// ---- fenders ---------------------------------------------------------------------------------------------------------

interface PathPt { x: number; y: number; nx: number; ny: number; lip: number }
/** Path of a fender in side view, front to back (x falling over the wheel), with its outward normal and lip weight. */
function fenderPath(f: Frame, front: boolean): PathPt[] {
  const { d, k, wb2, hi } = f, F = k.fender, R = d.wheelR, cx = front ? wb2 : -wb2, Rf = R + F.gap + F.t / 2, step = hi ? 0.06 : 0.28;
  const yF = k.board + F.t / 2 + 0.003, reach = Rf + F.t / 2 + F.crown, xBoard = front ? cx - Rf - F.sweep : cx + Rf + F.sweep;
  const deg = Math.PI / 180, at = (a: number): P2 => [cx + Rf * Math.cos(a), R + Rf * Math.sin(a)], dir = (a: number): P2 => [-Math.sin(a), Math.cos(a)];
  const pts: P2[] = [];
  const add = (seg: (t: number) => P2, len: number, min: number) => { const n = Math.max(min, Math.ceil(len / step)); for (let i = pts.length ? 1 : 0; i <= n; i++) pts.push(seg(i / n)); };
  const line = (a: P2, b: P2) => add((t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)], Math.hypot(b[0] - a[0], b[1] - a[1]), 1);
  const arc = (a0: number, a1: number) => add((t) => at(mix(a0, a1, t)), Rf * Math.abs(a1 - a0), hi ? 6 : 3);
  const bez = (p0: P2, d0: P2, p3: P2, d3: P2) => {
    const L = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) / 3, p1: P2 = [p0[0] + d0[0] * L, p0[1] + d0[1] * L], p2: P2 = [p3[0] - d3[0] * L, p3[1] - d3[1] * L];
    add((t) => { const u = 1 - t; return [u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0], u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1]]; }, 3 * L, hi ? 4 : 2);
  };
  if (front) {
    // The front end: where the arc meets the nose (T), or the arc stretched forward under the lamps to the nose (A).
    const a1 = F.frontEnd * deg;
    if (F.tipAngle !== undefined) {
      const a0 = F.tipAngle * deg, w = (a: number) => (a < Math.PI / 2 ? (1 - a / (Math.PI / 2)) ** 2 : 0), ext = ((f.xn - 0.008 - cx) / Math.cos(a0) - reach) / w(a0);
      add((t) => { const a = mix(a0, a1, t), r = Rf + ext * w(a); return [cx + r * Math.cos(a), R + Rf * Math.sin(a)]; }, (Rf + ext / 2) * (a1 - a0), hi ? 8 : 4);
    } else arc(Math.acos(clamp((f.xn - 0.008 - cx) / reach, -1, 1)), a1);
    bez(at(a1), dir(a1), [xBoard, yF], [-1, 0]);
    line([xBoard, yF], [xBoard - 0.15, yF]);
  } else {
    // The rear end stops short of the tail (the T's short overhang ends it high).
    const a0 = F.rear[0] * deg, a1 = Math.min(F.rear[1] * deg, Math.acos(clamp((f.xt + 0.006 - cx) / reach, -1, 1)));
    line([xBoard + 0.15, yF], [xBoard, yF]);
    bez([xBoard, yF], [-1, 0], at(a0), dir(a0));
    arc(a0, a1);
  }
  // Lip weight: none at the ends (the lip rolls out over 0.12 m), so they sit on the boards and clear the tyre.
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = s[s.length - 1];
  return pts.map(([x, y], i) => {
    const lip = smooth(Math.min(s[i], L - s[i]) / 0.12), rMin = R + 0.03 + F.t / 2 + F.lip * lip + 0.006, dx = x - cx, dy = y - R, r = Math.hypot(dx, dy);
    if (r < rMin) { x = cx + (dx / r) * rMin; y = R + (dy / r) * rMin; }   // never closer to the wheel than the clearance
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return { x, y, nx: (q[1] - p[1]) / tl, ny: -(q[0] - p[0]) / tl, lip };
  });
}
/**
 * The four fenders (front right, front left, rear right, rear left; position + normal, closed): a crowned plate `t`
 * thick and `w` wide whose outer edge turns down in a lip, lofted along fenderPath, outer edge flush with the car's width.
 */
export function vintageFenders(model: Vintage, detail: Detail): THREE.BufferGeometry[] {
  const f = frameOf(model, detail), F = f.k.fender, zc = f.d.width / 2 - F.w / 2, as = f.hi ? [-1, -0.6, -0.15, 0.3, 0.65, 0.88, 1] : [-1, 0.1, 0.75, 1];
  const top = (a: number, lip: number) => F.t / 2 + F.crown * (1 - a * a) - F.lip * lip * Math.max(0, (a - 0.55) / 0.45) ** 2;
  const out: THREE.BufferGeometry[] = [];
  for (const front of [true, false]) {
    const path = fenderPath(f, front);
    for (const side of [1, -1]) {
      // Across (a) runs along +z·side, the normal (b) out of the wheel; the ring turns so the loft faces out on either side.
      const rings: Ring[] = path.map((p) => {
        const sect: P2[] = [...as.map((a): P2 => [a, top(a, p.lip)]), ...[...as].reverse().map((a): P2 => [a, top(a, p.lip) - F.t])];
        const pts = sect.map(([a, b]): P3 => [p.x + p.nx * b, p.y + p.ny * b, side * (zc + (a * F.w) / 2)]);
        return { pts: side > 0 ? pts.reverse() : pts };
      });
      out.push(loft(rings, { capStart: 'point', capEnd: 'point' }));
    }
  }
  return out;
}

// ---- the cabin -------------------------------------------------------------------------------------------------------

const POST = 0.07;   // the hollow cabin's posts (as before)
/** Paint above the belt. hi: the crowned roof (a visor over the windshield), six posts, the back wall round its window, the T's windshield bar. lo: one solid cabin. */
function cabinPaint(f: Frame): THREE.BufferGeometry[] {
  const { s, k, cw, bw, hi } = f, cx = (s.c0 + s.c1) / 2;
  if (!hi) {
    const x0 = s.c0, x1 = s.c1, at = (x: number) => rounded(rounded({ W: bw, yb: s.belt - 0.05, yt: s.roof - k.crown, rb: 0.02, rt: 0.06, crown: k.crown }, x - x0, 0.05, 0.04, 0), x1 - x, 0.04, 0.03, 0);
    return [sweepX([x0, x0 + 0.05, (x0 + x1) / 2, x1 - 0.04, x1], at, false, { start: true, end: true })];
  }
  const cy1 = s.roof - 0.03, x0 = s.c0 - 0.03, x1 = s.c1 + k.visor, th = 0.09;
  const roofAt = (x: number) => {
    const v = clamp((x - s.c1) / Math.max(1e-6, k.visor), 0, 1), q: Sect = { W: bw + 0.025, yb: s.roof - mix(th, 0.045, v), yt: s.roof - k.crown, rb: 0.012, rt: 0.035, crown: k.crown };
    return rounded(rounded(q, x - x0, 0.06, 0.03, 0.01), x1 - x, 0.04, 0.012, 0.01);
  };
  const roof = sweepX(stations([...tipSteps(x0, 1, 0.06, 3), ...tipSteps(x1, -1, 0.04, 3), s.c1], x0, x1, 0.15), roofAt, true);
  const out = [roof], up: P3 = [1, 0, 0];
  for (const side of [-1, 1]) for (const x of [s.c0 + POST / 2, cx, s.c1 - POST / 2]) {
    const z = side * (bw - POST / 2);
    out.push(rod([x, s.belt - 0.02, z], [x, s.roof - 0.05, z], POST, POST, 0.025, up, 8));
  }
  // The back wall (as before): solid below, above and beside a small rear window.
  const RW = { w: 0.5, h: 0.24, top: cy1 - 0.12 }, bwx = s.c0 + 0.025, yLo = RW.top - RW.h, sideW = bw - RW.w / 2, zUp: P3 = [0, 0, 1];
  out.push(rod([bwx, s.belt - 0.02, 0], [bwx, yLo, 0], 0.05, cw, 0.012, zUp, 8));
  out.push(rod([bwx, RW.top, 0], [bwx, s.roof - 0.04, 0], 0.05, cw, 0.012, zUp, 8));
  for (const side of [-1, 1]) out.push(rod([bwx, yLo - 0.01, side * (RW.w / 2 + sideW / 2)], [bwx, RW.top + 0.01, side * (RW.w / 2 + sideW / 2)], 0.05, sideW, 0.012, zUp, 8));
  if (k.split) {   // the T's windshield: an upper and a lower pane
    const y = mix(s.belt, cy1, 0.55), x = s.c1 - POST / 2;
    out.push(rod([x, y, -bw + POST], [x, y, bw - POST], 0.03, 0.035, 0.01, [0, 1, 0], 8));
  }
  return out;
}
function glass(f: Frame): THREE.BufferGeometry {
  const { s, cw, bw, hi } = f, cx = (s.c0 + s.c1) / 2, cy1 = s.roof - 0.03, P = POST, box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  if (hi) {
    const RW = { w: 0.5, h: 0.24, top: cy1 - 0.12 };
    return colored(merge([
      box(0.012, cy1 - s.belt, cw - 2 * P, s.c1 - P / 2, (cy1 + s.belt) / 2, 0),                                      // upright windshield between the posts
      box(0.012, RW.h, RW.w, s.c0 + 0.025, RW.top - RW.h / 2, 0),                                                      // rear window
      ...[-1, 1].map((side) => box(s.c1 - s.c0 - 2 * P, cy1 - s.belt, 0.012, cx, (cy1 + s.belt) / 2, side * (bw - P / 2))),   // side panes
    ]), COL.glass);
  }
  const IN = 0.05, gTop = s.roof - 0.03 - IN, gBot = s.belt + IN, gH = gTop - gBot, gY = (gTop + gBot) / 2;
  return colored(merge([box(0.03, gH, cw - 2 * IN, s.c1 + 0.01, gY, 0), box(s.c1 - s.c0 - 2 * IN, gH, cw + 0.012, cx, gY, 0)]), COL.glass);
}

// ---- trim and dark ---------------------------------------------------------------------------------------------------

/** The radiator shell (a rounded front edge round a recessed core) and its dark core. */
function radiator(f: Frame): { shell: THREE.BufferGeometry; core: THREE.BufferGeometry } {
  const { k, hi } = f, R = k.rad, frame = 0.035, edge = 0.008;
  const o = (inset: number): Sect => ({ W: R.half - inset, yb: R.y0 + inset, yt: R.y1 - 0.015 - inset, rb: 0.015, rt: Math.max(0.015, R.r - inset), crown: 0.015 });
  const rings: Ring[] = [
    { pts: ringAt(f.radB, o(0), hi) }, { pts: ringAt(f.radF - edge, o(0), hi) }, { pts: ringAt(f.radF, o(edge), hi) },
    { pts: ringAt(f.radF, o(frame), hi), crease: true }, { pts: ringAt(f.radF - 0.02, o(frame), hi) },
  ];
  const shell = colored(loft(rings, { capStart: 'flat', capEnd: 'flat' }), R.chrome ? COL.chrome : COL.black);
  const rim = outline(o(frame + 0.002), hi), x = f.radF - 0.018, pos: number[] = [];
  for (let i = 0; i < rim.length; i++) { const a = rim[i], b = rim[(i + 1) % rim.length]; pos.push(x, (R.y0 + R.y1) / 2, 0, x, b[1], b[0], x, a[1], a[0]); }
  const core = new THREE.BufferGeometry();
  core.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); core.computeVertexNormals();
  if (core.getAttribute('normal').getX(0) < 0) { for (let i = 0; i < pos.length; i += 9) for (let c = 0; c < 3; c++) { const t = pos[i + 3 + c]; pos[i + 3 + c] = pos[i + 6 + c]; pos[i + 6 + c] = t; } core.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); core.computeVertexNormals(); }
  return { shell, core: colored(core, COL.core) };
}
/** A drum headlamp facing +x (lens front at x = xf): its body and rim (trim) and its domed lens (dark). */
function headlamp(f: Frame, z: number): { body: THREE.BufferGeometry; lens: THREE.BufferGeometry } {
  const { k, hi } = f, r = k.lamp.r, n = hi ? 12 : 6, rim = COL.chrome, shell = k.rad.chrome ? COL.chrome : COL.black, xo = f.xn - 0.012 - 0.03;
  const back: [number, number][] = k.rad.chrome ? [[r, -0.02], [0.9 * r, -0.1], [0.55 * r, -0.16], [0, -0.18]] : [[r, -0.02], [r, -0.1], [0.7 * r, -0.155], [0, -0.17]];
  const bands: Band[] = [{ pts: [[0.85 * r, 0.008], [1.03 * r, 0], [r, -0.02]], color: rim }, { pts: back, color: shell, sharp: true }];
  const at = (g: THREE.BufferGeometry) => g.rotateY(Math.PI / 2).translate(xo, k.lamp.y, z);
  return { body: at(lathe(bands, n)), lens: at(lathe([{ pts: [[0, 0.03], [0.6 * r, 0.022], [0.85 * r, 0.008]], color: COL.lamp }], n)) };
}
/** Fender top (y) over x, where the fender's middle runs (for the T's lamp stems). */
function fenderTopAt(f: Frame, x: number): number {
  const path = fenderPath(f, true);
  let best = path[0];
  for (const p of path) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
  return best.y + f.k.fender.t / 2;
}

function trimAndDark(f: Frame): { trim: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } {
  const { d, s, k, hi, wb2, bw } = f, F = k.fender, zIn = d.width / 2 - F.w, trim: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const shellC = k.rad.chrome ? COL.chrome : COL.black, n = hi ? 8 : 4;
  const rad = radiator(f);
  trim.push(rad.shell); dark.push(rad.core);
  // Headlamps: on a tie bar in front of the radiator (A) or on stems down to the fenders (T).
  for (const side of [-1, 1]) {
    const z = side * k.lamp.z, L = headlamp(f, z), lx = f.xn - 0.042 - 0.08;
    trim.push(L.body); dark.push(L.lens);
    if (!k.lamp.bar) trim.push(colored(rod([lx, k.lamp.y - 0.8 * k.lamp.r, z], [lx - 0.04, fenderTopAt(f, lx - 0.04) - 0.01, side * (zIn + 0.03)], 0.025, 0.025, 0.008, [1, 0, 0], n), shellC));
    else trim.push(colored(rod([lx, k.lamp.y - 0.8 * k.lamp.r, z], [lx, k.lamp.y - k.lamp.r - 0.06, z], 0.025, 0.025, 0.008, [1, 0, 0], n), COL.chrome));
  }
  if (k.lamp.bar) { const y = k.lamp.y - k.lamp.r - 0.06, x = f.xn - 0.042 - 0.08; trim.push(colored(rod([x, y, -(zIn + 0.03)], [x, y, zIn + 0.03], 0.028, 0.028, 0.01, [0, 1, 0], n, 'flat'), COL.chrome)); }
  // Running boards, the chassis, the engine under the hood, the axles; the tail lamp.
  const xBf = wb2 - (d.wheelR + F.gap + F.t) - F.sweep, zb = (bw - 0.01 + d.width / 2 - 0.015) / 2, wb = d.width / 2 - 0.015 - (bw - 0.01);
  for (const side of [-1, 1]) dark.push(colored(hi ? bevelBox([2 * xBf, 0.035, wb], 0.008).translate(0, k.board - 0.0175, side * zb) : new THREE.BoxGeometry(2 * xBf, 0.035, wb).translate(0, k.board - 0.0175, side * zb), COL.board));
  dark.push(boxAt(2 * wb2 - 0.2, 0.12, 0.7, -0.1, s.sill - 0.08, 0, COL.under));                              // under the body
  for (const side of [-1, 1]) dark.push(boxAt(f.radB - wb2 + 0.3, 0.1, 0.06, (f.radB + wb2 - 0.3) / 2, s.sill - 0.07, side * 0.3, COL.under));   // frame rails to the radiator
  dark.push(boxAt(f.radB - f.hood0 + 0.04, k.hoodBot + 0.04 - (s.sill - 0.1), 2 * (k.hood[1] - 0.03), (f.radB + f.hood0) / 2, (k.hoodBot + 0.04 + s.sill - 0.1) / 2, 0, COL.under));
  for (const x of [-wb2, wb2]) dark.push(colored(rod([x, d.wheelR, -(d.track - 0.07)], [x, d.wheelR, d.track - 0.07], 0.045, 0.045, 0.015, [0, 1, 0], n, 'flat'), COL.under));
  if (!hi) {
    dark.push(boxAt(0.03, 0.08, 0.1, f.xt + 0.02, s.sill - 0.04, -0.45, COL.tail));
    return { trim, dark };
  }
  const tl = lathe([{ pts: [[0, 0.02], [0.035, 0.012], [0.04, 0]], color: COL.tail }, { pts: [[0.04, 0], [0.04, -0.05], [0, -0.06]], color: COL.black, sharp: true }], 8);
  dark.push(tl.rotateY(-Math.PI / 2).translate(f.xt + 0.025, s.sill - 0.05, -0.45));
  // Splash aprons between the hood and the front fenders.
  for (const side of [-1, 1]) dark.push(boxAt(f.radB - f.hood0, 0.02, zIn + 0.03 - (k.hood[1] - 0.05), (f.radB + f.hood0) / 2, k.hoodBot - 0.03, side * ((zIn + 0.03 + k.hood[1] - 0.05) / 2), COL.under));
  // The filler cap on the radiator and a hinge down the middle of the hood.
  const cap = lathe([{ pts: [[0, 0.075], [0.03, 0.07], [0.038, 0.05], [0.026, 0.04], [0.026, 0]], color: COL.chrome }], 10);
  trim.push(cap.rotateX(-Math.PI / 2).translate(f.radB + k.rad.depth / 2, k.rad.y1 - 0.01, 0));
  trim.push(colored(rod([f.hood0 - 0.05, s.hoodY + 0.003, 0], [f.radB, s.hoodY + 0.003, 0], 0.014, 0.012, 0.005, [0, 1, 0], 6, 'flat'), shellC));
  // Hood louvers: short dark strips on each side of the hood's rear half.
  for (let i = 0; i < k.louvers; i++) {
    const x = mix(f.hood0 + 0.08, (f.hood0 + f.radB) / 2 + 0.1, i / Math.max(1, k.louvers - 1)), q = bodyAt(f, x), y0 = k.hoodBot + 0.09, y1 = s.hoodY - k.crown - k.hoodR - 0.05;
    for (const side of [-1, 1]) { const z = side * (q.W + 0.002); dark.push(quad([[x - 0.007, y0, z], [x + 0.007, y0, z], [x + 0.007, y1, z], [x - 0.007, y1, z]], [0, 0, side], COL.seam)); }
  }
  // Door seams (a door each side, from the windshield back to the middle post) and the handles.
  const doorF = s.c1 - 0.05, doorB = (s.c0 + s.c1) / 2 + POST / 2 + 0.01;
  for (const side of [-1, 1]) {
    const z = side * (bw + 0.0015);
    for (const x of [doorF, doorB]) dark.push(quad([[x - 0.005, s.sill + 0.04, z], [x + 0.005, s.sill + 0.04, z], [x + 0.005, s.belt - 0.03, z], [x - 0.005, s.belt - 0.03, z]], [0, 0, side], COL.seam));
    trim.push(colored(rod([doorB + 0.04, s.belt - 0.1, side * (bw + 0.012)], [doorB + 0.14, s.belt - 0.1, side * (bw + 0.012)], 0.018, 0.016, 0.006, [0, 1, 0], 6), COL.chrome));
  }
  return { trim, dark };
}

/** The four meshes of a Model T or Model A (Look §8). The paint is indexed with smooth normals and carries the road dust in its `color`. */
export function buildVintage(model: 'modelT' | 'modelA', detail: Detail): Record<CarPart, THREE.BufferGeometry> {
  const f = frameOf(model, detail), { s, hi } = f;
  const pieces = [buildBody(f), ...cabinPaint(f), ...vintageFenders(model, detail)].map((g) => tint(g, s.sill));
  const paint = mergeGeometries(pieces, false)!; pieces.forEach((g) => g.dispose());
  const { trim, dark } = trimAndDark(f);
  if (hi) dark.push(...interior(model, s.c0 + 0.05, s.c1 - POST, f.cw, s.belt, s.roof - 0.03, true));
  return { paint, glass: glass(f), trim: merge(trim), dark: merge(dark) };
}
