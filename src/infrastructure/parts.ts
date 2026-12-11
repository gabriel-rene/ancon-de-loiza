import * as THREE from 'three';
import { BUILD_STATS, PartBuilder } from '../ancon/vessels/common';
import type { XZ } from '../data/geo/types';
import { padPoint, padYaw, type LandingPad } from '../terrain/landingPads';
import type { DirtPatch } from './groundMask';

/**
 * One PartBuilder per material for all of an era's infrastructure (landings, station, bridge): each
 * builder merges into one mesh, so 4a costs one draw call per material in use (≤ 7) plus the road strip.
 * `glow` is unlit (lamp flames and bulbs, 2024 only); its brightness follows the sun (materials.setGlow).
 */
export type InfraMaterialId = 'wood' | 'concrete' | 'zinc' | 'thatch' | 'iron' | 'sign' | 'glow';
export const INFRA_MATERIALS: readonly InfraMaterialId[] = ['wood', 'concrete', 'zinc', 'thatch', 'iron', 'sign', 'glow'];
export type Builders = Record<InfraMaterialId, PartBuilder>;
export type GroundAt = (x: number, z: number) => number;

export const makeBuilders = (): Builders =>
  ({ wood: new PartBuilder(), concrete: new PartBuilder(), zinc: new PartBuilder(), thatch: new PartBuilder(), iron: new PartBuilder(), sign: new PartBuilder(),
    glow: new PartBuilder() });

export function finish(b: Builders) {
  const out: Partial<Record<InfraMaterialId, THREE.BufferGeometry>> = {};
  for (const id of INFRA_MATERIALS) if (!b[id].empty) out[id] = b[id].build();
  return out;
}
export const triangleCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** A rectangle on the ground: centre, yaw (local +X = (cos, 0, −sin)), half sizes along local X and Z. */
export interface Footprint { c: XZ; yaw: number; hx: number; hz: number }
/** Footprint-local (x, z) → world. Local +X → (cos, −sin), local +Z → (sin, cos) (three.js rotY). */
export function toWorld(fp: Footprint, lx: number, lz: number): [number, number] {
  const c = Math.cos(fp.yaw), s = Math.sin(fp.yaw);
  return [fp.c[0] + c * lx + s * lz, fp.c[1] - s * lx + c * lz];
}
export const corners = (fp: Footprint, pad = 0): [number, number][] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => toWorld(fp, sx * (fp.hx + pad), sz * (fp.hz + pad)));

// ---- footprints in the pad frame (station.ts, museum.ts) ----
/** A footprint `a` m inland and `v` m to the side of the pad's shore point; local +X inland, +Z the pad's lateral axis. */
export const fp = (p: LandingPad, a: number, v: number, hx: number, hz: number): Footprint => ({ c: padPoint(p, a, v), yaw: padYaw(p), hx, hz });
/** Slide a group of footprints inland (1 m steps, ≤ 10 m) until every corner is on dry ground. */
export function fitInland(p: LandingPad, group: Footprint[], dryAt: (x: number, z: number) => boolean): Footprint[] {
  for (let s = 0; s <= 10; s++) {
    const moved = group.map((f) => ({ ...f, c: [f.c[0] + p.inland[0] * s, f.c[1] + p.inland[1] * s] as XZ }));
    if (moved.every((f) => corners(f).every(([x, z]) => dryAt(x, z)))) return moved;
  }
  return group;
}
/** Trodden dirt over a footprint grown by `pad` m. */
export const dirtOf = (f: Footprint, pad: number): DirtPatch => ({ c: f.c, axis: [Math.cos(f.yaw), -Math.sin(f.yaw)], hu: f.hx + pad, hv: f.hz + pad });

// ---- pieces (footprint-local x, y, z → world) ----
/**
 * A box of `size` centred at footprint-local (lx, y, lz), turned with the footprint (`rotZ` first, about local Z). `grain`: the
 * texture's v axis (default the longest side). `bevel`: chamfer width in metres (0 = the plain box; Look §10: timber 8–15 mm,
 * concrete 15–25 mm, only on pieces the Shore and Ride views come near).
 */
export const box = (b: PartBuilder, f: Footprint, size: [number, number, number], lx: number, y: number, lz: number, color: number, rotZ = 0, grain?: 'x' | 'y' | 'z', bevel = 0) => {
  const [x, z] = toWorld(f, lx, lz);
  b.box(size, [x, y, z], color, rotZ, f.yaw, { grain, bevel });
};

/** A geometry built in footprint-local space, turned with the footprint and moved to it. */
export const toFootprint = (g: THREE.BufferGeometry, f: Footprint) => g.rotateY(f.yaw).translate(f.c[0], 0, f.c[1]);

