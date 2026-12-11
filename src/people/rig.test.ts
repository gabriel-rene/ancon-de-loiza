// src/people/rig.test.ts
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { createFigurePose, FOOT_HEEL_Z, FOOT_TOE_Z, PART_INDEX, PARTS, poseFigure, proportions, restFigure, segmentMatrix, sitHipHeight, skirtX, skirtZ, solveTwoBone, ZERO_MATRIX, type FigurePose, type PartName, type PoseInput, type PoseKind, type V3 } from './rig';

const body = { height: 1.7, build: 1, dress: false };
const KINDS: PoseKind[] = ['stand', 'walk', 'haul', 'pole', 'sit'];
const mat = (p: FigurePose, n: PartName) => new THREE.Matrix4().fromArray(p.parts, PART_INDEX[n] * 16);
const at = (p: FigurePose, n: PartName, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(mat(p, n));
/** Lowest heel / toe sole point of one foot. */
const sole = (p: FigurePose, n: 'footL' | 'footR') => Math.min(at(p, n, 0, -1, FOOT_HEEL_Z).y, at(p, n, 0, -1, FOOT_TOE_Z).y);
const footY = (p: FigurePose) => Math.min(sole(p, 'footL'), sole(p, 'footR'));
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('two-bone IK', () => {
  test('reaches a reachable target, keeps both bone lengths, bends toward the hint', () => {
    const mid: V3 = [0, 0, 0], end: V3 = [0, 0, 0], t: V3 = [0.1, -0.2, 0.35];
    expect(solveTwoBone([0, 0, 0], t, 0.3, 0.34, [0, -1, 0], mid, end)).toBe(true);
    expect(dist(end, t)).toBeLessThan(1e-9);
    expect(dist(mid, [0, 0, 0])).toBeCloseTo(0.3, 9); expect(dist(end, mid)).toBeCloseTo(0.34, 9);
    const m2: V3 = [0, 0, 0], e2: V3 = [0, 0, 0];
    solveTwoBone([0, 0, 0], [0, 0, 0.4], 0.3, 0.3, [0, -1, 0], m2, e2);
    expect(m2[1]).toBeLessThan(0);
  });
  test('stretches straight toward an unreachable target and reports it', () => {
    const mid: V3 = [0, 0, 0], end: V3 = [0, 0, 0];
    expect(solveTwoBone([0, 0, 0], [0, 0, 2], 0.3, 0.3, [0, -1, 0], mid, end)).toBe(false);
    expect(Math.hypot(...end)).toBeCloseTo(0.6, 3); expect(end[2]).toBeGreaterThan(0.59);
  });
});

describe('poseFigure', () => {
  test('a standing figure is its height tall with its feet on the ground', () => {
    const p = poseFigure(body, { kind: 'stand', phase: 0 }, createFigurePose());
    expect(p.headTop).toBeGreaterThan(1.7 * 0.97); expect(p.headTop).toBeLessThan(1.7 * 1.03);
    expect(footY(p)).toBeCloseTo(0, 6);
  });
  test('walking alternates the feet and keeps one on the ground', () => {
    const a = poseFigure(body, { kind: 'walk', phase: 0.25 }, createFigurePose());
    expect(mat(a, 'footL').elements[14]).toBeGreaterThan(mat(a, 'footR').elements[14]);
    const b = poseFigure(body, { kind: 'walk', phase: 0.75 }, createFigurePose());
    expect(mat(b, 'footL').elements[14]).toBeLessThan(mat(b, 'footR').elements[14]);
  });
  test('every kind: one foot grounded flat, no heel or toe ever below the ground', () => {
    for (const kind of KINDS) for (let ph = 0; ph < 1; ph += 0.05) {
      const p = poseFigure(body, { kind, phase: ph, t: ph * 7 }, createFigurePose());
      expect(footY(p)).toBeCloseTo(0, 6);
      expect(footY(p)).toBeGreaterThan(-1e-6);
    }
  });
  test('the trailing foot rolls heel-up in walk (toe-off), a grounded foot lies flat', () => {
    const p = poseFigure(body, { kind: 'walk', phase: 0.25 }, createFigurePose());   // left leg forward, right trailing
    expect(at(p, 'footR', 0, -1, FOOT_HEEL_Z).y).toBeGreaterThan(at(p, 'footR', 0, -1, FOOT_TOE_Z).y + 0.01);
    const s = poseFigure(body, { kind: 'stand', phase: 0 }, createFigurePose());
    expect(at(s, 'footL', 0, -1, FOOT_HEEL_Z).y).toBeCloseTo(at(s, 'footL', 0, -1, FOOT_TOE_Z).y, 6);
  });
  test('hand targets are reached (haul, pole); the hand extends past the grip; leaning follows the pose', () => {
    const tL: V3 = [0.15, 1.2, 0.45], tR: V3 = [-0.12, 1.2, 0.45];
    const p = poseFigure(body, { kind: 'haul', phase: 0.3, handL: tL, handR: tR }, createFigurePose());
    expect(dist(p.handL, tL)).toBeLessThan(1e-3); expect(dist(p.handR, tR)).toBeLessThan(1e-3);
    const P = proportions(body), wrist = at(p, 'handL', 0, 0, 0), tip = at(p, 'handL', 0, -1, 0);
    expect(wrist.distanceTo(new THREE.Vector3(...tL))).toBeCloseTo(P.grip, 6);
    expect(tip.distanceTo(wrist)).toBeCloseTo(P.handLen, 6);
    const q = poseFigure(body, { kind: 'pole', phase: 0.3, handL: [0.1, 1.0, 0.6], handR: [0.05, 1.25, 0.4] }, createFigurePose());
    expect(mat(q, 'torso').elements[6]).toBeGreaterThan(0.1);   // torso Y axis tilts forward (+Z)
    expect(mat(p, 'torso').elements[6]).toBeLessThan(0);        // haulers lean back
  });
  test('haul: lead knee bent, rear leg braced straight', () => {
    const p = poseFigure(body, { kind: 'haul', phase: 0 }, createFigurePose());
    const bend = (s: 'L' | 'R') => {
      const t = new THREE.Vector3(0, -1, 0).transformDirection(mat(p, `thigh${s}`)), h = new THREE.Vector3(0, -1, 0).transformDirection(mat(p, `shin${s}`));
      return t.angleTo(h);
    };
    expect(bend('L')).toBeGreaterThan(0.35); expect(bend('R')).toBeLessThan(0.05);
  });
  test('idle motion moves the head and chest over time but the feet stay planted', () => {
    const a = poseFigure(body, { kind: 'stand', phase: 0, t: 0, seed: 3 }, createFigurePose());
    const b = poseFigure(body, { kind: 'stand', phase: 0, t: 4.3, seed: 3 }, createFigurePose());
    expect(mat(a, 'head').equals(mat(b, 'head'))).toBe(false);
    for (const f of ['footL', 'footR'] as const) expect(at(a, f, 0, 0, 0).distanceTo(at(b, f, 0, 0, 0))).toBeLessThan(0.02);
  });
  test('contrapposto: the weight leg straight, the free hip lower', () => {
    const p = poseFigure(body, { kind: 'stand', phase: 0, seed: 0 }, createFigurePose());   // seed 0: weight on the left
    expect(at(p, 'thighL', 0, 0, 0).y).toBeGreaterThan(at(p, 'thighR', 0, 0, 0).y + 0.02);
  });
  test('a dress hides the thighs and shows the skirt; walking in it keeps the ankles inside the hem', () => {
    const d = poseFigure({ ...body, dress: true }, { kind: 'stand', phase: 0 }, createFigurePose());
    expect(mat(d, 'thighL').elements.every((v) => v === 0)).toBe(true);
    expect(mat(d, 'skirt').elements[5]).toBeGreaterThan(0.5);
    const t = poseFigure(body, { kind: 'stand', phase: 0 }, createFigurePose());
    expect(mat(t, 'skirt').elements.every((v) => v === 0)).toBe(true);
    for (let ph = 0; ph < 1; ph += 0.125) {
      const w = poseFigure({ ...body, dress: true }, { kind: 'walk', phase: ph }, createFigurePose());
      const hemZ = new THREE.Vector3().setFromMatrixColumn(mat(w, 'skirt'), 2).length();
      for (const s of ['shinL', 'shinR'] as const) expect(Math.abs(at(w, s, 0, -1, 0).z)).toBeLessThan(hemZ);
    }
  });
  test('in a dress the whole leg stays inside the skirt for every kind and phase (the braced haul too)', () => {
    const d = { ...body, dress: true }, P = proportions(d);
    for (const kind of KINDS) for (let ph = 0; ph < 1; ph += 0.0625) {
      const f = poseFigure(d, { kind, phase: ph, t: ph * 7, seed: 3 }, createFigurePose()), inv = mat(f, 'skirt').invert();
      for (const s of ['shinL', 'shinR'] as const) for (let k = 0; k <= 8; k++) {
        const p = at(f, s, 0, -k / 8, 0).applyMatrix4(inv), t = -p.y;   // skirt-local: y 0 top … −1 hem, unit hem radius
        if (t < 0.2 || t > 1) continue;
        const m = mat(f, 'skirt'), sz = new THREE.Vector3().setFromMatrixColumn(m, 2).length(), sx = new THREE.Vector3().setFromMatrixColumn(m, 0).length();
        expect(Math.abs(p.z) + (P.rShin * 1.08) / sz, `${kind} ${ph} ${s} ${k}`).toBeLessThan(skirtZ(t));
        expect(Math.abs(p.x) + (P.rShin * 1.08) / sx, `${kind} ${ph} ${s} ${k} x`).toBeLessThan(skirtX(t));
      }
    }
  });
  test('sit: the shirt tail lies in the lap, no deeper than it hangs on a standing figure (not spread over the thighs)', () => {
    for (const legFwd of [0, 1.2]) {
      const m = mat(poseFigure(body, { kind: 'sit', phase: 0, legFwd }, createFigurePose()), 'tail');
      const depth = new THREE.Vector3().setFromMatrixColumn(m, 2).length() / new THREE.Vector3().setFromMatrixColumn(m, 0).length();
      expect(depth).toBeGreaterThanOrEqual(1); expect(depth).toBeLessThanOrEqual(1.1);
    }
  });
  test('sit in a dress: the thighs are worn, as in trousers, and the skirt hangs from the knees down the shins, no wider than 1.3 × the shoulders', () => {
    const d = { ...body, dress: true }, P = proportions(d), wide = 1.3 * (0.9 * P.shoulderHalf + P.rUpperArm);
    const mid = (f: FigurePose, y: number) => at(f, 'shinL', 0, y, 0).add(at(f, 'shinR', 0, y, 0)).multiplyScalar(0.5);
    for (const legFwd of [0, 1.2]) {
      const f = poseFigure(d, { kind: 'sit', phase: 0, legFwd }, createFigurePose()), t = poseFigure(body, { kind: 'sit', phase: 0, legFwd }, createFigurePose());
      for (const n of ['thighL', 'thighR'] as const) expect(Array.from(mat(f, n).elements)).toEqual(Array.from(mat(t, n).elements));
      const m = mat(f, 'skirt');
      for (const c of [0, 2]) expect(new THREE.Vector3().setFromMatrixColumn(m, c).length(), `legFwd ${legFwd}, column ${c}`).toBeLessThanOrEqual(wide);
      // The hem's centre: on the line of the shins, more than half way from the knees to the ankles and not past them.
      const knee = mid(f, 0), down = mid(f, -1).sub(knee), hem = at(f, 'skirt', 0, -1, 0), u = hem.clone().sub(knee).dot(down) / down.lengthSq();
      expect(u).toBeGreaterThan(0.5); expect(u).toBeLessThanOrEqual(1);
      expect(hem.distanceTo(knee.clone().addScaledVector(down, u))).toBeLessThan(0.02);
    }
    // On its feet a dress still hides the thighs.
    for (const kind of ['stand', 'walk', 'haul', 'pole'] as const) expect(mat(poseFigure(d, { kind, phase: 0.3 }, createFigurePose()), 'thighL').elements.every((v) => v === 0)).toBe(true);
  });
  test('finite and deterministic for every kind; ZERO_MATRIX is frozen', () => {
    for (const kind of KINDS) {
      const a = poseFigure(body, { kind, phase: 0.37, t: 2.5, seed: 9 }, createFigurePose()), b = poseFigure(body, { kind, phase: 0.37, t: 2.5, seed: 9 }, createFigurePose());
      expect(a.parts.every(Number.isFinite)).toBe(true); expect(Array.from(a.parts)).toEqual(Array.from(b.parts));
      expect(a.parts.length).toBe(16 * PARTS.length);
    }
    expect(Object.isFrozen(ZERO_MATRIX.elements)).toBe(true);
  });
  test('sit: thighs level, shins upright, hands reach a wheel ahead', () => {
    const body = { height: 1.72, build: 1, dress: false };
    const hand: V3 = [0.17, sitHipHeight(body) + 0.36, 0.45];
    const out = poseFigure(body, { kind: 'sit', phase: 0, handL: hand, handR: [-0.17, hand[1], hand[2]] }, createFigurePose());
    const col = (name: PartName, c: number) => out.parts[PART_INDEX[name] * 16 + 12 + c];
    const thighDir = (n: PartName) => { const e = out.parts.subarray(PART_INDEX[n] * 16, PART_INDEX[n] * 16 + 16); return [e[4], e[5], e[6]]; };
    const [tx, ty, tz] = thighDir('thighL'), l = Math.hypot(tx, ty, tz);
    expect(Math.abs(ty / l)).toBeLessThan(0.15);                 // near horizontal
    const [sx, sy, sz] = thighDir('shinL'), m = Math.hypot(sx, sy, sz);
    expect(Math.abs(sy / m)).toBeGreaterThan(0.95);              // near vertical
    expect(col('hips', 1)).toBeCloseTo(sitHipHeight(body), 2);
    expect(Math.hypot(out.handL[0] - hand[0], out.handL[1] - hand[1], out.handL[2] - hand[2])).toBeLessThan(0.02);
  });
  test('sit with legFwd: shins stretched forward, the hip lower by the same amount sitHipHeight reports', () => {
    const body = { height: 1.72, build: 1, dress: false }, legFwd = 1.1;
    const out = poseFigure(body, { kind: 'sit', phase: 0, legFwd }, createFigurePose());
    const shin = out.parts.subarray(PART_INDEX.shinL * 16, PART_INDEX.shinL * 16 + 16), m = Math.hypot(shin[4], shin[5], shin[6]);
    expect(Math.acos(Math.abs(shin[5]) / m)).toBeCloseTo(legFwd, 1);                            // shin tilted legFwd from upright
    expect(out.parts[PART_INDEX.footL * 16 + 14]).toBeGreaterThan(out.parts[PART_INDEX.shinL * 16 + 14]);   // foot ahead of the knee
    expect(out.parts[PART_INDEX.hips * 16 + 13]).toBeCloseTo(sitHipHeight(body, legFwd), 2);
    expect(sitHipHeight(body, legFwd)).toBeLessThan(sitHipHeight(body) - 0.1);
  });
});

// ---- Task 11: what the roll change must not touch ------------------------------------------------------------
import { createHash } from 'node:crypto';

const LIMBS = ['upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'thighR', 'shinR'] as const;
const PHASES = Array.from({ length: 21 }, (_, i) => i * 0.05);
/** Pose input of one phase; with `targets` both hands are given a (not always reachable) target ahead of the chest. */
const inputAt = (kind: PoseKind, ph: number, targets: boolean): PoseInput => ({
  kind, phase: ph, t: ph * 7, seed: 3,
  ...(targets ? { handL: [0.15, 1.05 + 0.15 * Math.sin(6 * ph), 0.45] as V3, handR: [-0.12, 1.1 + 0.1 * Math.cos(5 * ph), 0.5] as V3 } : {}),
});
/** Hashes of one pose-kind × dress × targets cell over the phases: (geometry) the origin and the far end of every limb part, so segment
 *  lengths and joint positions, rounded to 1e-9 m (a roll turns a part about its own axis, which moves neither end by more than float noise);
 *  (exact) handL, handR and headTop, written by the rig directly. */
function cellHashes(kind: PoseKind, dress: boolean, targets: boolean) {
  const g = createHash('sha1'), e = createHash('sha1'), r = (v: number) => (Math.round(v * 1e9) + 0).toString();
  for (const ph of PHASES) {
    const p = poseFigure({ height: 1.7, build: 1, dress }, inputAt(kind, ph, targets), createFigurePose());
    for (const n of LIMBS) {
      const o = at(p, n, 0, 0, 0), f = at(p, n, 0, -1, 0);
      g.update([o.x, o.y, o.z, f.x, f.y, f.z, o.distanceTo(f)].map(r).join(',') + ';');
    }
    e.update([...p.handL, ...p.handR, p.headTop].join(',') + ';');
  }
  return { geometry: g.digest('hex').slice(0, 16), exact: e.digest('hex').slice(0, 16) };
}
/**
 * Taken from the code at 0ac2c82, before the roll change. (The two seated-dress cells: see below.) The `geometry` of the
 * cells with hands was re-taken at Look task 15, fix 1 (ruling R23): the two-bone IK's elbow direction became a continuous
 * field (rig.ts armBend), which moves the IK elbows; the hands (`exact`) are where they were.
 */
const BEFORE: Record<string, { geometry: string; exact: string }> = {
  'stand/trousers/free': { geometry: '615978ef41d14524', exact: '4e800fdc280b9a72' },
  'stand/trousers/hands': { geometry: '5d6a3a23eba3f518', exact: '4fcdaa2fe50eadbb' },
  'stand/dress/free': { geometry: '5a5e8524ebdd7b76', exact: '4e800fdc280b9a72' },
  'stand/dress/hands': { geometry: '08af88e15bbd86a0', exact: '4fcdaa2fe50eadbb' },
  'walk/trousers/free': { geometry: '0779f0c73ab036b9', exact: '4f656c9a19e24958' },
  'walk/trousers/hands': { geometry: '87c28dda3460b04f', exact: '2ee8a40c593bb412' },
  'walk/dress/free': { geometry: 'd7450b9b91b574ce', exact: '6c811a9f4deafbe2' },
  'walk/dress/hands': { geometry: 'bddeeaa7ec0b1d0f', exact: '4fbaa321d9d16b3f' },
  'haul/trousers/free': { geometry: '81aa0cac92587ff1', exact: '45b265b5aaab0c09' },
  'haul/trousers/hands': { geometry: '5b4430cddc2b5191', exact: 'b88a254d146da57a' },
  'haul/dress/free': { geometry: '0c5d3c9bc3338030', exact: 'aefb44fc6e7a78dc' },
  'haul/dress/hands': { geometry: 'daa2b288efa0f702', exact: '11c1496a90ecbd55' },
  'pole/trousers/free': { geometry: 'e3ffa57da86de98a', exact: '351580aad8790be2' },
  'pole/trousers/hands': { geometry: '29eaeb05434ed213', exact: 'b2ddad51f26b31a7' },
  'pole/dress/free': { geometry: '790309a3331ac954', exact: '351580aad8790be2' },
  'pole/dress/hands': { geometry: 'cd00cb9d717fba47', exact: 'b2ddad51f26b31a7' },
  'sit/trousers/free': { geometry: '718b9c5a1fa206c8', exact: '0466772c32ba2253' },
  'sit/trousers/hands': { geometry: 'adc44d8da5de5e02', exact: 'ee8fa5e95c5f1a55' },
  // A seated dress wears its thighs since Look task 12 (they were hidden, so their rows hashed as zeros: 3b3a0c2505372a9c
  // and 4a6003679d4fe49e at 0ac2c82). Every limb of these two cells is now the seated trousers cell's, bit for bit.
  'sit/dress/free': { geometry: '718b9c5a1fa206c8', exact: '0466772c32ba2253' },
  'sit/dress/hands': { geometry: 'adc44d8da5de5e02', exact: 'ee8fa5e95c5f1a55' },
};

describe('roll change: what it must not touch', () => {
  for (const kind of KINDS) for (const dress of [false, true]) for (const targets of [false, true]) {
    const key = `${kind}/${dress ? 'dress' : 'trousers'}/${targets ? 'hands' : 'free'}`;
    test(`${key}: segment lengths, joint positions, hands and head top are what they were`, () => {
      expect(cellHashes(kind, dress, targets)).toEqual(BEFORE[key]);
    });
  }
});

describe('one roll per limb', () => {
  const xAxis = (p: FigurePose, n: PartName) => new THREE.Vector3().setFromMatrixColumn(mat(p, n), 0).normalize();
  const PAIRS: [PartName, PartName, PartName?][] = [['upperArmL', 'foreArmL', 'handL'], ['upperArmR', 'foreArmR', 'handR'], ['thighL', 'shinL'], ['thighR', 'shinR']];
  const STEP = 0.01;
  for (const kind of KINDS) for (const dress of [false, true]) for (const targets of [false, true]) {
    test(`${kind} ${dress ? 'dress' : 'trousers'} ${targets ? 'with hand targets' : 'free arms'}: one X axis per limb, no sudden turns`, () => {
      const bodyD = { height: 1.7, build: 1, dress };
      let prev: Map<PartName, THREE.Vector3> | null = null;
      for (let i = 0; i <= 100; i++) {
        const ph = i * STEP, p = poseFigure(bodyD, inputAt(kind, ph, targets), createFigurePose()), cur = new Map<PartName, THREE.Vector3>();
        for (const parts of PAIRS) {
          if (dress && parts[0].startsWith('thigh')) continue;   // hidden under the skirt
          const a = xAxis(p, parts[0]);
          for (const n of parts.slice(1) as PartName[]) expect(a.dot(xAxis(p, n)), `${kind} ${ph} ${parts[0]}/${n}`).toBeGreaterThanOrEqual(0.999999);
          for (const n of parts as PartName[]) {
            const x = xAxis(p, n); cur.set(n, x);
            if (prev) expect(x.dot(prev.get(n)!), `${kind} ${ph} ${n} turn`).toBeGreaterThanOrEqual(0.978);   // < 12° per step
          }
        }
        prev = cur;
      }
    });
  }
  test('hanging arms: both palms face the body', () => {
    for (const dress of [false, true]) {
      const p = poseFigure({ height: 1.7, build: 1, dress }, { kind: 'stand', phase: 0 }, createFigurePose());
      // the left palm faces local −X (toward the body), the right is its mirror image (+X)
      for (const [n, side] of [['handL', 1], ['handR', -1]] as const) {
        const palm = new THREE.Vector3(-side, 0, 0).transformDirection(mat(p, n));
        expect(palm.x * side).toBeLessThan(-0.9);
      }
    }
  });
  test('without ref, segmentMatrix is what it always was; with a ref parallel to the segment it falls back to it', () => {
    const a: V3 = [0.1, 1, 0.2], b: V3 = [0.3, 0.4, 0.5], m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4();
    segmentMatrix(a, b, 0.05, 0.04, m1);
    segmentMatrix(a, b, 0.05, 0.04, m2, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    expect(Array.from(m2.elements)).toEqual(Array.from(m1.elements));
    segmentMatrix(a, b, 0.05, 0.04, m3, [1, 0, 0]);
    // same origin and long axis, X axis = ref made perpendicular, right-handed
    expect(Array.from(m3.elements.slice(12, 15))).toEqual(Array.from(m1.elements.slice(12, 15)));
    const y1 = new THREE.Vector3().setFromMatrixColumn(m1, 1), y3 = new THREE.Vector3().setFromMatrixColumn(m3, 1);
    expect(y3.distanceTo(y1)).toBeLessThan(1e-12);
    const x3 = new THREE.Vector3().setFromMatrixColumn(m3, 0), z3 = new THREE.Vector3().setFromMatrixColumn(m3, 2);
    expect(x3.length()).toBeCloseTo(0.05, 12); expect(z3.length()).toBeCloseTo(0.04, 12);
    expect(x3.clone().normalize().dot(y3.clone().normalize())).toBeCloseTo(0, 12);
    expect(x3.clone().normalize().cross(y3.clone().normalize()).dot(z3.clone().normalize())).toBeCloseTo(1, 12);
    expect(x3.x).toBeGreaterThan(0);
  });
});

describe('restFigure', () => {
  const rest = restFigure(createFigurePose());
  test('no part matrix is zero; feet at y = 0; head top at 1 ± 0.02; finite', () => {
    for (const n of PARTS) expect(mat(rest, n).elements.some((v) => v !== 0), n).toBe(true);
    expect(rest.parts.every(Number.isFinite)).toBe(true);
    expect(footY(rest)).toBeCloseTo(0, 9);
    expect(rest.headTop).toBeGreaterThan(0.98); expect(rest.headTop).toBeLessThan(1.02);
  });
  test('standing straight, arms down, symmetric about x = 0, one roll per limb', () => {
    for (const [a, b] of [['upperArmL', 'foreArmL'], ['thighL', 'shinL'], ['upperArmR', 'foreArmR'], ['thighR', 'shinR']] as const) {
      const ya = new THREE.Vector3(0, -1, 0).transformDirection(mat(rest, a)), yb = new THREE.Vector3(0, -1, 0).transformDirection(mat(rest, b));
      expect(ya.y).toBeCloseTo(-1, 9); expect(yb.y).toBeCloseTo(-1, 9);
      expect(new THREE.Vector3(1, 0, 0).transformDirection(mat(rest, a)).x).toBeCloseTo(1, 9);
    }
    expect(at(rest, 'thighL', 0, 0, 0).x).toBeCloseTo(-at(rest, 'thighR', 0, 0, 0).x, 6);
    expect(at(rest, 'footL', 0, 0, 0).y).toBeCloseTo(proportions({ height: 1, build: 1, dress: false }).footH, 6);
    expect(at(rest, 'handL', 0, -1, 0).y).toBeLessThan(at(rest, 'handL', 0, 0, 0).y);
  });
});

// ---- Look task 15: blends between pose kinds ------------------------------------------------------------------
describe('pose blends', () => {
  const H = 1.7, TL: V3 = [0.15, 1.15, 0.45], TR: V3 = [-0.12, 1.2, 0.5];
  const diff = (a: FigurePose, b: FigurePose) => {
    let m = 0;
    for (let i = 0; i < a.parts.length; i++) m = Math.max(m, Math.abs(a.parts[i] - b.parts[i]));
    for (let j = 0; j < 3; j++) m = Math.max(m, Math.abs(a.handL[j] - b.handL[j]), Math.abs(a.handR[j] - b.handR[j]));
    return Math.max(m, Math.abs(a.headTop - b.headTop));
  };
  type Hands = 'free' | 'held' | 'taking hold';
  const HANDS: Hands[] = ['free', 'held', 'taking hold'];
  /** `held`: both poses hold the targets; `taking hold`: the targets are the kind pose's only (fromHandsFree). */
  const blendInput = (kind: PoseKind, from: PoseKind, mix: number, hands: Hands): PoseInput => ({
    kind, from, mix, phase: 0.37, fromPhase: 0.81, t: 2.5, seed: 9,
    ...(hands === 'free' ? {} : { handL: TL, handR: TR, fromHandsFree: hands === 'taking hold' }),
  });
  test('mix 0 is the from pose and mix 1 the kind pose (every pair, matrices within 1e-6)', () => {
    for (const dress of [false, true]) for (const from of KINDS) for (const kind of KINDS) for (const hands of HANDS) {
      const b = { height: H, build: 1, dress }, tag = `${from}→${kind} ${dress ? 'dress' : 'trousers'} ${hands}`;
      const targets = hands === 'free' ? {} : { handL: TL, handR: TR };
      const a0 = poseFigure(b, blendInput(kind, from, 0, hands), createFigurePose());
      const e0 = poseFigure(b, { kind: from, phase: 0.81, t: 2.5, seed: 9, ...(hands === 'held' ? targets : {}) }, createFigurePose());
      expect(diff(a0, e0), `${tag} mix 0`).toBeLessThan(1e-6);
      const a1 = poseFigure(b, blendInput(kind, from, 1, hands), createFigurePose());
      const e1 = poseFigure(b, { kind, phase: 0.37, t: 2.5, seed: 9, ...targets }, createFigurePose());
      expect(diff(a1, e1), `${tag} mix 1`).toBeLessThan(1e-6);
    }
  });
  test('mix absent or 1 and no from: bit for bit the pose of before', () => {
    for (const kind of KINDS) for (const targets of [false, true]) {
      const base = inputAt(kind, 0.37, targets), a = poseFigure(body, base, createFigurePose());
      for (const extra of [{ mix: 1 }, { from: 'walk' as PoseKind, mix: 1 }, { mix: 0.3 }]) {
        const b = poseFigure(body, { ...base, ...extra }, createFigurePose());
        expect(Array.from(b.parts), `${kind} ${JSON.stringify(extra)}`).toEqual(Array.from(a.parts));
      }
    }
  });
  test('stepping mix by 0.02: no part origin moves more than 0.03 × height a step, the feet stay at or above the ground (every pair but a dress into or out of sit: it switches its thighs and skirt at ½, PoseInput)', () => {
    for (const dress of [false, true]) for (const from of KINDS) for (const kind of KINDS) for (const hands of HANDS) {
      // A seated dress wears its thighs and a skirt over the shins: those switch at mix ½ (crew never blends a sitter).
      if (dress && (from === 'sit' || kind === 'sit')) continue;
      const b = { height: H, build: 1, dress };
      let prev: Float32Array | null = null;
      for (let i = 0; i <= 50; i++) {
        const p = poseFigure(b, blendInput(kind, from, i * 0.02, hands), createFigurePose()), tag = `${from}→${kind} ${dress} ${hands} mix ${i * 0.02}`;
        expect(footY(p), tag).toBeGreaterThan(-1e-6);
        if (prev) for (const n of PARTS) {
          const o = PART_INDEX[n] * 16 + 12;
          expect(Math.hypot(p.parts[o] - prev[o], p.parts[o + 1] - prev[o + 1], p.parts[o + 2] - prev[o + 2]), `${tag} ${n}`).toBeLessThanOrEqual(0.03 * H);
        }
        prev = p.parts.slice();
      }
    }
  });
});

// ---- Look task 15 (R21): the fist closes along the rope and the poles --------------------------------------------
describe('grip direction', () => {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  const GRIPS: V3[] = [[1, 0, 0], unit([0.3, 0.2, 1]), unit([0, 1, 0.2]), unit([-0.7, 0.1, 0.7])];
  test('with a target and a grip direction the hand\'s X lies along it and the grip point stays on the target', () => {
    let checked = 0;
    for (const kind of KINDS) for (let i = 0; i < 20; i++) for (const g of GRIPS) {
      const base = inputAt(kind, i * 0.05, true), p = poseFigure(body, { ...base, gripL: g, gripR: g }, createFigurePose());
      const P = proportions(body);
      for (const [n, t, h, sh] of [['handL', base.handL!, p.handL, 'upperArmL'], ['handR', base.handR!, p.handR, 'upperArmR']] as const) {
        const m = mat(p, n), x = new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
        const fore = new THREE.Vector3(...h).sub(at(p, n === 'handL' ? 'foreArmL' : 'foreArmR', 0, 0, 0)).normalize();
        void fore;
        expect(Math.abs(x.dot(new THREE.Vector3(...g))), `${kind} ${i} ${n}`).toBeGreaterThanOrEqual(0.999);
        expect(at(p, n, 0, -0.5, 0).distanceTo(new THREE.Vector3(...h)), `${kind} ${i} ${n} grip point`).toBeLessThan(1e-6);   // (parts are float32)
        if (dist(t, at(p, sh, 0, 0, 0).toArray() as V3) < P.upperArm + P.foreArm - 1e-3) expect(dist(h, t)).toBeLessThan(1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
  // The hash was taken at 27775ad (180e26dc5479e118) and re-taken at Look task 15 fix 1, where the IK elbow direction became
  // a continuous field (R23): that moves IK elbows with or without a grip. A zero grip, below, is still no grip.
  test('without a grip direction every pose is bit for bit what it was before (hash of the parts, see above)', () => {
    const g = createHash('sha1');
    for (const kind of KINDS) for (const dress of [false, true]) for (let i = 0; i < 20; i++) {
      const ph = i * 0.05, tg = { handL: [0.15, 1.05 + 0.15 * Math.sin(6 * ph), 0.45] as V3, handR: [-0.12, 1.1 + 0.1 * Math.cos(5 * ph), 0.5] as V3 };
      for (const inp of [{ kind, phase: ph, t: ph * 7, seed: 3 }, { kind, phase: ph, t: ph * 7, seed: 3, ...tg }, { kind, phase: ph, from: 'stand' as PoseKind, mix: ph, fromHandsFree: true, ...tg }])
        g.update(Buffer.from(poseFigure({ height: 1.7, build: 1, dress }, inp, createFigurePose()).parts.buffer));
    }
    expect(g.digest('hex').slice(0, 16)).toBe('24206c71b43ea83d');
  });
  test('a zero grip (the fist open) is no grip, bit for bit', () => {
    for (const kind of KINDS) for (let i = 0; i < 20; i++) {
      const t = inputAt(kind, i * 0.05, true), z: V3 = [0, 0, 0];
      expect(Array.from(poseFigure(body, { ...t, gripL: z, gripR: z }, createFigurePose()).parts)).toEqual(Array.from(poseFigure(body, t, createFigurePose()).parts));
    }
  });
  test('a grip direction without a target, or with a free hand at mix 0, changes nothing', () => {
    const g: V3 = [1, 0, 0];
    for (const kind of KINDS) {
      const a = poseFigure(body, inputAt(kind, 0.3, false), createFigurePose()), b = poseFigure(body, { ...inputAt(kind, 0.3, false), gripL: g, gripR: g }, createFigurePose());
      expect(Array.from(b.parts)).toEqual(Array.from(a.parts));
      const t = inputAt(kind, 0.3, true), free = { ...t, from: 'stand' as PoseKind, mix: 0, fromHandsFree: true };
      expect(Array.from(poseFigure(body, { ...free, gripL: g, gripR: g }, createFigurePose()).parts)).toEqual(Array.from(poseFigure(body, free, createFigurePose()).parts));
    }
  });
  test('as a target blends in from a free hand the hand turns to the grip direction with the same mix, a little per step', () => {
    const g: V3 = [1, 0, 0];
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= 50; i++) {
      const p = poseFigure(body, { ...inputAt('haul', 0.3, true), from: 'stand', mix: i / 50, fromHandsFree: true, gripL: g, gripR: g }, createFigurePose());
      const x = new THREE.Vector3().setFromMatrixColumn(mat(p, 'handL'), 0).normalize();
      if (prev) expect(x.dot(prev)).toBeGreaterThan(Math.cos((15 * Math.PI) / 180));
      if (i === 50) expect(Math.abs(x.x)).toBeGreaterThanOrEqual(0.999);
      prev = x;
    }
  });
});
