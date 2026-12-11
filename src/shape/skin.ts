import * as THREE from 'three';

/**
 * Skin kit: one smooth mesh per figure, skinned to at most two bones per vertex, drawn instanced. Each instance's
 * bone matrices, colours and flags are one row of a float RGBA texture (`BoneTexture`); the vertex shader reads its
 * row from the instanced attribute `skinRow` with texelFetch, so one draw call serves every row.
 *
 * Texture row layout (width = bones·4 + colors + 1 texels, one row per instance):
 *   texel 4k … 4k+3      bone k: the four columns of world · local (an all-zero matrix = dead bone)
 *   texel 4·bones + c    colour slot c: linear RGB, alpha unused
 *   texel 4·bones+colors flags: x = worn optional pieces (bit i = piece i), y = morphA amount, z = morphB amount
 *
 * A bone is the rig's part matrix: it maps a unit shape onto the segment. Each vertex is stored in the unit space of
 * both of its bones (`position` / `normal` for bone a, `positionB` / `normalB` for bone b), so it follows a bone even
 * when that bone's segment changes length. Shader rules (`skinPoint` / `skinNormal` are the same maths on the CPU):
 *   p = (1 − w)·M_a·position + w·M_b·positionB; each normal goes through its bone's matrix with the squared column
 *   scale divided out (R·S⁻¹), is normalised, then the two are blended and normalised. One dead bone: the vertex
 *   follows the live one alone. Both dead, or an optional piece not worn: the vertex collapses to the origin.
 *   `morphA` / `morphB` (bone a's unit space) are added to `position`, scaled by the row's two morph numbers.
 * The mesh's own transform and instance matrices stay identity: bone matrices are already world matrices.
 */

export interface SkinVertex { a: number; b: number; wB: number; color: number; opt: number }   // bones a, b; weight of b; colour slot; optional-piece id (0 = always)

const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _l = new THREE.Matrix4();
const _va = new THREE.Vector3(), _vb = new THREE.Vector3();
const _c = new THREE.Color();

/** All 16 elements are 0 (a dead or hidden bone). */
function isZero(a: ArrayLike<number>, o: number) { for (let k = 0; k < 16; k++) if (a[o + k] !== 0) return false; return true; }

/** Normal matrix of a bone as the shader builds it: columns divided by their squared length (R·S⁻¹ for a shear-free M). */
function normalMatrix(m: ArrayLike<number>, o: number, out: THREE.Matrix3): THREE.Matrix3 {
  const e = out.elements;
  for (let c = 0; c < 3; c++) {
    const x = m[o + c * 4], y = m[o + c * 4 + 1], z = m[o + c * 4 + 2], s = 1 / Math.max(x * x + y * y + z * z, 1e-20);
    e[c * 3] = x * s; e[c * 3 + 1] = y * s; e[c * 3 + 2] = z * s;
  }
  return out;
}

/**
 * Adds the skin attributes to an indexed mesh modelled in rest pose. `rest`: bones × 16, the rest matrix of each bone.
 * Stores each vertex in the unit space of both of its bones (position / positionB, normal / normalB). Splits vertices so
 * that every triangle's three vertices list the same bone pair (a vertex on the edge of a blend lists the pair with
 * wB = 0). Throws if a triangle touches more than two bones.
 *
 * A vertex uses bone a when wB < 1 and bone b when wB > 0; a triangle's pair is the union of what its vertices use
 * (one bone: the pair (k, k)). Optional pieces split the same way: a triangle with a vertex of piece i is all piece i
 * (two different pieces in one triangle throw), so an unworn piece collapses whole. Other attributes (e.g. `occlusion`)
 * are copied; `morphA` / `morphB`, if given, are rest-space offsets and are stored in bone a's unit space (zero if absent,
 * so a material is never left reading an unbound attribute). Outputs: position, normal, positionB, normalB, morphA,
 * morphB, `skinBones` (vec4: a, b, colour slot, piece id), `skinBlend` (wB).
 */
