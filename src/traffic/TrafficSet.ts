import * as THREE from 'three';
import type { CrewSet } from '../ancon/CrewSet';
import type { VesselPose } from '../ancon/pose';
import type { CarModel, LegRule } from '../data/eras';
import { CAR_CAP, CAR_MOVING, soundTaps } from '../sound/taps';
import { dressFigure, type FigureLook } from '../people/palettes';
import { createFigurePose, poseFigure, segmentMatrix, sitHipHeight, type Body, type FigurePose, type PoseInput, type V3 } from '../people/rig';
import { ANIMAL_BONES, ANIMAL_COLORS, ANIMAL_SLOTS, buildAnimal, buildBicycle, buildCart, buildCartWheel, legMatrices, OXEN_Z, oxenCentreX, type Species } from './animals';
import { isFar } from '../shape/lod';
import { applySkin, BoneTexture, skinnedMesh } from '../shape/skin';
import { buildCar, buildWheel, CAR_PARTS, mergeCarLo, ROOF_CLEAR, SILHOUETTES, STEER_REACH, STEER_UP, wheelMatrix, type CarPart } from './carKit';
import type { DockEnv } from './env';
import { trafficMaterials, type TrafficMaterialId } from './materials';
import { WALL_BLACK, WALL_WHITE, WHITE_WALL } from './wheels';
import { DIMS, isCar, type MoverKind } from './models';
import { createMoverFrame, moverFrame, type MoverFrame } from './motion';
import type { LegCache } from './schedule';

/**
 * Animals (Look §8): one skinned mesh per species ('ox', 'horse'): every animal is a row of the species' BoneTexture (body
 * and eight leg bones, coat tint in colour slot 0), drawn by one instanced mesh with its own skinned hide material.
 * Wheels: 'wheel' (disc) under the modern cars, 'wheelSpoke' under the Model T and A: one spoked mesh per era, wire if the
 * era has a Model A, else wood (L).
 * Far cars (Look §4, ruling P4): one merged `${model}:lo` mesh per model and 'wheelLo' (disc, the era's rim colour) under them.
 */
export type MeshKey = `${CarModel}:${CarPart}` | `${CarModel}:lo` | 'wheel' | 'wheelSpoke' | 'wheelLo' | Species
  | 'cart:oxCart' | 'cart:caneCart' | 'cartWheel' | 'bicycle';

const modelsOf = (rules: readonly LegRule[]) => {
  const s = new Set<MoverKind>();
  for (const r of rules) { r.fixed.forEach((m) => s.add(m)); if (r.cars > r.fixed.length) r.pool.forEach((m) => s.add(m)); if (r.animal) s.add(r.animal); if (r.bicycles) s.add('bicycle'); }
  return s;
};
export const PEOPLE_PER_LEG = (rules: readonly LegRule[]) => Math.max(0, ...rules.map((r) => r.cars + r.bicycles + (r.animal ? 1 : 0)));
/** Figure slots: 3 legs (n − 1, n, n + 1) × the most people any leg carries. Men in period dress (drivers, carters and horse leaders of the time, inferred L). */
export function trafficLooks(env: DockEnv): FigureLook[] {
  const n = 3 * PEOPLE_PER_LEG(env.era.ancon.load.value);
  return Array.from({ length: n }, (_, k) => dressFigure(env.spec.clothing, Number(env.era.id) * 331 + k * 7 + 5, false));
}