/** A door or window opening in a wall: centre `u` along the wall's run, centre height `y`, width and height (m). */
export interface Opening { u: number; y: number; w: number; h: number }
/**
 * A wall along local `run` ('x': in the x–y plane, centred on local z = `at`; 'z': in the z–y plane, on local x = `at`), from
 * u0 to u1 along the run, from y0 up to a top sloping from t0 (at u0) to t1 (at u1), `thick` through. `openings` are cut
 * through it: true holes, or notches in the outline for those that reach down to y0 (doors), so a frame set into the wall
 * sits in a real reveal with the wall's face in front of it. Flat-shaded; the grain runs along the wall.
 */
export function wall(b: PartBuilder, f: Footprint, run: 'x' | 'z', at: number, u0: number, u1: number, y0: number, t0: number, t1: number,
  thick: number, openings: readonly Opening[], color: number) {
  const s = new THREE.Shape(), doors = openings.filter((o) => o.y - o.h / 2 <= y0 + 1e-3).sort((a, c) => a.u - c.u);
  s.moveTo(u0, y0);
  for (const o of doors) {
    const a = o.u - o.w / 2, c = o.u + o.w / 2, top = o.y + o.h / 2;
    s.lineTo(a, y0); s.lineTo(a, top); s.lineTo(c, top); s.lineTo(c, y0);
  }
  s.lineTo(u1, y0); s.lineTo(u1, t1); s.lineTo(u0, t0);
  for (const o of openings) if (!doors.includes(o)) {
    const h = new THREE.Path(), a = o.u - o.w / 2, c = o.u + o.w / 2, lo = o.y - o.h / 2, hi = o.y + o.h / 2;
    h.moveTo(a, lo); h.lineTo(c, lo); h.lineTo(c, hi); h.lineTo(a, hi);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
  if (run === 'x') g.translate(0, 0, at); else g.rotateY(-Math.PI / 2).translate(at, 0, 0);   // (u, y, w) → (−w, y, u)
  b.add(toFootprint(g, f), color, { grain: run });
}

/** How far a door or window frame is set into its wall, behind the wall's face (Look §10: 4–6 cm). */
export const FRAME_INSET = 0.05;
/** Frame members: face width, how far they stand proud of the wall and lap onto it; the sill's height, reach out and past the jambs; chamfer. */
const FRAME = { m: 0.07, proud: 0.015, lap: 0.02, sillH: 0.05, sillOut: 0.05, sillExt: 0.05, bevel: 0.008 } as const;
/**
 * A door or window frame for a w × h opening centred at (lx, y, lz) on a wall face, facing `face` (the outward normal, local
 * axes): two jambs and a head from FRAME_INSET behind the face to FRAME.proud in front of it, lapping 2 cm onto the wall round
 * the opening, and a sill under it reaching out from the same depth. The leaf (door, shutter, pane) is the caller's: its face
 * belongs FRAME_INSET behind the wall's. Counted in BUILD_STATS.frames.
 */
export function frame(b: PartBuilder, f: Footprint, w: number, h: number, lx: number, y: number, lz: number, face: 'x+' | 'x-' | 'z+' | 'z-', color: number): void {
  BUILD_STATS.frames++;
  const n = face[1] === '+' ? 1 : -1, onZ = face[0] === 'z', F = FRAME;   // onZ: the wall faces ±z, so it runs along x
  /** A member centred `u` along the wall, at height yy, `out` along the normal from the face; sizes along the wall, up, through. */
  const put = (u: number, yy: number, out: number, su: number, sy: number, sn: number) => onZ
    ? box(b, f, [su, sy, sn], lx + u, yy, lz + n * out, color, 0, undefined, F.bevel)
    : box(b, f, [sn, sy, su], lx + n * out, yy, lz + u, color, 0, undefined, F.bevel);
  const sill = y - h / 2 + 0.012, head = y + h / 2 + F.lap, depth = FRAME_INSET + F.proud, mid = (F.proud - FRAME_INSET) / 2;
  for (const s of [-1, 1]) put(s * (w / 2 + F.lap - F.m / 2), (sill + head - F.m) / 2, mid, F.m, head - F.m - sill, depth);   // jambs, up to the head
  put(0, head - F.m / 2, mid, w + 2 * F.lap, F.m, depth);
  put(0, sill - F.sillH / 2, (F.sillOut - FRAME_INSET) / 2, w + 2 * (F.lap + F.sillExt), F.sillH, FRAME_INSET + F.sillOut);
}
/** Lowest and highest ground under a footprint's corners and centre. */
export const groundRange = (f: Footprint, g: GroundAt) => {
  const hs = corners(f).map(([x, z]) => g(x, z)).concat(g(f.c[0], f.c[1]));
  return [Math.min(...hs), Math.max(...hs)];
};
