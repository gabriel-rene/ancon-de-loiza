// src/people/rig.ts
import * as THREE from 'three';

export type V3 = [number, number, number];
export const PARTS = ['hips', 'torso', 'tail', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'thighR', 'shinR', 'footL', 'footR', 'skirt'] as const;
export type PartName = (typeof PARTS)[number];
export const PART_INDEX = Object.fromEntries(PARTS.map((p, i) => [p, i])) as Record<PartName, number>;
export type PoseKind = 'stand' | 'walk' | 'haul' | 'pole' | 'sit';
/** Seated thigh angle (rad from straight down) — a touch below level, as on a car bench. */
const SIT_SW = 1.45, _SIT = {} as Proportions;
/** Hip joint height above the feet plane when seated: the thigh drops a little, the shin stands upright (or `legFwd` rad forward, PoseInput). Allocation-free. */
export const sitHipHeight = (b: Body, legFwd = 0) => { const P = proportions(b, _SIT); return P.thigh * Math.cos(SIT_SW) + P.shin * Math.cos(legFwd) + P.footH; };
export interface Body { height: number; build: number; dress: boolean }
/**
 * `phase` drives the gait / effort cycle (0–1). `t` (s, default 0) drives idle motion — breathing, weight
 * shift, head turns — and `seed` de-synchronises it between people. Hand targets are figure-local; when
 * given they override the FK arm for any kind. Everything is a pure function of the input.
 */
export interface PoseInput {
  kind: PoseKind; phase: number; lean?: number; handL?: V3; handR?: V3; t?: number; seed?: number;
  /** 'sit' only: shins this far (rad) forward of upright, the legs stretched out as in a car's footwell (default 0: a bench). */
  legFwd?: number;
  /**
   * A blend from the pose kind `from` (mix 0) to `kind` (mix 1, the default): the scalar pose numbers of both kinds (leg
   * swing and knee after the brace / rest fit, sway, lean, pelvis, chest, arm swing, elbow, head, stance) are interpolated
   * and the matrices built once from them. `fromPhase` (default `phase`): the `from` kind's own phase, e.g. a stride held
   * where it stopped. A dress does not blend into or out of 'sit': its thighs and skirt switch at mix ½.
   */
  from?: PoseKind; mix?: number; fromPhase?: number;
  /**
   * With `from`: the `from` pose's hands hang free (no target), so a hand target is the `kind` pose's only and blends in
   * from the free (FK) hand with `mix`. Without it a hand target holds in both poses (a pole carried through the switch).
   */
  fromHandsFree?: boolean;
  /**
   * Figure-local direction of what a hand with a target holds: the rope's tangent, the pole's axis. Its length (≤ 1) is how
   * far the fist has closed round it (1: fully). The hand's X (body.ts GRIP_AXIS: the fist's hollow) turns from the limb's
   * roll toward it, in the sense given (the caller keeps that sense constant, so the hand never flips), by that length
   * times the hand's weight on its target (`mix` while one blends in from a free hand); the grip point stays on the target.
   */
  gripL?: V3; gripR?: V3;
}
export interface FigurePose { parts: Float32Array; handL: V3; handR: V3; headTop: number }
export const createFigurePose = (): FigurePose => ({ parts: new Float32Array(16 * PARTS.length), handL: [0, 0, 0], handR: [0, 0, 0], headTop: 0 });

export interface Proportions {
  H: number; thigh: number; shin: number; footH: number; footLen: number; footW: number; torso: number; neck: number; headR: number;
  upperArm: number; foreArm: number; shoulderHalf: number; hipHalf: number; rUpperArm: number; rForeArm: number; rThigh: number; rShin: number;
  /** Hand: length, half thickness (palm normal), half width; `grip` = wrist → grip-point distance (the IK end). */
  handLen: number; handT: number; handW: number; grip: number;
}
/** Segment lengths and radii (m) for a body; writes into `out` (no allocation when one is passed). */
export function proportions(b: Body, out = {} as Proportions): Proportions {
  const H = b.height, w = b.build;
  out.H = H; out.thigh = 0.245 * H; out.shin = 0.245 * H; out.footH = 0.04 * H; out.footLen = 0.15 * H; out.footW = 0.06 * H * w;
  out.torso = 0.3 * H; out.neck = 0.035 * H; out.headR = 0.06 * H; out.upperArm = 0.175 * H; out.foreArm = 0.2 * H;
  out.shoulderHalf = 0.12 * H * w; out.hipHalf = 0.055 * H * w;
  out.rUpperArm = 0.028 * H * w; out.rForeArm = 0.024 * H * w; out.rThigh = 0.05 * H * w; out.rShin = 0.034 * H * w;
  out.handLen = 0.1 * H; out.handT = 0.013 * H * w; out.handW = 0.026 * H * w; out.grip = 0.05 * H;
  return out;
}
/** Foot geometry frame (footLen / footH units, origin at the ankle): sole at y = −1, heel and toe z. */
export const FOOT_HEEL_Z = -0.28, FOOT_TOE_Z = 0.72;
/** Neck length below the head centre, in head radii (head + neck are one geometry). */
export const NECK_DEPTH = 1.9;
/** Shirt tail: radius (× shoulderHalf), hem depth below the hip joint (× H), and its geometry's z-radius at the hem. */
export const TAIL_R = 0.9, TAIL_LEN = 0.06, TAIL_Z = 0.86;

const DOWN = new THREE.Vector3(0, -1, 0);
const _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _rx = new THREE.Vector3(), _ry = new THREE.Vector3(), _rz = new THREE.Vector3();
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _e = new THREE.Euler();
const _qPelvis = new THREE.Quaternion(), _qChest = new THREE.Quaternion(), _qHead = new THREE.Quaternion(), _qFoot = new THREE.Quaternion();
/** A matrix with all 16 elements 0 — hides an instance / a part (makeScale(0,0,0) would keep element 15 = 1). Frozen. */
export const ZERO_MATRIX = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
Object.freeze(ZERO_MATRIX.elements);

/**
 * Matrix taking a unit segment geometry (y 0 → −1, radius 1) onto from → to with radii rx, rz. With `ref`, the segment's local X axis is
 * `ref` made perpendicular to the segment (so two segments of one limb given the same ref share one roll about the limb's axis);
 * without it, or when `ref` is parallel to the segment, the roll is whatever `setFromUnitVectors(DOWN, d)` gives. No allocation.
 */
