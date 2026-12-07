import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarModel } from '../data/eras';
import type { P3 } from '../shape/rings';
import type { Detail } from './carKit';

/**
 * Car wheels (Look §8): a lathe tyre with a rounded shoulder, a dished rim and a domed hubcap (`disc`, 1950s–2020s), or a
 * spoked wheel for the vintage cars (`wood`: 12 wooden spokes, 1920s; `wire`: 16 wire spokes, 1930s; ruling R1). One
 * unit wheel per kind: radius 1, axle along z, 0.56 wide (wheelMatrix scales it by wheelR). Its `tintable` band takes the
 * instance colour (applyTintMask): white walls or black. All sizes and colours inferred from period photos (L).
 */
export type WheelKind = 'disc' | 'wood' | 'wire';
export const WHEEL_TRIS: Record<Detail, number> = { hi: 520, lo: 120 };
/** Models on white-wall tyres (L): the 1950s cars. TrafficSet tints their sidewall WALL_WHITE, every other car's WALL_BLACK. */
export const WHITE_WALL: ReadonlySet<CarModel> = new Set<CarModel>(['sedan50', 'publico']);
export const WALL_WHITE = 0xe8e4d8, WALL_BLACK = 0x151515;

const TYRE = 0x151515, RIM = 0x8c8c88, CAP = 0xcfcfca, HUB = 0x3a3a38, WOOD = 0x9a7048, SPOKE = 0xb0aca2;

/** One stretch of a lathe profile: (r, z) points in order; the next band starts where this one ends. */
export interface Band { pts: [number, number][]; color: number; tint?: 0 | 1; sharp?: boolean }

/**
 * A surface of revolution about z, indexed, with position, normal, color (and `tintable` when asked). The profile runs so
 * that its left-hand normal (−dz, dr) faces out: from the +z pole outward, over the rim, back to the −z pole (or round a
 * closed loop, `loop`). A point at r = 0 is a pole (one vertex, a fan). Each band has its own vertices, so colours and
 * tint change sharply at its ends; the normal stays smooth across them unless the next band is `sharp`.
 */
