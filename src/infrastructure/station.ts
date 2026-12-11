import * as THREE from 'three';
import { WOOD, type PartBuilder } from '../ancon/vessels/common';
import type { StationLook } from '../data/eras';
import type { XZ } from '../data/geo/types';
import { padFrame, padPoint, type LandingPad } from '../terrain/landingPads';
import { cellRng } from '../vegetation/rng';
import type { DirtPatch } from './groundMask';
import { buildMuseumYard, fitMuseum, MUSEUM_PAINT, museumYard, type MuseumYard } from './museum';
import { box, corners, dirtOf, fitInland, fp, frame, FRAME_INSET, groundRange, toFootprint, toWorld, wall, type Builders, type Footprint, type GroundAt, type Opening } from './parts';
import { regionAspect, regionUv, type SignRegion } from './signAtlas';

/**
 * The station on the Loíza bank (spec 4a §2): a thatched shelter (1840–1900); the Cortijo house — wood on
 * zocos (1925–59; thatch, then zinc), then concrete (1975–86) — on the upstream side of the ramp, facing the
 * street; and from 1975 the family's Bar Restaurant El Ancón on the downstream bank, with the steel canopy over
 * the ramp from 1984 (the 1970s–80s photos; see eras.ts). Upstream, by the water, the neighbour's wooden house
 * that the bridge removed (1935–75; bare dirt after). Positions and sizes are inferred; everything sits inside
 * the landing clearing (≤ 22 m from its centre) and only the canopy reaches over the pad, on posts beside it.
 * In 2024 the house is the Casa Museo Cortijo, in its museum paint, with a yard (museum.ts); bar and canopy are gone.
 * Footprint local +X points inland (yaw = padYaw), local +Z = the pad's lateral axis.
 */
export interface StationLayout {
  house: Footprint | null; bar: Footprint | null; canopy: Footprint | null; shelter: Footprint | null; neighbour: Footprint;
  /** The museum's yard (2024 only). */
  yard: MuseumYard | null;
  dirt: DirtPatch[];
  /** +1 when the upstream (bridge) side is the pad's +lateral side. */
  up: 1 | -1;
}

/** Paint (sRGB, inferred: bright Loíza vernacular, research §7; the 1975–86 colours follow the photos). */
const PAINT = {
  teal: 0x6f9f98, trim: 0xe6e0d2, pink: 0xd6a49a, cream: 0xe4d6b4, band: 0x3f7f7a, post: 0x5f5549, dark: 0x1d1b19,
  maroon: 0x7a2b2c, barCream: 0xe9e1cb, houseCream: 0xece5d3, orange: 0xc4553b, fascia: 0xb8452e, white: 0xefebe2,
  red: 0x8b2f25, stone: 0x8f897c, gate: 0x3a3d3f,
};
const WALL_H = 2.6, ZOCO = 0.6, ROOF_TILT = 0.38;
/** Bar Restaurant El Ancón: half-wall and eave heights, the closed room's length, roof overhang to the river (m, inferred from the photos). */
const BAR = { half: 1.0, eaveFront: 2.9, eaveBack: 3.35, room: 4.6, over: 0.8 };
/** Where the gate stands in the Cortijo yard wall: footprint-local x (the wall's street face is at z = zs·(hz − 0.12)). */
export const gateX = (f: Footprint) => f.hx - 1.2;
/** The Cortijo house's front yard, between the house and the street (m). */
const YARD = 2.2;

/** Trodden dirt over the pad-frame rectangle a0..a1 inland, v0..v1 lateral. */
const padDirt = (p: LandingPad, a0: number, a1: number, v0: number, v1: number): DirtPatch =>
  ({ c: padPoint(p, (a0 + a1) / 2, (v0 + v1) / 2), axis: [p.inland[0], p.inland[1]], hu: (a1 - a0) / 2, hv: Math.abs(v1 - v0) / 2 });