export function skinGeometry(g: THREE.BufferGeometry, rest: Float32Array, assign: (p: THREE.Vector3, n: THREE.Vector3, out: SkinVertex) => void): THREE.BufferGeometry {
  if (!g.index) throw new Error('skinGeometry: needs an indexed geometry');
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), index = g.index;
  const B = rest.length / 16, nv = pos.count;
  // Per bone: inverse rest matrix (positions, morphs) and inverse of its shader normal matrix (normals).
  const inv: THREE.Matrix4[] = [], invN: THREE.Matrix3[] = [], singular: boolean[] = [];
  for (let k = 0; k < B; k++) {
    const m = new THREE.Matrix4().fromArray(rest, k * 16);
    singular.push(Math.abs(m.determinant()) < 1e-12);   // refused if a triangle uses it
    inv.push(m.invert());
    invN.push(normalMatrix(rest, k * 16, new THREE.Matrix3()).invert());
  }
  const sv: SkinVertex = { a: 0, b: 0, wB: 0, color: 0, opt: 0 };
  const va = new Int32Array(nv), vb = new Int32Array(nv), vw = new Float32Array(nv), vc = new Float32Array(nv), vo = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    _p.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
    sv.a = 0; sv.b = 0; sv.wB = 0; sv.color = 0; sv.opt = 0;
    assign(_p, _n, sv);
    if (!(sv.a >= 0 && sv.a < B && sv.b >= 0 && sv.b < B)) throw new Error(`skinGeometry: vertex ${i} names a bone out of range`);
    va[i] = sv.a; vb[i] = sv.b; vw[i] = Math.min(1, Math.max(0, sv.wB)); vc[i] = sv.color; vo[i] = sv.opt;
  }
  // Per triangle: its bone pair and piece; one output vertex per (source vertex, a, b, piece).
  const keyOf = new Map<string, number>(), src: number[] = [], outA: number[] = [], outB: number[] = [], outW: number[] = [], outO: number[] = [];
  const idx: number[] = [], used: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    used.length = 0;
    let opt = 0, first = -1;
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t + k);
      if (vw[i] < 1 && !used.includes(va[i])) used.push(va[i]);
      if (vw[i] > 0 && !used.includes(vb[i])) used.push(vb[i]);
      if (first < 0 && vw[i] > 0 && vw[i] < 1 && va[i] !== vb[i]) first = i;
      if (vo[i] !== 0) {
        if (opt !== 0 && opt !== vo[i]) throw new Error(`skinGeometry: triangle ${t / 3} joins optional pieces ${opt} and ${vo[i]}`);
        opt = vo[i];
      }
    }
    if (used.length > 2) throw new Error(`skinGeometry: triangle ${t / 3} touches ${used.length} bones (${used.join(', ')})`);
    // Pair order: that of the first blending vertex, so a vertex keeps its own bone a where it can.
    const a = first >= 0 ? va[first] : used[0], b = used.length === 1 ? a : used[0] === a ? used[1] : used[0];
    for (const k of [a, b]) if (singular[k]) throw new Error(`skinGeometry: bone ${k} has a singular rest matrix`);
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t + k);
      // This vertex's weight on b: what it gives b, whichever slot b was in.
      const w = a === b ? 0 : va[i] === b ? 1 - vw[i] : vb[i] === b ? vw[i] : 0;
      const key = `${i},${a},${b},${opt}`;
      let o = keyOf.get(key);
      if (o === undefined) { o = src.length; keyOf.set(key, o); src.push(i); outA.push(a); outB.push(b); outW.push(w); outO.push(opt); }
      idx.push(o);
    }
  }
  const n = src.length;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), PB = new Float32Array(n * 3), NB = new Float32Array(n * 3);
  const MA = new Float32Array(n * 3), MB = new Float32Array(n * 3), SB = new Float32Array(n * 4), SW = new Float32Array(n);
  const mA = g.getAttribute('morphA'), mB = g.getAttribute('morphB'), lin = new THREE.Matrix3();
  for (let o = 0; o < n; o++) {
    const i = src[o], a = outA[o], b = outB[o];
    _p.fromBufferAttribute(pos, i).applyMatrix4(inv[a]).toArray(P, o * 3);
    _p.fromBufferAttribute(pos, i).applyMatrix4(inv[b]).toArray(PB, o * 3);
    _n.fromBufferAttribute(nor, i).applyMatrix3(invN[a]).normalize().toArray(N, o * 3);
    _n.fromBufferAttribute(nor, i).applyMatrix3(invN[b]).normalize().toArray(NB, o * 3);
    lin.setFromMatrix4(inv[a]);
    if (mA) _p.fromBufferAttribute(mA, i).applyMatrix3(lin).toArray(MA, o * 3);
    if (mB) _p.fromBufferAttribute(mB, i).applyMatrix3(lin).toArray(MB, o * 3);
    SB[o * 4] = a; SB[o * 4 + 1] = b; SB[o * 4 + 2] = vc[i]; SB[o * 4 + 3] = outO[o];
    SW[o] = outW[o];
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('positionB', new THREE.BufferAttribute(PB, 3));
  out.setAttribute('normalB', new THREE.BufferAttribute(NB, 3));
  out.setAttribute('morphA', new THREE.BufferAttribute(MA, 3));
  out.setAttribute('morphB', new THREE.BufferAttribute(MB, 3));
  out.setAttribute('skinBones', new THREE.BufferAttribute(SB, 4));
  out.setAttribute('skinBlend', new THREE.BufferAttribute(SW, 1));
  for (const name of Object.keys(g.attributes)) {
    if (out.getAttribute(name)) continue;
    const s = g.getAttribute(name), k = s.itemSize, d = new Float32Array(n * k);
    for (let o = 0; o < n; o++) for (let c = 0; c < k; c++) d[o * k + c] = s.getComponent(src[o], c);
    out.setAttribute(name, new THREE.BufferAttribute(d, k, s.normalized));
  }
  out.setIndex(idx);
  return out;
}

