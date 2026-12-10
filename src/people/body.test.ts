// src/people/body.test.ts
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { skinNormal, skinPoint } from '../shape/skin';
import { hasNaN, splitNormalShare, tris } from '../shape/testing';
import { buildBody, COLOR_SLOTS, OPT, wornPieces } from './body';
import { FIGURE_TRI_BUDGET_HI, FIGURE_TRI_BUDGET_LO, type Detail } from './geometry';
import { createFigurePose, PART_INDEX as B, PARTS, poseFigure, restFigure, type Body, type PartName, type PoseInput, type PoseKind } from './rig';

const TIERS: [Detail, number][] = [['hi', FIGURE_TRI_BUDGET_HI], ['lo', FIGURE_TRI_BUDGET_LO]];
const geo: Record<Detail, THREE.BufferGeometry> = { hi: buildBody('hi'), lo: buildBody('lo') };
const bits = (...ids: number[]) => ids.reduce((m, i) => m | (1 << i), 0);
/** Worn pieces: trousers (straight hems, shoes, bare head) and a dress (bare lower legs, bare feet, bare head). */
const TROUSERS = bits(OPT.straight, OPT.shoe), DRESS = bits(OPT.bare);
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
    for (const [row, opts] of [[REST_TROUSERS, TROUSERS], [REST_TROUSERS, bits(OPT.flare, OPT.bare)], [REST_DRESS, DRESS], [REST_DRESS, bits(OPT.shoe)]] as const) {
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

  test('Review Focus 4 — tall, short, thin and broad bodies, dress and trousers, every pose: no edge longer than 0.35 × height, limb caps inside the trunk', { timeout: 120_000 }, () => {
    const n = count(g), fp = createFigurePose(), v = new THREE.Vector3(), trunkBox = new THREE.Box3();
    const cap: number[] = [], trunk: number[] = [];
    let armCaps = 0;
    for (let i = 0; i < n; i++) {
      // A limb cap: the skin of an upper arm or thigh above its own joint.
      for (const p of ['upperArmL', 'upperArmR', 'thighL', 'thighR'] as const) {
        if (onlyOn(g, i, p) && rest[i * 3 + 1] >= originOf(REST, p).y - 1e-6) { cap.push(i); if (p.startsWith('upperArm')) armCaps++; }
      }
      if (onlyOn(g, i, 'hips', 'torso')) trunk.push(i);
    }
    expect(armCaps).toBeGreaterThanOrEqual(2);
    expect(cap.length - armCaps).toBeGreaterThanOrEqual(2 * 7);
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
        expect(live).toBe(dress ? armCaps : cap.length);   // a dress hides the thighs, caps and all
      }
    }
    expect(worst).toBeGreaterThan(0.05);
  });

  test('a dress: thigh and shirt-tail skin collapses, the skirt is worn; trousers: the skirt collapses', () => {
    const dress = posed(g, REST_DRESS, DRESS), trousers = posed(g, REST_TROUSERS, TROUSERS);
    let thigh = 0, tail = 0, skirt = 0, knee = 0;
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < count(g); i++) {
      if (info(g, i).opt !== 0) continue;
      const o = info(g, i);
      // Skin on a thigh alone goes with it; the top of the knee's band (thigh, shin, weight 0) follows the shin instead.
      if (o.a === o.b && (o.a === B.thighL || o.a === B.thighR)) { thigh++; expect(collapsed(dress, i)).toBe(true); expect(collapsed(trousers, i)).toBe(false); }
      else if (onlyOn(g, i, 'tail')) { tail++; expect(collapsed(dress, i)).toBe(true); expect(collapsed(trousers, i)).toBe(false); }
      else if (onlyOn(g, i, 'skirt')) { skirt++; expect(collapsed(dress, i)).toBe(false); expect(collapsed(trousers, i)).toBe(true); box.expandByPoint(vec(dress, i, v)); }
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

test('the hi tier is the detailed one', () => {
  expect(tris(geo.hi)).toBeGreaterThan(3 * tris(geo.lo));
});

test('wornPieces: the row bits a look wears', () => {
  const look = { dress: false, flare: false, barefoot: false, hat: 'none', hair: 'crop' } as const;
  expect(wornPieces(look)).toBe(bits(OPT.straight, OPT.shoe, OPT.crop));
  expect(wornPieces({ ...look, flare: true, barefoot: true, hat: 'straw', hair: 'none' })).toBe(bits(OPT.flare, OPT.bare, OPT.straw));
  // A dress wears neither trouser hem: the bare lower leg is always in the mesh.
  expect(wornPieces({ ...look, dress: true, hair: 'bun' })).toBe(bits(OPT.shoe, OPT.bun));
  expect(wornPieces({ ...look, dress: true, flare: true, hat: 'wrap', hair: 'none' })).toBe(bits(OPT.shoe, OPT.wrap));
});