export function segmentMatrix(from: V3, to: V3, rx: number, rz: number, out: THREE.Matrix4, ref?: V3): THREE.Matrix4 {
  _d.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const len = _d.length();
  if (len < 1e-9) _q.identity(); else _q.setFromUnitVectors(DOWN, _d.multiplyScalar(1 / len));
  if (ref && len >= 1e-9) {
    // X = ref − (ref·d) d, normalised; Y = −d (the segment runs along local −Y); Z = X × Y.
    const k = ref[0] * _d.x + ref[1] * _d.y + ref[2] * _d.z;
    _rx.set(ref[0] - k * _d.x, ref[1] - k * _d.y, ref[2] - k * _d.z);
    const xl = _rx.length();
    if (xl > 1e-6) {
      _rx.multiplyScalar(1 / xl);
      _ry.copy(_d).negate();
      _rz.crossVectors(_rx, _ry);
      const h = Math.max(len, 1e-6);
      return out.makeBasis(_rx.multiplyScalar(rx), _ry.multiplyScalar(h), _rz.multiplyScalar(rz)).setPosition(from[0], from[1], from[2]);
    }
  }
  return out.compose(_p.set(from[0], from[1], from[2]), _q, _s.set(rx, Math.max(len, 1e-6), rz));
}

/** Analytic two-bone IK. Writes the middle joint and the end effector; returns false if the target was out of reach (end stretches toward it). */
export function solveTwoBone(root: V3, target: V3, l1: number, l2: number, hint: V3, mid: V3, end: V3): boolean {
  let dx = target[0] - root[0], dy = target[1] - root[1], dz = target[2] - root[2];
  const dist = Math.hypot(dx, dy, dz), lo = Math.abs(l1 - l2) + 1e-6, hi = l1 + l2 - 1e-6;
  const reached = dist >= lo && dist <= hi;
  if (dist < 1e-9) { dx = 0; dy = -1; dz = 0; } else { dx /= dist; dy /= dist; dz /= dist; }
  const D = Math.min(hi, Math.max(lo, dist));
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))), sinA = Math.sqrt(1 - cosA * cosA);
  const hd = hint[0] * dx + hint[1] * dy + hint[2] * dz;
  let hx = hint[0] - dx * hd, hy = hint[1] - dy * hd, hz = hint[2] - dz * hd, hl = Math.hypot(hx, hy, hz);
  if (hl < 1e-9) { hx = -dy; hy = dx; hz = 0; hl = Math.hypot(hx, hy); if (hl < 1e-9) { hx = 1; hy = 0; hl = 1; } }
  hx /= hl; hy /= hl; hz /= hl;
  mid[0] = root[0] + dx * l1 * cosA + hx * l1 * sinA;
  mid[1] = root[1] + dy * l1 * cosA + hy * l1 * sinA;
  mid[2] = root[2] + dz * l1 * cosA + hz * l1 * sinA;
  if (reached) { end[0] = target[0]; end[1] = target[1]; end[2] = target[2]; }
  else { end[0] = root[0] + dx * D; end[1] = root[1] + dy * D; end[2] = root[2] + dz * D; }
  return reached;
}

const TAU = Math.PI * 2, SIDES = [1, -1] as const, _P = {} as Proportions;
const hip: V3 = [0, 0, 0], knee: V3 = [0, 0, 0], ankle: V3 = [0, 0, 0], sh: V3 = [0, 0, 0], el: V3 = [0, 0, 0], hint: V3 = [0, 0, 0];
const wrist: V3 = [0, 0, 0], tip: V3 = [0, 0, 0];
const _elF: V3 = [0, 0, 0], _handF: V3 = [0, 0, 0], _elI: V3 = [0, 0, 0], _handI: V3 = [0, 0, 0], _tgt: V3 = [0, 0, 0];
/** Per side (index 0 = left, 1 = right): the hip joint's offset from the pelvis centre, reused every call. */
const HDY = [0, 0], HDZ = [0, 0], HDX = [0, 0];
/** Per leg: hip, knee, ankle (x, y, z) — for fitting the skirt round the whole leg. */
const LEG = new Float64Array(18);
/** Skirt geometry's z-radius profile at depth t (0 top … 1 hem), in hem radii, less its folds (see geometry.ts). */
export const skirtZ = (t: number) => (0.55 + 0.45 * t) * (0.62 + 0.38 * t) * 0.96;
/** …and its x-radius profile. */
export const skirtX = (t: number) => (0.55 + 0.45 * t) * 0.96;
/**
 * The depth of the skirt (0 top … 1 hem) that sits at the knees of a seated figure: above it the cloth lies over the lap
 * (the body mesh blends that much of the skirt's skin toward `hips`), below it the skirt hangs down the shins.
 */
export const SKIRT_LAP = 0.45;

/** Share of the fallback axis in a limb's roll reference: enough that it never vanishes, too little to tilt it measurably off the bend-plane normal. */
const REF_FALLBACK = 1e-4;
const _ref: V3 = [0, 0, 0], _fb: V3 = [0, 0, 0], FIGURE_X: V3 = [1, 0, 0];
/**
 * The one roll reference of a two-segment limb (and its hand): the normal of the bend plane (mid − root) × (end − mid), scaled to the sine of the
 * bend and turned to the side of `fb`, so it is continuous as the limb passes through straight; plus a small share of `fb` (unit), which
 * alone defines the roll while the limb is straight. Both segments see the same vector and it lies in neither of them, so their X axes agree.
 */
function limbRef(root: V3, mid: V3, end: V3, l1: number, l2: number, fb: V3, out: V3): V3 {
  const ax = mid[0] - root[0], ay = mid[1] - root[1], az = mid[2] - root[2], bx = end[0] - mid[0], by = end[1] - mid[1], bz = end[2] - mid[2];
  const k = 1 / (l1 * l2);
  const nx = (ay * bz - az * by) * k, ny = (az * bx - ax * bz) * k, nz = (ax * by - ay * bx) * k;
  const sg = nx * fb[0] + ny * fb[1] + nz * fb[2] < 0 ? -1 : 1;
  out[0] = sg * nx + REF_FALLBACK * fb[0]; out[1] = sg * ny + REF_FALLBACK * fb[1]; out[2] = sg * nz + REF_FALLBACK * fb[2];
  return out;
}