export class BoneTexture {
  readonly texture: THREE.DataTexture;                                        // float RGBA, nearest
  /** Uniform value: first colour texel, flags texel. */
  readonly layout: [number, number];
  private readonly data: Float32Array;
  private readonly width: number;

  constructor(readonly rows: number, readonly spec: { bones: number; colors: number }) {
    this.width = spec.bones * 4 + spec.colors + 1;
    this.layout = [spec.bones * 4, spec.bones * 4 + spec.colors];
    this.data = new Float32Array(this.width * rows * 4);
    this.texture = new THREE.DataTexture(this.data, this.width, rows, THREE.RGBAFormat, THREE.FloatType);
    this.texture.magFilter = THREE.NearestFilter; this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  /** Bone k of row `row` = world · local, local read from `a` at `o`; an all-zero local hides the bone. */
  setBone(row: number, k: number, world: THREE.Matrix4, a: ArrayLike<number>, o: number): void {
    const at = (row * this.width + k * 4) * 4;
    if (isZero(a, o)) { this.data.fill(0, at, at + 16); return; }
    const e = _m.multiplyMatrices(world, _l.fromArray(a as number[], o)).elements;
    for (let i = 0; i < 16; i++) this.data[at + i] = e[i];
  }

  setColor(row: number, k: number, hex: number): void {
    const at = (row * this.width + this.layout[0] + k) * 4;
    _c.setHex(hex);
    this.data[at] = _c.r; this.data[at + 1] = _c.g; this.data[at + 2] = _c.b; this.data[at + 3] = 1;
  }

  /** opts: bit i set = optional piece i is worn. */
  setFlags(row: number, opts: number, morphA: number, morphB: number): void {
    const at = (row * this.width + this.layout[1]) * 4;
    this.data[at] = opts; this.data[at + 1] = morphA; this.data[at + 2] = morphB;
  }

  /** Every bone of the row dead: the instance collapses to a point and draws nothing. */
  hide(row: number): void {
    const at = row * this.width * 4;
    this.data.fill(0, at, at + this.spec.bones * 16);
  }

  /** Flags the texture for upload. */
  commit(): void { this.texture.needsUpdate = true; }

  dispose(): void { this.texture.dispose(); }
}

/** M_k · (v, 1) with no perspective divide, as the shader computes it (a dead bone gives 0). */
function boneTimes(row: Float32Array, k: number, v: THREE.Vector3): THREE.Vector3 {
  const o = k * 16, x = v.x, y = v.y, z = v.z;
  return v.set(row[o] * x + row[o + 4] * y + row[o + 8] * z + row[o + 12],
    row[o + 1] * x + row[o + 5] * y + row[o + 9] * z + row[o + 13],
    row[o + 2] * x + row[o + 6] * y + row[o + 10] * z + row[o + 14]);
}

/** Bones, weight and liveness of vertex i as the shader sees them; null when the vertex collapses. */
function resolve(g: THREE.BufferGeometry, i: number, row: Float32Array, opts: number) {
  const sb = g.getAttribute('skinBones'), a = sb.getX(i), b = sb.getY(i), opt = sb.getW(i);
  const da = isZero(row, a * 16), db = isZero(row, b * 16);
  if ((da && db) || (opt !== 0 && ((opts >> opt) & 1) === 0)) return null;
  return { a, b, w: da ? 1 : db ? 0 : g.getAttribute('skinBlend').getX(i) };
}

/** The shader's math on the CPU (tests, bounds). `row`: bones × 16 world matrices. Morph amounts are taken as 0. */
export function skinPoint(g: THREE.BufferGeometry, i: number, row: Float32Array, opts: number, out: THREE.Vector3): THREE.Vector3 {
  const r = resolve(g, i, row, opts);
  if (!r) return out.set(0, 0, 0);
  boneTimes(row, r.a, _va.fromBufferAttribute(g.getAttribute('position'), i)).multiplyScalar(1 - r.w);
  boneTimes(row, r.b, _vb.fromBufferAttribute(g.getAttribute('positionB'), i)).multiplyScalar(r.w);
  return out.copy(_va).add(_vb);
}

const _na = new THREE.Matrix3(), _nb = new THREE.Matrix3();
/** The shader's normal on the CPU (tests): each bone's R·S⁻¹, normalised, blended, normalised. Collapsed: +Y. */
export function skinNormal(g: THREE.BufferGeometry, i: number, row: Float32Array, opts: number, out: THREE.Vector3): THREE.Vector3 {
  const r = resolve(g, i, row, opts);
  if (!r) return out.set(0, 1, 0);
  const dead = (k: number) => isZero(row, k * 16);
  if (dead(r.a)) _va.set(0, 0, 0); else _va.fromBufferAttribute(g.getAttribute('normal'), i).applyMatrix3(normalMatrix(row, r.a * 16, _na)).normalize();
  if (dead(r.b)) _vb.set(0, 0, 0); else _vb.fromBufferAttribute(g.getAttribute('normalB'), i).applyMatrix3(normalMatrix(row, r.b * 16, _nb)).normalize();
  return out.copy(_va).multiplyScalar(1 - r.w).addScaledVector(_vb, r.w).normalize();
}

/** Declarations and helpers, injected after `#include <common>` of the vertex shader. */
const SKIN_PARS_GLSL = /* glsl */ `
uniform highp sampler2D skinTex;
uniform ivec2 skinLayout;
attribute float skinRow;
attribute vec3 positionB;
attribute vec3 normalB;
attribute vec4 skinBones;
attribute float skinBlend;
attribute vec3 morphA;
attribute vec3 morphB;
varying vec3 vSkinColor;
mat4 skinBone(int row, float k) {
  int x = int(k + 0.5) * 4;
  return mat4(texelFetch(skinTex, ivec2(x, row), 0), texelFetch(skinTex, ivec2(x + 1, row), 0),
              texelFetch(skinTex, ivec2(x + 2, row), 0), texelFetch(skinTex, ivec2(x + 3, row), 0));
}
bool skinDead(mat4 m) { return all(equal(m[0], vec4(0.0))) && all(equal(m[1], vec4(0.0))) && all(equal(m[2], vec4(0.0))) && all(equal(m[3], vec4(0.0))); }
vec3 skinN(mat4 m, vec3 n) {
  mat3 r = mat3(m[0].xyz / max(dot(m[0].xyz, m[0].xyz), 1e-20), m[1].xyz / max(dot(m[1].xyz, m[1].xyz), 1e-20), m[2].xyz / max(dot(m[2].xyz, m[2].xyz), 1e-20));
  vec3 v = r * n;
  float l = dot(v, v);
  return l > 0.0 ? v * inversesqrt(l) : vec3(0.0);
}
`;

/** Skinning at the top of main(): sets skinPos, skinNrm (world space) and vSkinColor. Shared by every skinned material. */
export const SKIN_VERTEX_GLSL = /* glsl */ `
vec3 skinPos = vec3(0.0), skinNrm = vec3(0.0, 1.0, 0.0);
{
  int row = int(skinRow + 0.5);
  vec4 fl = texelFetch(skinTex, ivec2(skinLayout.y, row), 0);
  mat4 Ma = skinBone(row, skinBones.x), Mb = skinBone(row, skinBones.y);
  bool da = skinDead(Ma), db = skinDead(Mb);
  int opt = int(skinBones.w + 0.5);
  bool worn = opt == 0 || ((int(fl.x + 0.5) >> opt) & 1) == 1;
  if (worn && !(da && db)) {
    float w = da ? 1.0 : db ? 0.0 : skinBlend;
    vec3 pa = position + morphA * fl.y + morphB * fl.z;
    skinPos = (1.0 - w) * (Ma * vec4(pa, 1.0)).xyz + w * (Mb * vec4(positionB, 1.0)).xyz;
    skinNrm = normalize((1.0 - w) * skinN(Ma, normal) + w * skinN(Mb, normalB));
  }
  vSkinColor = texelFetch(skinTex, ivec2(skinLayout.x + int(skinBones.z + 0.5), row), 0).rgb;
}
`;

const CACHE_KEY = 'ancon-skin-v1';

/** `src` with `add` after `anchor`; throws if the anchor is gone (a renamed three.js chunk would otherwise skip the skin silently). */
function inject(src: string, anchor: string, add: string): string {
  if (!src.includes(anchor)) throw new Error(`applySkin: shader anchor "${anchor}" not found (three.js chunk renamed?)`);
  return src.replace(anchor, `${anchor}\n${add}`);
}

function patchVertex(sh: THREE.WebGLProgramParametersWithUniforms, tex: BoneTexture) {
  sh.uniforms.skinTex = { value: tex.texture };
  sh.uniforms.skinLayout = { value: tex.layout };
  let v = sh.vertexShader;
  v = inject(v, '#include <common>', SKIN_PARS_GLSL);
  v = inject(v, 'void main() {', SKIN_VERTEX_GLSL);
  v = inject(v, '#include <beginnormal_vertex>', 'objectNormal = skinNrm;');
  v = inject(v, '#include <begin_vertex>', 'transformed = skinPos;');
  sh.vertexShader = v;
}

/**
 * Patches a material's vertex shader (position, normal, colour from the row); chains any onBeforeCompile already set and extends
 * customProgramCacheKey. Throws at compile if a shader anchor is missing.
 */
export function applySkin(m: THREE.Material, tex: BoneTexture): void {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, renderer) {
    prev.call(this, sh, renderer);
    patchVertex(sh, tex);
    sh.fragmentShader = inject(inject(sh.fragmentShader, '#include <common>', 'varying vec3 vSkinColor;'),
      '#include <color_fragment>', 'diffuseColor.rgb *= vSkinColor;');
  };
  m.customProgramCacheKey = function () { return `${prevKey.call(this)}|${CACHE_KEY}`; };
  m.needsUpdate = true;
}

