import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarModel } from '../data/eras';
import { buildShell, cabinRoom, shape3d } from './carBody';
import { buildDetails } from './carDetails';
import { buildVintage } from './carVintage';
import { DIMS, rearOverhang, type MoverDims } from './models';

export { bodyTop, buildShell, roofLine, shape3d } from './carBody';
export { buildWheel, WHEEL_TRIS, type WheelKind } from './wheels';

export type CarPart = 'paint' | 'glass' | 'trim' | 'dark';
export const CAR_PARTS: readonly CarPart[] = ['paint', 'glass', 'trim', 'dark'];
export type Detail = 'hi' | 'lo';
export const CAR_TRIS: Record<Detail, number> = { hi: 9000, lo: 1400 };

/**
 * Side view of one model (model frame, m). The lower body runs from the tail to the nose along `sill`, over two
 * wheel arches, up the nose to `noseY`, back along the hood (`hoodY` at the nose, `belt` at the cowl) and the deck
 * (`deckY`), down the tail to `tailY`. The cabin sits on the belt from `c0` (rear base) to `c1` (front base) with a
 * roof at `roof`, the windshield running `ws` forward and the back window `bw` rearward at the belt. `cabinW`: cabin
 * width / body width (the vintage cars: the upright body's, clear inside the wheels). `glass0`: side glass starts here (vans: only
 * the front doors). Vintage cars (Model T, A) are lofted to their own recipe (carVintage). All values inferred (L) from period photos.
 */
export interface Silhouette {
  sill: number; noseY: number; hoodY: number; belt: number; deckY: number; tailY: number;
  c0: number; c1: number; roof: number; ws: number; bw: number; cabinW: number; glass0?: number;
  chrome: boolean; vintage?: boolean; sign?: boolean; mast?: boolean;
  // The third dimension (all optional, all L; defaults in carBody's shape3d):
  noseTaper?: number; tailTaper?: number;   // half-width at the tip ÷ full half-width
  taperLen?: number;                         // m back from each tip over which the taper runs
  corner?: number;                           // shoulder radius of the body section, m
  tumble?: number;                           // inward lean of the body side above the widest line, m
  crown?: number;                            // rise of hood, roof and deck centre lines, m
  lean?: number;                             // inward lean of the side glass, belt → roof, m
  pinch?: number;                            // coke-bottle waist at the doors, m (0 = slab side)
}
// Plan and section of each decade (L): round 1950s, crisp coke-bottle 1970s, a box van, sharp 1980s, soft 2020s.
const S50 = { noseTaper: 0.82, tailTaper: 0.86, taperLen: 0.7, corner: 0.16, tumble: 0.06, crown: 0.05, lean: 0.1, pinch: 0 };
const S70 = { noseTaper: 0.93, tailTaper: 0.93, taperLen: 0.45, corner: 0.06, tumble: 0.04, crown: 0.02, lean: 0.12, pinch: 0.025 };
const SVAN = { noseTaper: 0.9, tailTaper: 0.98, taperLen: 0.4, corner: 0.07, tumble: 0.02, crown: 0.03, lean: 0.04, pinch: 0 };
const S80 = { noseTaper: 0.92, tailTaper: 0.94, taperLen: 0.45, corner: 0.04, tumble: 0.05, crown: 0.015, lean: 0.14, pinch: 0 };
const S20 = { noseTaper: 0.86, tailTaper: 0.9, taperLen: 0.6, corner: 0.1, tumble: 0.07, crown: 0.03, lean: 0.13, pinch: 0 };
export const SILHOUETTES: Record<CarModel, Silhouette> = {
  modelT: { sill: 0.55, noseY: 1.15, hoodY: 1.15, belt: 1.15, deckY: 1.1, tailY: 1.1, c0: -1.2, c1: 0.55, roof: 2.05, ws: 0, bw: 0, cabinW: 0.76, chrome: false, vintage: true },
  modelA: { sill: 0.5, noseY: 1.1, hoodY: 1.1, belt: 1.12, deckY: 1.05, tailY: 1.0, c0: -1.25, c1: 0.5, roof: 1.85, ws: 0.05, bw: 0, cabinW: 0.74, chrome: true, vintage: true },
  sedan50: { sill: 0.32, noseY: 0.72, hoodY: 0.86, belt: 0.9, deckY: 0.88, tailY: 0.8, c0: -1.05, c1: 0.45, roof: 1.55, ws: 0.5, bw: 0.55, cabinW: 0.86, chrome: true, ...S50 },
  publico: { sill: 0.32, noseY: 0.72, hoodY: 0.86, belt: 0.9, deckY: 0.88, tailY: 0.8, c0: -1.05, c1: 0.45, roof: 1.55, ws: 0.5, bw: 0.55, cabinW: 0.86, chrome: true, sign: true, ...S50 },
  sedan70: { sill: 0.3, noseY: 0.66, hoodY: 0.76, belt: 0.82, deckY: 0.8, tailY: 0.74, c0: -1.1, c1: 0.45, roof: 1.38, ws: 0.65, bw: 0.55, cabinW: 0.86, chrome: true, ...S70 },
  wagon70: { sill: 0.3, noseY: 0.66, hoodY: 0.76, belt: 0.82, deckY: 0.82, tailY: 0.8, c0: -1.89, c1: 0.45, roof: 1.42, ws: 0.65, bw: 0.12, cabinW: 0.86, chrome: true, ...S70 },
  tvVan: { sill: 0.35, noseY: 0.8, hoodY: 0.95, belt: 1.0, deckY: 1.0, tailY: 1.0, c0: -2.28, c1: 1.2, roof: 2.05, ws: 0.35, bw: 0.02, cabinW: 0.97, glass0: 0.2, chrome: false, mast: true, ...SVAN },
  sedan80: { sill: 0.28, noseY: 0.62, hoodY: 0.72, belt: 0.8, deckY: 0.78, tailY: 0.72, c0: -1.05, c1: 0.55, roof: 1.36, ws: 0.6, bw: 0.45, cabinW: 0.86, chrome: false, ...S80 },
  compact80: { sill: 0.27, noseY: 0.6, hoodY: 0.7, belt: 0.78, deckY: 0.8, tailY: 0.78, c0: -1.595, c1: 0.45, roof: 1.38, ws: 0.6, bw: 0.35, cabinW: 0.88, chrome: false, ...S80 },
  // 2024 bridge cars (inferred L): high belt line, short hood, steep tail, no chrome, no badges.
  suv20: { sill: 0.3, noseY: 0.95, hoodY: 1.0, belt: 1.08, deckY: 1.1, tailY: 1.0, c0: -1.9, c1: 0.6, roof: 1.65, ws: 0.55, bw: 0.12, cabinW: 0.88, chrome: false, ...S20 },
  hatch20: { sill: 0.28, noseY: 0.78, hoodY: 0.86, belt: 0.95, deckY: 0.97, tailY: 0.9, c0: -1.6, c1: 0.5, roof: 1.47, ws: 0.55, bw: 0.12, cabinW: 0.88, chrome: false, ...S20 },
};