/**
 * How far a gripping hand's long axis leans off the forearm against the limb's roll (the wrist deviates sideways) as the
 * rod comes in line with the forearm: GRIP_FLEX × cos² of the rod–forearm angle. 0 with the rod across the forearm (the
 * long axis is then the forearm made perpendicular to the rod); with the rod along it the limb's roll alone sets the long
 * axis, so the hand never spins round the rod as the forearm swings through its line. It vanishes only for a hand turned
 * half round from the limb's roll with the rod about 34° off the forearm. L
 */
const GRIP_FLEX = 1;
/** Share of a gripping hand's turn (from the limb's roll, about the forearm) the forearm takes (it pronates / supinates). */
const FOREARM_TWIST = 0.5;
/** Most a turn can be shared evenly: wrist and elbow then twist TWIST_MAX / 2 each (70°). */
const TWIST_MAX = (140 * Math.PI) / 180;
/**
 * The forearm's turn for a hand turned `th` (rad, −π…π) from the limb's roll: FOREARM_TWIST of it up to TWIST_MAX; past
 * that it eases back to 0 at ±π, where the two senses of the turn meet (a turn of π either way is one pose: the forearm
 * must agree from both sides, so it cannot be ±π/2 there). Beyond TWIST_MAX the wrist takes more than its share.
 */
function forearmTwist(th: number): number {
  const a = Math.abs(th);
  return a <= TWIST_MAX ? FOREARM_TWIST * th : Math.sign(th) * FOREARM_TWIST * TWIST_MAX * (Math.PI - a) / (Math.PI - TWIST_MAX);
}
const _ga: V3 = [0, 0, 0], _fref: V3 = [0, 0, 0], _mh = new THREE.Matrix4();
/**
 * A gripping arm's forearm roll reference (into `fref`) and hand matrix (into `out`), for the arm elbow → grip point `hand`
 * holding a rope or pole along `grip`, the hand's weight on its target `w`:
 * - the hand's X: the forearm's roll (_ref made perpendicular to the forearm) turned toward the grip direction, in the
 *   sense given, by w × |grip| (|grip| ≤ 1: how far the fist has closed), exactly along it at 1;
 * - the forearm's X: FOREARM_TWIST of the way from its roll to the hand's X about the forearm (the wrist takes the rest);
 * - the hand's long axis: the forearm's direction leant toward the forearm's Z by GRIP_FLEX cos² (rod, forearm), made
 *   perpendicular to the hand's X; never zero while the wrist twists < 90° (the rod then never lies in the forearm's
 *   direction / Z plane but along the forearm itself, where the Z term is whole);
 * - the grip point (GRIP_AXIS.at, y −½) exactly on `hand`.
 * No allocation.
 */
function gripArm(P: Proportions, el: V3, hand: V3, grip: V3, w: number, fref: V3, out: THREE.Matrix4): THREE.Matrix4 {
  let ax = hand[0] - el[0], ay = hand[1] - el[1], az = hand[2] - el[2];
  const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
  // The forearm's roll: the limb's reference made perpendicular to the forearm (as segmentMatrix does).
  const k0 = _ref[0] * ax + _ref[1] * ay + _ref[2] * az;
  let x0 = _ref[0] - k0 * ax, y0 = _ref[1] - k0 * ay, z0 = _ref[2] - k0 * az;
  const l0 = Math.hypot(x0, y0, z0) || 1; x0 /= l0; y0 /= l0; z0 /= l0;
  const gl = Math.hypot(grip[0], grip[1], grip[2]);
  const k = gl > 1e-9 ? w * Math.min(1, gl) : 0, gx = gl > 1e-9 ? grip[0] / gl : x0, gy = gl > 1e-9 ? grip[1] / gl : y0, gz = gl > 1e-9 ? grip[2] / gl : z0;
  let x = lerp(x0, gx, k), y = lerp(y0, gy, k), z = lerp(z0, gz, k);
  const xl = Math.hypot(x, y, z);
  if (xl > 1e-6) { x /= xl; y /= xl; z /= xl; } else { x = x0; y = y0; z = z0; }   // (k ½ with the rod exactly against the roll)
  // The long axis: the forearm's direction, less GRIP_FLEX cos² (rod, forearm) of the limb's roll (toward the side the
  // rod runs to, so a hand closing round a rod along the forearm deviates sideways and never turns over), made
  // perpendicular to the hand's X.
  const d = x * ax + y * ay + z * az, mu = GRIP_FLEX * d * Math.abs(d);
  let vx = ax - mu * x0, vy = ay - mu * y0, vz = az - mu * z0;
  const vd = vx * x + vy * y + vz * z;
  vx -= vd * x; vy -= vd * y; vz -= vd * z;
  const bl = Math.hypot(vx, vy, vz) || 1, bx = vx / bl, by = vy / bl, bz = vz / bl;
  // The hand's twist against the untwisted forearm (X x0, Y −a, Z x0 × −a), about the forearm: the twist of the
  // swing–twist split of the rotation between them, 2 atan2(R02 − R20, 1 + trace) with R_ij = forearm axis i · hand axis j.
  // The forearm takes its share of it (forearmTwist), turning about its Y (−a).
  const z0x = -(y0 * az - z0 * ay), z0y = -(z0 * ax - x0 * az), z0z = -(x0 * ay - y0 * ax);   // x0 × (−a)
  const hzx = -(y * bz - z * by), hzy = -(z * bx - x * bz), hzz = -(x * by - y * bx);   // hand Z = X × (−b)
  const r00 = x0 * x + y0 * y + z0 * z, r11 = ax * bx + ay * by + az * bz, r22 = z0x * hzx + z0y * hzy + z0z * hzz;
  const r02 = x0 * hzx + y0 * hzy + z0 * hzz, r20 = z0x * x + z0y * y + z0z * z;
  const phi = forearmTwist(2 * Math.atan2(r02 - r20, 1 + r00 + r11 + r22)), c = Math.cos(phi), sn = Math.sin(phi);
  // (−a) × x0
  const cx = -(ay * z0 - az * y0), cy = -(az * x0 - ax * z0), cz = -(ax * y0 - ay * x0);
  fref[0] = x0 * c + cx * sn; fref[1] = y0 * c + cy * sn; fref[2] = z0 * c + cz * sn;
  _ga[0] = hand[0] - bx * P.grip; _ga[1] = hand[1] - by * P.grip; _ga[2] = hand[2] - bz * P.grip;   // the wrist: GRIP_AXIS.at (y −½ = grip / handLen) on `hand`
  _rx.set(x, y, z); _ry.set(-bx, -by, -bz); _rz.crossVectors(_rx, _ry);
  return out.makeBasis(_rx.multiplyScalar(P.handT), _ry.multiplyScalar(P.handLen), _rz.multiplyScalar(P.handW)).setPosition(_ga[0], _ga[1], _ga[2]);
}

