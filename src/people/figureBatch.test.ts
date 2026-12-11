// src/people/figureBatch.test.ts
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { LOD_BAND, LOD_NEAR } from '../shape/lod';
import { buildBody, COLOR_SLOTS, wornPieces } from './body';
import { FigureBatch } from './figureBatch';
import { dressFigure, type FigureLook } from './palettes';
import { createFigurePose, PARTS, poseFigure } from './rig';

const find = (f: (l: FigureLook) => boolean, style: Parameters<typeof dressFigure>[0] = 'earlyCentury', female = false) => {
  for (let s = 0; s < 500; s++) { const l = dressFigure(style, s, female); if (f(l)) return l; }
  throw new Error('no such look');
};
const poseOf = (l: FigureLook) => poseFigure({ height: l.height, build: l.build, dress: l.dress }, { kind: 'stand', phase: 0.25 }, createFigurePose());
const at = (x: number, y = 0, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);
const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;
/** The figure rows each mesh draws this frame (its first `count` skinRow values). */
const rows = (m: THREE.InstancedMesh) => (m.visible ? Array.from((m.geometry.getAttribute('skinRow').array as Float32Array).subarray(0, m.count)) : []);
const drawn = (b: FigureBatch) => [...rows(b.body.hi), ...rows(b.body.lo)].sort((x, y) => x - y);
const shown = (b: FigureBatch) => b.group.children.filter((o) => o.visible && (o as THREE.InstancedMesh).count > 0).length;
/** Texel `t` (RGBA) of row `r` of the batch's bone texture. */
const texel = (b: FigureBatch, r: number, t: number) => {
  const img = b.skin.texture.image as { data: Float32Array; width: number };
  return Array.from(img.data.subarray((r * img.width + t) * 4, (r * img.width + t) * 4 + 4));
};

test('set then commit: the two meshes together draw every live figure once; hide removes one; nothing live, nothing drawn', () => {
  const b = new FigureBatch(4, new THREE.MeshStandardMaterial()), look = dressFigure('modern', 3, false), pose = poseOf(look);
  b.commit();
  expect([b.body.hi.count, b.body.lo.count]).toEqual([0, 0]);
  expect(shown(b)).toBe(0);
  for (let i = 0; i < 4; i++) { b.setLook(i, look); b.set(i, at(i), pose); }
  b.commit();
  expect(b.body.hi.count + b.body.lo.count).toBe(4);
  expect(drawn(b)).toEqual([0, 1, 2, 3]);
  b.hide(2); b.commit();
  expect(b.body.hi.count + b.body.lo.count).toBe(3);
  expect(drawn(b)).toEqual([0, 1, 3]);
  for (const i of [0, 1, 3]) b.hide(i);
  b.commit();
  expect([b.body.hi.count, b.body.lo.count]).toEqual([0, 0]);
  expect(shown(b)).toBe(0);
  b.dispose();
  expect(b.group.children.length).toBe(0);
});