const HALF_PI = Math.PI / 2, STRIDE = 1.1, GLASS_ORDER = 2;
/** Speed (m/s) at which an animal's gait reaches full amplitude; below it the legs ease toward standing. */
const GAIT_FULL = 0.4;
/** Per car model, its part mesh keys in CAR_PARTS order (no string building per frame). */
const CAR_KEYS = {} as Record<CarModel, MeshKey[]>;
for (const m of ['modelT', 'modelA', 'sedan50', 'publico', 'sedan70', 'wagon70', 'tvVan', 'sedan80', 'compact80', 'suv20', 'hatch20'] as const) CAR_KEYS[m] = CAR_PARTS.map((p) => `${m}:${p}` as MeshKey);
const LO_KEY = {} as Record<CarModel, MeshKey>;
for (const m of Object.keys(CAR_KEYS) as CarModel[]) LO_KEY[m] = `${m}:lo`;
/** A clock step longer than this (s) is a seek, not play (the fastest play is 8× at the 0.1 s frame cap): near / far restarts. */
const SEEK_S = 1;
const CART_KEY = { oxCart: 'cart:oxCart', caneCart: 'cart:caneCart' } as const;
const WHEEL_KEY = {} as Record<CarModel, MeshKey>;
for (const m of Object.keys(CAR_KEYS) as CarModel[]) WHEEL_KEY[m] = SILHOUETTES[m].vintage ? 'wheelSpoke' : 'wheel';
const OXEN_SIDES = [OXEN_Z, -OXEN_Z] as const;
const _w = new THREE.Matrix4(), _p = new THREE.Matrix4(), _q = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _rot = new THREE.Matrix4().makeRotationY(HALF_PI);   // figure +Z (forward) → model +X
const _legs = Array.from({ length: 8 }, () => new THREE.Matrix4()), _id = new THREE.Matrix4();
const _c = new THREE.Color();
/**
 * Scratch hand targets (figure-local): steering wheel grips (y set per driver); the handlebar grip for a walker on the
 * bicycle's left (right hand, BAR_R) or right (left hand, BAR_L; the side flips with travel, plan.ts); goad ends (world).
 */
const WL: V3 = [0.17, 0, 0.45], WR: V3 = [-0.17, 0, 0.45], BAR_R: V3 = [-0.21, 0.98, 0.14], BAR_L: V3 = [0.21, 0.98, 0.14], GA: V3 = [0, 0, 0], GB: V3 = [0, 0, 0];

/**
 * Feet-plane height (model frame) of a seated driver whose hip joint is `hip` above its feet: hip on the seat point
 * `seatY` (carKit driverSeat), lowered only as far as its head needs to clear the roof lining by ROOF_CLEAR (a tall
 * driver in a low 1970s–80s car sinks into the cushion; the shins, below the belt, pass into the body, the
 * undercarriage and the deck). `headTop`: posed, figure-local.
 */
export function driverFeetY(kind: CarModel, seatY: number, hip: number, headTop: number): number {
  return Math.min(seatY - hip, SILHOUETTES[kind].roof - ROOF_CLEAR - headTop);
}
/** A driver's shins reach forward into the footwell (rad from upright, PoseInput.legFwd), so the feet stay up in the body. */
export const DRIVER_LEGS = 1.2;
/**
 * Poses a driver seated at `at` (model frame, driverSeat) in car `kind`, hands on the steering wheel's rim (the grips
 * ±0.17 m either side of its centre), and returns the feet-plane height (driverFeetY). `input` and `fp` are reused.
 */
export function seatDriver(kind: CarModel, at: readonly number[], body: Body, input: PoseInput, fp: FigurePose): number {
  const hip = sitHipHeight(body, DRIVER_LEGS), wheelY = at[1] + STEER_UP;
  input.kind = 'sit'; input.phase = 0; input.handL = WL; input.handR = WR; input.legFwd = DRIVER_LEGS;
  WL[2] = WR[2] = STEER_REACH; WL[1] = WR[1] = wheelY - (at[1] - hip);
  poseFigure(body, input, fp);
  const y = driverFeetY(kind, at[1], hip, fp.headTop);
  if (y < at[1] - hip - 1e-6) { WL[1] = WR[1] = wheelY - y; poseFigure(body, input, fp); }   // lowered: hands still on the wheel
  return y;
}

interface Slot { key: MeshKey; mesh: THREE.InstancedMesh; used: number; skin?: BoneTexture }

/**
 * The ferry load of one era: instanced meshes per model part (created only for the kinds the era uses),
 * written every frame for legs n − 1, n, n + 1 from moverFrame; drivers and attendants go into the crew's figure
 * batch (extra slots). World space, like the crew. Allocation-free per frame.
 */
export class TrafficSet {
  readonly group = new THREE.Group();
  private readonly slots = new Map<MeshKey, Slot>();
  private readonly list: Slot[] = [];
  private readonly frames: MoverFrame[];
  private readonly bodies: Body[];
  private readonly poses: FigurePose[];
  private readonly inputs: PoseInput[];
  private readonly perLeg: number;
  private readonly geos: THREE.BufferGeometry[] = [];
  /** Per species drawn: its bone texture, skinned hide material and slot (one row per animal). Made and disposed here. */
  private readonly skins: Partial<Record<Species, { tex: BoneTexture; mat: THREE.Material; slot: Slot }>> = {};
  /** Per mover slot (leg mod 3 × perLeg + mover): 1 while the car is drawn far (isFar). Made once. */
  private readonly far: Uint8Array;
  /** The leg each of the three slot blocks last held (a new leg starts near / far afresh). */
  private readonly legOf = new Int32Array(3).fill(-0x7fffffff);
  private lastClock = NaN;