/**
 * The IK arm's elbow direction (into `out`, unit, perpendicular to `d`) for a shoulder → target direction `d` (unit),
 * side `s` (+1 left): a smooth field over every direction but one, straight up from the shoulder, where no hand target
 * goes. It is the field c (1 + p·d) − (c·d)(p + d), p = down, c = ARM_BEND(s): the flow of a constant vector under the
 * stereographic projection from straight up, zero only there (the usual fixed hint, made perpendicular to d, has two zeros,
 * along it and against it, and hand targets pass both: the elbow swung round the arm there). The elbow points back and out
 * from a hanging arm, down and out from one reaching forward, up and back from one reaching down behind. No allocation.
 */
function armBend(d: V3, s: number, out: V3): V3 {
  const cx = ARM_BEND[0] * s, cz = ARM_BEND[2], cd = cx * d[0] + cz * d[2], a = 1 - d[1];
  let x = cx * a - cd * d[0], y = -cd * (d[1] - 1), z = cz * a - cd * d[2];
  const l = Math.hypot(x, y, z);
  if (l > 1e-12) { x /= l; y /= l; z /= l; } else { x = s; y = 0; z = 0; }
  out[0] = x; out[1] = y; out[2] = z;
  return out;
}
/** How far the arm from shoulder `sh` to target `t` reaches out: 0 folded in, 1 from ARM_REACH[1] of its length. */
const reach = (sh: V3, t: V3, P: Proportions) => smooth(ARM_REACH[0], ARM_REACH[1], Math.hypot(t[0] - sh[0], t[1] - sh[1], t[2] - sh[2]) / (P.upperArm + P.foreArm));
/**
 * Reach (share of the arm's length) over which a gripping arm's elbow turns to the rod (gripBend): none with the hand
 * folded in at the shoulder, where the turn would swing the elbow round as the hand passes close by. L
 */
const ARM_REACH: [number, number] = [0.35, 0.6];
/**
 * A gripping arm's elbow turns to the rod: add GRIP_BEND × (rod × d) (the elbow direction that puts the bend plane's normal,
 * the limb's roll, along the rod) to the elbow direction `h` (unit), weighted by the grip (length ≤ 1) and `w` (the caller
 * folds in the arm's reach, ARM_REACH). With GRIP_BEND < 1 the sum never vanishes, so it stays continuous. No allocation.
 */
function gripBend(h: V3, d: V3, grip: V3 | undefined, w: number): V3 {
  if (!grip) return h;
  const gl = Math.hypot(grip[0], grip[1], grip[2]);
  if (gl < 1e-9) return h;
  const tx = (grip[1] * d[2] - grip[2] * d[1]) / gl, ty = (grip[2] * d[0] - grip[0] * d[2]) / gl, tz = (grip[0] * d[1] - grip[1] * d[0]) / gl;
  const k = GRIP_BEND * w * Math.min(1, gl);
  h[0] += k * tx; h[1] += k * ty; h[2] += k * tz;
  return h;
}
/** How far a gripping arm's elbow turns toward the rod (gripBend), < 1. L */
const GRIP_BEND = 0.8;
/** c of armBend's field (x times the side): the elbow of a hanging arm points this way, back and out. L */
const ARM_BEND: V3 = [0.4, 0, -0.5];
const _dir: V3 = [0, 0, 0];