test('a hi batch is one near (hi) and one far (lo) skinned mesh, both casting shadows through the skinned depth material', () => {
  const b = new FigureBatch(2, new THREE.MeshStandardMaterial());
  expect(b.group.children).toEqual([b.body.hi, b.body.lo]);
  expect(tris(b.body.hi.geometry)).toBe(tris(buildBody('hi')));
  expect(tris(b.body.lo.geometry)).toBe(tris(buildBody('lo')));
  for (const m of [b.body.hi, b.body.lo]) {
    expect(m.castShadow).toBe(true); expect(m.receiveShadow).toBe(true);
    expect(m.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
    expect(m.frustumCulled).toBe(false);
  }
  b.dispose();
});

test('a lo batch draws everyone in its one far mesh', () => {
  const b = new FigureBatch(3, new THREE.MeshStandardMaterial(), 'lo'), look = dressFigure('modern', 3, false);
  expect(b.group.children).toEqual([b.body.lo]);
  for (let i = 0; i < 3; i++) { b.setLook(i, look); b.set(i, at(i), poseOf(look)); }
  b.commit();
  expect(rows(b.body.lo)).toEqual([0, 1, 2]); expect(b.body.hi.count).toBe(0);
  b.commit(new THREE.Vector3(1, 0, 0));
  expect(rows(b.body.lo)).toEqual([0, 1, 2]); expect(b.body.hi.count).toBe(0);
  b.dispose();
});

test('a batch shows at most 2 meshes, whatever the looks (hats, hair, dresses, flares, bare feet) and distances', () => {
  const b = new FigureBatch(24, new THREE.MeshStandardMaterial());
  for (let i = 0; i < 24; i++) {
    const l = dressFigure((['colonial', 'earlyCentury', 'midCentury', 'modern'] as const)[i % 4], i, i % 2 === 1);
    b.setLook(i, l); b.set(i, at(i * 3), poseOf(l));
  }
  b.commit(new THREE.Vector3(0, 1.6, 0));
  expect(b.body.hi.count).toBeGreaterThan(0); expect(b.body.lo.count).toBeGreaterThan(0);
  expect(b.group.children.length).toBe(2);
  expect(shown(b)).toBe(2);
  b.dispose();
});

test('setLook: the 19 colour slots (17 parts, hat, hair) and the worn pieces go into the figure\'s row; set: bones = world × part', () => {
  const b = new FigureBatch(3, new THREE.MeshStandardMaterial());
  const look = find((l) => l.hat === 'straw' && l.barefoot, 'colonial'), dress = find((l) => l.dress && l.hair !== 'none', 'midCentury', true);
  b.setLook(1, look); b.setLook(2, dress);
  const c = new THREE.Color(), slot = (r: number, k: number) => texel(b, r, 17 * 4 + k);
  expect(COLOR_SLOTS).toBe(19);
  PARTS.forEach((p, k) => { c.setHex(look.colors[p]); expect(slot(1, k).slice(0, 3).map((v) => v.toFixed(5))).toEqual([c.r, c.g, c.b].map((v) => v.toFixed(5))); });
  c.setHex(look.hatColor); expect(slot(1, 17)[0]).toBeCloseTo(c.r, 5);
  c.setHex(dress.hairColor); expect(slot(2, 18)[0]).toBeCloseTo(c.r, 5);
  expect(texel(b, 1, 17 * 4 + 19)[0]).toBe(wornPieces(look));
  expect(texel(b, 2, 17 * 4 + 19)[0]).toBe(wornPieces(dress));
  const pose = poseOf(dress), world = at(5, 1, -2).multiply(new THREE.Matrix4().makeRotationY(0.7));
  b.set(2, world, pose);
  const m = new THREE.Matrix4();
  for (let k = 0; k < PARTS.length; k++) {
    const want = new THREE.Matrix4().fromArray(pose.parts, k * 16);
    const zero = want.elements.every((v) => v === 0);
    if (!zero) want.premultiply(world);
    m.fromArray([0, 1, 2, 3].flatMap((t) => texel(b, 2, k * 4 + t)));
    m.elements.forEach((v, j) => expect(v, `${PARTS[k]}[${j}]`).toBeCloseTo(want.elements[j], 4));
  }
  b.hide(2);
  for (let k = 0; k < PARTS.length; k++) expect(texel(b, 2, k * 4 + 3)).toEqual([0, 0, 0, 0]);
  b.dispose();
});

test('setLook: two face morph numbers in − 1 … 1 from the look itself — the same look gives the same face, different looks differ', () => {
  const STYLES = ['colonial', 'earlyCentury', 'midCentury', 'modern'] as const, N = 48;
  const looks = Array.from({ length: N }, (_, i) => dressFigure(STYLES[i % 4], 100 + i, i % 3 === 0));
  const b = new FigureBatch(N + 1, new THREE.MeshStandardMaterial()), c = new FigureBatch(2, new THREE.MeshStandardMaterial());
  looks.forEach((l, i) => b.setLook(i, l));
  const morphs = (batch: FigureBatch, r: number) => texel(batch, r, 17 * 4 + 19).slice(1, 3);
  const all = looks.map((_, i) => morphs(b, i));
  for (const [a, j] of all) for (const x of [a, j]) { expect(x).toBeGreaterThanOrEqual(-1); expect(x).toBeLessThanOrEqual(1); }
  // Deterministic: the same look in another row, in another batch, and as an equal copy.
  b.setLook(N, looks[7]); c.setLook(1, { ...looks[7], colors: { ...looks[7].colors } });
  expect(morphs(b, N)).toEqual(all[7]); expect(morphs(c, 1)).toEqual(all[7]);
  // Not everyone has the same head: each number takes many values, spread over the range, and the two are not one number twice.
  for (const k of [0, 1]) {
    const v = all.map((m) => m[k]);
    expect(new Set(v.map((x) => x.toFixed(3))).size).toBeGreaterThanOrEqual(N - 4);
    expect(Math.min(...v)).toBeLessThan(-0.5); expect(Math.max(...v)).toBeGreaterThan(0.5);
    expect(Math.abs(v.reduce((p, q) => p + q, 0) / N)).toBeLessThan(0.35);
  }
  expect(all.some(([a, j]) => Math.abs(a - j) > 0.5)).toBe(true);
  // One field apart is another face: height, build, a colour, the hat.
  const base = looks[7], other = (l: FigureLook) => { c.setLook(0, l); return morphs(c, 0); };
  for (const l of [{ ...base, height: base.height + 0.01 }, { ...base, build: base.build + 0.01 }, { ...base, hairColor: base.hairColor + 1 },
    { ...base, colors: { ...base.colors, torso: base.colors.torso + 1 } }, { ...base, hat: base.hat === 'cap' ? 'straw' as const : 'cap' as const }]) expect(other(l)).not.toEqual(all[7]);
  // The worn pieces are still the row's first flag.
  expect(texel(b, 7, 17 * 4 + 19)[0]).toBe(wornPieces(looks[7]));
  b.dispose(); c.dispose();
});

test('setLook allocates nothing (no `new`, no closure, no array or object literal in its source or its hash)', () => {
  const src = FigureBatch.prototype.setLook.toString();
  expect(src).not.toMatch(/\bnew\b|=>|\bfunction\b|\[\s*\]|\{\s*\w+\s*:/);
});

test('eye 500 m away: every figure in body.lo, none in body.hi, none lost', () => {
  const b = new FigureBatch(6, new THREE.MeshStandardMaterial()), look = dressFigure('earlyCentury', 9, false);
  for (let i = 0; i < 6; i++) { b.setLook(i, look); b.set(i, at(i - 3, 0, i), poseOf(look)); }
  b.commit();
  expect(rows(b.body.hi)).toEqual([0, 1, 2, 3, 4, 5]);
  b.commit(new THREE.Vector3(500, 20, 0));
  expect(b.body.hi.count).toBe(0); expect(b.body.hi.visible).toBe(false);
  expect(rows(b.body.lo)).toEqual([0, 1, 2, 3, 4, 5]);
  b.commit(new THREE.Vector3(0, 1.6, 0));   // back beside them
  expect(rows(b.body.hi)).toEqual([0, 1, 2, 3, 4, 5]); expect(b.body.lo.count).toBe(0);
  b.dispose();
});

test(`near / far: lo past ${LOD_NEAR + LOD_BAND} m, hi again under ${LOD_NEAR} m; 31.5 m keeps the state from both sides; a teleport is far after one commit`, () => {
  const b = new FigureBatch(1, new THREE.MeshStandardMaterial()), look = dressFigure('modern', 1, false), pose = poseOf(look);
  b.setLook(0, look);
  const far = (x: number) => { b.set(0, at(x), pose); b.commit(new THREE.Vector3(0, 0, 0)); return [b.body.hi.count, b.body.lo.count]; };
  expect(far(10)).toEqual([1, 0]);
  expect(far(31.5)).toEqual([1, 0]);   // from near
  expect(far(33.01)).toEqual([0, 1]);
  expect(far(31.5)).toEqual([0, 1]);   // from far
  expect(far(29.9)).toEqual([1, 0]);
  expect(far(10)).toEqual([1, 0]);
  expect(far(100)).toEqual([0, 1]);    // teleported 10 → 100 m
  b.commit();                          // no eye: all near
  expect([b.body.hi.count, b.body.lo.count]).toEqual([1, 0]);
  b.dispose();
});

test('set and commit allocate nothing (no `new` in their source)', () => {
  for (const f of [FigureBatch.prototype.set, FigureBatch.prototype.commit, FigureBatch.prototype.hide]) expect(f.toString()).not.toMatch(/\bnew\b/);
});

test('dispose releases the batch\'s own geometries, depth materials and bone texture, not the caller\'s material', () => {
  const mat = new THREE.MeshStandardMaterial(), b = new FigureBatch(2, mat), seen: string[] = [];
  const on = (o: THREE.EventDispatcher<{ dispose: object }>, n: string) => o.addEventListener('dispose', () => seen.push(n));
  on(b.body.hi.geometry, 'hi geo'); on(b.body.lo.geometry, 'lo geo'); on(b.skin.texture, 'texture');
  on(b.body.hi.customDepthMaterial!, 'hi depth'); on(b.body.lo.customDepthMaterial!, 'lo depth'); on(mat, 'material');
  b.dispose();
  expect(seen.sort()).toEqual(['hi depth', 'hi geo', 'lo depth', 'lo geo', 'texture']);
  // A second batch still builds from the cached bodies.
  const c = new FigureBatch(1, mat);
  expect(tris(c.body.hi.geometry)).toBe(tris(buildBody('hi')));
  c.dispose();
});