export function upstreamSign(pad: LandingPad, bridge: readonly XZ[]): 1 | -1 {
  const a = bridge[0], b = bridge[bridge.length - 1];
  return padFrame(pad, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[1] >= 0 ? 1 : -1;
}

export function stationLayout(p: LandingPad, look: StationLook, neighbourGone: boolean, up: 1 | -1, dryAt: (x: number, z: number) => boolean): StationLayout {
  // `museum` keeps the concrete house footprint and the street dirt, without the bar or the canopy (2024).
  const down = -up as 1 | -1, concrete = look === 'concrete' || look === 'concreteCanopy' || look === 'museum';
  let house: Footprint | null = null, bar: Footprint | null = null, shelter: Footprint | null = null, yard: MuseumYard | null = null;
  if (look === 'none') { /* 1821: no station */ }
  else if (look === 'shelter') [shelter] = fitInland(p, [fp(p, 9, down * 8, 2, 1.5)], dryAt);
  // The concrete house's footprint takes in its front yard, on the ramp side: the house faces the street that
  // runs down past it to the ramp (photo 4), leaving that street's width between the yard wall and the canopy.
  else {
    const at = concrete ? fp(p, 11.5, up * 15.6, 3.5, 3 + YARD / 2 + 0.1) : fp(p, 11.5, up * 14.8, 3.5, 3);
    // The museum house slides inland together with its yard (museum.ts), so they never overlap.
    if (look === 'museum') { [house] = fitMuseum(p, up, at, dryAt); yard = museumYard(p, up, at, dryAt); }
    else [house] = fitInland(p, [at], dryAt);
  }
  if (look === 'concrete' || look === 'concreteCanopy') [bar] = fitInland(p, [fp(p, 7, down * 14.3, 3, 6.7)], dryAt);
  // Its river-side posts stand beside the shore view's eye (a ≈ 14), not in front of it (views.ts).
  const canopy = look === 'concreteCanopy' ? fp(p, 15, 0, 4, 6.6) : null;
  const [neighbour] = fitInland(p, [fp(p, 3.5, up * 16.5, 3.5, 2.5)], dryAt);
  const dirt: DirtPatch[] = [];
  if (house) dirt.push(dirtOf(house, 2));
  // The street's last stretch, from the end of Calle Carlos Escobar past the house to the ramp.
  if (concrete) dirt.push(padDirt(p, 7, 23, up * 6.6, up * 11.4), padDirt(p, 18, 23, up * 9, up * 16));
  if (bar) dirt.push(dirtOf(bar, 1.5));
  if (canopy) dirt.push(dirtOf(canopy, 0.5));
  if (shelter) dirt.push(dirtOf(shelter, 1.5));
  if (neighbourGone) dirt.push(dirtOf(neighbour, 1));
  if (yard) dirt.push(dirtOf(yard.buren, 0.8), dirtOf(yard.vivero, 1));
  return { house, bar, canopy, shelter, neighbour, yard, dirt, up };
}

// ---- pieces (footprint-local x, y, z → world) ----
type B = Builders;

/** Chamfers (m, Look §10): sawn timber, cast concrete. */
const BEVEL = { timber: 0.012, concrete: 0.02 } as const;
/** Round zocos (piles) from 0.3 m inside the ground up to `top`, on a 3 × 2 grid; flat tops, as they carry the floor beams. */
function posts(b: B['wood'], f: Footprint, g: GroundAt, top: number, color: number, r = 0.11) {
  for (const lx of [-f.hx + 0.3, 0, f.hx - 0.3]) for (const lz of [-f.hz + 0.3, f.hz - 0.3]) {
    const [x, z] = toWorld(f, lx, lz), gy = g(x, z) - 0.3;
    b.post(r, top - gy, [x, gy, z], color, 0, 12);
  }
}
/** The face a wall along `run` shows on its `n` side. */
const faceOf = (run: 'x' | 'z', n: 1 | -1) => (run === 'x' ? (n > 0 ? 'z+' : 'z-') : n > 0 ? 'x+' : 'x-');
/**
 * Opening `o` in a wall along `run` whose face (towards `n`) is at local `faceAt`: its frame (in `fb`) and its leaf — the door,
 * shutter or backing, `t` thick, in `lb` — with the leaf's face FRAME_INSET behind the wall's.
 */
function opening(fb: PartBuilder, lb: PartBuilder, f: Footprint, o: Opening, run: 'x' | 'z', faceAt: number, n: 1 | -1, frameColor: number, leafColor: number, t = 0.03) {
  const x = run === 'x', d = faceAt - n * (FRAME_INSET + t / 2);
  frame(fb, f, o.w, o.h, x ? o.u : faceAt, o.y, x ? faceAt : o.u, faceOf(run, n), frameColor);
  if (x) box(lb, f, [o.w - 0.02, o.h - 0.02, t], o.u, o.y, d, leafColor); else box(lb, f, [t, o.h - 0.02, o.w - 0.02], d, o.y, o.u, leafColor);
}
/** The stretches of [u0, u1] left between `cuts` (sorted, inside it). */
const between = (u0: number, u1: number, cuts: [number, number][]) => {
  const out: [number, number][] = [];
  let a = u0;
  for (const [c0, c1] of cuts) { if (c0 > a) out.push([a, c0]); a = c1; }
  if (u1 > a) out.push([a, u1]);
  return out;
};
/**
 * Gable roof, ridge along local Z, sheets in `mat`; gable ends as a triangular prism in wood. The sheets are thin (2.5 cm with
 * their purlin); a fascia board under each eave and barge boards under the gable edges give the roof its edge.
 */
function gable(b: B, f: Footprint, top: number, mat: 'zinc' | 'wood', wall: number) {
  const o = 0.5, run = f.hx + o, rise = Math.tan(ROOF_TILT) * run, len = run / Math.cos(ROOF_TILT), L = 2 * f.hz + 2 * o, sheet = 0.025, edge = WOOD.dark.getHex();
  for (const s of [-1, 1]) {
    box(b[mat], f, [len, sheet, L], (s * run) / 2, top + rise / 2, 0, 0xffffff, -s * ROOF_TILT, mat === 'zinc' ? 'x' : undefined);   // zinc lines run down the slope
    box(b.wood, f, [0.025, 0.14, L - 0.04], s * (run - 0.03), top - 0.085, 0, edge, 0, undefined, 0.008);   // fascia under the eave
    const drop = (sheet / 2 + 0.06) / Math.cos(ROOF_TILT);
    for (const t of [-1, 1]) box(b.wood, f, [len - 0.05, 0.12, 0.025], (s * run) / 2, top + rise / 2 - drop, t * (L / 2 - 0.03), edge, -s * ROOF_TILT, undefined, 0.008);   // barge boards
  }
  const tri = new THREE.CylinderGeometry(1, 1, 2 * f.hz, 3, 1);
  tri.rotateX(-Math.PI / 2);
  const riseIn = Math.tan(ROOF_TILT) * f.hx;
  tri.scale(f.hx / 0.866, riseIn / 1.5, 1);
  tri.translate(0, top + 0.5 * (riseIn / 1.5), 0);
  tri.rotateY(f.yaw); tri.translate(f.c[0], 0, f.c[1]);
  b.wood.add(tri, wall);
}
/** Hip roof of thatch: a square pyramid stretched over the footprint with an overhang. */
function hip(b: B, f: Footprint, top: number, rise = 2.2, o = 0.7) {
  const g = new THREE.ConeGeometry(1, rise, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale((f.hx + o) / 0.7071, 1, (f.hz + o) / 0.7071);
  g.translate(0, top + rise / 2 - 0.15, 0);
  b.thatch.add(toFootprint(g, f), 0xffffff);
  // The thatch's cut edge: a band 0.22 m deep under the eave line, drawn in a little at its foot.
  const e = new THREE.CylinderGeometry(1, 0.97, 0.22, 4, 1, true);   // open-ended: no flat plate under the open shelter's roof
  e.rotateY(Math.PI / 4);
  e.scale((f.hx + o) / 0.7071, 1, (f.hz + o) / 0.7071);
  e.translate(0, top - 0.15 - 0.11, 0);
  b.thatch.add(toFootprint(e, f), 0xffffff);
}

/**
 * A wooden house on round zocos: board walls 10 cm thick with the shutters (tormenteras, closed) and the door to the river
 * set in frames in true openings, corner boards, two steps, a thatched hip roof or a zinc gable.
 */
function woodHouse(b: B, f: Footprint, g: GroundAt, wallColor: number, roof: 'thatch' | 'zinc', r: () => number) {
  const [, gmax] = groundRange(f, g), floor = gmax + ZOCO, top = floor + WALL_H, T = 0.1;
  posts(b.wood, f, g, floor, PAINT.post);
  box(b.wood, f, [2 * f.hx, 0.15, 2 * f.hz], 0, floor - 0.075, 0, WOOD.base.getHex(), 0, undefined, BEVEL.timber);
  const door: Opening = { u: 0, y: floor + 1.0, w: 0.9, h: 2.0 };
  for (const s of [-1, 1] as const) {
    const shutters: Opening[] = [-f.hx / 2, f.hx / 2].map((u) => ({ u, y: floor + 1.5, w: 0.9, h: 1.0 }));
    wall(b.wood, f, 'x', s * f.hz, -f.hx, f.hx, floor, top, top, T, shutters, wallColor);
    wall(b.wood, f, 'z', s * f.hx, -f.hz, f.hz, floor, top, top, T, s < 0 ? [door] : [], wallColor);
    for (const t of [-1, 1]) box(b.wood, f, [0.12, WALL_H, 0.12], s * f.hx, floor + WALL_H / 2, t * f.hz, PAINT.trim, 0, undefined, BEVEL.timber);
    for (const o of shutters) opening(b.wood, b.wood, f, o, 'x', s * (f.hz + T / 2), s, PAINT.trim, r() > 0.5 ? PAINT.band : PAINT.trim);
  }
  opening(b.wood, b.wood, f, door, 'z', -f.hx - T / 2, -1, PAINT.trim, PAINT.dark);   // door, facing the river
  for (let k = 0; k < 2; k++) box(b.wood, f, [0.35, 0.18, 1.1], -f.hx - 0.25 - 0.35 * k, floor - 0.2 - 0.3 * k, 0, WOOD.dark.getHex(), 0, undefined, BEVEL.timber);   // steps
  if (roof === 'thatch') hip(b, f, top); else gable(b, f, top, 'zinc', wallColor);
}

/** Local yaw that turns a +Z-facing plane to face local `+x`, `-x`, `+z` or `-z`. */
const FACE = { '+x': Math.PI / 2, '-x': -Math.PI / 2, '+z': 0, '-z': Math.PI } as const;
type Face = keyof typeof FACE;
const faceZ = (sign: 1 | -1): Face => (sign > 0 ? '+z' : '-z');
/**
 * A painted plane showing atlas region `r` (signAtlas.ts), w × h, centred at local (lx, y, lz) and facing `face`.
 * `lay` tips it back from upright towards lying flat, outer (lower) edge away from the wall: an awning.
 */
function decal(b: PartBuilder, f: Footprint, r: SignRegion, w: number, h: number, lx: number, y: number, lz: number, face: Face, lay?: number) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [u0, v0, u1, v1] = regionUv(r);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  if (lay !== undefined) g.rotateX(-Math.PI / 2 + lay);
  g.rotateY(FACE[face] + f.yaw);
  const [x, z] = toWorld(f, lx, lz);
  g.translate(x, y, z);
  b.add(g, 0xffffff, { keepUv: true });
}
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
/** A square bar s thick between two local points [lx, y, lz]: braces and truss diagonals. */
function strut(b: PartBuilder, f: Footprint, p0: [number, number, number], p1: [number, number, number], s: number, color: number) {
  const [x0, z0] = toWorld(f, p0[0], p0[2]), [x1, z1] = toWorld(f, p1[0], p1[2]);
  _d.set(x1 - x0, p1[1] - p0[1], z1 - z0);
  const g = new THREE.BoxGeometry(s, _d.length(), s);
  g.applyQuaternion(_q.setFromUnitVectors(_up, _d.normalize()));
  g.translate((x0 + x1) / 2, (p0[1] + p1[1]) / 2, (z0 + z1) / 2);
  b.add(g, color);
}
/** The El Ancón de Loíza sign, readable from both sides along local ±X: a painted board on short legs from `base`. */
function loizaSign(b: B, f: Footprint, w: number, lx: number, lz: number, base: number, legs: number) {
  const h = w / regionAspect('loiza'), y = base + legs + h / 2;
  box(b.concrete, f, [0.12, h + 0.08, w + 0.08], lx, y, lz, PAINT.white);
  for (const s of [-1, 1] as const) decal(b.sign, f, 'loiza', w, h, lx + s * 0.062, y, lz, s > 0 ? '+x' : '-x');
  for (const t of [-0.35, 0.35]) box(b.iron, f, [0.08, legs + 0.1, 0.08], lx, base + legs / 2, lz + t * w, PAINT.gate);
}

/**
 * Bar Restaurant El Ancón (1975–86), after the photos: long and low along the bank on a stone river wall;
 * the downstream part an open dining room behind a lettered maroon half-wall and wooden posts, the end by the
 * ramp a closed cream-over-maroon room with dark doors; one rusty zinc shed roof sloping to the river. In 1975
 * the El Ancón de Loíza sign stands on its roof (it later moved onto the canopy).
 */
function bar(b: B, f: Footprint, g: GroundAt, zs: 1 | -1, signOnRoof: boolean) {
  const [gmin, gmax] = groundRange(f, g), floor = gmax + 0.35, { half, room, over } = BAR;
  const slope = (BAR.eaveBack - BAR.eaveFront) / (2 * f.hx), tilt = Math.atan(slope);
  const roofY = (lx: number) => floor + BAR.eaveFront + (lx + f.hx) * slope;
  const low = Math.min(gmin, 0) - 0.7;
  box(b.concrete, f, [2 * f.hx + 0.6, floor - low, 2 * f.hz + 0.3], -0.3, (floor + low) / 2, 0, PAINT.stone, 0, undefined, BEVEL.concrete);   // river wall + floor
  const dl = 2 * f.hz - room, dz = -zs * room / 2, rz = zs * (f.hz - room / 2);   // dining length and centre, room centre
  // Dining room: half-walls on three sides, lettered on the river face; round posts carry the roof.
  for (const s of [-1, 1]) box(b.concrete, f, [0.2, half, dl], s * (f.hx - 0.1), floor + half / 2, dz, PAINT.maroon, 0, undefined, BEVEL.concrete);
  box(b.concrete, f, [2 * f.hx, half, 0.2], 0, floor + half / 2, -zs * (f.hz - 0.1), PAINT.maroon, 0, undefined, BEVEL.concrete);
  decal(b.sign, f, 'barFront', dl - 0.3, half - 0.1, -f.hx - 0.012, floor + half / 2, dz, '-x');
  const n = Math.round(dl / 2.2);
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    const lx = s * (f.hx - 0.1), lz = -zs * (f.hz - 0.15) + zs * (k * (dl - 0.15)) / n, top = roofY(lx), [x, z] = toWorld(f, lx, lz);
    b.wood.post(0.07, top - floor - half, [x, floor + half, z], WOOD.dark.getHex(), 0, 12);
  }
  // Closed room: maroon lower band, cream above, full height to the sloping roof; its doors stand in true openings, in frames.
  const door = (u: number): Opening => ({ u, y: floor + 0.975, w: 0.85, h: 1.95 });
  const riverDoors = [0.72, 0.28].map((t) => door(zs * (f.hz - room * t))).sort((a, c) => a.u - c.u), rampDoor = door(1.4);
  const cuts = (os: Opening[]) => os.map((o): [number, number] => [o.u - o.w / 2, o.u + o.w / 2]);
  for (const s of [-1, 1]) {
    const lx = s * (f.hx - 0.1), top = roofY(lx), os = s < 0 ? riverDoors : [];
    for (const [u0, u1] of between(rz - room / 2, rz + room / 2, cuts(os))) box(b.concrete, f, [0.2, half, u1 - u0], lx, floor + half / 2, (u0 + u1) / 2, PAINT.maroon);
    wall(b.concrete, f, 'z', lx, rz - room / 2, rz + room / 2, floor + half, top, top, 0.2, os, PAINT.barCream);
  }
  for (const lz of [zs * (f.hz - 0.1), zs * (f.hz - room)]) {
    const os = lz === zs * (f.hz - 0.1) ? [rampDoor] : [];
    for (const [u0, u1] of between(-f.hx, f.hx, cuts(os))) box(b.concrete, f, [u1 - u0, half, 0.2], (u0 + u1) / 2, floor + half / 2, lz, PAINT.maroon);
    wall(b.concrete, f, 'x', lz, -f.hx, f.hx, floor + half, roofY(-f.hx), roofY(f.hx), 0.2, os, PAINT.barCream);
  }
  for (const o of riverDoors) opening(b.wood, b.wood, f, o, 'z', -f.hx, -1, WOOD.dark.getHex(), PAINT.dark);   // doors to the river
  opening(b.wood, b.wood, f, rampDoor, 'x', zs * f.hz, zs, WOOD.dark.getHex(), PAINT.dark);   // door to the ramp
  decal(b.sign, f, 'barRest', 4.2, 4.2 / regionAspect('barRest'), -f.hx - 0.012, floor + 2.42, rz, '-x');
  decal(b.sign, f, 'barRest', 4.2, 4.2 / regionAspect('barRest'), 0, floor + 2.55, zs * (f.hz + 0.012), faceZ(zs));
  decal(b.sign, f, 'hielo', 1.5, 1.5 / regionAspect('hielo'), -1.5, floor + 1.45, zs * (f.hz + 0.012), faceZ(zs));
  // Roof: thin zinc over everything, overhanging the river side; a dark fascia board along the low edge.
  const rc = (0.3 - over) / 2;
  box(b.zinc, f, [2 * f.hx + over + 0.3, 0.025, 2 * f.hz + 0.5], rc, roofY(rc) + 0.0125, 0, 0xc9ae92, tilt, 'x');   // rusted; lines run down the slope
  box(b.wood, f, [0.04, 0.22, 2 * f.hz + 0.5], -f.hx - over, roofY(-f.hx - over) - 0.08, 0, WOOD.dark.getHex(), 0, undefined, BEVEL.timber);
  for (const lz of [-f.hz + 0.5, 0, f.hz - 0.5]) strut(b.wood, f, [-f.hx, roofY(-f.hx) - 0.4, lz], [-f.hx - over + 0.05, roofY(-f.hx - over) - 0.02, lz], 0.1, WOOD.dark.getHex());
  if (signOnRoof) loizaSign(b, f, 8, 0.2, zs * 0.8, roofY(0.2), 0.45);
}

