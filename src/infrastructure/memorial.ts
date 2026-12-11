import * as THREE from 'three';
import { WOOD } from '../ancon/vessels/common';
import type { LandingPad } from '../terrain/landingPads';
import { buildShell } from '../traffic/carBody';
import { CAR_PARTS, shape3d, SILHOUETTES, type CarPart, type Silhouette } from '../traffic/carKit';
import { rearOverhang, type MoverDims } from '../traffic/models';
import { buildWheel } from '../traffic/wheels';
import { box, fp, toFootprint, toWorld, type Builders, type Footprint, type GroundAt } from './parts';

/**
 * The memorial at the old landing (2024; spec §7.4, S19, M that it is a tribute to the ferry): a low blue platform
 * at the water's edge with a plank walkway from the bank, a dark compact car body parked on it along the bank, two
 * dark posts on its river side with a sagging string of festoon bulbs (glow) between them, two orange-red posts
 * behind the car and a leaning black-and-white striped pole. A tribute object, not a vehicle model: the car is a
 * closed shell (no plate, no lettering, no interior). Sizes inferred (L). Footprint local +X points inland, local +Z
 * along the bank (the pad's lateral axis).
 */
export const MEMORIAL = { deck: 0.35, blue: 0x2f5f9e, car: 0x16171a, tail: 0x8b1e1a, post: 0x2a2622, orange: 0xd9552f, bulbs: 14 };
const PAINT = { glass: 0x1c2228, tyre: 0x111111, rim: 0x6b6d70, stripe: 0xe8e6df, bulb: 0xffe2a8, wire: 0x1a1a1a };
/** Pontoon depth under the water, walkway length, post heights, the bulb string's sag (m); the striped pole's lean. */
const HULL = 0.5, WALK = 3, POST_H = 3.2, ORANGE_H = 1.5, POLE_H = 2.6, SAG = 0.55, LEAN = (12 * Math.PI) / 180;

/**
 * 4.4 m along the bank × 3.2 m toward the river, its centre 2 m riverward of the shore point (so it stands at the
 * water's edge) and 8 m downstream of the ramp's axis (clear of the pad, the berth and the ropes; see the rulings note).
 */
export const memorialFootprint = (p: LandingPad, up: 1 | -1): Footprint => fp(p, -2, -up * 8, 1.6, 2.2);

/** The platform: a blue pontoon, its deck MEMORIAL.deck over the water, with a darker rim. */
function platform(b: Builders, f: Footprint, top: number) {
  box(b.concrete, f, [2 * f.hx, MEMORIAL.deck + HULL, 2 * f.hz], 0, top - (MEMORIAL.deck + HULL) / 2, 0, MEMORIAL.blue, 0, undefined, 0.02);
  for (const s of [-1, 1]) {
    box(b.concrete, f, [2 * f.hx + 0.1, 0.12, 0.08], 0, top - 0.06, s * (f.hz + 0.04), 0x24497a, 0, undefined, 0.015);
    box(b.concrete, f, [0.08, 0.12, 2 * f.hz], s * (f.hx + 0.04), top - 0.06, 0, 0x24497a, 0, undefined, 0.015);
  }
}

/** The plank walkway from the platform's inland edge WALK m onto the bank: planks across, two stringers, legs into the ground. */
function walkway(b: Builders, f: Footprint, top: number, g: GroundAt) {
  const x0 = f.hx, x1 = f.hx + WALK, yEnd = g(...toWorld(f, x1, 0)) + 0.08;
  const yAt = (lx: number) => top + ((yEnd - top) * (lx - x0)) / WALK, slope = Math.atan2(yEnd - top, WALK);
  for (const lz of [-0.45, 0.45]) box(b.wood, f, [WALK / Math.cos(slope), 0.1, 0.08], (x0 + x1) / 2, (top + yEnd) / 2 - 0.08, lz, WOOD.dark.getHex(), slope, undefined, 0.01);
  const n = 10;
  for (let k = 0; k < n; k++) {
    const lx = x0 + ((k + 0.5) * WALK) / n;
    box(b.wood, f, [0.24, 0.04, 1.1], lx, yAt(lx) - 0.01, 0, k % 3 ? WOOD.base.getHex() : WOOD.bleach.getHex(), slope, undefined, 0.008);
  }
  for (const lx of [x0 + 0.6, x1 - 0.15]) for (const lz of [-0.45, 0.45]) {   // round legs, flat tops under the stringers
    const y = yAt(lx) - 0.12, gy = g(...toWorld(f, lx, lz)) - 0.25, [x, z] = toWorld(f, lx, lz);
    if (y > gy) b.wood.post(0.045, y - gy, [x, gy, z], WOOD.dark.getHex(), 0, 10);
  }
}

/**
 * The car's sizes as the memorial's own (3.6 m long, 1.62 m wide, wheels r 0.29; L) and the present-day hatchback's shape
 * with its roof at the old shell's height. Model frame (carBody): +X the nose, +Y up from the deck, +Z across.
 */
const CAR_DIMS: MoverDims = { length: 3.6, width: 1.62, height: 1.43, wheelbase: 2.55, front: 0.55, wheelR: 0.29, track: 0.73 };
const CAR_SHAPE: Silhouette = { ...SILHOUETTES.hatch20, roof: 1.43 };
/** The shell's parts in their memorial colours: a dark closed shell, dark glass, everything else near-black (no shine, no driver). */
const CAR_COLOR: Record<CarPart, number> = { paint: MEMORIAL.car, glass: PAINT.glass, trim: MEMORIAL.car, dark: PAINT.tyre };

