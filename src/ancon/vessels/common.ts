import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bevelBox } from '../../shape/bevelBox';
import { loft } from '../../shape/loft';
import { place, roundRect } from '../../shape/rings';

export type VesselMaterialId = 'wood' | 'steel' | 'iron';
export interface VesselPart {
  material: VesselMaterialId;
  /** Vessel-local frame: origin hull centre at the waterline, +X west, +Y up. */
  geometry: THREE.BufferGeometry;
  /** Hinged end apron/ramp, built flat; it rotates about local Z through `hinge` = (x, y). end −1 = east (−X), +1 = west. */
  apron?: { end: 1 | -1; hinge: [number, number] };
}
/** One texture tile covers TEX_M × TEX_M metres (world-scaled planar UVs). */
export const TEX_M = 2;
type V3 = [number, number, number];
const _c = new THREE.Color();

type Axis = 'x' | 'y' | 'z';
const AX: Record<Axis, number> = { x: 0, y: 1, z: 2 };
/**
 * sideAO: seam occlusion — vertex colours on the long side faces (|n.y| < 0.5, not end grain) fade from `sideAO[0]` at
 * the bottom to `sideAO[1]` at the top. grain: texture v axis, overriding the longest side (e.g. 'y' for upright steel
 * plates, so rust drips run down the hull, not along it). bevel: chamfer width in metres (default 0 = the plain box).
 */
export interface BoxOpts { sideAO?: [number, number]; grain?: Axis; bevel?: number; roll?: number }

/** Build counters for tests (reset them before a build): every PartBuilder box, the bevelled ones, and door/window frames (Task 17). Not read by product code. */
export const BUILD_STATS = { boxes: 0, bevelled: 0, frames: 0 };

/**
 * The wood relief tile has a plank seam every 0.25 m of u, with a nail row 2–4 cm to its +u side. Round and long
 * members (posts, bitts, tholes, rails) are UV'd about their own axis and shifted so their cross-section lands in
 * the clear band between a nail row and the next seam (u ≈ 0.045–0.24 m, centre SEAM_FREE_U): no false seams or nails.
 */
const SEAM_FREE_U = 0.1415, SEAM_PITCH = 0.25;
const seamFree = (at: V3, grain: Axis): V3 => {
  // u is always one of the two cross axes: both get the seam-free centre; the grain axis (v) and the whole-pitch step vary per part.
  const k = Math.round(Math.abs(at[0] * 7.3 + at[2] * 3.1)) % 8, u = SEAM_FREE_U + k * SEAM_PITCH, o: V3 = [u, u, u];
  o[AX[grain]] = at[0] * 1.7 + at[2] * 2.9;
  return o;
};

/** Seeded per-plank lift (± 3 mm) and roll about the plank's length (± 0.3°): a deck reads as planks, not a sheet. Two draws. */
export const PLANK_LIFT = 0.003, PLANK_ROLL = (0.3 * Math.PI) / 180;
export const plankJitter = (j: () => number) => ({ dy: (2 * j() - 1) * PLANK_LIFT, roll: (2 * j() - 1) * PLANK_ROLL });

/**
 * Planar UVs in metres / TEX_M, so texel density is the same on every part. The wood grain runs
 * along the tile's v axis, so v follows `grain` on every face whose normal is not the grain axis
 * (u = the remaining in-plane coordinate); end-grain faces keep the dominant-normal mapping.
 * `offset` is added to positions first (so repeated pieces built at the origin don't share texels).
 */