/**
 * The steel canopy over the top of the ramp (1984–86 photos): red-painted steel trusses on red posts and two
 * thick white columns, beside the ramp; a flat zinc roof; the El Ancón de Loíza sign on top facing the street
 * and the river; the weekend-trips board hanging under its inland edge.
 */
function canopy(b: B, f: Footprint, g: GroundAt) {
  const [, gmax] = groundRange(f, g), top = gmax + 5.1, deep = 0.6;
  for (const lx of [-f.hx + 0.4, 0, f.hx - 0.4]) for (const s of [-1, 1]) {
    const lz = s * (f.hz - 0.3), [x, z] = toWorld(f, lx, lz), gy = g(x, z) - 0.3;
    if (lx === 0) b.concrete.cylinder(0.28, 0.3, top - gy, [x, (top + gy) / 2, z], PAINT.white, 'y', 12);
    else box(b.iron, f, [0.22, top - gy, 0.22], lx, (top + gy) / 2, lz, PAINT.red, 0, undefined, 0.008);   // steel box posts: rolled corners
  }
  // Trusses across the ramp over each post line: chords and a zigzag of diagonals.
  for (const lx of [-f.hx + 0.4, 0, f.hx - 0.4]) {
    for (const y of [top - 0.06, top - deep]) box(b.iron, f, [0.1, 0.1, 2 * f.hz], lx, y, 0, PAINT.red);
    const m = 10;
    for (let k = 0; k < m; k++) {
      const z0 = -f.hz + (k * 2 * f.hz) / m, z1 = z0 + (2 * f.hz) / m, up = k % 2 === 0;
      strut(b.iron, f, [lx, up ? top - deep : top - 0.06, z0], [lx, up ? top - 0.06 : top - deep, z1], 0.06, PAINT.red);
    }
  }
  for (const lz of [-f.hz + 0.05, -f.hz / 2, 0, f.hz / 2, f.hz - 0.05]) box(b.iron, f, [2 * f.hx + 0.2, 0.12, 0.08], 0, top - 0.12, lz, PAINT.red);   // purlins
  for (const s of [-1, 1]) box(b.iron, f, [0.06, 0.3, 2 * f.hz + 0.4], s * (f.hx + 0.2), top - 0.05, 0, PAINT.red, 0, undefined, 0.008);   // fascia
  box(b.zinc, f, [2 * f.hx + 0.4, 0.025, 2 * f.hz + 0.4], 0, top + 0.0125, 0, 0xffffff);
  loizaSign(b, f, 12, f.hx - 0.8, 0, top + 0.04, 0.35);
  // Weekend-trips board, double-sided, on two wires from the inland truss.
  const bw = 2.4, bh = bw / regionAspect('paseos'), by = top - deep - 1.0, bx = f.hx - 0.4;
  box(b.concrete, f, [0.03, bh, bw], bx, by, 0, PAINT.white);
  for (const s of [-1, 1] as const) decal(b.sign, f, 'paseos', bw, bh, bx + s * 0.02, by, 0, s > 0 ? '+x' : '-x');
  for (const t of [-1, 1]) box(b.iron, f, [0.02, top - deep - by - bh / 2, 0.02], bx, (top - deep + by + bh / 2) / 2, t * bw * 0.4, PAINT.gate);
}

