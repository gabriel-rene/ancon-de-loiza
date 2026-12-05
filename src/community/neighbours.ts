import { gateX } from '../infrastructure/station';
import { toWorld, type Footprint } from '../infrastructure/parts';
import { dressFigure, type FigureLook } from '../people/palettes';
import { cellRng } from '../vegetation/rng';

/** One neighbour standing on the street: world (x, z), the yaw it faces (three.js rotY), its look and the phase of its slow weight shift (0–1). */
export interface Neighbour { x: number; z: number; yaw: number; look: FigureLook; phase: number }

/** The group of the museum's opening day (spec 7.3): at most 8; tiers show the first `n` of the same eight. */
export const MAX_NEIGHBOURS = 8;
/** Out from the yard wall (m), along the street either side of the gate (m), and the least gap between two people (m). */
const OUT = [1.2, 4] as const, SPREAD = 3, GAP = 0.9;
/** Two who talk (a↔b, b placed near a), and one who turns to a neighbour (c → d). Indices into the eight. */
const TALK: readonly [number, number] = [2, 3], TURN: readonly [number, number] = [6, 5];

/** A slow weight shift: its period (5–8 s) and its small turn of the body (rad), from the figure's phase. */
export function WEIGHT_SHIFT(phase: number): { period: number; yaw: number } {
  return { period: 5 + 3 * ((phase * 7.31) % 1), yaw: 0.03 + 0.03 * ((phase * 3.17) % 1) };
}

/**
 * The neighbours at the gate of the museum's yard wall, on the street (`house` is the slid house footprint of
 * stationLayout; `zs` = −up is the sign of its street side in footprint-local z, as casaCortijo takes it). They
 * stand 1.2–4 m out from the wall along 6 m centred on the gate, no two closer than 0.9 m. Most turn to the house;
 * the pair TALK face each other. All eight are laid out in order and the first `n` returned, so a lower tier shows
 * the same people in the same places. Pure and deterministic in (house, zs, seed). `tries`: random tries per figure;
 * if none lands inside the street area it throws (never a figure at an undefined spot).
 */
export function neighbourSpots(house: Footprint, zs: 1 | -1, n: number, seed: number, tries = 400): Neighbour[] {
  const r = cellRng(seed, 7, 7103), gx = gateX(house), wall = house.hz;
  const local: [number, number][] = [];   // (lx, out) per figure
  const free = (u: number, d: number) => u >= gx - SPREAD && u <= gx + SPREAD && d >= OUT[0] && d <= OUT[1] && local.every(([a, b]) => Math.hypot(a - u, b - d) >= GAP);
  for (let i = 0; i < MAX_NEIGHBOURS; i++) {
    const near = i === TALK[1] ? local[TALK[0]] : i === TURN[0] ? local[TURN[1]] : undefined;
    let best: [number, number] | null = null, bestGap = -1;
    for (let k = 0; k < tries; k++) {
      let u: number, d: number;
      if (near) { const a = r() * 2 * Math.PI, rad = GAP + 0.1 + 0.5 * r(); u = near[0] + rad * Math.cos(a); d = near[1] + rad * Math.sin(a); }
      else { u = gx + SPREAD * (r() + r() - 1); d = OUT[0] + (OUT[1] - OUT[0]) * r(); }
      if (free(u, d)) { best = [u, d]; break; }
      const g = Math.min(...local.map(([a, b]) => Math.hypot(a - u, b - d)), 9);   // fallback: the roomiest try
      if (u >= gx - SPREAD && u <= gx + SPREAD && d >= OUT[0] && d <= OUT[1] && g > bestGap) { best = [u, d]; bestGap = g; }
    }
    if (!best) throw new Error(`neighbours: no spot on the street for figure ${i} after ${tries} tries`);
    local.push(best);
  }
  const out: Neighbour[] = [];
  for (let i = 0; i < Math.min(n, MAX_NEIGHBOURS); i++) {
    const [lx, d] = local[i], lz = zs * (wall + d), look = dressFigure('modern', seed + i, (i + seed) % 2 === 0);
    // Facing is a local direction turned by the footprint's yaw: toward the wall just off the gate, or toward a partner.
    let tx = gx + (lx - gx) * 0.5, tz = zs * wall, jitter = (r() - 0.5) * 0.7;
    if (i === TALK[0]) { tx = local[TALK[1]][0]; tz = zs * (wall + local[TALK[1]][1]); jitter = 0; }
    else if (i === TALK[1]) { tx = local[TALK[0]][0]; tz = zs * (wall + local[TALK[0]][1]); jitter = 0; }
    else if (i === TURN[0]) { tx = local[TURN[1]][0]; tz = zs * (wall + local[TURN[1]][1]); jitter = 0.15 * (r() - 0.5); }
    const [x, z] = toWorld(house, lx, lz);
    out.push({ x, z, yaw: house.yaw + Math.atan2(tx - lx, tz - lz) + jitter, look, phase: r() });
  }
  return out;
}