export function worldUv(g: THREE.BufferGeometry, grain: Axis = 'z', offset: V3 = [0, 0, 0]) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), gi = AX[grain];
  const q = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const d = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
    q[0] = p.getX(i) + offset[0]; q[1] = p.getY(i) + offset[1]; q[2] = p.getZ(i) + offset[2];
    let u: number, v: number;
    if (d === gi) [u, v] = d === 1 ? [q[0], q[2]] : d === 0 ? [q[2], q[1]] : [q[0], q[1]];
    else { u = q[3 - d - gi]; v = q[gi]; }
    uv[i * 2] = u / TEX_M; uv[i * 2 + 1] = v / TEX_M;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Collects primitive pieces (non-indexed, vertex-coloured, world-UV'd) and merges them into one geometry. */
export class PartBuilder {
  private geos: THREE.BufferGeometry[] = [];
  get empty() { return this.geos.length === 0; }
  /** Box; the grain runs along its longest side unless `opts.grain` says otherwise. */
  box(size: V3, at: V3, color: THREE.ColorRepresentation, rotZ = 0, rotY = 0, opts: BoxOpts = {}) {
    const g = opts.bevel ? bevelBox(size, opts.bevel) : new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
    BUILD_STATS.boxes++;
    if (opts.bevel) BUILD_STATS.bevelled++;
    const grain: Axis = opts.grain ?? (size[0] >= size[1] && size[0] >= size[2] ? 'x' : size[1] >= size[2] ? 'y' : 'z');
    worldUv(g, grain, at);
    // roll: about the box's own grain axis (a plank's length), before the other rotations.
    if (opts.roll) { if (grain === 'x') g.rotateX(opts.roll); else if (grain === 'y') g.rotateY(opts.roll); else g.rotateZ(opts.roll); }
    if (rotZ) g.rotateZ(rotZ);
    if (rotY) g.rotateY(rotY);
    g.translate(at[0], at[1], at[2]);
    this.add(g, color, { keepUv: true });
    if (opts.sideAO) sideAO(g, opts.sideAO, AX[grain]);
    return this;
  }
  /** Cylinder along `axis` (default Y), centred at `at`; the grain runs along the axis. */
  cylinder(rTop: number, rBottom: number, length: number, at: V3, color: THREE.ColorRepresentation, axis: Axis = 'y', radial = 14) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, length, radial, 1);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    g.translate(at[0], at[1], at[2]);
    return this.add(g, color, { grain: axis });
  }
  /**
   * Upright round post (lathe, `sides` facets) standing on `foot` (its base centre), `h` tall overall, its top rounded
   * into a quarter-ellipse dome `dome` tall (a lathe cap). Open at the foot (it stands on something).
   */
  post(r: number, h: number, foot: V3, color: THREE.ColorRepresentation, dome: number, sides = 14) {
    const prof = [new THREE.Vector2(r, 0), new THREE.Vector2(r, h - dome)];
    for (let i = 1; i <= 4; i++) { const a = (i / 4) * (Math.PI / 2); prof.push(new THREE.Vector2(r * Math.cos(a), h - dome + dome * Math.sin(a))); }
    prof[prof.length - 1].x = 0;   // close the dome exactly on the axis
    // Profile runs bottom → top, so the lathe's faces point out; its normals come from the profile (smooth, no seam).
    return this.addRound(new THREE.LatheGeometry(prof, sides), foot, color, 'y');
  }
  /**
   * A long member with a rounded-rectangle section (`size`: length along `axis`, the other two the section), corner radius
   * `round`. Flat ends. Smooth normals round the section, so the rail reads round in the low sun.
   */
  rail(size: V3, at: V3, color: THREE.ColorRepresentation, round: number, axis: 'x' | 'z' = 'x', n = 16) {
    const [len, h, w] = axis === 'x' ? size : [size[2], size[1], size[0]];
    const ring = roundRect(h, w, round, n);
    // Along +X: u = +Y (section height), v = +Z (section width); u × v = +X, so the faces point out.
    const rings = [-len / 2, len / 2].map((x) => ({ pts: place(ring, [x, 0, 0], [0, 1, 0], [0, 0, 1]) }));
    const g = loft(rings, { capStart: 'flat', capEnd: 'flat' });
    if (axis === 'z') g.rotateY(-Math.PI / 2);
    return this.addRound(g, at, color, axis);
  }
  /** Seam-free world UVs about the part's own centre (see seamFree), then moved to `at`. */
  private addRound(g: THREE.BufferGeometry, at: V3, color: THREE.ColorRepresentation, grain: Axis) {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    worldUv(n, grain, seamFree(at, grain));
    n.translate(at[0], at[1], at[2]);
    return this.add(n, color, { keepUv: true });
  }
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: { grain?: Axis; keepUv?: boolean } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(o.keepUv && k === 'uv')) g.deleteAttribute(k);
    _c.set(color);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = _c.r; col[i + 1] = _c.g; col[i + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!o.keepUv || !g.getAttribute('uv')) worldUv(g, o.grain);
    this.geos.push(g);
    return this;
  }
  build(): THREE.BufferGeometry {
    const m = mergeGeometries(this.geos, false);
    if (!m) throw new Error('PartBuilder: incompatible pieces');
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    return m;
  }
}