const C = { chrome: 0xd8d8d4, black: 0x1c1c1c, grille: 0x2a2a28, lamp: 0xf2efe6, tail: 0x8a1a14, sign: 0xe8e2d0, under: 0x151515, cabin: 0x3a3632, seat: 0x6a5a4c };

/** Non-indexed copy of `g` (disposing `g`), without UVs, every vertex coloured `hex`. Shared with src/traffic/animals.ts. */
export function colored(g: THREE.BufferGeometry, hex: number) {
  const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const c = new THREE.Color(hex), a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return n;
}
const boxAt = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
const cylX = (r: number, len: number, x: number, y: number, z: number, seg: number) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2).translate(x, y, z);
function merge(list: THREE.BufferGeometry[]) {
  const flat = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose(); n.deleteAttribute('uv'); return n; });
  const m = mergeGeometries(flat, false)!; flat.forEach((g) => g.dispose()); return m;
}

/**
 * Driver seat (model frame): hip point [x, y, z] of a left-hand-drive driver, a third of the wheelbase behind the front
 * axle (vans: just ahead of the cargo box), `y` the seated hip height — on the cushion, low enough that a seated figure's
 * head clears the roof lining (ROOF_CLEAR). Shared by the load plan (the driver's `at`) and the 'hi' cabin (seat, wheel).
 */
export const ROOF_CLEAR = 0.07, DRIVER_HEAD = 0.8, STEER_REACH = 0.45, STEER_UP = 0.36;
export function driverSeat(model: CarModel): [number, number, number] {
  const d = DIMS[model], s = SILHOUETTES[model];
  const x = Math.max(d.wheelbase / 2 - 0.62 * d.wheelbase, s.glass0 !== undefined ? s.glass0 + 0.35 : -Infinity);
  const cushion = s.vintage ? s.sill + 0.45 : Math.max(s.sill + 0.22, s.belt - 0.3);   // the belt no more than 0.3 m above the hip (a van sits high)
  return [x, Math.min(cushion, s.roof - ROOF_CLEAR - DRIVER_HEAD), -0.2 * d.width];
}
/** The steering wheel's centre (model frame): STEER_REACH ahead of the driver's hip, STEER_UP above it. */
export function steeringWheel(model: CarModel): [number, number, number] {
  const [x, y, z] = driverSeat(model);
  return [x + STEER_REACH, y + STEER_UP, z];
}
/**
 * Seat backs, the belt-line cover (the cabin floor seen through the glass), dash and steering wheel of a hollow cabin.
 * Seat backs are thin, warm upholstery (not black), stop well below the window tops and part in the middle (SEAT_GAP),
 * so from behind the rear window shows the cabin, the gap between the backs and the drivers' heads, not a dark box.
 */