/** Shadow depth for a skinned mesh: same vertex code, RGBA depth packing. */
export function skinDepthMaterial(tex: BoneTexture): THREE.MeshDepthMaterial {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (sh) => patchVertex(sh, tex);
  d.customProgramCacheKey = () => `depth|${CACHE_KEY}`;
  return d;
}

/**
 * `max` instances of a skinned geometry; instance i draws row i of `tex` (instanced attribute `skinRow`). Identity
 * instance matrices; customDepthMaterial set; frustumCulled false. The mesh must stay at the origin, unrotated.
 * `skinRow` is set on the geometry; a geometry shared by several meshes keeps the longest one (rows are 0, 1, 2 …).
 */
export function skinnedMesh(g: THREE.BufferGeometry, m: THREE.Material, tex: BoneTexture, max: number): THREE.InstancedMesh {
  const have = g.getAttribute('skinRow');
  if (!have || have.count < max) {
    const rows = new Float32Array(max);
    for (let i = 0; i < max; i++) rows[i] = i;
    g.setAttribute('skinRow', new THREE.InstancedBufferAttribute(rows, 1));
  }
  const mesh = new THREE.InstancedMesh(g, m, max);
  const id = new THREE.Matrix4();
  for (let i = 0; i < max; i++) mesh.setMatrixAt(i, id);
  mesh.customDepthMaterial = skinDepthMaterial(tex);
  mesh.frustumCulled = false;
  return mesh;
}
