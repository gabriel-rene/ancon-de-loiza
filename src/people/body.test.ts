// src/people/body.test.ts
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { skinNormal, skinPoint } from '../shape/skin';
import { hasNaN, splitNormalShare, tris } from '../shape/testing';
import { buildBody, COLOR_SLOTS, FIST_FILL_AO, flip, GRIP_AXIS, OPT, wornPieces } from './body';
import { FIGURE_TRI_BUDGET_HI, FIGURE_TRI_BUDGET_LO, type Detail } from './geometry';
import { createFigurePose, PART_INDEX as B, PARTS, poseFigure, restFigure, type Body, type PartName, type PoseInput, type PoseKind, type V3 } from './rig';

const TIERS: [Detail, number][] = [['hi', FIGURE_TRI_BUDGET_HI], ['lo', FIGURE_TRI_BUDGET_LO]];
const geo: Record<Detail, THREE.BufferGeometry> = { hi: buildBody('hi'), lo: buildBody('lo') };
const bits = (...ids: number[]) => ids.reduce((m, i) => m | (1 << i), 0);
/** Worn pieces: trousers (straight hems, shoes, bare head) and a dress (its skirt, bare lower legs, bare feet, bare head). */
const TROUSERS = bits(OPT.straight, OPT.shoe), DRESS = bits(OPT.skirt, OPT.bare);
const HEADWEAR = [OPT.straw, OPT.fedora, OPT.cap, OPT.wrap, OPT.crop, OPT.close, OPT.bun];

/** The rest row (17 × 16) with the named parts hidden, as the rig hides them (all-zero matrices). */
const REST_POSE = restFigure(createFigurePose()), REST = REST_POSE.parts;
const without = (row: Float32Array, ...parts: PartName[]) => { const r = row.slice(); for (const p of parts) r.fill(0, B[p] * 16, B[p] * 16 + 16); return r; };
const REST_TROUSERS = without(REST, 'skirt'), REST_DRESS = without(REST, 'thighL', 'thighR', 'tail');
/** Where a part's matrix puts its origin (a limb's top joint). */
const originOf = (row: Float32Array, p: PartName) => new THREE.Vector3(row[B[p] * 16 + 12], row[B[p] * 16 + 13], row[B[p] * 16 + 14]);

const count = (g: THREE.BufferGeometry) => g.getAttribute('position').count;
/** Skinned positions of every vertex (a collapsed vertex is exactly the origin). */
function posed(g: THREE.BufferGeometry, row: Float32Array, opts: number): Float32Array {
  const n = count(g), out = new Float32Array(n * 3), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) skinPoint(g, i, row, opts, p).toArray(out, i * 3);
  return out;
}
const collapsed = (pts: Float32Array, i: number) => pts[i * 3] === 0 && pts[i * 3 + 1] === 0 && pts[i * 3 + 2] === 0;
const vec = (pts: Float32Array, i: number, out = new THREE.Vector3()) => out.fromArray(pts, i * 3);
/** Bones, weight of b, colour slot and piece id of vertex i. */
function info(g: THREE.BufferGeometry, i: number) {
  const sb = g.getAttribute('skinBones');
  return { a: sb.getX(i), b: sb.getY(i), w: g.getAttribute('skinBlend').getX(i), color: sb.getZ(i), opt: sb.getW(i) };
}
/** Vertex i moves with these bones only (a bone with no weight does not count). */
function onlyOn(g: THREE.BufferGeometry, i: number, ...parts: PartName[]) {
  const v = info(g, i), set = parts.map((p) => B[p]);
  return (v.w >= 1 || set.includes(v.a)) && (v.w <= 0 || set.includes(v.b));
}
const REST_ALL = { hi: posed(geo.hi, REST, ~0), lo: posed(geo.lo, REST, ~0) };
const triCount = (g: THREE.BufferGeometry) => g.index!.count / 3;
const corner = (g: THREE.BufferGeometry, t: number, k: number) => g.index!.getX(t * 3 + k);

