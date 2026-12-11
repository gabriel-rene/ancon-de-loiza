import * as THREE from 'three';
import { WOOD, type PartBuilder } from '../ancon/vessels/common';
import type { LandingPad } from '../terrain/landingPads';
import { box, fitInland, fp, groundRange, toWorld, type Builders, type Footprint, type GroundAt } from './parts';

/**
 * The Casa Museo Cortijo's yard (2024; spec §7.3, S6): the burén (a low masonry hearth) with a framed picture, a vase
 * of sunflowers and a lit candle on it; the vivero (plant nursery) on two low tables; a red shipping container
 * behind them; and the yellow curb along the street in front of the yard wall. That they exist is S6; where they
 * stand and how they look is inferred (L). All stand on the upstream side, between the house and the river, so
 * the gate in front of the house stays clear. Footprint local +X points inland, local +Z along the pad's lateral axis.
 */
export interface MuseumYard { buren: Footprint; vivero: Footprint; container: Footprint; curb: Footprint }

/** Museum paint (sRGB, after the S6 exterior photo); the frame holds a plain warm tone, no picture. */
export const MUSEUM_PAINT = { wall: 0xefebe2, coral: 0xee8f7a, trim: 0xec8a3e, curb: 0xf0d03e, container: 0x9c2f26, sunflower: 0xf2b521, frame: 0xc9a06a };
const YARD_PAINT = {
  masonry: 0xd8cfbf, slab: 0xa59c8e, soot: 0x1d1a17, griddle: 0x2b2826, picture: 0xd9b07c, clay: 0xb4623f,
  candle: 0xf1ecdf, flame: 0xffb04a, stem: 0x4f7a32, seed: 0x4a2e17, leaf: 0x4d7f3a, leafLight: 0x6d9a45, rail: 0x7e241d,
};
/** Burén height and the container's height (m, inferred; a 20 ft container is 2.44 × 6.06 × 2.59). */
const BUREN_H = 0.8, CONTAINER_H = 2.6;

/**
 * Pad-frame positions (a inland, v × up to the side), see the rulings note: the burén just riverward of the house,
 * the vivero riverward and upstream of it, the container at the upstream edge, end-on to the river so it does
 * not hide the house (all ≥ 0.5 m apart).
 */
const yardSpots = (p: LandingPad, up: 1 | -1): Footprint[] => [
  fp(p, 6.5, up * 13, 0.9, 0.6),
  fp(p, 2.5, up * 16, 2.5, 2),
  fp(p, 4.4, up * 19.9, 3.05, 1.22),
];
/**
 * The house (its footprint before any slide) and the yard items slid inland off wet ground as one group, so they
 * never drift into each other: [house, burén, vivero, container]. stationLayout places the museum house with this.
 */
export const fitMuseum = (p: LandingPad, up: 1 | -1, house: Footprint, dryAt: (x: number, z: number) => boolean): Footprint[] =>
  fitInland(p, [house, ...yardSpots(p, up)], dryAt);

/**
 * The yard for the house footprint `house` (before any slide; see fitMuseum). The curb runs the yard wall's full
 * length, outside it, on the street (−up) side of the slid house.
 */
export function museumYard(p: LandingPad, up: 1 | -1, house: Footprint, dryAt: (x: number, z: number) => boolean): MuseumYard {
  const [h, buren, vivero, container] = fitMuseum(p, up, house, dryAt);
  const zs = -up, [cx, cz] = toWorld(h, 0, zs * (h.hz + 0.08));   // the yard wall's street face is at hz − 0.02
  return { buren, vivero, container, curb: { c: [cx, cz], yaw: h.yaw, hx: h.hx, hz: 0.1 } };
}

/** A geometry turned with the footprint and moved to footprint-local (lx, y, lz). */
function piece(b: PartBuilder, f: Footprint, g: THREE.BufferGeometry, lx: number, y: number, lz: number, color: number) {
  const [x, z] = toWorld(f, lx, lz);
  g.rotateY(f.yaw); g.translate(x, y, z);
  b.add(g, color);
}
const cyl = (r0: number, r1: number, h: number, n: number) => new THREE.CylinderGeometry(r0, r1, h, n, 1);
/** A disc of radius r facing local +X (a flower head, the picture's side). */
const discX = (r: number, t: number, n: number) => cyl(r, r, t, n).rotateZ(Math.PI / 2);