  constructor(private readonly env: DockEnv, private readonly cache: LegCache, private readonly crew: CrewSet, castShadow: boolean) {
    const rules = env.era.ancon.load.value, kinds = modelsOf(rules);
    this.perLeg = PEOPLE_PER_LEG(rules);
    const maxOf = (k: MoverKind) => Math.max(0, ...rules.map((r) => (r.animal === k ? 1 : k === 'bicycle' ? r.bicycles : isCar(k) ? r.fixed.filter((m) => m === k).length + (r.pool.includes(k as CarModel) ? r.cars - r.fixed.length : 0) : 0)));
    const add = (key: MeshKey, geo: THREE.BufferGeometry, mat: TrafficMaterialId, cap: number) => {
      if (cap <= 0) return;
      const mesh = new THREE.InstancedMesh(geo, trafficMaterials()[mat], cap);
      mesh.name = key; mesh.castShadow = castShadow && mat !== 'glass'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
      if (mat === 'glass') mesh.renderOrder = GLASS_ORDER;   // see-through panes after the opaque load and its people
      const slot = { key, mesh, used: 0 };
      this.slots.set(key, slot); this.list.push(slot); this.group.add(mesh); this.geos.push(geo);
    };
    const wheelCap = { wheel: 0, wheelSpoke: 0 };
    for (const k of kinds) if (isCar(k)) {
      const g = buildCar(k, 'hi'), cap = 3 * maxOf(k);
      wheelCap[WHEEL_KEY[k] as keyof typeof wheelCap] += cap;
      for (const p of CAR_PARTS) add(`${k}:${p}`, g[p], p, cap);
      const lo = buildCar(k, 'lo');
      add(LO_KEY[k as CarModel], mergeCarLo(lo), 'carLo', cap);
      for (const p of CAR_PARTS) lo[p].dispose();
    }
    // No cars of a kind: no wheel geometry to build or leak. The eras do not mix vintage and modern cars.
    const spokes = kinds.has('modelA') ? 'wire' : 'wood';
    if (wheelCap.wheel) add('wheel', buildWheel('hi'), 'wheel', 4 * wheelCap.wheel);
    if (wheelCap.wheelSpoke) add('wheelSpoke', buildWheel('hi', spokes), 'wheel', 4 * wheelCap.wheelSpoke);
    if (wheelCap.wheel + wheelCap.wheelSpoke) add('wheelLo', buildWheel('lo', wheelCap.wheelSpoke ? spokes : 'disc'), 'wheel', 4 * (wheelCap.wheel + wheelCap.wheelSpoke));
    const carts = (kinds.has('oxCart') ? 3 : 0) + (kinds.has('caneCart') ? 3 : 0);
    const animal = (sp: Species, cap: number) => {
      const tex = new BoneTexture(cap, { bones: ANIMAL_BONES, colors: ANIMAL_SLOTS }), mat = trafficMaterials().hide.clone();
      mat.vertexColors = false;   // colours come from the bone texture's slots
      mat.customProgramCacheKey = () => 'ancon-hide';
      applySkin(mat, tex);
      for (let r = 0; r < cap; r++) ANIMAL_COLORS[sp].forEach((hex, c) => tex.setColor(r, c + 1, hex));
      const geo = buildAnimal(sp), mesh = skinnedMesh(geo, mat, tex, cap);
      mesh.name = sp; mesh.castShadow = castShadow; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false;
      const slot: Slot = { key: sp, mesh, used: 0, skin: tex };
      this.slots.set(sp, slot); this.list.push(slot); this.group.add(mesh); this.geos.push(geo);
      this.skins[sp] = { tex, mat, slot };
    };
    if (carts) {
      animal('ox', 2 * carts);
      add('cartWheel', buildCartWheel(), 'wood', 2 * carts);
    }
    if (kinds.has('oxCart')) add('cart:oxCart', buildCart('oxCart'), 'wood', 3);
    if (kinds.has('caneCart')) add('cart:caneCart', buildCart('caneCart'), 'wood', 3);
    if (kinds.has('horse')) animal('horse', 3);
    if (kinds.has('bicycle')) add('bicycle', buildBicycle(), 'bike', 3 * maxOf('bicycle'));
    const looks = trafficLooks(env);
    this.frames = Array.from({ length: 3 * Math.max(1, this.perLeg) }, createMoverFrame);
    this.far = new Uint8Array(this.frames.length);
    this.bodies = looks.map((l) => ({ height: l.height, build: l.build, dress: l.dress }));
    this.poses = looks.map(createFigurePose);
    this.inputs = looks.map((): PoseInput => ({ kind: 'stand', phase: 0, t: 0, seed: 0 }));
  }

