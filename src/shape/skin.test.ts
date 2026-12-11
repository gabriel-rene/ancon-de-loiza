import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { loft, type Ring } from './loft';
import { place } from './rings';
import { BoneTexture, applySkin, skinDepthMaterial, skinGeometry, skinNormal, skinPoint, skinnedMesh, SKIN_VERTEX_GLSL, type SkinVertex } from './skin';

// Two-bone test tube, radius 0.1: upper bone y 0 → −1, lower bone y −1 → −2; blend band ± 12 % of a segment round y = −1.
const R = 0.1, N = 16, BAND = 0.12, U = 0, L = 1;
const YS = [0, -0.3, -0.6, -0.88, -0.94, -1, -1.06, -1.12, -1.4, -1.7, -2];
const circle = Array.from({ length: N }, (_, i) => [R * Math.cos((i / N) * Math.PI * 2), R * Math.sin((i / N) * Math.PI * 2)] as [number, number]);
/** Unit segment (y 0 → −1, radius 1) onto a bone from (0, y0, 0), turned `rx` about X at its top. */
const segment = (y0: number, rx = 0) => new THREE.Matrix4().makeTranslation(0, y0, 0)
  .multiply(new THREE.Matrix4().makeRotationX(rx)).multiply(new THREE.Matrix4().makeScale(R, 1, R));
const REST = new Float32Array(32);
segment(0).toArray(REST, 0); segment(-1).toArray(REST, 16);

/** Ramp 0 → 1 from the top of the band to its bottom. */
const ramp = (y: number) => Math.min(1, Math.max(0, (-0.88 - y) / (2 * BAND)));
function tube(opt = (_p: THREE.Vector3) => 0) {
  const rings: Ring[] = YS.map((y) => ({ pts: place(circle, [0, y, 0], [0, 0, 1], [1, 0, 0]) }));
  const g = loft(rings);
  return skinGeometry(g, REST, (p, _n, out: SkinVertex) => { out.a = U; out.b = L; out.wB = ramp(p.y); out.color = 0; out.opt = opt(p); });
}
const rowOf = (...ms: (THREE.Matrix4 | null)[]) => {
  const r = new Float32Array(16 * ms.length);
  ms.forEach((m, k) => m && m.toArray(r, k * 16));   // null: an all-zero (dead) bone
  return r;
};
const skinAll = (g: THREE.BufferGeometry, row: Float32Array, opts = 0) =>
  Array.from({ length: g.getAttribute('position').count }, (_, i) => skinPoint(g, i, row, opts, new THREE.Vector3()));
/** Modelled (rest) position of skinned vertex i: rest_a · position. */
const restOf = (g: THREE.BufferGeometry, i: number) => skinPoint(g, i, REST, ~0, new THREE.Vector3());
const triList = (g: THREE.BufferGeometry) => Array.from({ length: g.index!.count / 3 }, (_, t) => [0, 1, 2].map((k) => g.index!.getX(t * 3 + k)));