/**
 * The car: a closed dark hatchback shell lofted with the car kit (buildShell, 'lo') along the bank, rear to −Z, at lx 0.15;
 * four wheels with grey hubs and the red tail lights on its rear face. In the iron mesh: no new material, no new draw call.
 */
function car(b: Builders, f: Footprint, top: number) {
  const lx = 0.15, d = CAR_DIMS, xn = d.wheelbase / 2 + d.front, xt = -(d.wheelbase / 2 + rearOverhang(d));
  const oz = -(xn + xt) / 2;   // the shell runs from xt to xn along the model x: centre it on the footprint's lz 0
  /** Model frame → footprint-local (nose to +Z) → world. */
  const place = (g: THREE.BufferGeometry) => toFootprint(g.rotateY(-Math.PI / 2).translate(lx, top, oz), f);
  const shell = buildShell(d, CAR_SHAPE, 'lo');
  for (const part of CAR_PARTS) for (const g of shell[part]) {
    if (!g.attributes.normal) g.computeVertexNormals();
    b.iron.add(place(g), CAR_COLOR[part]);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const at = (g: THREE.BufferGeometry) => place(g.translate((sx * d.wheelbase) / 2, d.wheelR, sz * d.track));
    b.iron.add(at(buildWheel('lo').scale(d.wheelR, d.wheelR, d.wheelR)), PAINT.tyre);
    b.iron.add(at(new THREE.CylinderGeometry(0.12, 0.12, 0.17, 10, 1).rotateX(Math.PI / 2)), PAINT.rim);
  }
  // Tail lights: thin lenses on the flat of the tail, clear of its rounded corners (as carKit's 'lo' places them), a little proud.
  const k = shape3d(CAR_SHAPE), end = Math.min(0.14, Math.max(0.03, 0.9 * k.corner)), tz = Math.min(d.width / 2 - 0.26, (d.width / 2) * k.tailTaper - end - 0.09);
  for (const s of [-1, 1]) b.iron.add(place(new THREE.BoxGeometry(0.03, 0.12, 0.28).translate(xt - 0.003, CAR_SHAPE.tailY - 0.12, s * tz)), MEMORIAL.tail);
}

/** The two dark posts at the river-side corners (the +Z one with a frayed top) and the sagging string of bulbs between them. */
function lights(b: Builders, f: Footprint, top: number) {
  const lx = -f.hx + 0.12, z0 = -f.hz + 0.12, z1 = f.hz - 0.12, bottom = top - MEMORIAL.deck - HULL, head = top + POST_H - 0.15;
  for (const lz of [z0, z1]) {   // round; the frayed one (+Z) broken off flat, the other with a weathered round top
    const [x, z] = toWorld(f, lx, lz);
    b.wood.post(0.07, top + POST_H - bottom, [x, bottom, z], MEMORIAL.post, lz === z0 ? 0.03 : 0, 12);
  }
  for (const [dx, dz, r, h] of [[0.04, 0.03, 0.25, 0.22], [-0.04, 0.02, -0.3, 0.18], [0.02, -0.04, 0.12, 0.26]] as const)
    box(b.wood, f, [0.04, h, 0.04], lx + dx, top + POST_H + h / 2 - 0.03, z1 + dz, MEMORIAL.post, r);
  const at = (t: number): [number, number] => [z0 + (z1 - z0) * t, head - SAG * 4 * t * (1 - t)];
  const segs = 8;
  for (let k = 0; k < segs; k++) {
    const [za, ya] = at(k / segs), [zb, yb] = at((k + 1) / segs);
    const [x, z] = toWorld(f, lx, (za + zb) / 2), len = Math.hypot(zb - za, yb - ya);
    const g = new THREE.BoxGeometry(0.015, len, 0.015).rotateX(Math.atan2(zb - za, yb - ya)).rotateY(f.yaw).translate(x, (ya + yb) / 2, z);
    b.iron.add(g, PAINT.wire);
  }
  for (let k = 0; k < MEMORIAL.bulbs; k++) {
    const [lz, y] = at((k + 0.5) / MEMORIAL.bulbs), [x, z] = toWorld(f, lx, lz);
    b.glow.add(new THREE.OctahedronGeometry(0.05, 0).translate(x, y - 0.07, z), PAINT.bulb);
  }
}

/** The orange-red posts behind the car (inland of it) and the striped pole beside the walkway, leaning inland away from the car. */
function posts(b: Builders, f: Footprint, top: number) {
  for (const lz of [-f.hz + 0.3, f.hz - 0.3]) { const [x, z] = toWorld(f, f.hx - 0.2, lz); b.wood.post(0.06, ORANGE_H, [x, top, z], MEMORIAL.orange, 0.03, 12); }
  const n = 6, seg = POLE_H / n, lx = f.hx - 0.15, lz = 0.9;
  for (let k = 0; k < n; k++) {   // round bands of the striped pole
    const s = (k + 0.5) * seg, g = new THREE.CylinderGeometry(0.04, 0.04, seg, 10, 1).rotateZ(-LEAN).translate(lx + Math.sin(LEAN) * s, top + Math.cos(LEAN) * s, lz);
    b.wood.add(toFootprint(g, f), k % 2 ? PAINT.stripe : MEMORIAL.post, { grain: 'y' });
  }
}

/** The whole memorial on footprint `f`, the water surface at `waterY`, the bank's ground at `g`. */
export function buildMemorial(b: Builders, f: Footprint, waterY: number, g: GroundAt): void {
  const top = waterY + MEMORIAL.deck;
  platform(b, f, top);
  walkway(b, f, top, g);
  car(b, f, top);
  lights(b, f, top);
  posts(b, f, top);
}