/** Unit direction from a to b (straight down if they meet). */
function toward(a: V3, b: V3, out: V3): V3 {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z);
  if (l < 1e-9) { out[0] = 0; out[1] = -1; out[2] = 0; } else { out[0] = x / l; out[1] = y / l; out[2] = z / l; }
  return out;
}
function put(out: FigurePose, n: PartName, m: THREE.Matrix4) { m.toArray(out.parts, PART_INDEX[n] * 16); }
/** Vertical extent of a leg (thigh swing sw, knee bend k). */
function legExt(P: Proportions, sw: number, k: number) { return P.thigh * Math.cos(sw) + P.shin * Math.cos(sw - k); }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The scalar pose numbers of one kind (resolveKind): what a blend between two kinds interpolates. */
interface KindScalars {
  sway: number; lean: number; pelvisYaw: number; pelvisRoll: number; chestYaw: number; chestRoll: number; armSwing: number; elbow: number;
  headYaw: number; headNod: number; stanceHalf: number;
  /** Per side (0 = left): thigh swing and knee bend, after the brace / rest leg has been fitted to the ground. */
  sw: [number, number]; kn: [number, number];
}
const kindScalars = (): KindScalars => ({ sway: 0, lean: 0, pelvisYaw: 0, pelvisRoll: 0, chestYaw: 0, chestRoll: 0, armSwing: 0, elbow: 0, headYaw: 0, headNod: 0, stanceHalf: 0, sw: [0, 0], kn: [0, 0] });
const _KA = kindScalars(), _KB = kindScalars(), _KM = kindScalars();
/** Pelvis rotation (yaw · roll · 30 % of the lean) into _qPelvis, and the hip joints' offsets from its centre into HDX / HDY / HDZ. */
function pelvis(P: Proportions, k: KindScalars) {
  _qPelvis.setFromEuler(_e.set(0.3 * k.lean, k.pelvisYaw, k.pelvisRoll, 'YZX'));
  for (let i = 0; i < 2; i++) {
    _v.set(SIDES[i] * P.hipHalf, 0, 0).applyQuaternion(_qPelvis);
    HDX[i] = _v.x; HDY[i] = _v.y; HDZ[i] = _v.z;
  }
}
/** The scalar pose numbers of `kind` at `ph` into `o` (the idle motion from input.t / seed). No allocation. */
function resolveKind(body: Body, P: Proportions, kind: PoseKind, ph: number, input: PoseInput, o: KindScalars): KindScalars {
  const H = P.H, c = Math.sin(TAU * ph), t = input.t ?? 0, seed = input.seed ?? 0, SW = o.sw, KN = o.kn;
  o.sway = 0; o.lean = 0.03; o.pelvisYaw = 0; o.pelvisRoll = 0; o.chestYaw = 0; o.chestRoll = 0; o.armSwing = 0; o.elbow = 0.25; o.headYaw = 0; o.headNod = 0;
  // brace: side whose leg straightens (swing) to reach the ground; rest: side whose knee bends to rest its foot on it (−1: none).
  o.stanceHalf = P.hipHalf; let brace = -1, rest = -1;
  SW[0] = 0.04; SW[1] = -0.03; KN[0] = 0.05; KN[1] = 0.05;
  switch (kind) {
    case 'stand': {
      // Contrapposto: weight on one straight leg (seeded side), the free knee relaxed, pelvis dropping on the free side,
      // shoulders counter-tilted; slow weight drift, breathing, head turns.
      const w = (seed & 1) === 0 ? 0 : 1, s = SIDES[w];
      SW[w] = 0.0; KN[w] = 0.02; SW[1 - w] = 0.1; KN[1 - w] = 0.2; rest = 1 - w;
      o.sway = s * (0.012 + 0.003 * Math.sin(TAU * t / 13 + seed)) * H;
      o.pelvisRoll = s * Math.atan2(0.02 * H, 2 * P.hipHalf);
      o.chestRoll = -0.6 * o.pelvisRoll;
      o.stanceHalf = 1.1 * P.hipHalf;
      o.lean = input.lean ?? 0.02;
      o.headYaw = 0.26 * Math.sin(TAU * t / 11 + seed) * (0.6 + 0.4 * Math.sin(TAU * t / 7 + seed * 2.3));
      o.headNod = 0.04 * Math.sin(TAU * t / 9 + seed * 0.7);
      o.elbow = 0.22;
      break;
    }
    case 'walk': {
      const ds = body.dress ? 0.5 : 1, dk = body.dress ? 0.7 : 1;   // a hem limits the stride
      SW[0] = 0.42 * c * ds; SW[1] = -SW[0];
      KN[0] = (0.1 + 0.6 * Math.max(0, Math.sin(TAU * ph + 1.9))) * dk;
      KN[1] = (0.1 + 0.6 * Math.max(0, Math.sin(TAU * ph + 1.9 + Math.PI))) * dk;
      o.pelvisYaw = -0.1 * c;                  // the swinging hip leads (≈ ±6°)
      o.chestYaw = -0.5 * o.pelvisYaw;         // shoulders counter-rotate
      o.armSwing = -0.35 * Math.sin(TAU * (ph - 0.1)) * ds;   // arms lag the legs
      o.stanceHalf = 0.75 * P.hipHalf;
      o.lean = input.lean ?? 0.06;
      o.headYaw = 0.08 * Math.sin(TAU * t / 9 + seed);
      o.elbow = 0.3;
      break;
    }
    case 'pole': {
      // Walking into the pole: long stride, the forward knee bent, the rear leg driving straight.
      SW[0] = 0.5 * c; SW[1] = -SW[0];
      for (let i = 0; i < 2; i++) KN[i] = 0.03 + 0.45 * smooth(0, 0.45, SW[i]) + 0.35 * Math.max(0, Math.sin(TAU * ph + 1.9 + i * Math.PI)) * smooth(0.1, -0.3, SW[i]);
      o.pelvisYaw = -0.06 * c; o.chestYaw = -0.5 * o.pelvisYaw;
      o.stanceHalf = 0.85 * P.hipHalf;
      o.lean = input.lean ?? 0.45;
      o.headNod = -0.15;
      break;
    }
    case 'sit':
      // Driver on a bench seat: thighs forward, shins upright, a slight lean back; arms go to the wheel via hand targets.
      SW[0] = SW[1] = SIT_SW; KN[0] = KN[1] = SIT_SW - (input.legFwd ?? 0);
      o.stanceHalf = 1.2 * P.hipHalf;
      o.lean = input.lean ?? -0.08;
      o.headYaw = 0.12 * Math.sin(TAU * t / 10 + seed);
      o.elbow = 0.6;
      break;
    case 'haul':
      // Braced: lead leg forward and bent, rear leg straight with the heel down, weight rocking with the pull.
      // In a dress the stance is shorter (a hem limits it) and the brace comes more from the lean.
      SW[0] = body.dress ? 0.3 : 0.55; KN[0] = (body.dress ? 0.3 : 0.47) + 0.05 * c; KN[1] = 0; brace = 1;
      o.lean = input.lean ?? -0.12 - 0.08 * c;
      o.stanceHalf = 1.05 * P.hipHalf;
      o.headNod = 0.08;
      break;
  }
  pelvis(P, o);
  if (brace >= 0) {   // straighten the braced leg so it reaches the ground from the same hip height
    const b = 1 - brace, reach = legExt(P, SW[b], KN[b]) - HDY[b] + HDY[brace];
    SW[brace] = -Math.acos(Math.min(1, reach / (P.thigh + P.shin)));
  }
  if (rest >= 0) {    // the free leg's knee takes up the dropped hip so its foot rests flat
    const b = 1 - rest, reach = legExt(P, SW[b], KN[b]) - HDY[b] + HDY[rest];
    const cs = (reach - P.thigh * Math.cos(SW[rest])) / P.shin;
    if (cs < 1) KN[rest] = Math.max(KN[rest], SW[rest] + Math.acos(Math.max(-1, cs)));
  }
  return o;
}
/** `o` = a + (b − a) · w, number by number. */
function mixScalars(a: KindScalars, b: KindScalars, w: number, o: KindScalars): KindScalars {
  o.sway = lerp(a.sway, b.sway, w); o.lean = lerp(a.lean, b.lean, w); o.pelvisYaw = lerp(a.pelvisYaw, b.pelvisYaw, w); o.pelvisRoll = lerp(a.pelvisRoll, b.pelvisRoll, w);
  o.chestYaw = lerp(a.chestYaw, b.chestYaw, w); o.chestRoll = lerp(a.chestRoll, b.chestRoll, w); o.armSwing = lerp(a.armSwing, b.armSwing, w); o.elbow = lerp(a.elbow, b.elbow, w);
  o.headYaw = lerp(a.headYaw, b.headYaw, w); o.headNod = lerp(a.headNod, b.headNod, w); o.stanceHalf = lerp(a.stanceHalf, b.stanceHalf, w);
  for (let i = 0; i < 2; i++) { o.sw[i] = lerp(a.sw[i], b.sw[i], w); o.kn[i] = lerp(a.kn[i], b.kn[i], w); }
  return o;
}

/**
 * Figure-local part matrices for a pose (see PARTS). Figure frame: origin on the ground between the feet,
 * +Y up, +Z forward, +X the figure's left. Legs are sagittal FK with the longest leg grounded; feet pitch
 * with the shin in swing (heel-up toe-off, toe-up heel strike) and lie flat when grounded; arms are FK or
 * two-bone IK to the hand grip point. A blend (`from`, `mix`) interpolates the two kinds' scalar pose numbers, never
 * their matrices. No allocation.
 */