describe('skinPoint (the shader math on the CPU)', () => {
  test('with the rest matrices every modelled position comes back within 1e-5', () => {
    const rings = YS.map((y) => place(circle, [0, y, 0], [0, 0, 1], [1, 0, 0])).flat();
    const g = tube(), pts = skinAll(g, REST);
    expect(pts.length).toBeGreaterThanOrEqual(rings.length);
    for (const p of pts) expect(Math.min(...rings.map((q) => p.distanceTo(new THREE.Vector3(...q))))).toBeLessThan(1e-5);
    // And each skinned vertex sits where its source vertex was modelled: the y of the ring it came from.
    for (const p of pts) expect(Math.min(...YS.map((y) => Math.abs(p.y - y)))).toBeLessThan(1e-5);
  });

  test('with wB = 0 everywhere the result equals M_a · p', () => {
    const rings: Ring[] = YS.map((y) => ({ pts: place(circle, [0, y, 0], [0, 0, 1], [1, 0, 0]) }));
    const g = skinGeometry(loft(rings), REST, (_p, _n, out) => { out.a = U; out.b = L; out.wB = 0; out.color = 0; out.opt = 0; });
    const Ma = segment(0.3, 0.7).multiply(new THREE.Matrix4().makeScale(1.2, 0.8, 1.1)), Mb = segment(-4, -1.1);
    const row = rowOf(Ma, Mb), pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const want = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(Ma);
      expect(skinPoint(g, i, row, 0, new THREE.Vector3()).distanceTo(want)).toBeLessThan(1e-5);
    }
  });

  test('lower bone turned 90° about the shared X axis: the joint ring keeps ≥ 0.6 of its area, no band triangle flips', () => {
    const g = tube(), bent = rowOf(segment(0), segment(-1, Math.PI / 2));
    const pos = g.getAttribute('position'), bl = g.getAttribute('skinBlend');
    const ringArea = (row: Float32Array) => {
      // Vector area of the joint ring (the source ring at y = −1), from one copy of each of its points in order round the ring.
      const ids: number[] = [];
      for (let j = 0; j < N; j++) {
        const want = new THREE.Vector3(...place([circle[j]], [0, -1, 0], [0, 0, 1], [1, 0, 0])[0]);
        let best = -1;
        for (let i = 0; i < pos.count; i++) if (restOf(g, i).distanceTo(want) < 1e-5) { best = i; break; }
        ids.push(best);
      }
      expect(ids.every((i) => i >= 0)).toBe(true);
      const p = ids.map((i) => skinPoint(g, i, row, 0, new THREE.Vector3())), s = new THREE.Vector3();
      for (let j = 0; j < N; j++) s.add(new THREE.Vector3().crossVectors(p[j], p[(j + 1) % N]));
      return s.length() / 2;
    };
    expect(ringArea(bent) / ringArea(REST)).toBeGreaterThanOrEqual(0.6);
    // A band triangle flips when its skinned face normal turns against the skinned vertex normals.
    let band = 0;
    for (const t of triList(g)) {
      if (![0, 1, 2].some((k) => bl.getX(t[k]) > 0 && bl.getX(t[k]) < 1)) continue;
      band++;
      const [a, b, c] = t.map((i) => skinPoint(g, i, bent, 0, new THREE.Vector3()));
      const face = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      const vn = t.reduce((s, i) => s.add(skinNormal(g, i, bent, 0, new THREE.Vector3())), new THREE.Vector3());
      expect(face.dot(vn)).toBeGreaterThan(0);
    }
    expect(band).toBeGreaterThan(0);
  });

  test('skinned normals equal the modelled normals in the rest pose', () => {
    const rings: Ring[] = YS.map((y) => ({ pts: place(circle, [0, y, 0], [0, 0, 1], [1, 0, 0]) }));
    const src = loft(rings), g = tube(), pos = g.getAttribute('position');
    const sp = src.getAttribute('position'), sn = src.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const p = restOf(g, i);
      let k = 0;
      for (; k < sp.count; k++) if (p.distanceTo(new THREE.Vector3().fromBufferAttribute(sp, k)) < 1e-5) break;
      const n = skinNormal(g, i, REST, 0, new THREE.Vector3());
      expect(n.distanceTo(new THREE.Vector3().fromBufferAttribute(sn, k))).toBeLessThan(1e-4);
    }
  });

  test('upper bone dead: no spike (no edge longer than 1.2 × rest) and the upper-only vertices coincide', () => {
    const g = tube(), row = rowOf(null, segment(-1)), bl = g.getAttribute('skinBlend'), sb = g.getAttribute('skinBones');
    const pts = skinAll(g, row);
    for (const t of triList(g)) for (let e = 0; e < 3; e++) {
      const i = t[e], j = t[(e + 1) % 3];
      expect(pts[i].distanceTo(pts[j])).toBeLessThanOrEqual(1.2 * restOf(g, i).distanceTo(restOf(g, j)) + 1e-6);
    }
    const upperOnly = pts.filter((_, i) => sb.getX(i) === U && sb.getY(i) === U && bl.getX(i) === 0);
    expect(upperOnly.length).toBeGreaterThan(0);
    for (const p of upperOnly) expect(p.distanceTo(upperOnly[0])).toBe(0);
  });

  test('both bones dead: all points equal', () => {
    const g = tube(), pts = skinAll(g, rowOf(null, null));
    for (const p of pts) expect(p.distanceTo(pts[0])).toBe(0);
  });

  test('an optional piece that is not worn collapses; worn, it is in place', () => {
    const g = tube((p) => (p.y < -1.5 ? 2 : 0)), pos = g.getAttribute('position'), sb = g.getAttribute('skinBones');
    const piece = Array.from({ length: pos.count }, (_, i) => i).filter((i) => sb.getW(i) === 2);
    expect(piece.length).toBe(3 * N);   // the rings at −1.7 and −2, and the −1.4 ring split off for the piece's triangles
    const off = skinAll(g, REST, 0), on = skinAll(g, REST, 1 << 2);
    for (const i of piece) { expect(off[i].distanceTo(off[piece[0]])).toBe(0); expect(on[i].distanceTo(restOf(g, i))).toBeLessThan(1e-6); }
    expect(on[piece[0]].distanceTo(on[piece[N]])).toBeGreaterThan(0.1);
  });
});

