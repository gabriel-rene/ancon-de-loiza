import * as THREE from 'three';
import { PartBuilder } from '../ancon/vessels/common';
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
/** A box of `size` centred at footprint-local (lx, y, lz), turned with the footprint (`rotZ` first, about local Z). `grain`: the texture's v axis (default the longest side). */
export const box = (b: PartBuilder, f: Footprint, size: [number, number, number], lx: number, y: number, lz: number, color: number, rotZ = 0, grain?: 'x' | 'y' | 'z') => {
  const [x, z] = toWorld(f, lx, lz);
  b.box(size, [x, y, z], color, rotZ, f.yaw, { grain });
};
/** Lowest and highest ground under a footprint's corners and centre. */
export const groundRange = (f: Footprint, g: GroundAt) => {
  const hs = corners(f).map(([x, z]) => g(x, z)).concat(g(f.c[0], f.c[1]));
  return [Math.min(...hs), Math.max(...hs)];
};