/** The Cortijo house's colours: the 1980s photos, and the Casa Museo Cortijo of today (S6). */
const HOUSE_PAINT = {
  eighties: { wall: PAINT.houseCream, fascia: PAINT.fascia, yard: PAINT.orange, cap: PAINT.white, pillar: PAINT.white },
  museum: { wall: MUSEUM_PAINT.wall, fascia: MUSEUM_PAINT.trim, yard: MUSEUM_PAINT.coral, cap: MUSEUM_PAINT.coral, pillar: MUSEUM_PAINT.coral },
} as const;
/**
 * The Cortijo house in concrete (1960s; the photos' 1980s look): cream walls, an orange-red fascia, a striped
 * awning over the barred porch, white jalousie windows towards the river, a small room on the roof, and a front
 * yard wall in orange-red with white pillars, a wire gate and a red iron gate. Its front faces the street
 * (local +Z × zs), with the louvred window at the inland end and the porch towards the river (photo 4); the
 * footprint takes in the yard. In `museum` paint (2024, S6): white walls, an orange roof edge, coral yard wall,
 * caps and pillars; no awning and no iron gate (the wall runs on where it stood).
 */
function casaCortijo(b: B, f: Footprint, g: GroundAt, zs: 1 | -1, paint: keyof typeof HOUSE_PAINT) {
  const [gmin, gmax] = groundRange(f, g), floor = gmax + 0.3, H = 2.8, top = floor + H, c = HOUSE_PAINT[paint], museum = paint === 'museum', T = 0.2;
  const hz = f.hz - YARD / 2, cz = -zs * YARD / 2, front = cz + zs * hz, back = cz - zs * hz;   // house body
  const cb = BEVEL.concrete, surround = museum ? MUSEUM_PAINT.wall : PAINT.white;   // window surrounds and sills: white
  box(b.concrete, f, [2 * f.hx + 0.3, floor - gmin + 0.3, 2 * hz + 0.3], 0, (floor + gmin - 0.3) / 2, cz, 0xb9b4a8, 0, undefined, cb);   // plinth
  // Walls with true openings: the porch and a jalousie window on the front (towards the street, +z × zs), two jalousie
  // windows towards the river (−x), two grilled windows at the back. Doors and windows stand in frames in their reveals.
  const px = -0.5, pw = 3.6, porch: Opening = { u: px, y: floor + 1.15, w: pw, h: 2.3 }, jal: Opening = { u: f.hx - 0.9, y: floor + 1.55, w: 0.9, h: 1.15 };
  const river: Opening[] = [cz - hz / 2, cz + hz / 2].sort((a, d) => a - d).map((u) => ({ u, y: floor + 1.55, w: 0.95, h: 1.15 }));
  const rear: Opening[] = [-f.hx / 2, f.hx / 2].map((u) => ({ u, y: floor + 1.6, w: 1.1, h: 1.0 }));
  wall(b.concrete, f, 'x', front - zs * T / 2, -f.hx, f.hx, floor, top, top, T, [porch, jal], c.wall);
  wall(b.concrete, f, 'x', back + zs * T / 2, -f.hx, f.hx, floor, top, top, T, rear, c.wall);
  for (const s of [-1, 1]) wall(b.concrete, f, 'z', s * (f.hx - T / 2), cz - hz + 0.2, cz + hz - 0.2, floor, top, top, T, s < 0 ? river : [], c.wall);
  box(b.concrete, f, [2 * f.hx + 0.5, 0.2, 2 * hz + 0.5], 0, top + 0.1, cz, 0xd8d2c4, 0, undefined, cb);   // flat roof
  for (const s of [-1, 1]) {
    box(b.concrete, f, [2 * f.hx + 0.6, 0.32, 0.12], 0, top + 0.1, cz + s * (hz + 0.28), c.fascia, 0, undefined, cb);
    box(b.concrete, f, [0.12, 0.32, 2 * hz + 0.6], s * (f.hx + 0.28), top + 0.1, cz, c.fascia, 0, undefined, cb);
  }
  // The porch: a dark recess, the depth of the wall, behind an iron grille in its opening.
  box(b.wood, f, [pw, 2.3, 0.02], px, floor + 1.15, front - zs * (T - 0.02), PAINT.dark);
  for (let k = 0; k <= 12; k++) box(b.iron, f, [0.03, 2.3, 0.03], px - pw / 2 + (k * pw) / 12, floor + 1.15, front - zs * 0.03, PAINT.gate);
  for (const y of [floor + 0.05, floor + 1.15, floor + 2.25]) box(b.iron, f, [pw, 0.05, 0.04], px, y, front - zs * 0.03, PAINT.gate);
  // The jalousie window on the front: white louvres in front of a dark backing, in a white surround.
  opening(b.concrete, b.wood, f, jal, 'x', front, zs, surround, PAINT.dark);
  for (let k = 0; k < 7; k++) box(b.concrete, f, [0.8, 0.035, 0.04], jal.u, floor + 1.06 + k * 0.165, front - zs * 0.025, PAINT.white);
  if (!museum) {   // the striped awning (gone by 2024)
    const aw = 4.4, ad = 1.3, lay = 0.45, ay = top - 0.3;
    decal(b.sign, f, 'stripes', aw, ad, px, ay - (ad / 2) * Math.sin(lay), front + zs * (ad / 2) * Math.cos(lay), faceZ(zs), lay);
    decal(b.sign, f, 'stripes', aw, 0.24, px, ay - ad * Math.sin(lay) - 0.12, front + zs * ad * Math.cos(lay), faceZ(zs));
    for (const t of [-1, 1]) strut(b.iron, f, [px + (t * aw) / 2, floor + 1.9, front], [px + (t * aw) / 2, ay - ad * Math.sin(lay), front + zs * ad * Math.cos(lay)], 0.03, PAINT.gate);
  }
  // River side: two white jalousie windows (tilted louvres).
  for (const o of river) {
    opening(b.concrete, b.wood, f, o, 'z', -f.hx, -1, surround, PAINT.dark);
    for (let k = 0; k < 7; k++) box(b.concrete, f, [0.05, 0.035, 0.85], -f.hx + 0.015, floor + 1.06 + k * 0.165, o.u, PAINT.white, -0.35);
  }
  for (const o of rear) {   // street-far side: plain windows with grilles
    opening(b.concrete, b.iron, f, o, 'x', back, (-zs) as 1 | -1, surround, PAINT.dark);
    for (let k = -1; k <= 1; k++) box(b.iron, f, [0.03, 0.98, 0.04], o.u + k * 0.35, o.y, back + zs * 0.025, PAINT.gate);
  }
  // The small room on the roof, at the back corner towards the river: its river face a skin with the window opening left out.
  const rx = -f.hx + 1.3, rz = back + zs * 1.2, rh = 2.0, skin = 0.08, win: Opening = { u: rz, y: top + 1.3, w: 0.7, h: 0.8 };
  box(b.concrete, f, [2.2 - skin, rh, 2.0], rx + skin / 2, top + 0.2 + rh / 2, rz, PAINT.white);
  wall(b.concrete, f, 'z', rx - 1.1 + skin / 2, rz - 1, rz + 1, top + 0.2, top + 0.2 + rh, top + 0.2 + rh, skin, [win], PAINT.white);
  opening(b.concrete, b.wood, f, win, 'z', rx - 1.1, -1, PAINT.white, PAINT.dark);
  box(b.concrete, f, [2.5, 0.22, 2.3], rx, top + 0.2 + rh + 0.11, rz, c.fascia, 0, undefined, cb);
  // Yard wall along the street: orange-red, white caps and pillars; a wire gate and a red iron gate (museum: coral
  // wall, caps and pillars, the wall closed where the iron gate stood).
  const wz = zs * (f.hz - 0.12), wh = 1.0, gate = [gateX(f), 1.4] as const, iron = [-f.hx + 1.1, 1.8] as const;
  const start = museum ? -f.hx : iron[0] + iron[1] / 2;
  const runs: [number, number][] = [[start, gate[0] - gate[1] / 2], [gate[0] + gate[1] / 2, f.hx]];
  for (const [x0, x1] of runs) {
    box(b.concrete, f, [x1 - x0, wh, 0.2], (x0 + x1) / 2, floor + wh / 2 - 0.15, wz, c.yard, 0, undefined, cb);
    box(b.concrete, f, [x1 - x0, 0.06, 0.26], (x0 + x1) / 2, floor + wh - 0.12, wz, c.cap, 0, undefined, 0.015);
  }
  for (const s of [-1, 1]) {   // side walls back to the house
    const lz = (wz + front) / 2, len = Math.abs(wz - front);
    box(b.concrete, f, [0.2, wh, len], s * (f.hx - 0.1), floor + wh / 2 - 0.15, lz, c.yard, 0, undefined, cb);
  }
  const pillars = museum ? [-f.hx + 0.1, 0, gate[0] - gate[1] / 2 - 0.16, gate[0] + gate[1] / 2 + 0.16, f.hx - 0.1]
    : [-f.hx + 0.1, iron[0] + iron[1] / 2 + 0.16, 0, gate[0] - gate[1] / 2 - 0.16, gate[0] + gate[1] / 2 + 0.16, f.hx - 0.1];
  for (const lx of pillars) box(b.concrete, f, [0.32, wh + 0.3, 0.32], lx, floor + (wh + 0.3) / 2 - 0.15, wz, c.pillar, 0, undefined, cb);
  for (const y of [floor + 0.05, floor + 1.2]) box(b.iron, f, [gate[1], 0.04, 0.04], gate[0], y, wz, PAINT.gate);
  for (let k = 0; k <= 7; k++) box(b.iron, f, [0.02, 1.15, 0.02], gate[0] - gate[1] / 2 + (k * gate[1]) / 7, floor + 0.62, wz, PAINT.gate);
  if (!museum) box(b.iron, f, [iron[1], 1.5, 0.05], iron[0], floor + 0.6, wz, PAINT.fascia);
}