/** The skin as drawn for one row and set of worn pieces: skinned positions and normals, the mesh's own triangles. */
function drawn(g: THREE.BufferGeometry, row: Float32Array, opts: number): THREE.BufferGeometry {
  const n = count(g), nor = new Float32Array(n * 3), v = new THREE.Vector3(), out = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) skinNormal(g, i, row, opts, v).toArray(nor, i * 3);
  out.setAttribute('position', new THREE.BufferAttribute(posed(g, row, opts), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(g.index);
  return out;
}
/** Welded point id per vertex (1e-5, as src/shape/testing does). */
function weldIds(pts: Float32Array): Int32Array {
  const map = new Map<string, number>(), ids = new Int32Array(pts.length / 3);
  for (let i = 0; i < ids.length; i++) {
    const k = `${Math.round(pts[i * 3] / 1e-5)},${Math.round(pts[i * 3 + 1] / 1e-5)},${Math.round(pts[i * 3 + 2] / 1e-5)}`;
    let id = map.get(k);
    if (id === undefined) { id = map.size; map.set(k, id); }
    ids[i] = id;
  }
  return ids;
}
/** Edges used by one triangle only, as pairs of vertex indices (degenerate triangles skipped). */
function openEdgeList(g: THREE.BufferGeometry, pts: Float32Array): [number, number][] {
  const ids = weldIds(pts), use = new Map<string, { n: number; e: [number, number] }>();
  for (let t = 0; t < triCount(g); t++) {
    const v = [corner(g, t, 0), corner(g, t, 1), corner(g, t, 2)], w = v.map((i) => ids[i]);
    if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue;
    for (let e = 0; e < 3; e++) {
      const a = w[e], b = w[(e + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`, u = use.get(key);
      if (u) u.n++; else use.set(key, { n: 1, e: [v[e], v[(e + 1) % 3]] });
    }
  }
  return [...use.values()].filter((u) => u.n === 1).map((u) => u.e);
}

describe.each(TIERS)('buildBody(%s)', (d, budget) => {
  const g = geo[d], rest = REST_ALL[d];

  test('fits the triangle budget, with every optional piece; no NaN', () => {
    expect(tris(g)).toBeLessThanOrEqual(budget);
    expect(hasNaN(g)).toBe(false);
    for (const name of ['positionB', 'normalB', 'occlusion']) for (const x of g.getAttribute(name).array as Float32Array) expect(Number.isNaN(x)).toBe(false);
  });

  test('one indexed mesh on the 17 parts: colour slots under COLOR_SLOTS, piece ids from OPT, occlusion 0–1', () => {
    expect(g.index).not.toBeNull();
    const ids = new Set<number>([0, ...Object.values(OPT)]), seen = new Set<number>(), bones = new Set<number>(), slots = new Set<number>();
    for (let i = 0; i < count(g); i++) {
      const v = info(g, i);
      expect(v.a).toBeLessThan(PARTS.length); expect(v.b).toBeLessThan(PARTS.length);
      expect(v.color).toBeLessThan(COLOR_SLOTS);
      expect(ids.has(v.opt)).toBe(true);
      seen.add(v.opt); bones.add(v.a); bones.add(v.b); slots.add(v.color);
    }
    expect(seen.size).toBe(ids.size);                 // every optional piece is in the mesh
    expect(bones.size).toBe(PARTS.length);            // every part carries skin
    expect(slots.size).toBe(COLOR_SLOTS);             // every colour slot is used
    const o = g.getAttribute('occlusion').array as Float32Array;
    expect(o.length).toBe(count(g));
    expect(o.every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(o.some((x) => x > 0.2)).toBe(true);
  });

  test('rest: the rest matrices give back the modelled figure, 1 ± 0.02 tall with its feet at y = 0 ± 0.005', () => {
    for (const [row, opts] of [[REST_TROUSERS, TROUSERS], [REST_TROUSERS, bits(OPT.flare, OPT.bare)], [REST_DRESS, DRESS], [REST_DRESS, bits(OPT.skirt, OPT.shoe)]] as const) {
      const pts = posed(g, row, opts), box = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i < count(g); i++) if (!collapsed(pts, i)) box.expandByPoint(vec(pts, i, v));
      expect(box.max.y).toBeGreaterThanOrEqual(0.98); expect(box.max.y).toBeLessThanOrEqual(1.02);
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.005);
      expect(box.max.x).toBeCloseTo(-box.min.x, 4);                       // left and right are mirror images
      expect(box.max.x).toBeGreaterThan(0.12); expect(box.max.x).toBeLessThan(0.16);   // shoulders (rig: shoulderHalf 0.12 + the arm)
    }
    // Every vertex has a mirror twin across x = 0.
    const keys = new Set<string>(), key = (x: number, y: number, z: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    for (let i = 0; i < count(g); i++) keys.add(key(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]));
    for (let i = 0; i < count(g); i++) expect(keys.has(key(-rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]))).toBe(true);
  });

  test('trousers worn (flare off, shoe on, no hat): smooth skin, open only at hems, cuffs and the collar', () => {
    const skin = drawn(g, REST_TROUSERS, TROUSERS), pts = skin.getAttribute('position').array as Float32Array;
    expect(splitNormalShare(skin)).toBeLessThan(0.2);
    const open = openEdgeList(g, pts);
    expect(open.length).toBeGreaterThan(0);
    const allowed = (i: number) => {
      const y = pts[i * 3 + 1], x = pts[i * 3];
      if (onlyOn(g, i, 'tail')) return true;                                          // the shirt hem (and its top, tucked into the trunk)
      if (onlyOn(g, i, 'shinL', 'shinR') && y < 0.12) return true;                    // trouser cuffs
      return onlyOn(g, i, 'torso', 'head') && y > 0.8 && Math.abs(x) < 0.06;          // the collar and the neck inside it
    };
    for (const [i, j] of open) expect(allowed(i) && allowed(j), `open edge at y = ${pts[i * 3 + 1].toFixed(3)}, x = ${pts[i * 3].toFixed(3)}`).toBe(true);
  });

  /** The ring of skin at a joint (rest height `y`, blending parts a and b): one vertex per point, in order round the limb. */
  function jointRing(a: PartName, b: PartName, y: number): number[] {
    const ids: number[] = [], seen = new Set<string>(), c = new THREE.Vector3();
    for (let i = 0; i < count(g); i++) {
      const v = info(g, i), key = `${Math.round(rest[i * 3] * 1e5)},${Math.round(rest[i * 3 + 2] * 1e5)}`;
      if (!(v.w > 0 && v.w < 1) || !onlyOn(g, i, a, b) || Math.abs(rest[i * 3 + 1] - y) > 1e-4 || seen.has(key)) continue;
      seen.add(key); ids.push(i); c.add(vec(rest, i));
    }
    c.multiplyScalar(1 / ids.length);
    return ids.sort((p, q) => Math.atan2(rest[p * 3 + 2] - c.z, rest[p * 3] - c.x) - Math.atan2(rest[q * 3 + 2] - c.z, rest[q * 3] - c.x));
  }
  const ringArea = (ids: number[], pts: Float32Array) => {
    const s = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    ids.forEach((i, k) => s.add(p.crossVectors(vec(pts, i, p), vec(pts, ids[(k + 1) % ids.length], q))));
    return s.length() / 2;
  };
  /** No blending triangle of the drawn skin faces against its own vertex normals. */
  function expectNoBandFlip(row: Float32Array, opts: number) {
    const pts = posed(g, row, opts), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3();
    let band = 0;
    for (let t = 0; t < triCount(g); t++) {
      const v = [corner(g, t, 0), corner(g, t, 1), corner(g, t, 2)];
      if (!v.some((i) => { const w = info(g, i).w; return w > 0 && w < 1; }) || v.some((i) => collapsed(pts, i))) continue;
      band++;
      vec(pts, v[0], a); vec(pts, v[1], b); vec(pts, v[2], c);
      const face = b.sub(a).cross(c.sub(a));
      s.set(0, 0, 0);
      for (const i of v) s.add(skinNormal(g, i, row, opts, n));
      expect(face.dot(s), `triangle ${t}`).toBeGreaterThan(0);
    }
    expect(band).toBeGreaterThan(0);
  }
  const UNIT: Body = { height: 1, build: 1, dress: false };
  /** Unit direction of a limb segment (its matrix maps y 0 → −1 onto the segment). */
  const along = (row: Float32Array, p: PartName) => new THREE.Vector3(-row[B[p] * 16 + 4], -row[B[p] * 16 + 5], -row[B[p] * 16 + 6]).normalize();

  test('elbow at 90° (hand target in front of the shoulder): the joint ring keeps ≥ 0.6 of its rest area; no band triangle flips', () => {
    const fp = createFigurePose(), input: PoseInput = { kind: 'stand', phase: 0 };
    poseFigure(UNIT, input, fp);
    const sh = originOf(fp.parts, 'upperArmL'), restSh = originOf(REST, 'upperArmL'), restEl = originOf(REST, 'foreArmL');
    const D = Math.hypot(restSh.y - restEl.y, restEl.y - REST_POSE.handL[1]);   // upper arm and forearm at right angles
    input.handL = [sh.x, sh.y, sh.z + D]; input.handR = [-sh.x, sh.y, sh.z + D];
    poseFigure(UNIT, input, fp);
    expect(Math.abs(along(fp.parts, 'upperArmL').dot(along(fp.parts, 'foreArmL')))).toBeLessThan(0.02);   // a right angle
    const pts = posed(g, fp.parts, TROUSERS);
    for (const [a, b] of [['upperArmL', 'foreArmL'], ['upperArmR', 'foreArmR']] as const) {
      const ring = jointRing(a, b, restEl.y);
      expect(ring.length).toBeGreaterThanOrEqual(6);
      expect(ringArea(ring, pts) / ringArea(ring, rest)).toBeGreaterThanOrEqual(0.6);
    }
    expectNoBandFlip(fp.parts, TROUSERS);
  });

  test("knee at 90° ('sit'): the joint ring keeps ≥ 0.6 of its rest area; no band triangle flips", () => {
    const fp = poseFigure(UNIT, { kind: 'sit', phase: 0 }, createFigurePose());
    expect(Math.abs(along(fp.parts, 'thighL').dot(along(fp.parts, 'shinL')))).toBeLessThan(0.15);   // 'sit' bends the knee 83°
    const pts = posed(g, fp.parts, TROUSERS), knee = originOf(REST, 'shinL').y;
    for (const [a, b] of [['thighL', 'shinL'], ['thighR', 'shinR']] as const) {
      const ring = jointRing(a, b, knee);
      expect(ring.length).toBeGreaterThanOrEqual(6);
      expect(ringArea(ring, pts) / ringArea(ring, rest)).toBeGreaterThanOrEqual(0.6);
    }
    expectNoBandFlip(fp.parts, TROUSERS);
  });

  test('Review Focus 4 — tall, short, thin and broad bodies, dress and trousers, every pose: no edge longer than 0.35 × height, thigh caps inside the trunk, the balls of the shoulders on their joints', { timeout: 120_000 }, () => {
    const n = count(g), fp = createFigurePose(), v = new THREE.Vector3(), trunkBox = new THREE.Box3();
    const cap: number[] = [], ball: [number, PartName][] = [], trunk: number[] = [];
    for (let i = 0; i < n; i++) {
      // A limb cap: the skin of a thigh or an upper arm above its own joint (the arm's is the upper half of the shoulder's ball).
      for (const p of ['thighL', 'thighR'] as const) if (onlyOn(g, i, p) && rest[i * 3 + 1] >= originOf(REST, p).y - 1e-6) cap.push(i);
      for (const p of ['upperArmL', 'upperArmR'] as const) if (onlyOn(g, i, p) && rest[i * 3 + 1] >= originOf(REST, p).y - 1e-6) ball.push([i, p]);
      if (onlyOn(g, i, 'hips', 'torso')) trunk.push(i);
    }
    expect(ball.length).toBeGreaterThanOrEqual(2 * 7);
    expect(cap.length).toBeGreaterThanOrEqual(2 * 7);
    // At rest the ball is a sphere about the joint: every vertex of its upper half is one distance from it.
    const radius = ball.map(([i, p]) => vec(rest, i, v).distanceTo(originOf(REST, p)));
    expect(Math.max(...radius) - Math.min(...radius)).toBeLessThan(1e-4);
    expect(radius[0]).toBeGreaterThan(0.03); expect(radius[0]).toBeLessThan(0.04);
    let worst = 0;
    for (const height of [1.5, 1.9]) for (const build of [0.85, 1.2]) for (const dress of [false, true]) {
      const body: Body = { height, build, dress }, opts = dress ? DRESS : TROUSERS;
      for (const kind of ['stand', 'walk', 'haul', 'pole', 'sit'] as PoseKind[]) for (let k = 0; k <= 20; k++) {
        poseFigure(body, { kind, phase: k * 0.05 }, fp);
        const pts = posed(g, fp.parts, opts), where = `${height} m × ${build}, ${dress ? 'dress' : 'trousers'}, ${kind} ${k * 0.05}`;
        let longest = 0;
        for (let t = 0; t < triCount(g); t++) for (let e = 0; e < 3; e++) {
          const i = corner(g, t, e) * 3, j = corner(g, t, (e + 1) % 3) * 3;
          longest = Math.max(longest, Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1], pts[i + 2] - pts[j + 2]));
        }
        worst = Math.max(worst, longest / height);
        expect(longest, where).toBeLessThanOrEqual(0.35 * height);
        trunkBox.makeEmpty();
        for (const i of trunk) trunkBox.expandByPoint(vec(pts, i, v));
        trunkBox.expandByScalar(0.01);
        let live = 0;
        for (const i of cap) if (!collapsed(pts, i)) { live++; expect(trunkBox.containsPoint(vec(pts, i, v)), where).toBe(true); }
        expect(live).toBe(dress && kind !== 'sit' ? 0 : cap.length);   // on its feet a dress hides the thighs, caps and all
        // The ball stays on its joint, scaled with the body (the arm's matrix: build across it, height along it).
        for (const [i, p] of ball) expect(vec(pts, i, v).distanceTo(originOf(fp.parts, p)), where).toBeLessThanOrEqual(1.01 * radius[0] * height * Math.max(1, build));   // (a hanging arm is 0.5 % long: its elbow stands out)
      }
    }
    expect(worst).toBeGreaterThan(0.05);
  });

  // ---- The shoulder ------------------------------------------------------------------------------------------------
  /** Straight arms on a trunk leaning `lean`: the left `a` rad forward of straight down, the right as far back (hand targets out of reach). */
  function armsAt(lean: number, a: number): Float32Array {
    const fp = createFigurePose(), input: PoseInput = { kind: 'stand', phase: 0, lean };
    poseFigure(UNIT, input, fp);
    const far = (p: PartName, b: number): V3 => { const s = originOf(fp.parts, p); return [s.x, s.y - Math.cos(b), s.z + Math.sin(b)]; };
    input.handL = far('upperArmL', a); input.handR = far('upperArmR', -a);
    return poseFigure(UNIT, input, fp).parts.slice();
  }
  /** The poses a shoulder has to hold in: every kind on foot, hauling on a rope and poling with hand targets, leaning to 0.5 rad with the arms swung to ± 45°. */
  function shoulderPoses(): [string, Float32Array][] {
    const out: [string, Float32Array][] = [], fp = createFigurePose();
    for (const kind of ['stand', 'walk', 'haul', 'pole'] as PoseKind[]) for (let k = 0; k < 8; k++) {
      out.push([`${kind} ${k / 8}`, poseFigure(UNIT, { kind, phase: k / 8, t: k, seed: 3 }, fp).parts.slice()]);
    }
    for (let k = 0; k < 4; k++) {
      out.push([`haul ${k / 4}, hands on a rope`, poseFigure(UNIT, { kind: 'haul', phase: k / 4, handL: [0.04, 0.6, 0.32], handR: [-0.04, 0.62, 0.2] }, fp).parts.slice()]);
      out.push([`pole ${k / 4}, hands on the pole`, poseFigure(UNIT, { kind: 'pole', phase: k / 4, handL: [0.1, 0.78, 0.22], handR: [-0.06, 0.55, 0.3] }, fp).parts.slice()]);
    }
    for (const lean of [-0.5, -0.25, 0, 0.25, 0.5]) for (const a of [Math.PI / 8, Math.PI / 4]) out.push([`lean ${lean}, arms ± ${a.toFixed(2)}`, armsAt(lean, a)]);
    return out;
  }
  /** Triangles of the always-worn skin whose three vertices all pass `keep`. */
  const trisWhere = (keep: (i: number) => boolean) => {
    const out: number[] = [];
    for (let t = 0; t < triCount(g); t++) if ([0, 1, 2].every((k) => info(g, corner(g, t, k)).opt === 0 && keep(corner(g, t, k)))) out.push(t);
    return out;
  };

  test("shoulders — stand, walk, haul, pole, leaning to 0.5 rad with the arms swung ± 45°: the arm's skin never lies in the trunk's (no teeth), nothing opens round its pivot (no gap)", { timeout: 240_000 }, () => {
    // Teeth: where the arm's skin and the trunk's run together (under NEAR apart, their faces within GRAZE of each other),
    // their facets come through one another in turn. Skins that cross steeply, or face away from each other, do not.
    const NEAR = 0.0015, GRAZE = Math.cos((25 * Math.PI) / 180), ZONE = 0.07;
    const BARY = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]];
    const DIRS = Array.from({ length: 150 }, (_, k) => { const y = 1 - (2 * k + 1) / 150, r = Math.sqrt(1 - y * y), a = k * 2.399963; return new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)); });
    const tri = new THREE.Triangle(), q = new THREE.Vector3(), nq = new THREE.Vector3(), p = new THREE.Vector3(), np = new THREE.Vector3(), ray = new THREE.Ray(), hit = new THREE.Vector3(), c = new THREE.Vector3();
    const poses = shoulderPoses(), teeth: string[] = [], gaps: string[] = [];
    const body = trisWhere((i) => onlyOn(g, i, 'hips', 'torso', 'head'));
    for (const side of ['L', 'R'] as const) {
      const upper = `upperArm${side}` as PartName, pivot0 = originOf(REST, upper);
      const nearRest = (t: number, r: number) => [0, 1, 2].some((k) => vec(rest, corner(g, t, k), q).distanceTo(pivot0) < r);
      const arm = trisWhere((i) => onlyOn(g, i, upper)), cuff = arm.filter((t) => nearRest(t, ZONE + 0.03));
      const trunk = trisWhere((i) => onlyOn(g, i, 'torso')).filter((t) => nearRest(t, 0.12));
      expect(cuff.length).toBeGreaterThanOrEqual(12); expect(trunk.length).toBeGreaterThanOrEqual(12);
      const centre = new Float32Array(trunk.length * 4);
      for (const [name, row] of poses) {
        const pos = posed(g, row, TROUSERS);
        const pivot = originOf(row, upper), set = (t: number) => { tri.a.fromArray(pos, corner(g, t, 0) * 3); tri.b.fromArray(pos, corner(g, t, 1) * 3); tri.c.fromArray(pos, corner(g, t, 2) * 3); };
        trunk.forEach((t, k) => { set(t); tri.getMidpoint(c); c.toArray(centre, k * 4); centre[k * 4 + 3] = Math.max(c.distanceTo(tri.a), c.distanceTo(tri.b), c.distanceTo(tri.c)); });
        let graze = 0, samples = 0, first = '';
        for (const t of cuff) for (const b of BARY) {
          q.set(0, 0, 0);
          for (let k = 0; k < 3; k++) { const i = corner(g, t, k) * 3; q.x += b[k] * pos[i]; q.y += b[k] * pos[i + 1]; q.z += b[k] * pos[i + 2]; }
          if (q.distanceTo(pivot) > ZONE) continue;
          set(t); tri.getNormal(nq); samples++;
          for (let k = 0; k < trunk.length; k++) {
            if (Math.hypot(q.x - centre[k * 4], q.y - centre[k * 4 + 1], q.z - centre[k * 4 + 2]) > centre[k * 4 + 3] + NEAR) continue;
            set(trunk[k]);
            if (tri.closestPointToPoint(q, p).distanceTo(q) > NEAR) continue;
            if (tri.getNormal(np).dot(nq) > GRAZE) { if (graze++ === 0) first = q.clone().sub(pivot).multiplyScalar(1000).toArray().map(Math.round).join(', '); break; }
          }
        }
        expect(samples, name).toBeGreaterThan(40);
        if (graze > 0) teeth.push(`${name}, ${side}: ${graze} of ${samples}, first (${first}) mm from the joint`);
        // No gap: a ray from the pivot meets skin whichever way it goes (but for those that run down the sleeve).
        const axis = along(row, upper);
        let open = 0;
        for (const d of DIRS) {
          if (d.dot(axis) > 0.75) continue;
          ray.set(pivot, d);
          let met = false;
          for (const list of [arm, body]) { for (const t of list) { set(t); if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit)) { met = true; break; } } if (met) break; }
          if (!met) open++;
        }
        if (open > 0) gaps.push(`${name}, ${side}: ${open}`);
      }
    }
    expect(gaps).toEqual([]);
    expect(teeth).toEqual([]);
  });

  test('a dress: thigh and shirt-tail skin collapses, the skirt is worn; trousers: the skirt collapses', () => {
    const dress = posed(g, REST_DRESS, DRESS), trousers = posed(g, REST_TROUSERS, TROUSERS);
    let thigh = 0, tail = 0, skirt = 0, knee = 0;
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < count(g); i++) {
      const o = info(g, i);
      // The skirt is an optional piece on `skirt` and, toward its top, `hips`: unworn, it collapses whole, waist and all.
      if (o.opt === OPT.skirt) { skirt++; expect(onlyOn(g, i, 'hips', 'skirt')).toBe(true); expect(collapsed(dress, i)).toBe(false); expect(collapsed(trousers, i)).toBe(true); box.expandByPoint(vec(dress, i, v)); }
      if (o.opt !== 0) continue;
      // Skin on a thigh alone goes with it; the top of the knee's band (thigh, shin, weight 0) follows the shin instead.
      if (o.a === o.b && (o.a === B.thighL || o.a === B.thighR)) { thigh++; expect(collapsed(dress, i)).toBe(true); expect(collapsed(trousers, i)).toBe(false); }
      else if (onlyOn(g, i, 'tail')) { tail++; expect(collapsed(dress, i)).toBe(true); expect(collapsed(trousers, i)).toBe(false); }
      else {
        // Everything else is worn either way, and where it is: the knee skin follows the shin when the thigh is hidden.
        expect(collapsed(dress, i)).toBe(false);
        expect(vec(dress, i, v).distanceTo(vec(rest, i))).toBeLessThan(1e-5);
        if (onlyOn(g, i, 'thighL', 'shinL') && !onlyOn(g, i, 'shinL')) knee++;
      }
    }
    expect(Math.min(thigh, tail, skirt, knee)).toBeGreaterThan(0);
    // The skirt hangs from the waist to above the ankles (rig: top 0.55 H, hem 0.09 H).
    expect(box.max.y).toBeGreaterThan(0.54); expect(box.min.y).toBeCloseTo(0.09, 2);
  });

  // ---- Cloth: the skirt's waist, seated figures -----------------------------------------------------------------------
  const cloth = (slot: number) => { const out: number[] = []; for (let i = 0; i < count(g); i++) if (info(g, i).color === slot) out.push(i); return out; };

  test("a dress on its feet — stand, walk, haul, pole: the skirt hangs from a waist of body width, however far the stride spreads its hem", () => {
    const d: Body = { height: 1, build: 1, dress: true }, fp = createFigurePose(), v = new THREE.Vector3(), ex = new THREE.Vector3(), ez = new THREE.Vector3();
    const waist = cloth(B.skirt).filter((i) => rest[i * 3 + 1] > 0.5);   // the skirt's skin above the seat
    expect(waist.length).toBeGreaterThanOrEqual(8);
    let hem = 0;
    for (const kind of ['stand', 'walk', 'haul', 'pole'] as PoseKind[]) for (let k = 0; k < 8; k++) {
      poseFigure(d, { kind, phase: k / 8 }, fp);
      const pts = posed(g, fp.parts, DRESS), o = originOf(fp.parts, 'hips'), h = B.hips * 16;
      ex.fromArray(fp.parts, h).normalize(); ez.fromArray(fp.parts, h + 8).normalize();   // across and along the pelvis
      for (const i of waist) {
        expect(collapsed(pts, i)).toBe(false);
        vec(pts, i, v).sub(o);
        expect(Math.abs(v.dot(ex)), `${kind} ${k / 8}: waist width`).toBeLessThanOrEqual(0.115);   // the seat is 0.098 wide, 0.05 deep
        expect(Math.abs(v.dot(ez)), `${kind} ${k / 8}: waist depth`).toBeLessThanOrEqual(0.075);
      }
      for (const i of cloth(B.skirt)) hem = Math.max(hem, Math.abs(vec(pts, i, v).sub(o).dot(ez)));
    }
    expect(hem).toBeGreaterThan(0.2);   // the hem does spread (the pole stride)
  });

  test('seated, in trousers and in a dress, on a bench and at the wheel: the shirt tail stays round the hips and the skirt on the legs (no slab, no tent)', () => {
    const fp = createFigurePose(), v = new THREE.Vector3(), seg = new THREE.Line3(), near = new THREE.Vector3();
    for (const dress of [false, true]) for (const legFwd of [0, 1.2]) {
      poseFigure({ height: 1, build: 1, dress }, { kind: 'sit', phase: 0, legFwd }, fp);
      const pts = posed(g, fp.parts, dress ? DRESS : TROUSERS), where = `${dress ? 'dress' : 'trousers'}, legFwd ${legFwd}`;
      const mid = (a: PartName, b: PartName) => originOf(fp.parts, a).add(originOf(fp.parts, b)).multiplyScalar(0.5);
      const line = [originOf(fp.parts, 'hips'), mid('shinL', 'shinR'), mid('footL', 'footR')];   // hips, knees, ankles
      const off = (i: number) => Math.min(...[0, 1].map((k) => { seg.set(line[k], line[k + 1]).closestPointToPoint(vec(pts, i, v), true, near); return near.distanceTo(v); }));
      const live = (slot: number) => cloth(slot).filter((i) => !collapsed(pts, i));
      expect(live(dress ? B.tail : B.skirt).length).toBe(0);
      const worn = live(dress ? B.skirt : B.tail);
      expect(worn.length).toBeGreaterThanOrEqual(12);
      // No further from the line of the legs than 1.3 × the body's half width (0.144: the shoulders).
      for (const i of worn) expect(off(i), where).toBeLessThanOrEqual(1.3 * 0.144);
      if (!dress) for (const i of worn) expect(vec(pts, i, v).distanceTo(line[0]), where).toBeLessThanOrEqual(0.16);   // round the hips
      // In a dress the lap is the thighs, under cloth of the dress's colour slot.
      if (dress) expect(cloth(B.thighL).some((i) => !collapsed(pts, i))).toBe(true);
    }
  });

  if (d === 'hi') test('a shoe is rounded — its outline from the side (toe cap, instep) and from above (toe) turns no corner of more than 65° and 40°', () => {
    const pts: V3[] = [];
    for (let i = 0; i < count(g); i++) if (info(g, i).opt === OPT.shoe && onlyOn(g, i, 'footL')) pts.push(vec(rest, i).toArray() as V3);
    expect(pts.length).toBeGreaterThanOrEqual(60);
    // The sharpest corner of the convex outline of `q` among the corners that `keep` lets through, in degrees.
    const corner2 = (q: [number, number][], keep: (p: [number, number]) => boolean) => {
      const s = [...q].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
      const hull = [...half(s), ...half(s.reverse())];
      let worst = 0;
      hull.forEach((p, k) => {
        if (!keep(p)) return;
        const a = hull[(k + hull.length - 1) % hull.length], b = hull[(k + 1) % hull.length], u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]];
        worst = Math.max(worst, (Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(w[0], w[1]))))) * 180) / Math.PI);
      });
      return worst;
    };
    // From the side: ahead of the ankle — the instep, and the toe cap round to the sole (a wedge ends in one sharp corner).
    const side = corner2(pts.map((p) => [p[2], p[1]]), (p) => p[0] > 0.03);
    // From above: the front half — the toe.
    const plan = corner2(pts.map((p) => [p[0], p[2]]), (p) => p[1] > 0.05);
    expect(side).toBeGreaterThan(5);
    expect(plan).toBeGreaterThan(5);
    expect([side <= 65, plan <= 40, Math.round(side), Math.round(plan)]).toEqual([true, true, Math.round(side), Math.round(plan)]);
  });

  test('each hat and hair piece alone: its skin appears on the head, the others collapse', () => {
    const head = originOf(REST, 'head'), v = new THREE.Vector3();
    for (const id of HEADWEAR) {
      const pts = posed(g, REST_TROUSERS, TROUSERS | (1 << id));
      let own = 0;
      for (let i = 0; i < count(g); i++) {
        const o = info(g, i);
        if (!HEADWEAR.includes(o.opt as typeof HEADWEAR[number])) continue;
        expect(onlyOn(g, i, 'head')).toBe(true);
        expect(o.color).toBe(o.opt <= OPT.wrap ? 17 : 18);              // hat slot, hair slot
        if (o.opt !== id) { expect(collapsed(pts, i)).toBe(true); continue; }
        own++;
        expect(vec(pts, i, v).distanceTo(vec(rest, i))).toBeLessThan(1e-5);
        expect(v.distanceTo(head)).toBeLessThan(0.16);                   // on the head (a straw brim reaches 0.114 + its height)
        expect(v.y).toBeGreaterThan(head.y - 0.03);
      }
      expect(own, `piece ${id}`).toBeGreaterThanOrEqual(12);
    }
  });

  test('shin and foot pieces: flare or straight hems on the shins, shoes or bare feet; worn alone, the other collapses', () => {
    const pairs: [number, number, PartName[]][] = [[OPT.flare, OPT.straight, ['shinL', 'shinR']], [OPT.shoe, OPT.bare, ['shinL', 'shinR', 'footL', 'footR']]];
    for (const [x, y, parts] of pairs) for (const [worn, other] of [[x, y], [y, x]]) {
      const pts = posed(g, REST_TROUSERS, 1 << worn);
      let own = 0;
      for (let i = 0; i < count(g); i++) {
        const o = info(g, i).opt;
        if (o === worn) { own++; expect(collapsed(pts, i)).toBe(false); expect(onlyOn(g, i, ...parts)).toBe(true); }
        if (o === other) expect(collapsed(pts, i)).toBe(true);
      }
      expect(own).toBeGreaterThanOrEqual(12);
    }
  });
});

// ---- Task 14: the face, the hands, the two face morphs ----------------------------------------------------------------
describe("buildBody('hi'): a simple face, hands with fingers, two face morphs", () => {
  const g = geo.hi, n = count(g), pos = g.getAttribute('position'), occ = g.getAttribute('occlusion');
  const HEAD_R = REST[B.head * 16];
  /** The head's own skin: always worn, on `head` alone. Its `position` is then in head units (head radius 1, origin at the head's centre). */
  const skin: number[] = [];
  for (let i = 0; i < n; i++) { const o = info(g, i); if (o.opt === 0 && o.a === B.head && o.b === B.head) skin.push(i); }
  const hu = (i: number, out = new THREE.Vector3()) => out.fromBufferAttribute(pos, i);
  /**
   * The head ellipsoid, in head units: the rig's head (radius 1, its top at 1.15 — `headTop`) at the width the head was
   * first modelled on (0.94). This is its front at (x, y).
   */
  const ellipsoidZ = (x: number, y: number) => Math.sqrt(Math.max(0, 1 - (x / 0.94) ** 2 - (y / 1.15) ** 2));
  /** The face: the head's skin in front, from the chin to the brow. */
  const face = skin.filter((i) => { const p = hu(i); return p.z > 0 && p.y > -1 && p.y < 0.35; });
  /** A morph's offset of vertex i in head units (the attribute is in bone a's unit space: through a's rest matrix, without its translation). */
  const delta = (name: 'morphA' | 'morphB', i: number, out = new THREE.Vector3()) => {
    const a = info(g, i).a * 16;
    out.fromBufferAttribute(g.getAttribute(name), i);
    const x = out.x, y = out.y, z = out.z;
    return out.set(REST[a] * x + REST[a + 4] * y + REST[a + 8] * z, REST[a + 1] * x + REST[a + 5] * y + REST[a + 9] * z, REST[a + 2] * x + REST[a + 6] * y + REST[a + 10] * z).divideScalar(HEAD_R);
  };

  test('hi stays under 6500 triangles with the face and the fingers', () => {
    expect(FIGURE_TRI_BUDGET_HI).toBe(6500);
    expect(tris(g)).toBeLessThanOrEqual(6500);
    expect(face.length).toBeGreaterThanOrEqual(80);
  });

  test('the nose tip stands ≥ 0.12 ahead of the head ellipsoid, on the centre line, between the eyes and the mouth', () => {
    const tip = hu(face.reduce((best, i) => (hu(i).z > hu(best).z ? i : best)));
    expect(Math.abs(tip.x)).toBeLessThanOrEqual(1e-6);
    expect(tip.y).toBeGreaterThan(-0.5); expect(tip.y).toBeLessThan(-0.2);
    expect(tip.z - ellipsoidZ(tip.x, tip.y)).toBeGreaterThanOrEqual(0.12);
  });

  test('two eye sockets (the only skin with occlusion 1), each ≥ 0.04 behind the head ellipsoid, under the brow', () => {
    const dark: number[] = [];
    for (let i = 0; i < n; i++) if (occ.getX(i) === 1) dark.push(i);
    expect(dark.length).toBe(2);
    for (const i of dark) expect(face.includes(i)).toBe(true);
    const [l, r] = dark.map((i) => hu(i));
    expect(l.x).toBeCloseTo(-r.x, 6); expect(l.y).toBeCloseTo(r.y, 6); expect(l.z).toBeCloseTo(r.z, 6);
    for (const p of [l, r]) {
      expect(Math.abs(p.x)).toBeGreaterThan(0.2); expect(Math.abs(p.x)).toBeLessThan(0.5);
      expect(p.y).toBeGreaterThan(-0.05); expect(p.y).toBeLessThan(0.2);
      expect(ellipsoidZ(p.x, p.y) - p.z).toBeGreaterThanOrEqual(0.04);
    }
    // The brow above a socket and the cheek below it both stand in front of it: an inset, not a mark on the skin.
    const near = (x: number, y0: number, y1: number) => Math.max(...face.map((i) => hu(i)).filter((p) => Math.abs(p.x - x) < 0.02 && p.y > y0 && p.y < y1).map((p) => p.z));
    expect(near(l.x, l.y + 0.05, l.y + 0.3)).toBeGreaterThan(l.z + 0.04);
    expect(near(l.x, l.y - 0.35, l.y - 0.05)).toBeGreaterThan(l.z + 0.04);
  });

  test('with the morphs at 0 the face is mirror-symmetric in x within 1e-6 (head units)', () => {
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (const i of skin) {
      hu(i, p);
      const twin = skin.find((j) => { hu(j, q); return Math.abs(q.x + p.x) <= 1e-6 && Math.abs(q.y - p.y) <= 1e-6 && Math.abs(q.z - p.z) <= 1e-6; });
      expect(twin, `vertex ${i} at ${p.toArray().map((v) => v.toFixed(4))}`).not.toBeUndefined();
      expect(occ.getX(twin!)).toBe(occ.getX(i));
    }
  });

  test('morphA (nose width) and morphB (jaw width): every delta ≤ 0.08 of the head radius, on the face only, mirrored', () => {
    const d = new THREE.Vector3(), e = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    const inFace = new Set(skin);
    for (const name of ['morphA', 'morphB'] as const) {
      let most = 0, moved = 0;
      for (let i = 0; i < n; i++) {
        const l = delta(name, i, d).length();
        expect(l).toBeLessThanOrEqual(0.08);
        if (l === 0) continue;
        moved++; most = Math.max(most, l);
        expect(inFace.has(i), `${name} moves vertex ${i}, which is not the head's skin`).toBe(true);
        hu(i, p);
        // Width only: the offset is across the face, and it leaves the centre line alone.
        expect(Math.abs(d.x)).toBeGreaterThan(5 * Math.hypot(d.y, d.z));
        expect(Math.abs(p.x)).toBeGreaterThan(0.01);
        // The nose is between the eyes and the mouth, the jaw below the cheeks.
        if (name === 'morphA') { expect(Math.abs(p.x)).toBeLessThan(0.4); expect(p.y).toBeGreaterThan(-0.55); expect(p.y).toBeLessThan(0.1); expect(p.z).toBeGreaterThan(0.8); }
        else expect(p.y).toBeLessThan(-0.3);
        // Its mirror twin moves the mirrored way, so a morphed face is still symmetric.
        const twin = skin.find((j) => { hu(j, q); return Math.abs(q.x + p.x) <= 1e-6 && Math.abs(q.y - p.y) <= 1e-6 && Math.abs(q.z - p.z) <= 1e-6; })!;
        delta(name, twin, e);
        expect(e.x).toBeCloseTo(-d.x, 6); expect(e.y).toBeCloseTo(d.y, 6); expect(e.z).toBeCloseTo(d.z, 6);
        // A positive number widens.
        expect(Math.sign(d.x)).toBe(Math.sign(p.x));
      }
      expect(moved, name).toBeGreaterThanOrEqual(4);
      expect(most, name).toBeGreaterThanOrEqual(0.03);
    }
  });

  test('morphs at ± 1: no face triangle flips', () => {
    const mA = g.getAttribute('morphA'), mB = g.getAttribute('morphB');
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n0 = new THREE.Vector3(), n1 = new THREE.Vector3(), v = new THREE.Vector3();
    const inFace = new Set(skin);
    let seen = 0;
    for (let t = 0; t < triCount(g); t++) {
      const c = [corner(g, t, 0), corner(g, t, 1), corner(g, t, 2)];
      if (!c.every((i) => inFace.has(i))) continue;
      seen++;
      c.forEach((i, k) => hu(i, p[k]));
      n0.crossVectors(v.subVectors(p[1], p[0]), n1.subVectors(p[2], p[0]));
      // …and at rest it faces the way its vertex normals do.
      v.set(0, 0, 0);
      for (const i of c) v.add(n1.fromBufferAttribute(g.getAttribute('normal'), i));
      expect(n0.dot(v), `triangle ${t} at rest`).toBeGreaterThan(0);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        c.forEach((i, k) => m[k].copy(p[k]).addScaledVector(v.fromBufferAttribute(mA, i), a).addScaledVector(v.fromBufferAttribute(mB, i), b));
        n1.crossVectors(v.subVectors(m[1], m[0]), m[2].sub(m[0]));
        expect(n1.dot(n0), `triangle ${t}, morphs ${a}, ${b}`).toBeGreaterThan(0);
        // No sliver either: it keeps at least a third of its area.
        expect(n1.length(), `triangle ${t}, morphs ${a}, ${b}`).toBeGreaterThan(n0.length() / 3);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(600);
  });

  // R20: the hand is one solid loose fist. The lower bound is 0.010 × height (the brief's 0.015 left a 2.2 cm rope
  // floating in a ring); the skin that fills the inside of the curl (occlusion FIST_FILL_AO) is not a finger.
  test("the grip point (the rig's handL / handR) lies inside the curl of the fingers: the nearest finger vertex is 0.010–0.03 × height away, and the hand reaches round it", () => {
    const fp = createFigurePose(), v = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
    const hand = { handL: [] as number[], handR: [] as number[] }, ao = g.getAttribute('occlusion');
    for (let i = 0; i < n; i++) for (const s of ['handL', 'handR'] as const) if (info(g, i).opt === 0 && onlyOn(g, i, s) && ao.getX(i) < FIST_FILL_AO) hand[s].push(i);
    expect(hand.handL.length).toBeGreaterThanOrEqual(60); expect(hand.handR.length).toBe(hand.handL.length);
    const poses: [string, Body, PoseInput | null][] = [['rest', { height: 1, build: 1, dress: false }, null]];
    for (const height of [1.5, 1.74, 1.9]) for (const build of [0.85, 1, 1.2]) {
      const b: Body = { height, build, dress: false }, H = height;
      poses.push([`stand ${H} × ${build}`, b, { kind: 'stand', phase: 0.3 }], [`walk ${H} × ${build}`, b, { kind: 'walk', phase: 0.3 }],
        [`haul ${H} × ${build}, hands on a rope`, b, { kind: 'haul', phase: 0.25, handL: [0.04 * H, 0.6 * H, 0.32 * H], handR: [-0.04 * H, 0.62 * H, 0.2 * H] }],
        [`pole ${H} × ${build}, hands on the pole`, b, { kind: 'pole', phase: 0.5, handL: [0.1 * H, 0.78 * H, 0.22 * H], handR: [-0.06 * H, 0.55 * H, 0.3 * H] }]);
    }
    for (const [name, body, input] of poses) {
      if (input) poseFigure(body, input, fp); else restFigure(fp);
      const pts = posed(g, fp.parts, TROUSERS);
      for (const s of ['handL', 'handR'] as const) {
        const grip = new THREE.Vector3(...fp[s]), o = B[s] * 16;
        let nearest = Infinity;
        for (const i of hand[s]) nearest = Math.min(nearest, vec(pts, i, v).distanceTo(grip));
        expect(nearest / body.height, `${name}, ${s}`).toBeGreaterThanOrEqual(0.010);
        expect(nearest / body.height, `${name}, ${s}`).toBeLessThanOrEqual(0.03);
        // The ferry's rope is 2.2 cm in radius (RopeSet's ROPE_R): on a grown figure of plain build it touches the fingers.
        if (body.height === 1.74 && body.build === 1) expect(nearest, `${name}, ${s}: a 2.2 cm rope touches the fingers (m)`).toBeLessThanOrEqual(0.022 + 0.0015);
        // Inside the curl: seen along the hand's width (the bone's X, the way a rope or a pole runs through the fist), the
        // hand's skin within 0.04 × height of the grip point goes all the way round it — no opening wider than 90°.
        ax.fromArray(fp.parts, o).normalize(); ay.fromArray(fp.parts, o + 4).normalize(); az.fromArray(fp.parts, o + 8).normalize();
        const angles: number[] = [];
        for (const i of hand[s]) {
          vec(pts, i, v).sub(grip);
          const y = v.dot(ay), z = v.dot(az);
          if (Math.hypot(y, z) <= 0.04 * body.height) angles.push(Math.atan2(z, y));
        }
        angles.sort((p, q) => p - q);
        let gap = 2 * Math.PI - (angles[angles.length - 1] - angles[0]);
        for (let k = 1; k < angles.length; k++) gap = Math.max(gap, angles[k] - angles[k - 1]);
        expect((gap * 180) / Math.PI, `${name}, ${s}: widest opening round the grip point (°)`).toBeLessThanOrEqual(90);
      }
    }
  });

  test('one solid fist: no line along the hollow (GRIP_AXIS) within 0.015 × height of the grip point passes the hand without meeting its skin', () => {
    const fp = createFigurePose(), index = g.index!, m = new THREE.Matrix4();
    const skin = { handL: [] as number[], handR: [] as number[] };
    for (let t = 0; t < index.count; t += 3) for (const s of ['handL', 'handR'] as const) {
      const abc = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (abc.every((i) => info(g, i).opt === 0 && onlyOn(g, i, s))) skin[s].push(...abc);
    }
    expect(skin.handL.length).toBeGreaterThanOrEqual(3 * 150); expect(skin.handR.length).toBe(skin.handL.length);
    const a = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), h = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3();
    /** Does the whole line through `o` along `d` (both ways) meet triangle t of `list`? (Möller–Trumbore, no bound on the distance.) */
    const meets = (pts: Float32Array, list: number[], t: number, o: THREE.Vector3, d: THREE.Vector3) => {
      vec(pts, list[t], a); vec(pts, list[t + 1], e1).sub(a); vec(pts, list[t + 2], e2).sub(a);
      const det = e1.dot(h.crossVectors(d, e2));
      if (Math.abs(det) < 1e-14) return false;
      const u = w.subVectors(o, a).dot(h) / det, k = d.dot(q.crossVectors(w, e1)) / det;
      return u >= 0 && k >= 0 && u + k <= 1;
    };
    const poses: [string, Body, PoseInput | null][] = [['rest', { height: 1, build: 1, dress: false }, null]];
    for (const height of [1.5, 1.74, 1.9]) for (const build of [0.85, 1, 1.2]) {
      poses.push([`stand ${height} × ${build}`, { height, build, dress: false }, { kind: 'stand', phase: 0.3 }]);
      poses.push([`walk ${height} × ${build}`, { height, build, dress: false }, { kind: 'walk', phase: 0.3 }]);
    }
    const at = new THREE.Vector3(), dir = new THREE.Vector3(), px = new THREE.Vector3(), py = new THREE.Vector3(), o = new THREE.Vector3();
    for (const [name, body, input] of poses) {
      if (input) poseFigure(body, input, fp); else restFigure(fp);
      const pts = posed(g, fp.parts, TROUSERS);
      for (const s of ['handL', 'handR'] as const) {
        m.fromArray(fp.parts, B[s] * 16);
        // GRIP_AXIS, in the hand bone's unit space: its point is the rig's grip point, its direction the bone's X.
        at.fromArray(GRIP_AXIS.at).applyMatrix4(m); dir.fromArray(GRIP_AXIS.dir).transformDirection(m);
        expect(at.distanceTo(new THREE.Vector3(...fp[s])), `${name}, ${s}: GRIP_AXIS.at is the grip point`).toBeLessThan(1e-6 * body.height);
        px.fromArray(fp.parts, B[s] * 16 + 4).normalize(); py.crossVectors(dir, px).normalize(); px.crossVectors(py, dir);
        let through = 0, lines = 0;
        // (Not the axis itself, and not on the 45° spokes: a line through a vertex or along an edge of the filling meets no triangle's inside.)
        for (const r of [0.05, 0.2, 0.4, 0.6, 0.8, 1]) for (let k = 0; k < 12; k++) {
          const ang = 0.1 + (k * Math.PI) / 6, R = r * 0.015 * body.height;
          o.copy(at).addScaledVector(px, R * Math.cos(ang)).addScaledVector(py, R * Math.sin(ang));
          let hit = false;
          for (let t = 0; t < skin[s].length && !hit; t += 3) hit = meets(pts, skin[s], t, o, dir);
          lines++; if (!hit) through++;
        }
        expect(through, `${name}, ${s}: lines along the hollow that see through the hand, of ${lines}`).toBe(0);
      }
    }
  });

  test('lo is unchanged: 992 triangles, no socket, and every morph value is zero', () => {
    const lo = geo.lo;
    expect(tris(lo)).toBe(992);
    for (const name of ['morphA', 'morphB']) expect((lo.getAttribute(name).array as Float32Array).every((x) => x === 0), name).toBe(true);
    expect((lo.getAttribute('occlusion').array as Float32Array).every((x) => x < 1)).toBe(true);
  });
});