export function lathe(bands: Band[], sides: number, opts: { loop?: boolean; tintable?: boolean } = {}): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tin: number[] = [], idx: number[] = [], c = new THREE.Color();
  const segN = (p: [number, number], q: [number, number]): [number, number] => { const dr = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dr, dz) || 1; return [-dz / l, dr / l]; };
  const nb = bands.length;
  for (let b = 0; b < nb; b++) {
    const band = bands[b], pts = band.pts, prevB = b > 0 ? bands[b - 1] : opts.loop ? bands[nb - 1] : null, nextB = b < nb - 1 ? bands[b + 1] : opts.loop ? bands[0] : null;
    c.setHex(band.color);
    const rows: number[][] = [];
    for (let i = 0; i < pts.length; i++) {
      let n: [number, number] = [0, 0];
      const add = (p: [number, number], q: [number, number]) => { const s = segN(p, q); n = [n[0] + s[0], n[1] + s[1]]; };
      if (i > 0) add(pts[i - 1], pts[i]); else if (prevB && !band.sharp) add(prevB.pts[prevB.pts.length - 2], pts[0]);
      if (i < pts.length - 1) add(pts[i], pts[i + 1]); else if (nextB && !nextB.sharp) add(pts[i], nextB.pts[1]);
      const [r, z] = pts[i], l = Math.hypot(n[0], n[1]) || 1;
      if (r < 1e-9) n = [0, Math.sign(n[1]) || 1]; else n = [n[0] / l, n[1] / l];
      const row: number[] = [];
      for (let j = 0; j < (r < 1e-9 ? 1 : sides); j++) {
        const a = (2 * Math.PI * j) / sides, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(r * ca, r * sa, z); nor.push(n[0] * ca, n[0] * sa, n[1]); col.push(c.r, c.g, c.b); tin.push(band.tint ?? 0);
        row.push(pos.length / 3 - 1);
      }
      rows.push(row);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const A = rows[i], B = rows[i + 1], at = (R: number[], j: number) => R[R.length === 1 ? 0 : j % sides];
      for (let j = 0; j < sides; j++) {
        if (A.length > 1) tri(at(A, j), at(A, j + 1), at(B, j));
        if (B.length > 1) tri(at(A, j + 1), at(B, j + 1), at(B, j));
      }
    }
  }
  // Wound to face its vertices' normals.
  function tri(a: number, b: number, c3: number) {
    const v = (i: number, k: number) => pos[i * 3 + k];
    const u = [v(b, 0) - v(a, 0), v(b, 1) - v(a, 1), v(b, 2) - v(a, 2)], w = [v(c3, 0) - v(a, 0), v(c3, 1) - v(a, 1), v(c3, 2) - v(a, 2)];
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    let d = 0;
    for (const i of [a, b, c3]) for (let k = 0; k < 3; k++) d += f[k] * nor[i * 3 + k];
    if (d >= 0) idx.push(a, b, c3); else idx.push(a, c3, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (opts.tintable) g.setAttribute('tintable', new THREE.Float32BufferAttribute(tin, 1));
  g.setIndex(idx);
  return g;
}

/**
 * A closed prism from `a` to `b` (indexed, flat normals): its section is `corners` (u, v) at `a` and `cornersB` at `b`,
 * u along `side`, v along `side` × the axis. Used for spokes.
 */
function prism(a: P3, b: P3, side: P3, corners: [number, number][], cornersB: [number, number][], hex: number): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), t = B.clone().sub(A).normalize();
  const u = new THREE.Vector3(...side).projectOnPlane(t).normalize(), v = new THREE.Vector3().crossVectors(t, u);
  const ring = (o: THREE.Vector3, cs: [number, number][]) => cs.map(([x, y]) => o.clone().addScaledVector(u, x).addScaledVector(v, y));
  const ra = ring(A, corners), rb = ring(B, cornersB), n = corners.length, faces: THREE.Vector3[][] = [];
  for (let k = 0; k < n; k++) faces.push([ra[k], ra[(k + 1) % n], rb[(k + 1) % n], rb[k]]);
  faces.push([...ra].reverse(), rb);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(hex), mid = A.clone().add(B).multiplyScalar(0.5);
  for (const f of faces) {
    const fn = new THREE.Vector3().subVectors(f[1], f[0]).cross(new THREE.Vector3().subVectors(f[2], f[0])).normalize();
    const out = f.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / f.length).sub(mid);
    const flip = fn.dot(out) < 0, poly = flip ? [...f].reverse() : f, base = pos.length / 3;
    if (flip) fn.negate();
    for (const p of poly) { pos.push(p.x, p.y, p.z); nor.push(fn.x, fn.y, fn.z); col.push(c.r, c.g, c.b); }
    for (let k = 1; k < poly.length - 1; k++) idx.push(base, base + k, base + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('tintable', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setIndex(idx);
  return g;
}

const mirror = (pts: [number, number][]): [number, number][] => pts.map(([r, z]) => [r, -z] as [number, number]).reverse();

/** The disc wheel: hubcap dome, dished rim, white-wall band, rounded shoulder, tread (hi: 20 sides, 480 triangles). */
function disc(detail: Detail, inner: number): THREE.BufferGeometry {
  if (detail === 'lo') {   // 12 sides, 120 triangles: hub cone, sidewall band, crowned tread
    return lathe([
      { pts: [[0, 0.22], [0.62, 0.245]], color: inner },
      { pts: [[0.62, 0.245], [0.94, 0.28]], color: TYRE, tint: 1, sharp: true },
      { pts: [[0.94, 0.28], [1, 0], [0.94, -0.28]], color: TYRE },
      { pts: [[0.94, -0.28], [0.62, -0.245]], color: TYRE, tint: 1 },
      { pts: [[0.62, -0.245], [0, -0.22]], color: inner, sharp: true },
    ], 12, { tintable: true });
  }
  const cap: [number, number][] = [[0, 0.27], [0.22, 0.255], [0.4, 0.2]], rim: [number, number][] = [[0.4, 0.2], [0.64, 0.24]];
  const wall: [number, number][] = [[0.64, 0.24], [0.86, 0.28]], tread: [number, number][] = [[0.86, 0.28], [0.97, 0.22], [1, 0.12], [1, -0.12], [0.97, -0.22], [0.86, -0.28]];
  return lathe([
    { pts: cap, color: CAP },
    { pts: rim, color: inner, sharp: true },
    { pts: wall, color: TYRE, tint: 1, sharp: true },
    { pts: tread, color: TYRE },
    { pts: mirror(wall), color: TYRE, tint: 1 },
    { pts: mirror(rim), color: inner, sharp: true },
    { pts: mirror(cap), color: CAP, sharp: true },
  ], 20, { tintable: true });
}

/** A spoked wheel (hi): tyre and felloe (wood) or rim (wire) as one closed lathe loop, a hub, and the spokes. */
function spoked(kind: 'wood' | 'wire'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'wood') {
    // 1920s artillery wheel: a narrow tyre on a wooden felloe, 12 tapered wooden spokes, a steel hub with a cap (504 triangles).
    parts.push(lathe([
      { pts: [[0.86, 0.085], [0.95, 0.09]], color: TYRE, tint: 1, sharp: true },
      { pts: [[0.95, 0.09], [1, 0], [0.95, -0.09]], color: TYRE },
      { pts: [[0.95, -0.09], [0.86, -0.085]], color: TYRE, tint: 1 },
      { pts: [[0.86, -0.085], [0.76, -0.07], [0.76, 0.07], [0.86, 0.085]], color: WOOD, sharp: true },
    ], 20, { loop: true, tintable: true }));
    parts.push(lathe([
      { pts: [[0, 0.28], [0.12, 0.27]], color: CAP },
      { pts: [[0.12, 0.27], [0.17, 0.12], [0.17, -0.12], [0.12, -0.27]], color: HUB, sharp: true },
      { pts: [[0.12, -0.27], [0, -0.28]], color: CAP, sharp: true },
    ], 10, { tintable: true }));
    for (let k = 0; k < 12; k++) {
      const a = (2 * Math.PI * (k + 0.5)) / 12, ca = Math.cos(a), sa = Math.sin(a);
      parts.push(prism([0.12 * ca, 0.12 * sa, 0], [0.8 * ca, 0.8 * sa, 0], [-sa, ca, 0],
        [[-0.04, -0.05], [0.04, -0.05], [0.04, 0.05], [-0.04, 0.05]], [[-0.025, -0.035], [0.025, -0.035], [0.025, 0.035], [-0.025, 0.035]], WOOD));
    }
  } else {
    // 1930s wire wheel: a balloon tyre on a drop-centre rim, 16 laced spokes from a wide hub shell, a chrome cap (512 triangles).
    parts.push(lathe([
      { pts: [[0.8, 0.125], [0.93, 0.13]], color: TYRE, tint: 1, sharp: true },
      { pts: [[0.93, 0.13], [1, 0.06], [1, -0.06], [0.93, -0.13]], color: TYRE },
      { pts: [[0.93, -0.13], [0.8, -0.125]], color: TYRE, tint: 1 },
      { pts: [[0.8, -0.125], [0.74, -0.11], [0.74, 0.11], [0.8, 0.125]], color: SPOKE, sharp: true },
    ], 20, { loop: true, tintable: true }));
    parts.push(lathe([
      { pts: [[0, 0.28], [0.13, 0.265], [0.2, 0.15]], color: CAP },
      { pts: [[0.2, 0.15], [0.2, -0.15]], color: HUB, sharp: true },
      { pts: [[0.2, -0.15], [0.13, -0.265], [0, -0.28]], color: CAP, sharp: true },
    ], 8, { tintable: true }));
    const tri3: [number, number][] = [[0.012, 0], [-0.006, 0.0104], [-0.006, -0.0104]];
    for (let k = 0; k < 16; k++) {
      const a = (2 * Math.PI * k) / 16, h = a + (k % 2 ? 0.35 : -0.35), side = k % 2 ? 0.12 : -0.12;   // laced: each spoke leaves the hub at a slant, to alternate flanges
      parts.push(prism([0.16 * Math.cos(h), 0.16 * Math.sin(h), side], [0.76 * Math.cos(a), 0.76 * Math.sin(a), 0], [0, 0, 1], tri3, tri3, SPOKE));
    }
  }
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/** Unit wheel of `kind` (default the modern disc). `lo` spoked wheels are discs in the spokes' colour (ruling R1). */
export function buildWheel(detail: Detail, kind: WheelKind = 'disc'): THREE.BufferGeometry {
  if (kind === 'disc') return disc(detail, RIM);
  return detail === 'hi' ? spoked(kind) : disc('lo', kind === 'wood' ? WOOD : SPOKE);
}
