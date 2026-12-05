// src/ancon/memory.ts
import * as THREE from 'three';
import type { CrossingState, CrossingTimings } from './crossing';
import { clamp01, smooth } from './ease';

/**
 * The 2024 "memory ferry" (spec §7.5): the 1975 platform drawn in soft gold light, see-through, casting no shadow and
 * leaving no wake. `opacity`: alpha-hash coverage at full fade; `rideFloor`: the least fade in Ride view (the rider
 * stands on it); `gold`: tint and emissive colour; `glow`: emissive intensity; `fadeS`: seconds of each fade at a bank.
 */
export const MEMORY = { opacity: 0.5, rideFloor: 0.3, gold: 0xf2c46b, glow: 0.6, fadeS: 3 };

/**
 * 0..1. 1 while under way; eases to `floor` over the first fadeS seconds of unload; back to 1 over the last fadeS
 * seconds of load. floor = riding ? rideFloor : 0; reduced motion → a steady 1. Pure: a function of the crossing
 * state only, so a frozen clock (?freeze=1) shows a steady fade.
 */
export function memoryFade(st: CrossingState, T: CrossingTimings, riding: boolean, reduced: boolean): number {
  if (reduced) return 1;
  const F = MEMORY.fadeS, floor = riding ? MEMORY.rideFloor : 0;
  let w = 1;
  if (st.phase === 'unload') w = 1 - smooth(clamp01((st.phaseT * T.unload) / F));
  else if (st.phase === 'load') {
    const t = st.phaseT * T.load;
    // The previous leg's fade-out may run into this load when unload is shorter than fadeS.
    w = Math.max(smooth(clamp01((t - (T.load - F)) / F)), 1 - smooth(clamp01((T.unload + t) / F)));
  }
  return w === 1 ? 1 : floor + (1 - floor) * w;
}

export interface MemoryLook { setFade(fade: number): void; dispose(): void }

interface Saved { m: THREE.Material; alphaHash: boolean; transparent: boolean; opacity: number; visible: boolean; color?: number; emissive?: number; emissiveIntensity?: number }
type Lit = THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number };

/**
 * Turns materials into the memory look in place: alphaHash (dithered coverage: opaque, depth-writing, no sorting
 * against the water), not transparent, colour × gold, gold emissive × MEMORY.glow. setFade sets opacity =
 * fade × MEMORY.opacity; fade 0 hides them (visible = false: no colour, no depth, no shadow). dispose() puts every
 * material back as it was. Only ever hand it materials this mount owns (clones, a set's own materials).
 */
export function applyMemoryLook(mats: readonly THREE.Material[]): MemoryLook {
  const saved: Saved[] = mats.map((m) => {
    const l = m as Lit;
    return { m, alphaHash: m.alphaHash, transparent: m.transparent, opacity: m.opacity, visible: m.visible,
      color: l.color?.getHex(), emissive: l.emissive?.getHex(), emissiveIntensity: l.emissiveIntensity };
  });
  for (const m of mats) {
    const l = m as Lit;
    m.alphaHash = true; m.transparent = false; m.opacity = MEMORY.opacity;
    l.color?.multiply(_gold.setHex(MEMORY.gold));
    if (l.emissive) { l.emissive.setHex(MEMORY.gold); l.emissiveIntensity = MEMORY.glow; }
    m.needsUpdate = true;   // alphaHash is a program define
  }
  return {
    setFade(fade: number) {
      const on = fade > 0, o = fade * MEMORY.opacity;
      for (let i = 0; i < mats.length; i++) { mats[i].visible = on; mats[i].opacity = o; }
    },
    dispose() {
      for (const s of saved) {
        const m = s.m, l = m as Lit;
        m.alphaHash = s.alphaHash; m.transparent = s.transparent; m.opacity = s.opacity; m.visible = s.visible;
        if (s.color !== undefined) l.color!.setHex(s.color);
        if (s.emissive !== undefined) { l.emissive!.setHex(s.emissive); l.emissiveIntensity = s.emissiveIntensity; }
        m.needsUpdate = true;
      }
    },
  };
}
const _gold = new THREE.Color();