describe('skinGeometry', () => {
  test('throws on a triangle with three bones', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setIndex([0, 1, 2]);
    const rest = new Float32Array(48);
    for (let k = 0; k < 3; k++) new THREE.Matrix4().toArray(rest, k * 16);
    let v = 0;
    expect(() => skinGeometry(g, rest, (_p, _n, out) => { out.a = v++; out.b = 0; out.wB = 0; out.color = 0; out.opt = 0; })).toThrow();
  });

  test('every triangle lists one bone pair; blend-edge vertices split; other attributes ride along', () => {
    const rings: Ring[] = YS.map((y) => ({ pts: place(circle, [0, y, 0], [0, 0, 1], [1, 0, 0]) }));
    const src = loft(rings);
    src.setAttribute('occlusion', new THREE.Float32BufferAttribute(new Float32Array(src.getAttribute('position').count).fill(0.25), 1));
    const g = skinGeometry(src, REST, (p, _n, out) => { out.a = U; out.b = L; out.wB = ramp(p.y); out.color = p.y < -1 ? 3 : 1; out.opt = 0; });
    const sb = g.getAttribute('skinBones');
    for (const t of triList(g)) for (const k of [1, 2]) {
      expect(sb.getX(t[k])).toBe(sb.getX(t[0])); expect(sb.getY(t[k])).toBe(sb.getY(t[0]));
    }
    expect(g.getAttribute('position').count).toBeGreaterThan(src.getAttribute('position').count);   // the band's edge rings split
    expect(g.getAttribute('occlusion').getX(0)).toBe(0.25);
    for (const name of ['positionB', 'normalB', 'skinBlend', 'morphA', 'morphB']) expect(g.getAttribute(name)).toBeDefined();
  });
});

describe('BoneTexture', () => {
  test('layout: world · local per bone, colours, flags; zero local hides; hide() kills the row', () => {
    const t = new BoneTexture(3, { bones: 2, colors: 2 }), W = 2 * 4 + 2 + 1;
    expect(t.texture.image.width).toBe(W); expect(t.texture.image.height).toBe(3);
    expect(t.texture.type).toBe(THREE.FloatType); expect(t.texture.format).toBe(THREE.RGBAFormat);
    expect(t.texture.magFilter).toBe(THREE.NearestFilter); expect(t.texture.minFilter).toBe(THREE.NearestFilter);
    const world = new THREE.Matrix4().makeTranslation(1, 2, 3), local = segment(-1, 0.4), a = new Float32Array(40);
    local.toArray(a, 7);
    t.setBone(1, 1, world, a, 7);
    const data = t.texture.image.data as Float32Array, at = (row: number, x: number) => (row * W + x) * 4;
    const want = world.clone().multiply(local).elements;
    for (let e = 0; e < 16; e++) expect(data[at(1, 4) + e]).toBeCloseTo(want[e], 6);
    t.setBone(1, 1, world, new Float32Array(16), 0);
    for (let e = 0; e < 16; e++) expect(data[at(1, 4) + e]).toBe(0);
    t.setColor(2, 1, 0xffffff);
    expect([...data.slice(at(2, 9), at(2, 9) + 3)]).toEqual([1, 1, 1]);
    t.setFlags(2, 0b110, 0.5, -0.25);
    expect([...data.slice(at(2, 10), at(2, 10) + 3)]).toEqual([6, 0.5, -0.25]);
    t.setBone(0, 0, world, a, 7);
    t.hide(0);
    for (let e = 0; e < 32; e++) expect(data[at(0, 0) + e]).toBe(0);
    const v = t.texture.version;
    t.commit();
    expect(t.texture.version).toBeGreaterThan(v);
    t.dispose();
  });
});