/** The burén: a whitewashed masonry block, its fire mouth facing inland; on top a griddle, the frame, the sunflowers and the candle. */
function buren(b: Builders, f: Footprint, g: GroundAt) {
  const [gmin, gmax] = groundRange(f, g), top = gmax + BUREN_H, P = YARD_PAINT;
  box(b.concrete, f, [2 * f.hx, top - gmin + 0.2, 2 * f.hz], 0, (top + gmin - 0.2) / 2, 0, P.masonry, 0, undefined, 0.025);   // whitewashed, worn round
  box(b.concrete, f, [2 * f.hx + 0.08, 0.07, 2 * f.hz + 0.08], 0, top + 0.035, 0, P.slab, 0, undefined, 0.015);
  box(b.wood, f, [0.04, 0.32, 0.55], f.hx + 0.005, gmax + 0.3, 0, P.soot);   // fire mouth
  const t = top + 0.07;
  piece(b.iron, f, cyl(0.3, 0.3, 0.03, 12), -0.4, t + 0.015, 0.2, P.griddle);   // the griddle (burén)
  // The frame, leaning back a little, facing inland: a plain warm panel in a frame-coloured border, no image.
  box(b.wood, f, [0.03, 0.45, 0.35], 0.05, t + 0.24, -0.05, MUSEUM_PAINT.frame, 0.12);
  box(b.concrete, f, [0.012, 0.37, 0.27], 0.068, t + 0.24, -0.05, P.picture, 0.12);
  // Vase with three sunflowers.
  piece(b.concrete, f, cyl(0.05, 0.065, 0.22, 8), 0.35, t + 0.11, 0.32, P.clay);
  for (const [dz, h] of [[-0.05, 0.42], [0.04, 0.5], [0.0, 0.36]] as const) {
    box(b.wood, f, [0.012, h, 0.012], 0.37, t + 0.2 + h / 2, 0.32 + dz, P.stem);
    piece(b.wood, f, discX(0.075, 0.02, 8), 0.39, t + 0.2 + h, 0.32 + dz * 2.5, MUSEUM_PAINT.sunflower);
    piece(b.wood, f, discX(0.032, 0.03, 6), 0.4, t + 0.2 + h, 0.32 + dz * 2.5, P.seed);
  }
  // The candle and its flame (two crossed quads: the only glow piece).
  piece(b.concrete, f, cyl(0.03, 0.03, 0.14, 6), 0.4, t + 0.07, -0.38, P.candle);
  for (const r of [0, Math.PI / 2]) piece(b.glow, f, new THREE.PlaneGeometry(0.035, 0.07).rotateY(r), 0.4, t + 0.18, -0.38, P.flame);
}

/** The vivero: two low wooden tables along the footprint, seven potted plants on each. */
function vivero(b: Builders, f: Footprint, g: GroundAt) {
  const [, gmax] = groundRange(f, g), h = 0.6, len = 2 * f.hx - 0.6, P = YARD_PAINT;
  for (const lz of [-f.hz / 2, f.hz / 2]) {
    box(b.wood, f, [len, 0.05, 0.8], 0, gmax + h, lz, WOOD.base.getHex(), 0, undefined, 0.01);
    for (const lx of [-len / 2 + 0.1, len / 2 - 0.1]) for (const dz of [-0.33, 0.33]) box(b.wood, f, [0.07, h + 0.3, 0.07], lx, gmax + (h - 0.3) / 2, lz + dz, WOOD.dark.getHex(), 0, undefined, 0.008);
    for (let k = 0; k < 7; k++) {
      const lx = -len / 2 + 0.3 + (k * (len - 0.6)) / 6, dz = (k % 2 ? 0.18 : -0.18), s = 0.85 + 0.3 * ((k * 7 + (lz > 0 ? 3 : 0)) % 5) / 4;
      piece(b.concrete, f, cyl(0.11 * s, 0.08 * s, 0.18 * s, 6), lx, gmax + h + 0.025 + 0.09 * s, lz + dz, P.clay);
      piece(b.wood, f, new THREE.ConeGeometry(0.17 * s, 0.38 * s, 5, 1), lx, gmax + h + 0.18 * s + 0.15 * s, lz + dz, k % 3 ? P.leaf : P.leafLight);
    }
  }
}

/**
 * The red 20 ft shipping container, its length along local X: a box with corrugation ribs and top and bottom rails on
 * the long sides, and its doors (a seam and four locking bars) on the river end (−X).
 */
function container(b: Builders, f: Footprint, g: GroundAt) {
  const [gmin, gmax] = groundRange(f, g), base = (gmin + gmax) / 2, c = MUSEUM_PAINT.container, P = YARD_PAINT;
  box(b.iron, f, [2 * f.hx, CONTAINER_H + base - gmin + 0.1, 2 * f.hz], 0, (CONTAINER_H + base + gmin - 0.1) / 2, 0, c, 0, undefined, 0.02);   // its corner posts are rounded steel
  for (const s of [-1, 1]) {
    for (let k = 1; k < 12; k++) box(b.iron, f, [0.12, CONTAINER_H - 0.3, 0.05], -f.hx + (k * 2 * f.hx) / 12, base + CONTAINER_H / 2, s * (f.hz + 0.02), c);
    for (const y of [base + 0.08, base + CONTAINER_H - 0.08]) box(b.iron, f, [2 * f.hx + 0.02, 0.16, 0.08], 0, y, s * (f.hz + 0.02), P.rail);
  }
  for (const lz of [-0.75, -0.3, 0, 0.3, 0.75]) box(b.iron, f, [0.05, CONTAINER_H - 0.2, lz === 0 ? 0.03 : 0.04], -f.hx - 0.03, base + CONTAINER_H / 2, lz, lz === 0 ? P.soot : P.rail);
}

export function buildMuseumYard(b: Builders, y: MuseumYard, g: GroundAt) {
  buren(b, y.buren, g);
  vivero(b, y.vivero, g);
  container(b, y.container, g);
  const [gmin, gmax] = groundRange(y.curb, g);
  box(b.concrete, y.curb, [2 * y.curb.hx, gmax + 0.15 - gmin + 0.2, 2 * y.curb.hz], 0, (gmax + 0.15 + gmin - 0.2) / 2, 0, MUSEUM_PAINT.curb, 0, undefined, 0.02);
}