test('flip mirrors a station whole: its points (run the other way round), bones, occlusion, morphs and `shade`', () => {
  const pts: V3[] = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
  const left = {
    pts, v: { a: B.handL, b: B.foreArmL, w: 0.5, color: B.handL, ao: 0 },
    ao: (p: V3, j: number) => (p[0] > 0 ? 0.5 : 0) + 0.1 * j,
    shade: (p: V3, nrm: V3): V3 => (p[0] > 0.2 ? [0.6, 0.8, 0] : nrm),
    morphA: pts.map((p): V3 => [0.1 * p[0], 0.2, 0.3 * p[2]]),
  };
  const [right] = flip([left]), tidy = (a: V3[]) => a.map((p) => p.map((x) => x + 0));   // − 0 → 0
  expect(tidy(right.pts)).toEqual([[-1, 0, 0], [0, 0, -1], [1, 0, 0], [0, 0, 1]]);
  expect([right.v.a, right.v.b, right.v.color]).toEqual([B.handR, B.foreArmR, B.handR]);
  // Occlusion by place and by point: the mirrored place, the point it came from (j ↔ n − j).
  expect(right.ao!([-1, 0, 0], 0)).toBeCloseTo(0.5, 9); expect(right.ao!([1, 0, 0], 2)).toBeCloseTo(0.2, 9); expect(right.ao!([0, 0, -1], 1)).toBeCloseTo(0.3, 9);
  // `shade` is asked at the mirrored place with the mirrored normal, and its answer is mirrored back.
  expect(tidy([right.shade!([-0.5, 0, 0], [0, 1, 0])])).toEqual([[-0.6, 0.8, 0]]);
  expect(tidy([right.shade!([0.5, 0, 0], [0.28, 0.96, 0])])).toEqual([[0.28, 0.96, 0]]);
  expect(tidy([right.shade!([0, 0, 0], [-1, 0, 0])])).toEqual([[-1, 0, 0]]);
  // A morph offset goes with its point and is mirrored in x.
  expect(tidy(right.morphA!)).toEqual([[-0.1, 0.2, 0], [0, 0.2, -0.3], [0.1, 0.2, 0], [0, 0.2, 0.3]]);
  expect(right.morphB).toBeUndefined();
});

test('the hi tier is the detailed one', () => {
  expect(tris(geo.hi)).toBeGreaterThan(3 * tris(geo.lo));
});

test('wornPieces: the row bits a look wears', () => {
  const look = { dress: false, flare: false, barefoot: false, hat: 'none', hair: 'crop' } as const;
  expect(wornPieces(look)).toBe(bits(OPT.straight, OPT.shoe, OPT.crop));
  expect(wornPieces({ ...look, flare: true, barefoot: true, hat: 'straw', hair: 'none' })).toBe(bits(OPT.flare, OPT.bare, OPT.straw));
  // A dress wears its skirt and neither trouser hem: the bare lower leg is always in the mesh.
  expect(wornPieces({ ...look, dress: true, hair: 'bun' })).toBe(bits(OPT.skirt, OPT.shoe, OPT.bun));
  expect(wornPieces({ ...look, dress: true, flare: true, hat: 'wrap', hair: 'none' })).toBe(bits(OPT.skirt, OPT.shoe, OPT.wrap));
});