export const SEAT_BACK_MAX = 0.22, SEAT_GAP = 0.14;
export function interior(model: CarModel, x0: number, x1: number, cw: number, belt: number, lining: number, back2: boolean): THREE.BufferGeometry[] {
  const [sx, , sz] = driverSeat(model), [wx, wy, wz] = steeringWheel(model), hb = Math.min(SEAT_BACK_MAX, lining - belt - 0.2);   // up to the shoulder blades, well below the windows' top
  const half = (cw - 0.12 - SEAT_GAP) / 2;
  const seatBack = (x: number) => [-1, 1].map((side) => colored(new THREE.BoxGeometry(0.07, hb, half).translate(0, hb / 2, 0).rotateZ(0.18).translate(x, belt - 0.02, side * (SEAT_GAP + half) / 2), C.seat));
  const out = [
    colored(boxAt(x1 - x0, 0.03, cw - 0.06, (x0 + x1) / 2, belt - 0.005, 0), C.cabin),            // cabin floor at the belt
    colored(boxAt(0.22, 0.1, cw - 0.08, x1 - 0.13, belt + 0.05, 0), C.cabin),                        // dash under the windshield
    ...seatBack(sx - 0.3),
    colored(new THREE.TorusGeometry(0.18, 0.018, 4, 10).rotateY(Math.PI / 2).rotateZ(-0.45).translate(wx, wy, wz), C.black),   // steering wheel
  ];
  if (back2 && sx - 1.05 > x0 + 0.15) out.push(...seatBack(sx - 1.05));                             // rear bench
  return out;
}

/** Undercarriage bottom (m above the ground): it hides a low driver's shins between the wheels. */
export const UNDER_Y = 0.12;
const RT = 0.06;   // roof thickness: seat backs and people stay this far under the roof line
/** Indexed pieces with the same attributes → one indexed geometry (the pieces are disposed). */
function join(list: THREE.BufferGeometry[]) { const m = mergeGeometries(list, false)!; list.forEach((g) => g.dispose()); return m; }

/**
 * A modern car: the lofted shell (carBody: body, cabin, cut glass, arches), the hollow cabin's seats, dash and wheel on
 * 'hi' (spec 4c §5: the drivers' upper bodies show through the glass), and its trim: on 'hi' the details of Look §8
 * (carDetails), on 'lo' (the bridge, far away) plain bars, lamps and a grille refitted to the tapered ends.
 */
function modern(model: CarModel, detail: Detail) {
  const d = DIMS[model], s = SILHOUETTES[model], k = shape3d(s), wb2 = d.wheelbase / 2, xn = wb2 + d.front, xt = -(wb2 + rearOverhang(d));
  const R = d.wheelR + 0.05, shell = buildShell(d, s, detail), van = s.glass0 !== undefined, hi = detail === 'hi';
  const [x0, x1] = cabinRoom(d, s);
  const darkParts = [
    ...shell.dark,
    colored(boxAt(d.wheelbase - 2 * R, Math.max(0.05, s.sill - UNDER_Y), d.width * 0.8, 0, (s.sill + UNDER_Y) / 2, 0), C.under),
    ...(hi ? interior(model, x0, x1, d.width * s.cabinW, s.belt, s.roof - RT, !van) : []),
  ];
  const trimParts = [...shell.trim];
  if (hi) {
    const det = buildDetails(model, d, s, shell);
    trimParts.push(...det.trim); darkParts.push(...det.dark);
  } else {
    // The nose and the tail are tapered and round: bars, lamps and lights keep to the flat of each end and reach back into the body.
    const end = Math.min(0.14, Math.max(0.03, 0.9 * k.corner)), wN = d.width / 2 * k.noseTaper, wT = d.width / 2 * k.tailTaper;
    const bumper = s.chrome ? C.chrome : C.black, seg = 6, ly = s.noseY - 0.14, lz = Math.min(d.width / 2 - 0.26, wN - 0.1), tz = Math.min(d.width / 2 - 0.26, wT - end - 0.09);
    trimParts.push(
      colored(boxAt(0.1, 0.12, 2 * wN - 0.04, xn - 0.03, s.sill + 0.12, 0), bumper),
      colored(boxAt(0.1, 0.12, 2 * wT - 0.04, xt + 0.03, s.sill + 0.12, 0), bumper),
      ...[-1, 1].map((side) => colored(cylX(0.085, 0.04 + end, xn + 0.005 - end / 2, ly, side * lz, seg), C.chrome)),
    );
    darkParts.push(
      colored(boxAt(0.03, Math.max(0.08, s.noseY - s.sill - 0.3), d.width - 0.7, xn - 0.005, (s.noseY + s.sill + 0.2) / 2, 0), C.grille),
      ...[-1, 1].map((side) => colored(boxAt(0.03 + end, 0.12, 0.28, xt - 0.005 + end / 2, s.tailY - 0.12, side * tz), C.tail)),
      ...[-1, 1].map((side) => colored(cylX(0.075, 0.03, xn + 0.02, ly, side * lz, seg), C.lamp)),
    );
  }
  if (s.sign) darkParts.push(colored(boxAt(0.55, 0.16, 0.28, (s.c0 + s.c1) / 2, s.roof + k.crown + 0.07, 0), C.sign));
  if (s.mast) darkParts.push(colored(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 5).translate(s.c0 + 0.4, s.roof + 0.15, -d.width * 0.3), C.black));
  return { paint: join(shell.paint), glass: join(shell.glass), trim: merge(trimParts), dark: merge(darkParts) };
}

