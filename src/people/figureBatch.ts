// src/people/figureBatch.ts
import * as THREE from 'three';
import { isFar } from '../shape/lod';
import { applySkin, BoneTexture, skinnedMesh } from '../shape/skin';
import { buildBody, COLOR_SLOTS, wornPieces } from './body';
import type { Detail } from './geometry';
import type { FigureLook } from './palettes';
import { PARTS, type FigurePose } from './rig';

const BONES = PARTS.length, HAT = 17, HAIR = 18;

/** One step of the look's hash: h with the 32-bit number x stirred in. */
const stir = (h: number, x: number): number => { h = Math.imul(h ^ x, 0x9e3779b1); return h ^ (h >>> 15); };
/** A name as a number (its first letter and its length tell the hats and the hair apart). */
const named = (s: string): number => s.charCodeAt(0) + 31 * s.length;
/**
 * A 32-bit hash of everything a look says (height, build, the 17 colours, hat and hair and their colours, what it wears):
 * a FigureLook carries no seed, so its face comes from this. Equal looks hash equal; it allocates nothing.
 */
function lookHash(look: FigureLook): number {
  let h = stir(stir(0x2f6b3a1d, Math.round(look.height * 1e4)), Math.round(look.build * 1e4));
  for (let k = 0; k < BONES; k++) h = stir(h, look.colors[PARTS[k]]);
  h = stir(stir(stir(stir(h, look.hatColor), look.hairColor), named(look.hat)), named(look.hair));
  h = stir(h, (look.dress ? 1 : 0) | (look.flare ? 2 : 0) | (look.barefoot ? 4 : 0) | (look.female ? 8 : 0));
  // murmur3's finisher: every bit of h reaches both halves
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/** The skinned body per detail tier, built once for the app's life; every batch draws its own copy (its own `skinRow`). */
const bodyCache: Partial<Record<Detail, THREE.BufferGeometry>> = {};

/**
 * Up to `max` figures (Look §4, §7). Figure i is row i of one BoneTexture: its 17 part matrices (world × part) are the
 * bones, its look's colours and worn pieces (`wornPieces`) the rest of the row. Two skinned instanced meshes draw them:
 * `body.hi` (the near body) and `body.lo` (the far one); each commit sorts the live figures between the two by distance
 * to the eye (isFar: `lo` past 33 m, `hi` again under 30 m), and a figure is drawn by exactly one. Each mesh's
 * per-instance `skinRow` lists the rows it draws, so a figure keeps its row whichever mesh draws it.
 * A 'lo' batch has only the far mesh: `body.hi` is then an empty mesh outside the group that never draws.
 * Shadows: both meshes cast through the skinned depth material. set(), hide() and commit() allocate nothing.
 */
export class FigureBatch {
  readonly group = new THREE.Group();
  /** Near and far mesh; a figure is drawn by exactly one. */
  readonly body: Record<Detail, THREE.InstancedMesh>;
  /** Bones, colours and flags of every figure (row i = figure i). */
  readonly skin: BoneTexture;
  /** Per figure: set since its last hide (1), drawn far (1), and where it stands (world x, y, z). */
  private readonly live: Uint8Array;
  private readonly far: Uint8Array;
  private readonly at: Float32Array;
  private readonly rowsHi: THREE.InstancedBufferAttribute;
  private readonly rowsLo: THREE.InstancedBufferAttribute;
  private readonly onlyFar: boolean;
  private dirty = true;

  constructor(readonly max: number, material: THREE.Material, readonly detail: Detail = 'hi') {
    this.onlyFar = detail === 'lo';
    this.skin = new BoneTexture(max, { bones: BONES, colors: COLOR_SLOTS });
    applySkin(material, this.skin);
    this.live = new Uint8Array(max); this.far = new Uint8Array(max); this.at = new Float32Array(3 * max);
    const make = (d: Detail) => {
      const g = (bodyCache[d] ??= buildBody(d)).clone(), rows = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      rows.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('skinRow', rows);
      const m = skinnedMesh(g, material, this.skin, max);
      m.name = `figures:${d}`; m.castShadow = true; m.receiveShadow = true; m.count = 0; m.visible = false;
      return { m, rows };
    };
    const lo = make('lo'), hi = this.onlyFar ? null : make('hi');
    this.rowsLo = lo.rows;
    if (hi) {
      this.rowsHi = hi.rows;
      this.body = { hi: hi.m, lo: lo.m };
      this.group.add(hi.m, lo.m);
    } else {
      // The 'lo' batch's near mesh: never drawn, never in the group; it shares the far geometry (disposed with it).
      const none = new THREE.InstancedMesh(lo.m.geometry, material, 0);
      none.count = 0; none.visible = false;
      this.rowsHi = lo.rows;
      this.body = { hi: none, lo: lo.m };
      this.group.add(lo.m);
    }
    for (let i = 0; i < max; i++) this.skin.hide(i);
  }

  /**
   * Colours (17 parts, hat, hair), the optional pieces the look wears, and its face: two numbers in − 1 … 1 from the
   * look's own values (lookHash) for the near body's morphs, the nose's width and the jaw's.
   */
  setLook(i: number, look: FigureLook): void {
    for (let k = 0; k < BONES; k++) this.skin.setColor(i, k, look.colors[PARTS[k]]);
    this.skin.setColor(i, HAT, look.hatColor);
    this.skin.setColor(i, HAIR, look.hairColor);
    const h = lookHash(look);
    this.skin.setFlags(i, wornPieces(look), ((h & 0xffff) / 0xffff) * 2 - 1, ((h >>> 16) / 0xffff) * 2 - 1);
    this.dirty = true;
  }

  /** Figure i at `world` (figure → world) in `pose`, dressed as its look (setLook). */
  set(i: number, world: THREE.Matrix4, pose: FigurePose): void {
    for (let k = 0; k < BONES; k++) this.skin.setBone(i, k, world, pose.parts, k * 16);
    const e = world.elements;
    this.at[3 * i] = e[12]; this.at[3 * i + 1] = e[13]; this.at[3 * i + 2] = e[14];
    this.live[i] = 1;
    this.dirty = true;
  }

  /** Figure i draws nothing until set again; it starts near / far afresh. */
  hide(i: number): void {
    if (!this.live[i]) return;
    this.skin.hide(i);
    this.live[i] = 0; this.far[i] = 0;
    this.dirty = true;
  }

  /**
   * Sorts the live figures into the near and far mesh and uploads the frame. `eye`: the main camera's world position; without
   * it every figure is near (a 'lo' batch: always far). A mesh with nobody in it is invisible (no draw call in any pass).
   */
  commit(eye?: THREE.Vector3): void {
    const hi = this.rowsHi.array as Float32Array, lo = this.rowsLo.array as Float32Array;
    let nh = 0, nl = 0, moved = false;
    for (let i = 0; i < this.max; i++) {
      if (!this.live[i]) continue;
      let f = this.onlyFar ? 1 : 0;
      if (eye && !this.onlyFar) {
        const o = 3 * i;
        f = isFar(Math.hypot(this.at[o] - eye.x, this.at[o + 1] - eye.y, this.at[o + 2] - eye.z), this.far[i] === 1) ? 1 : 0;
      }
      this.far[i] = f;
      if (f) { if (lo[nl] !== i) { lo[nl] = i; moved = true; } nl++; }
      else { if (hi[nh] !== i) { hi[nh] = i; moved = true; } nh++; }
    }
    const H = this.body.hi, L = this.body.lo;
    if (H.count !== nh || L.count !== nl) moved = true;
    if (!this.onlyFar) { H.count = nh; H.visible = nh > 0; }
    L.count = nl; L.visible = nl > 0;
    if (moved) { this.rowsHi.needsUpdate = true; this.rowsLo.needsUpdate = true; }
    if (this.dirty) { this.skin.commit(); this.dirty = false; }
  }

  /** Disposes this batch's geometries, depth materials and bone texture; the material belongs to the caller. */
  dispose(): void {
    for (const m of [this.body.lo, ...(this.onlyFar ? [] : [this.body.hi])]) {
      m.geometry.dispose(); (m.customDepthMaterial as THREE.Material).dispose(); m.dispose();
    }
    if (this.onlyFar) this.body.hi.dispose();
    this.skin.dispose();
    this.group.clear();
  }
}