function shelter(b: B, f: Footprint, g: GroundAt) {
  const [, gmax] = groundRange(f, g), top = gmax + 2.2;
  for (const lx of [-f.hx + 0.2, f.hx - 0.2]) for (const lz of [-f.hz + 0.2, f.hz - 0.2]) {
    const [x, z] = toWorld(f, lx, lz), gy = g(x, z) - 0.3;
    b.wood.post(0.08, top - gy, [x, gy, z], WOOD.dark.getHex(), 0, 12);   // round, flat-topped: they carry the roof
  }
  box(b.wood, f, [0.4, 0.08, 2 * f.hz - 0.6], -f.hx + 0.6, gmax + 0.45, 0, WOOD.base.getHex(), 0, undefined, BEVEL.timber);   // bench
  hip(b, f, top, 1.6, 0.5);
}

export function buildStation(b: B, lay: StationLayout, look: StationLook, neighbour: boolean, g: GroundAt, seed: number) {
  const r = cellRng(seed, 3, 5501);
  if (lay.shelter) shelter(b, lay.shelter, g);
  if (lay.house && (look === 'concrete' || look === 'concreteCanopy' || look === 'museum'))
    casaCortijo(b, lay.house, g, (-lay.up) as 1 | -1, look === 'museum' ? 'museum' : 'eighties');
  else if (lay.house) woodHouse(b, lay.house, g, look === 'woodThatch' ? WOOD.base.getHex() : PAINT.teal, look === 'woodThatch' ? 'thatch' : 'zinc', r);
  if (lay.bar) bar(b, lay.bar, g, lay.up, !lay.canopy);
  if (lay.canopy) canopy(b, lay.canopy, g);
  if (neighbour) woodHouse(b, lay.neighbour, g, PAINT.pink, 'zinc', r);
  if (lay.yard) buildMuseumYard(b, lay.yard, g);
}