export function poseFigure(body: Body, input: PoseInput, out: FigurePose): FigurePose {
  const P = proportions(body, _P), H = P.H;
  const t = input.t ?? 0, seed = input.seed ?? 0, breath = Math.sin(TAU * 0.25 * t + seed * 1.7);
  const mix = input.mix ?? 1, blend = input.from !== undefined && mix < 1;
  let ks = resolveKind(body, P, input.kind, input.phase, input, _KA);
  if (blend) ks = mixScalars(resolveKind(body, P, input.from!, input.fromPhase ?? input.phase, input, _KB), ks, mix, _KM);
  const { sway, lean, pelvisYaw, chestYaw, chestRoll, armSwing, elbow, headYaw, headNod, stanceHalf } = ks, SW = ks.sw, KN = ks.kn;
  pelvis(P, ks);
  const up = 0.003 * H * breath;   // shoulder rise with the breath
  const hipH = Math.max(legExt(P, SW[0], KN[0]) - HDY[0], legExt(P, SW[1], KN[1]) - HDY[1]) + P.footH;
  let reachZ = 0, thighZ = 0;   // furthest ankle / thigh surface from the body line (hems must clear them)
  // How seated the figure is (a blend into or out of 'sit'): the dress's thighs and skirt follow the nearer pose.
  const seatW = (input.kind === 'sit' ? (blend ? mix : 1) : 0) + (blend && input.from === 'sit' ? 1 - mix : 0), seated = seatW >= 0.5;
  for (let i = 0; i < 2; i++) {
    const s = SIDES[i], sw = SW[i], k = KN[i], L = i === 0;
    hip[0] = sway + HDX[i]; hip[1] = hipH + HDY[i]; hip[2] = HDZ[i];
    ankle[0] = s * stanceHalf;
    knee[1] = hip[1] - P.thigh * Math.cos(sw); knee[2] = hip[2] + P.thigh * Math.sin(sw);
    ankle[1] = knee[1] - P.shin * Math.cos(sw - k); ankle[2] = knee[2] + P.shin * Math.sin(sw - k);
    knee[0] = 0.5 * (hip[0] + ankle[0]);
    reachZ = Math.max(reachZ, Math.abs(ankle[2]), Math.abs(knee[2]));
    for (let j = 0; j < 3; j++) { LEG[i * 9 + j] = hip[j]; LEG[i * 9 + 3 + j] = knee[j]; LEG[i * 9 + 6 + j] = ankle[j]; }
    thighZ = Math.max(thighZ, TAIL_LEN * H * Math.tan(Math.abs(sw)) + P.rThigh / Math.cos(sw));
    limbRef(hip, knee, ankle, P.thigh, P.shin, FIGURE_X, _ref);
    // A dress hides the thighs under its skirt, but for a seated one: there the lap is the thighs, under the cloth.
    put(out, L ? 'thighL' : 'thighR', body.dress && !seated ? ZERO_MATRIX : segmentMatrix(hip, knee, P.rThigh, P.rThigh * 0.95, _m, _ref));
    put(out, L ? 'shinL' : 'shinR', segmentMatrix(knee, ankle, P.rShin, P.rShin, _m, _ref));
    // Foot pitch: follows the shin in swing, clamped so neither heel nor toe goes below the ground.
    const lift = Math.max(0, ankle[1] - P.footH), a = sw - k;
    const toeDown = Math.asin(Math.min(1, lift / (FOOT_TOE_Z * P.footLen))), heelDown = Math.asin(Math.min(1, lift / (-FOOT_HEEL_Z * P.footLen)));
    const pitch = Math.min(toeDown, Math.max(-heelDown, -0.9 * a));
    _qFoot.setFromEuler(_e.set(pitch, s * 0.1, 0, 'YXZ'));
    put(out, L ? 'footL' : 'footR', _m.compose(_p.set(ankle[0], ankle[1], ankle[2]), _qFoot, _s.set(P.footW, P.footH, P.footLen)));
  }
  put(out, 'hips', _m.compose(_p.set(sway, hipH, 0), _qPelvis, _s.set(P.hipHalf * 1.6, 0.1 * H, P.hipHalf * 1.6)));
  // Shirt tail: the untucked hem hangs from the waist with the pelvis and is pushed out by the thighs. Seated, the
  // thighs leave through its front and the hem lies in the lap: nothing pushes it out.
  if (body.dress) put(out, 'tail', ZERO_MATRIX);
  else {
    const r = TAIL_R * P.shoulderHalf, free = Math.max(1, (thighZ + 0.006 * H) / (r * TAIL_Z));
    const spread = seatW >= 1 ? 1 : seatW > 0 ? lerp(free, 1, seatW) : free;
    _v.set(0, 0.012 * H, 0).applyQuaternion(_qPelvis);
    put(out, 'tail', _m.compose(_p.set(sway + _v.x, hipH + _v.y, _v.z), _qPelvis, _s.set(r, (TAIL_LEN + 0.012) * H, r * spread)));
  }
  // Chest: shoulders counter-rotate / counter-tilt against the pelvis and carry the full lean; breathing in y.
  _qChest.setFromEuler(_e.set(lean, chestYaw, chestRoll, 'YZX'));
  const torsoY = P.torso * (1 + 0.006 * breath);
  put(out, 'torso', _m.compose(_p.set(sway, hipH, 0), _qChest, _s.set(P.shoulderHalf, torsoY, P.shoulderHalf)));
  if (body.dress && seated) {
    // Seated: the cloth lies over the thighs and hangs from the knees down the shins. The skirt's depth SKIRT_LAP sits
    // over the knees (`lift` up the line of the shins from midway between them, so it covers the kneecaps) (L), its axis
    // runs along the shins, and what hangs below the knees is as long as below a standing figure's (shin + foot −
    // 0.09 H). It is as wide as the shins need and a little deeper than they are thick.
    const R = P.hipHalf * 2.4, lift = P.rShin * 1.25, drop = P.shin + P.footH - 0.09 * H + lift, len = drop / (1 - SKIRT_LAP);
    const ky = 0.5 * (LEG[4] + LEG[13]), kz = 0.5 * (LEG[5] + LEG[14]), dy = 0.5 * (LEG[7] + LEG[16]) - ky, dz = 0.5 * (LEG[8] + LEG[17]) - kz, dl = Math.hypot(dy, dz);
    let spreadX = 0;
    for (let i = 0; i < 2; i++) for (let k = 0; k <= 4; k++) {
      const u = k / 4, t = SKIRT_LAP + (lift + u * dl) / len;
      if (t <= 1) spreadX = Math.max(spreadX, (Math.abs(lerp(LEG[i * 9 + 3], LEG[i * 9 + 6], u) - sway) + P.rShin * 1.15) / (R * skirtX(t)));
    }
    _q.setFromAxisAngle(_v.set(1, 0, 0), -Math.atan2(dz, -dy));
    put(out, 'skirt', _m.compose(_p.set(sway, ky - (dy / dl) * (SKIRT_LAP * len + lift), kz - (dz / dl) * (SKIRT_LAP * len + lift)), _q, _s.set(R * spreadX, len, (P.rShin * 1.6) / skirtZ(SKIRT_LAP))));
  } else if (body.dress) {
    // The hem swings out with the stride and is pushed by the legs, so the shins stay inside it.
    const len = hipH - 0.07 * H, top = hipH + 0.02 * H, R = P.hipHalf * 2.4;
    let spreadX = 1, spread = Math.max(1 + 0.6 * Math.abs(SW[0] - SW[1]), (reachZ + 0.02 * H) / (R * 0.96));
    // …and the whole leg stays inside the cone, not just the ankle at the hem (a braced straight leg leaves it higher up).
    const cy = Math.cos(pelvisYaw), sy = Math.sin(pelvisYaw);   // the skirt turns with the pelvis
    for (let i = 0; i < 2; i++) for (let k = 0; k <= 20; k++) {
      const o = i * 9 + (k < 6 ? 0 : 3), u = k < 6 ? 0.5 + k / 12 : (k - 6) / 14;   // lower half of the thigh, then the shin
      const x = lerp(LEG[o], LEG[o + 3], u) - sway, y = lerp(LEG[o + 1], LEG[o + 4], u), z = lerp(LEG[o + 2], LEG[o + 5], u);
      const t = (top - y) / len, r = k < 6 ? P.rThigh : P.rShin, zl = x * sy + z * cy, xl = x * cy - z * sy;
      if (t > 0.2 && t <= 1) {
        spread = Math.max(spread, (Math.abs(zl) + r * 1.15) / (R * skirtZ(t)));
        spreadX = Math.max(spreadX, (Math.abs(xl) + r * 1.15) / (R * skirtX(t)));
      }
    }
    _q.setFromAxisAngle(_v.set(0, 1, 0), pelvisYaw);
    put(out, 'skirt', _m.compose(_p.set(sway, top, 0), _q, _s.set(R * spreadX, len, R * spread)));
  } else put(out, 'skirt', ZERO_MATRIX);
  // Head + neck: the neck axis starts at the top of the torso; the head counter-pitches to look ahead.
  _qHead.setFromEuler(_e.set(-0.6 * lean + headNod, headYaw, 0, 'YXZ')).premultiply(_qChest);
  _v.set(0, torsoY, 0).applyQuaternion(_qChest);
  const nx = sway + _v.x, ny = hipH + _v.y, nz = _v.z;
  _v.set(0, 1, 0).applyQuaternion(_qHead);
  const off = P.neck + 1.1 * P.headR, hx = nx + _v.x * off, hy = ny + _v.y * off, hz = nz + _v.z * off;
  put(out, 'head', _m.compose(_p.set(hx, hy, hz), _qHead, _s.set(P.headR, P.headR, P.headR)));
  out.headTop = hy + _v.y * P.headR * 1.15;
  // Arms: shoulder from the chest frame; hand = forearm end (the grip point), the wrist sits `grip` short of it.
  for (let i = 0; i < 2; i++) {
    const s = SIDES[i], L = i === 0;
    _v.set(s * P.shoulderHalf * 0.9, P.torso - 0.035 * H, 0).applyQuaternion(_qChest);
    sh[0] = sway + _v.x; sh[1] = hipH + _v.y + up; sh[2] = _v.z;
    const target = L ? input.handL : input.handR, hand = L ? out.handL : out.handR;
    // How far the hand is on its target: 1 with one, 0 without, `mix` while one blends in from the free hand.
    const hw = !target ? 0 : blend && input.fromHandsFree ? mix : 1;
    if (hw < 1) {   // the free arm (FK)
      const a = L ? armSwing : -armSwing, b = a + elbow;
      el[0] = sh[0] + s * P.upperArm * 0.1; el[1] = sh[1] - P.upperArm * Math.cos(a); el[2] = sh[2] + P.upperArm * Math.sin(a);
      hand[0] = el[0] + s * P.foreArm * 0.03; hand[1] = el[1] - P.foreArm * Math.cos(b); hand[2] = el[2] + P.foreArm * Math.sin(b);
    }
    const grip = L ? input.gripL : input.gripR;
    if (hw >= 1) solveTwoBone(sh, target!, P.upperArm, P.foreArm, gripBend(armBend(toward(sh, target!, _dir), s, hint), _dir, grip, reach(sh, target!, P)), el, hand);
    else if (hw > 0) {
      // A target blending in: it slides from the free hand, the IK hint turns from the free elbow to the usual one, and
      // the joints move from the free arm's to the IK arm's (both ends exact: the free arm at 0, the IK arm at 1).
      for (let j = 0; j < 3; j++) { _elF[j] = el[j]; _handF[j] = hand[j]; _tgt[j] = lerp(hand[j], target![j], hw); }
      gripBend(armBend(toward(sh, _tgt, _dir), s, hint), _dir, grip, hw * reach(sh, _tgt, P));
      // (the free elbow's offset is added to the field, not lerped against it: the sum never vanishes, even with the free
      // arm straight along the target's line)
      for (let j = 0; j < 3; j++) hint[j] += (1 - hw) * (el[j] - sh[j]) / P.upperArm;
      solveTwoBone(sh, _tgt, P.upperArm, P.foreArm, hint, _elI, _handI);
      for (let j = 0; j < 3; j++) { el[j] = lerp(_elF[j], _elI[j], hw); hand[j] = lerp(_handF[j], _handI[j], hw); }
    }
    const f = (P.foreArm - P.grip) / P.foreArm, g = P.handLen / P.foreArm;
    for (let j = 0; j < 3; j++) { const d = hand[j] - el[j]; wrist[j] = el[j] + d * f; tip[j] = wrist[j] + d * g; }
    // Roll fallback (it sets the roll only while the arm is straight): for a free arm +X, the side its bend-plane normal
    // keeps to (the palms toward the body); for an IK arm (end − root) × hint, the normal of the plane IK bends it in;
    // between the two while a target blends in.
    _fb[0] = 1; _fb[1] = 0; _fb[2] = 0;
    if (hw > 0) {
      const rx = hand[0] - sh[0], ry = hand[1] - sh[1], rz = hand[2] - sh[2];
      let x = ry * hint[2] - rz * hint[1], y = rz * hint[0] - rx * hint[2], z = rx * hint[1] - ry * hint[0], l = Math.hypot(x, y, z);
      if (l > 1e-9) { x /= l; y /= l; z /= l; } else { x = 1; y = 0; z = 0; }
      if (hw < 1) { x = lerp(1, x, hw); y *= hw; z *= hw; l = Math.hypot(x, y, z); if (l > 1e-9) { x /= l; y /= l; z /= l; } else { x = 1; y = 0; z = 0; } }
      _fb[0] = x; _fb[1] = y; _fb[2] = z;
    }
    limbRef(sh, el, hand, P.upperArm, P.foreArm, _fb, _ref);
    put(out, L ? 'upperArmL' : 'upperArmR', segmentMatrix(sh, el, P.rUpperArm, P.rUpperArm, _m, _ref));
    if (grip && hw > 0) {
      // The fist closes round the rope or pole; the forearm turns part way with it.
      gripArm(P, el, hand, grip, hw, _fref, _mh);
      put(out, L ? 'foreArmL' : 'foreArmR', segmentMatrix(el, wrist, P.rForeArm, P.rForeArm, _m, _fref));
      put(out, L ? 'handL' : 'handR', _mh);
    } else {
      put(out, L ? 'foreArmL' : 'foreArmR', segmentMatrix(el, wrist, P.rForeArm, P.rForeArm, _m, _ref));
      put(out, L ? 'handL' : 'handR', segmentMatrix(wrist, tip, P.handT, P.handW, _m, _ref));
    }
  }
  return out;
}

