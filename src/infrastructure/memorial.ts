import * as THREE from 'three';
import { WOOD, type PartBuilder } from '../ancon/vessels/common';
import type { LandingPad } from '../terrain/landingPads';
import { box, fp, toWorld, type Builders, type Footprint, type GroundAt } from './parts';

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

/** A wheel-like cylinder, its axis along local X, at footprint-local (lx, y, lz). */
function axleCyl(b: PartBuilder, f: Footprint, r: number, len: number, lx: number, y: number, lz: number, color: number, n: number) {
  const g = new THREE.CylinderGeometry(r, r, len, n, 1).rotateZ(Math.PI / 2);
  const [x, z] = toWorld(f, lx, lz);
  g.rotateY(f.yaw); g.translate(x, y, z);
  b.add(g, color, { grain: 'y' });
}

/** The platform: a blue pontoon, its deck MEMORIAL.deck over the water, with a darker rim. */
function platform(b: Builders, f: Footprint, top: number) {
  box(b.concrete, f, [2 * f.hx, MEMORIAL.deck + HULL, 2 * f.hz], 0, top - (MEMORIAL.deck + HULL) / 2, 0, MEMORIAL.blue);
  for (const s of [-1, 1]) {
    box(b.concrete, f, [2 * f.hx + 0.1, 0.12, 0.08], 0, top - 0.06, s * (f.hz + 0.04), 0x24497a);
    box(b.concrete, f, [0.08, 0.12, 2 * f.hz], s * (f.hx + 0.04), top - 0.06, 0, 0x24497a);
  }
}

/** The plank walkway from the platform's inland edge WALK m onto the bank: planks across, two stringers, legs into the ground. */
function walkway(b: Builders, f: Footprint, top: number, g: GroundAt) {
  const x0 = f.hx, x1 = f.hx + WALK, yEnd = g(...toWorld(f, x1, 0)) + 0.08;
  const yAt = (lx: number) => top + ((yEnd - top) * (lx - x0)) / WALK, slope = Math.atan2(yEnd - top, WALK);
  for (const lz of [-0.45, 0.45]) box(b.wood, f, [WALK / Math.cos(slope), 0.1, 0.08], (x0 + x1) / 2, (top + yEnd) / 2 - 0.08, lz, WOOD.dark.getHex(), slope);
  const n = 10;
  for (let k = 0; k < n; k++) {
    const lx = x0 + ((k + 0.5) * WALK) / n;
    box(b.wood, f, [0.24, 0.04, 1.1], lx, yAt(lx) - 0.01, 0, k % 3 ? WOOD.base.getHex() : WOOD.bleach.getHex(), slope);
  }
  for (const lx of [x0 + 0.6, x1 - 0.15]) for (const lz of [-0.45, 0.45]) {
    const y = yAt(lx) - 0.12, gy = g(...toWorld(f, lx, lz)) - 0.25;
    if (y > gy) box(b.wood, f, [0.09, y - gy, 0.09], lx, (y + gy) / 2, lz, WOOD.dark.getHex());
  }
}

/** The car: a closed black hatchback shell along the bank (rear to −Z): body, cabin with a glass band, four wheels, tail lights. */
function car(b: Builders, f: Footprint, top: number) {
  const lx = 0.15, len = 3.6, w = 1.62, R = 0.29, c = MEMORIAL.car;
  box(b.iron, f, [w, 0.62, len], lx, top + R + 0.24, 0, c);
  box(b.iron, f, [w - 0.06, 0.12, len - 0.25], lx, top + R + 0.6, 0.05, c);   // bonnet-to-boot shoulder
  box(b.iron, f, [w - 0.14, 0.42, 2.3], lx, top + R + 0.86, -0.25, PAINT.glass);   // the window band
  box(b.iron, f, [w - 0.1, 0.08, 2.2], lx, top + R + 1.1, -0.25, c);   // roof
  for (const s of [-1, 1]) for (const z of [-1.3, 1.25]) {
    axleCyl(b.iron, f, R, 0.2, lx + s * (w / 2 - 0.08), top + R, z, PAINT.tyre, 10);
    axleCyl(b.iron, f, 0.12, 0.22, lx + s * (w / 2 - 0.08), top + R, z, PAINT.rim, 6);
  }
  for (const s of [-1, 1]) box(b.iron, f, [0.3, 0.16, 0.04], lx + s * 0.55, top + R + 0.4, -len / 2 - 0.01, MEMORIAL.tail);
}

/** The two dark posts at the river-side corners (the +Z one with a frayed top) and the sagging string of bulbs between them. */
function lights(b: Builders, f: Footprint, top: number) {
  const lx = -f.hx + 0.12, z0 = -f.hz + 0.12, z1 = f.hz - 0.12, bottom = top - MEMORIAL.deck - HULL, head = top + POST_H - 0.15;
  for (const lz of [z0, z1]) box(b.wood, f, [0.14, top + POST_H - bottom, 0.14], lx, (top + POST_H + bottom) / 2, lz, MEMORIAL.post);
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
  for (const lz of [-f.hz + 0.3, f.hz - 0.3]) box(b.wood, f, [0.12, ORANGE_H, 0.12], f.hx - 0.2, top + ORANGE_H / 2, lz, MEMORIAL.orange);
  const n = 6, seg = POLE_H / n, lx = f.hx - 0.15, lz = 0.9;
  for (let k = 0; k < n; k++) {
    const s = (k + 0.5) * seg;
    box(b.wood, f, [0.08, seg, 0.08], lx + Math.sin(LEAN) * s, top + Math.cos(LEAN) * s, lz, k % 2 ? PAINT.stripe : MEMORIAL.post, -LEAN);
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