/**
 * The four meshes of a car. The paint's `color` attribute is its dust (white = clean; the instance colour is the paint).
 * Every car comes with its normals: the modern lofts (carBody, carDetails) and the vintage Model T and A (carVintage).
 */
export function buildCar(model: CarModel, detail: Detail): Record<CarPart, THREE.BufferGeometry> {
  const s = SILHOUETTES[model];
  return s.vintage ? buildVintage(model as 'modelT' | 'modelA', detail) : modern(model, detail);
}

/** The glass material's colour (materials.ts); a far car's merged mesh bakes it into its panes. */
export const GLASS_TINT = 0x1a2226;
/**
 * A far car in one mesh (ruling P4: one draw call per model): the four parts of a `lo` car merged, indexed, with position,
 * normal, `color` (glass, trim and dark baked in; the paint white) and `tintable` (1 on the paint only), for the 'carLo'
 * material (applyTintMask: the instance colour is the paint). The parts are not disposed.
 */
export function mergeCarLo(parts: Record<CarPart, THREE.BufferGeometry>): THREE.BufferGeometry {
  const glass = new THREE.Color(GLASS_TINT), list = CAR_PARTS.map((p) => {
    const src = parts[p], n = src.attributes.position.count, g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position.clone());
    if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
    const col = new Float32Array(n * 3), srcCol = src.attributes.color;
    if (p !== 'paint' && p !== 'glass' && !srcCol) throw new Error(`mergeCarLo: part "${p}" has no colour attribute`);
    for (let i = 0; i < n; i++) {
      if (p === 'paint') col.fill(1, i * 3, i * 3 + 3);
      else if (p === 'glass') { col[i * 3] = glass.r; col[i * 3 + 1] = glass.g; col[i * 3 + 2] = glass.b; }
      else { col[i * 3] = srcCol.getX(i); col[i * 3 + 1] = srcCol.getY(i); col[i * 3 + 2] = srcCol.getZ(i); }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('tintable', new THREE.BufferAttribute(new Float32Array(n).fill(p === 'paint' ? 1 : 0), 1));
    g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i));
    if (!src.attributes.normal) g.computeVertexNormals();
    return g;
  });
  return join(list);
}

/** The four wheel positions (front/rear × right/left): model-local x and z signs. */
const WHEEL_SIGNS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const _wm = new THREE.Matrix4(), _ws = new THREE.Matrix4();
/**
 * World matrix of wheel `k` (0–3) of a car with sizes `d` whose body matrix is `body`, rolled by `dist` m. For the
 * unit wheel (buildWheel). Shared by the ferry load and the bridge traffic. Allocation-free.
 */
export function wheelMatrix(d: MoverDims, k: number, dist: number, body: THREE.Matrix4, out: THREE.Matrix4): THREE.Matrix4 {
  const [sx, sz] = WHEEL_SIGNS[k];
  _wm.makeRotationZ(-dist / d.wheelR).premultiply(_ws.makeScale(d.wheelR, d.wheelR, d.wheelR)).setPosition((sx * d.wheelbase) / 2, d.wheelR, sz * d.track);
  return out.multiplyMatrices(body, _wm);
}