describe('materials and mesh', () => {
  const shader = (lib: 'standard' | 'depth') => ({ vertexShader: THREE.ShaderLib[lib].vertexShader, fragmentShader: THREE.ShaderLib[lib].fragmentShader, uniforms: {} }) as unknown as THREE.WebGLProgramParametersWithUniforms;

  test('applySkin chains an existing onBeforeCompile and extends the cache key', () => {
    const t = new BoneTexture(2, { bones: 2, colors: 1 }), m = new THREE.MeshStandardMaterial();
    let ran = 0;
    m.onBeforeCompile = () => { ran++; };
    m.customProgramCacheKey = () => 'mine';
    applySkin(m, t);
    const sh = shader('standard');
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(ran).toBe(1);
    expect(sh.vertexShader).toContain(SKIN_VERTEX_GLSL);
    expect(sh.vertexShader).toContain('transformed = skinPos;');
    expect(sh.vertexShader).toContain('objectNormal = skinNrm;');
    expect(sh.fragmentShader).toContain('diffuseColor.rgb *= vSkinColor;');
    expect(sh.uniforms.skinTex.value).toBe(t.texture);
    expect(m.customProgramCacheKey()).toMatch(/^mine.*skin/);
    m.dispose(); t.dispose();
  });

  test('a missing shader anchor throws (a three.js upgrade that renames a chunk must not collapse every figure silently)', () => {
    const t = new BoneTexture(2, { bones: 2, colors: 1 }), m = new THREE.MeshStandardMaterial(), d = skinDepthMaterial(t);
    applySkin(m, t);
    const noBegin = shader('standard');
    noBegin.vertexShader = noBegin.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex_renamed>');
    expect(() => m.onBeforeCompile(noBegin, {} as THREE.WebGLRenderer)).toThrow(/begin_vertex/);
    const noColor = shader('standard');
    noColor.fragmentShader = noColor.fragmentShader.replace('#include <color_fragment>', '');
    expect(() => m.onBeforeCompile(noColor, {} as THREE.WebGLRenderer)).toThrow(/color_fragment/);
    const noMain = shader('depth');
    noMain.vertexShader = noMain.vertexShader.replace('void main() {', 'void main(){');
    expect(() => d.onBeforeCompile(noMain, {} as THREE.WebGLRenderer)).toThrow(/void main/);
    m.dispose(); d.dispose(); t.dispose();
  });

  test('skinDepthMaterial(tex).onBeforeCompile patches the same chunk', () => {
    const t = new BoneTexture(2, { bones: 2, colors: 1 }), d = skinDepthMaterial(t), m = new THREE.MeshStandardMaterial();
    applySkin(m, t);
    const sd = shader('depth'), ss = shader('standard');
    d.onBeforeCompile(sd, {} as THREE.WebGLRenderer); m.onBeforeCompile(ss, {} as THREE.WebGLRenderer);
    expect(d.depthPacking).toBe(THREE.RGBADepthPacking);
    expect(sd.vertexShader).toContain(SKIN_VERTEX_GLSL);
    expect(sd.vertexShader).toContain('transformed = skinPos;');
    const inj = (s: string) => s.slice(s.indexOf(SKIN_VERTEX_GLSL), s.indexOf(SKIN_VERTEX_GLSL) + SKIN_VERTEX_GLSL.length);
    expect(inj(sd.vertexShader)).toBe(inj(ss.vertexShader));
    d.dispose(); m.dispose(); t.dispose();
  });

  test('skinnedMesh: instanced skinRow, identity instance matrices, depth material, not frustum-culled', () => {
    const t = new BoneTexture(4, { bones: 2, colors: 1 }), m = new THREE.MeshStandardMaterial();
    applySkin(m, t);
    const mesh = skinnedMesh(tube(), m, t, 4), row = mesh.geometry.getAttribute('skinRow') as THREE.InstancedBufferAttribute;
    expect(row).toBeInstanceOf(THREE.InstancedBufferAttribute);
    expect([...row.array].slice(0, 4)).toEqual([0, 1, 2, 3]);
    const e = new THREE.Matrix4();
    mesh.getMatrixAt(3, e);
    expect(e.equals(new THREE.Matrix4())).toBe(true);
    expect(mesh.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
    expect(mesh.frustumCulled).toBe(false);
    mesh.dispose(); m.dispose(); t.dispose();
  });
});