const REST_BODY: Body = { height: 1, build: 1, dress: false };
const _hipsR: V3 = [0, 0, 0], _kneeR: V3 = [0, 0, 0], _ankleR: V3 = [0, 0, 0], _shR: V3 = [0, 0, 0], _elR: V3 = [0, 0, 0], _wristR: V3 = [0, 0, 0], _tipR: V3 = [0, 0, 0];
/**
 * The canonical body (height 1, build 1) standing straight, arms hanging, feet together at hip width: the one pose the body mesh is modelled on.
 * Every optional piece is present at once (skirt, shirt tail and both thighs — no ZERO_MATRIX part). Limb rolls are figure +X, as in `poseFigure`.
 * `handL`, `handR` and `headTop` are set too. No allocation.
 */
export function restFigure(out: FigurePose): FigurePose {
  const P = proportions(REST_BODY, _P), H = P.H, hipH = P.thigh + P.shin + P.footH;
  for (let i = 0; i < 2; i++) {
    const s = SIDES[i], L = i === 0;
    // legs: straight down from the hips
    _hipsR[0] = s * P.hipHalf; _hipsR[1] = hipH; _hipsR[2] = 0;
    _kneeR[0] = _ankleR[0] = _hipsR[0]; _kneeR[1] = hipH - P.thigh; _ankleR[1] = P.footH; _kneeR[2] = _ankleR[2] = 0;
    put(out, L ? 'thighL' : 'thighR', segmentMatrix(_hipsR, _kneeR, P.rThigh, P.rThigh * 0.95, _m, FIGURE_X));
    put(out, L ? 'shinL' : 'shinR', segmentMatrix(_kneeR, _ankleR, P.rShin, P.rShin, _m, FIGURE_X));
    put(out, L ? 'footL' : 'footR', _m.compose(_p.set(_ankleR[0], _ankleR[1], 0), _q.identity(), _s.set(P.footW, P.footH, P.footLen)));
    // arms: straight down from the shoulders; the hand is the forearm's end (grip point), the wrist `grip` short of it
    _shR[0] = s * P.shoulderHalf * 0.9; _shR[1] = hipH + P.torso - 0.035 * H; _shR[2] = 0;
    _elR[0] = _shR[0]; _elR[1] = _shR[1] - P.upperArm; _elR[2] = 0;
    const hand = L ? out.handL : out.handR;
    hand[0] = _elR[0]; hand[1] = _elR[1] - P.foreArm; hand[2] = 0;
    const f = (P.foreArm - P.grip) / P.foreArm, g = P.handLen / P.foreArm;
    for (let j = 0; j < 3; j++) { const d = hand[j] - _elR[j]; _wristR[j] = _elR[j] + d * f; _tipR[j] = _wristR[j] + d * g; }
    put(out, L ? 'upperArmL' : 'upperArmR', segmentMatrix(_shR, _elR, P.rUpperArm, P.rUpperArm, _m, FIGURE_X));
    put(out, L ? 'foreArmL' : 'foreArmR', segmentMatrix(_elR, _wristR, P.rForeArm, P.rForeArm, _m, FIGURE_X));
    put(out, L ? 'handL' : 'handR', segmentMatrix(_wristR, _tipR, P.handT, P.handW, _m, FIGURE_X));
  }
  _q.identity();
  put(out, 'hips', _m.compose(_p.set(0, hipH, 0), _q, _s.set(P.hipHalf * 1.6, 0.1 * H, P.hipHalf * 1.6)));
  const r = TAIL_R * P.shoulderHalf;
  put(out, 'tail', _m.compose(_p.set(0, hipH + 0.012 * H, 0), _q, _s.set(r, (TAIL_LEN + 0.012) * H, r)));
  put(out, 'torso', _m.compose(_p.set(0, hipH, 0), _q, _s.set(P.shoulderHalf, P.torso, P.shoulderHalf)));
  const R = P.hipHalf * 2.4;
  put(out, 'skirt', _m.compose(_p.set(0, hipH + 0.02 * H, 0), _q, _s.set(R, hipH - 0.07 * H, R)));
  const hy = hipH + P.torso + P.neck + 1.1 * P.headR;
  put(out, 'head', _m.compose(_p.set(0, hy, 0), _q, _s.set(P.headR, P.headR, P.headR)));
  out.headTop = hy + P.headR * 1.15;
  return out;
}