/** Darken long-side-face vertex colours from `lo` (bottom) to `hi` (top): unlit narrow seams between planks. End grain (normal along `grain`) is left alone. */
function sideAO(g: THREE.BufferGeometry, [lo, hi]: [number, number], grain: number) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) >= 0.5 || Math.abs(n.getComponent(i, grain)) >= 0.5) continue;
    const k = lo + (hi - lo) * (y1 > y0 ? (p.getY(i) - y0) / (y1 - y0) : 1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
}

/** Shared vessel palette (sRGB hex → linear THREE.Color). One copy for every builder. Silver-grey sun-bleached timber; the plank map only adds detail. */
export const WOOD = {
  base: new THREE.Color(0x9a8f7e), dark: new THREE.Color(0x5f5549), bleach: new THREE.Color(0xb9b5ac),
  strake: new THREE.Color(0x7d7263), tar: new THREE.Color(0x221d19), iron: new THREE.Color(0x2b2826),
};
/**
 * Steel pontoon paint (sRGB hex → linear). The painted map multiplies these by ≈ 0.55, so they are
 * set light enough to survive it: weathered grey-green topside paint, a worn grey deck. In linear
 * space FOUL (g/r ≈ 1.33, luminance ≈ 0.08) is greener and darker than SHELL (g/r ≈ 1.24, ≈ 0.24),
 * the side-panel base; RUST (≈ 0.07) is darker than SHELL and DECK, so lerping toward RUST darkens —
 * the idle 1986 barge (more rust) is darker than the working 1984 one. WELD is the recessed core seen
 * through plate seams (painted dark: the shadow map cannot resolve a 10 cm recess).
 */
export const STEEL = {
  deck: new THREE.Color(0x7f8078), shell: new THREE.Color(0x7d8a86), rust: new THREE.Color(0x6b3f22),
  foul: new THREE.Color(0x4a5530), antifoul: new THREE.Color(0x5a2a22), weld: new THREE.Color(0x2a2520),
};

/** A tone between `base` and a random partner (weathering / sun bleaching), deterministic in `r`. */
export function tone(base: THREE.Color, dark: THREE.Color, light: THREE.Color, r: () => number, amount = 0.45) {
  return base.clone().lerp(r() < 0.5 ? dark : light, r() * amount);
}
export const woodTone = (r: () => number, amount = 0.45, base = WOOD.base) => tone(base, WOOD.dark, WOOD.bleach, r, amount);

/** Mooring bitts (1986) and corner bitts: deck-local x/z of the bitt at `end` (−1 east, +1 west) on `side`; posts are BITT_H tall. */
export const BITT_H = 0.35;
export const bittXZ = (L: { halfLength: number; halfBeam: number }, end: 1 | -1, side: 1 | -1): [number, number] =>
  [end * (L.halfLength - 0.9), side * (L.halfBeam - 0.45)];

/** Seam occlusion for deck/apron planks: side faces [bottom, top] multipliers. */
export const SEAM_AO: [number, number] = [0.05, 0.25];

/** Hinged plank apron for the wooden kinds, built flat from the hinge (x = end·halfLength) outward. */
export function plankApron(end: 1 | -1, L: { halfLength: number; halfBeam: number; deckY: number; apron: number },
  r: () => number, o: { plankW: number; gap: number; thick: number; beams: boolean; bevel: number; jitter: () => number }): VesselPart {
  const a = new PartBuilder(), x0 = end * L.halfLength, top = L.deckY, m = Math.max(2, Math.round(L.apron / o.plankW));
  if (o.beams) for (const sz of [-1, 1]) a.box([L.apron, 0.12, 0.16], [x0 + (end * L.apron) / 2, top - o.thick - 0.06, sz * (L.halfBeam - 0.5)], WOOD.dark);   // under the apron: plain
  // The tip plank (i = m − 1) stays a plain, level box, as do the beams: docking.ts rests the apron on its outermost, lowest
  // vertex, which must be the true bottom corner of the tip (a chamfer or a roll would let the underside dip below the landing top).
  for (let i = 0; i < m; i++) {
    const tip = i === m - 1, { dy, roll } = plankJitter(o.jitter);
    a.box([L.apron / m - o.gap, o.thick, 2 * L.halfBeam - 0.4], [x0 + end * (i + 0.5) * (L.apron / m), top - o.thick / 2 + (tip ? 0 : dy), 0], woodTone(r), 0, 0,
      { sideAO: SEAM_AO, bevel: tip ? 0 : o.bevel, roll: tip ? 0 : roll });
  }
  return { material: 'wood', geometry: a.build(), apron: { end, hinge: [x0, top - o.thick / 2] } };
}