  private put(key: MeshKey, m: THREE.Matrix4, color?: number) {
    const slot = this.slots.get(key)!;
    slot.mesh.setMatrixAt(slot.used, m);
    if (color !== undefined) slot.mesh.setColorAt(slot.used, _c.setHex(color));
    slot.used++;
  }

  /** One animal at `world` (its own frame: hooves on y = 0, +X forward): body and leg bones into the next row, coat tint in slot 0. */
  private animal(sp: Species, world: THREE.Matrix4, dist: number, gait: number, coat: number) {
    const s = this.skins[sp]!, row = s.slot.used++;
    s.tex.setBone(row, 0, world, _id.elements, 0);
    legMatrices(sp, dist, gait, _id, _legs);
    for (let i = 0; i < 8; i++) s.tex.setBone(row, 1 + i, world, _legs[i].elements, 0);
    s.tex.setColor(row, 0, coat);
  }

  /**
   * Writes legs n − 1, n, n + 1 at `pose`. With `eye` (the main camera's world position) a car farther than LOD_NEAR is
   * drawn in its far mesh (isFar, with hysteresis per mover); without it every car is drawn near.
   */
  update(pose: VesselPose, eye?: THREE.Vector3) {
    for (let i = 0; i < this.list.length; i++) this.list[i].used = 0;
    const tc = soundTaps.cars; tc.n = 0;
    const n = pose.state.legIndex, clock = pose.clock, far = this.far;
    if (!eye || !(Math.abs(clock - this.lastClock) <= SEEK_S)) far.fill(0);   // no eye, a seek or the first frame
    this.lastClock = clock;
    let fi = 0;
    for (let dl = -1; dl <= 1; dl++) {
      const leg = n + dl, movers = this.cache.get(leg).movers, block = ((leg % 3) + 3) % 3, slot0 = block * this.perLeg;
      if (this.legOf[block] !== leg) {   // a new leg takes the block: once per leg, check it fits its slots
        if (movers.length > this.perLeg) throw new Error(`TrafficSet: leg ${leg} has ${movers.length} movers, more than the ${this.perLeg} slots per leg`);
        far.fill(0, slot0, slot0 + this.perLeg); this.legOf[block] = leg;
      }
      let person = 0;
      for (let j = 0; j < movers.length; j++) {
        const s = movers[j], fr = moverFrame(s, this.env, clock, pose, this.frames[fi++]), m = s.m, d = m.dims;
        for (let q = 0; q < m.people.length; q++) {
          const k = slot0 + person++, p = m.people[q];
          if (!fr.visible) { this.crew.hideExtra(k); continue; }
          this.person(k, fr, p.role, p.at, p.goad, m.kind);
        }
        if (!fr.visible) continue;
        const gait = Math.min(1, Math.max(0, fr.speed / GAIT_FULL));
        if (isCar(m.kind)) {
          if (fr.speed > CAR_MOVING && tc.n < CAR_CAP) {
            const k = tc.n++; tc.pos[k * 3] = fr.front.x; tc.pos[k * 3 + 1] = fr.front.y; tc.pos[k * 3 + 2] = fr.front.z; tc.speed[k] = fr.speed;
          }
          const wall = WHITE_WALL.has(m.kind) ? WALL_WHITE : WALL_BLACK;   // the sidewall band's tint (applyTintMask)
          let wk = WHEEL_KEY[m.kind];
          if (eye) {
            const e = fr.matrix.elements, f = slot0 + j;
            far[f] = isFar(Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z), far[f] === 1) ? 1 : 0;
          }
          if (far[slot0 + j]) { this.put(LO_KEY[m.kind], fr.matrix, m.paint); wk = 'wheelLo'; }
          else {
            const keys = CAR_KEYS[m.kind];
            for (let i = 0; i < keys.length; i++) this.put(keys[i], fr.matrix, i === 0 ? m.paint : undefined);   // CAR_PARTS[0] is 'paint'
          }
          for (let w = 0; w < 4; w++) this.put(wk, wheelMatrix(d, w, fr.dist, fr.matrix, _p), wall);
        } else if (m.kind === 'oxCart' || m.kind === 'caneCart') {
          this.put(CART_KEY[m.kind], fr.matrix);
          for (let o = 0; o < 2; o++) {
            _w.makeTranslation(oxenCentreX(m.kind), 0, OXEN_SIDES[o]); _p.multiplyMatrices(fr.matrix, _w);
            this.animal('ox', _p, fr.dist, gait, m.paint);
          }
          const spin = fr.dist / d.wheelR;
          for (let o = 0; o < 2; o++) {
            _w.makeRotationZ(-spin).premultiply(_q.makeScale(d.wheelR, d.wheelR, 1)).setPosition(-d.wheelbase / 2, d.wheelR, o === 0 ? d.track : -d.track);
            this.put('cartWheel', _p.multiplyMatrices(fr.matrix, _w));
          }
        } else if (m.kind === 'horse') {
          this.animal('horse', fr.matrix, fr.dist, gait, m.paint);
        } else if (m.kind === 'bicycle') this.put('bicycle', fr.matrix, m.paint);
      }
      for (let k = slot0 + person; k < slot0 + this.perLeg; k++) this.crew.hideExtra(k);
    }
    for (let i = 0; i < this.list.length; i++) {
      const { mesh, used, skin } = this.list[i];
      mesh.count = used; mesh.visible = used > 0;
      if (skin) { if (used) skin.commit(); continue; }   // identity instance matrices; the rows carry the pose
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** A driver (seated in the model at `at`) or an attendant on foot (standing at `at`, facing forward). */
  private person(k: number, fr: MoverFrame, role: 'driver' | 'attendant', at: [number, number, number], goad: boolean, kind: MoverKind) {
    const body = this.bodies[k], fp = this.poses[k], input = this.inputs[k];
    input.t = fr.dist; input.seed = k; input.handL = undefined; input.handR = undefined; input.legFwd = undefined;
    if (role === 'driver') {
      _w.makeTranslation(at[0], isCar(kind) ? seatDriver(kind, at, body, input, fp) : at[1], at[2]).multiply(_rot);
    } else {
      input.kind = fr.speed > 0.05 ? 'walk' : 'stand'; input.phase = (fr.dist / STRIDE) % 1;
      if (kind === 'bicycle') { if (at[2] > 0) input.handL = BAR_L; else input.handR = BAR_R; }   // the hand on the bicycle's side
      poseFigure(body, input, fp);
      _w.makeTranslation(at[0], 0, at[2]).multiply(_rot);
    }
    _p.multiplyMatrices(fr.matrix, _w);
    let pole: THREE.Matrix4 | undefined;
    if (goad && role === 'attendant') {
      // Goad: from the right hand back toward the oxen's heads (a long thin stick).
      _v.set(fp.handR[0], fp.handR[1], fp.handR[2]).applyMatrix4(_p);
      _v2.set(DIMS[kind].wheelbase / 2 + 0.1, 1.3, 0).applyMatrix4(fr.matrix);
      GA[0] = _v.x; GA[1] = _v.y; GA[2] = _v.z; GB[0] = _v2.x; GB[1] = _v2.y; GB[2] = _v2.z;
      pole = segmentMatrix(GA, GB, 0.6, 0.6, _q);
    }
    this.crew.setExtra(k, _p, fp, pole);
  }

  dispose() {
    soundTaps.cars.n = 0;
    for (const s of this.list) { s.mesh.dispose(); this.group.remove(s.mesh); }
    for (const g of this.geos) g.dispose();
    for (const s of Object.values(this.skins)) { s.tex.dispose(); s.mat.dispose(); (s.slot.mesh.customDepthMaterial as THREE.Material).dispose(); }
  }
}
