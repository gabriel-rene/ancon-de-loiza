// src/ancon/crew.test.ts
import { describe, expect, test } from 'vitest';
import { ERAS, getEra, type EraId } from '../data/eras';
import type { V3 } from '../people/rig';
import { createCrossingState, CROSSING_TIMINGS as T, crossingState, legDuration } from './crossing';
import { actorFrame, castActors, createActorFrame, POLE_BED, PUSH, STROKE_S, TURN_S, type Actor, type ActorFrame } from './crew';
import { POLE_LEN } from './pole';
import { seatAnchors } from './seats';
import { lerp } from './ease';
import { GUNWALE_TOP } from './vessels/timberBarge';
import { deckLayout, vesselSpec } from './spec';

const L = legDuration(), L_LEG = L, MID = T.load + T.castOff + T.cross / 2;
const setup = (id: EraId, scale = 1) => {
  const spec = vesselSpec(getEra(id)), layout = deckLayout(spec);
  return { spec, layout, actors: castActors(spec, seatAnchors(spec, layout), Number(id), scale) };
};
type Setup = ReturnType<typeof setup>;
const frame = (s: Setup, a: Actor, c: number) => actorFrame(a, crossingState(c, createCrossingState()), c, s, createActorFrame());
const toDeck = (p: V3, f: ActorFrame): V3 => {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.pos[0] + p[0] * c + p[2] * s, f.pos[1] + p[1], f.pos[2] - p[0] * s + p[2] * c];
};
const wrap = (a: number) => Math.abs(((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI);

describe('cast', () => {
  test('roles per era', () => {
    const n = (id: EraId, role: string) => setup(id).actors.filter((a) => a.role === role).length;
    expect([n('1925', 'poler'), n('1925', 'helmsman')]).toEqual([1, 1]);
    expect([n('1840', 'poler'), n('1840', 'helmsman')]).toEqual([2, 1]);
    expect([n('1821', 'poler'), n('1821', 'helmsman'), n('1821', 'passenger')]).toEqual([1, 0, 2]);
    expect(n('1975', 'hauler')).toBe(3); expect(n('1975', 'passenger')).toBe(7);
    expect(setup('1986').actors).toEqual([]);
    expect(setup('1984').actors.find((a) => a.role === 'hauler' && a.index === 0)!.look.female).toBe(true);
    expect(setup('1975', 0.5).actors.filter((a) => a.role === 'passenger').length).toBe(4);
  });
});

describe('choreography', () => {
  test('docked, the steering pole tip rests on the bank instead of going into it', () => {
    for (const id of ['1840', '1900', '1925'] as const) {
      const s = setup(id), helm = s.actors.find((a) => a.role === 'helmsman')!;
      const bank = 0.45, ground = { ...s, groundLocal: (x: number) => (Math.abs(x) > s.layout.halfLength ? bank : -3) };
      for (const c of [5, 10, 15]) {   // load phase: docked
        const f = actorFrame(helm, crossingState(c, createCrossingState()), c, ground, createActorFrame());
        if (!f.hasPole) continue;
        const tip = f.poleTip;
        if (Math.abs(tip[0]) > s.layout.halfLength) expect(tip[1], `${id} c=${c}`).toBeGreaterThanOrEqual(bank + 0.03 - 0.02);
        expect(Math.hypot(f.poleTop[0] - tip[0], f.poleTop[1] - tip[1], f.poleTop[2] - tip[2])).toBeCloseTo(POLE_LEN, 3);
      }
      // Mid-river (ground far below) the pole still trails into the water as before.
      const mid = actorFrame(helm, crossingState(MID, createCrossingState()), MID, { ...s, groundLocal: () => -3 }, createActorFrame());
      expect(mid.poleTip[1]).toBeLessThan(0);
    }
  });
  test('haulers keep both hands on the rope line while hauling', () => {
    for (const id of ['1935', '1975', '1984'] as EraId[]) {
      const s = setup(id);
      for (const a of s.actors.filter((x) => x.role === 'hauler')) for (let c = MID; c < MID + 4; c += 0.37) {
        const f = frame(s, a, c);
        expect(f.pose.kind).toBe('haul');
        for (const h of [f.handL, f.handR]) {
          const d = toDeck(h, f);
          expect(Math.abs(Math.abs(d[2]) - s.layout.ropeZ)).toBeLessThan(1e-9);
          expect(d[1] - s.layout.guideY).toBeGreaterThanOrEqual(-1e-9);
          expect(d[1] - s.layout.guideY).toBeLessThan(0.09);
          expect(Math.abs(d[0] - f.pos[0])).toBeLessThanOrEqual(0.41);
        }
      }
    }
  });
  test('polers push with the pole biting the bed outside the hull, and lift it to recover', () => {
    for (const id of ['1840', '1925'] as EraId[]) {
      const s = setup(id);
      let pushes = 0, recoveries = 0;
      for (const a of s.actors.filter((x) => x.role === 'poler')) for (let c = MID; c < MID + 14; c += 0.25) {
        const f = frame(s, a, c), psi = (((c - T.load) / STROKE_S + a.index * 0.5) % 1 + 1) % 1, blend = TURN_S / STROKE_S + 0.01;
        expect(Math.hypot(f.poleTop[0] - f.poleTip[0], f.poleTop[1] - f.poleTip[1], f.poleTop[2] - f.poleTip[2])).toBeCloseTo(POLE_LEN, 6);
        if (psi > blend && psi < PUSH) {
          pushes++;
          expect(f.poleTip[1]).toBeCloseTo(-POLE_BED, 6);
          expect(Math.abs(f.poleTip[2])).toBeGreaterThan(s.layout.halfBeam);
        } else if (psi > PUSH + blend) { recoveries++; expect(f.poleTip[1]).toBeGreaterThan(0); }
      }
      expect(pushes).toBeGreaterThan(10); expect(recoveries).toBeGreaterThan(3);
    }
  });
  test('hands stay on the pole; poles never pass through the hull side (gunwale cap / deck edge) or below the floor', () => {
    for (const id of ['1840', '1900', '1925'] as EraId[]) {
      const s = setup(id), L = s.layout, rail = L.deckY + (s.spec.kind === 'timberBarge' ? GUNWALE_TOP : 0), R = 0.045;
      for (const a of s.actors.filter((x) => (x.role === 'poler' || x.role === 'helmsman'))) for (let c = 0; c <= 2 * L_LEG; c += 0.2) {
        const f = frame(s, a, c), tag = `${id} ${a.role}${a.index} @${c.toFixed(1)}`;
        for (const h of [f.handL, f.handR]) {   // both grip points on the pole axis
          const d = toDeck(h, f), ax = [f.poleTop[0] - f.poleTip[0], f.poleTop[1] - f.poleTip[1], f.poleTop[2] - f.poleTip[2]].map((v) => v / POLE_LEN);
          const t = (d[0] - f.poleTip[0]) * ax[0] + (d[1] - f.poleTip[1]) * ax[1] + (d[2] - f.poleTip[2]) * ax[2];
          expect(Math.hypot(d[0] - f.poleTip[0] - ax[0] * t, d[1] - f.poleTip[1] - ax[1] * t, d[2] - f.poleTip[2] - ax[2] * t), `${tag} hand`).toBeLessThan(1e-6);
        }
        for (let k = 0; k <= 60; k++) {
          const u = k / 60, x = lerp(f.poleTop[0], f.poleTip[0], u), y = lerp(f.poleTop[1], f.poleTip[1], u), z = Math.abs(lerp(f.poleTop[2], f.poleTip[2], u));
          if (Math.abs(x) > L.halfLength) continue;
          if (z > L.halfBeam - 0.1 - R && z < L.halfBeam + R) expect(y, `${tag} side`).toBeGreaterThan(rail + R - 1e-9);
          else if (z <= L.halfBeam - 0.1 - R) expect(y, `${tag} floor`).toBeGreaterThan(L.deckY - 1e-9);
        }
      }
    }
  });
  test('the helmsman steers from the trailing end, his pole in the water', () => {
    const s = setup('1925'), a = s.actors.find((x) => x.role === 'helmsman')!;
    for (const c of [MID, L + MID]) {
      const f = frame(s, a, c), st = crossingState(c, createCrossingState());
      expect(Math.sign(f.pos[0])).toBe(-st.travel);
      expect(f.poleTip[1]).toBeLessThan(0);
    }
  });
  test('passengers board during load, stand through the crossing, leave during unload', () => {
    for (const e of ERAS) {
      const s = setup(e.id);
      if (s.spec.memory) continue;   // 2024: the memory ferry's passengers stay aboard (below)
      for (const a of s.actors.filter((x) => x.role === 'passenger')) {
        expect(frame(s, a, 0.5).visible).toBe(false);
        const standing = frame(s, a, T.load - 0.01);
        expect(standing.visible, `${e.id} p${a.index} aboard by cast-off`).toBe(true);
        expect(standing.pose.kind).toBe('stand');
        expect(standing.pos[0]).toBeCloseTo(a.spot!.pos[0], 9); expect(standing.pos[2]).toBeCloseTo(a.spot!.pos[2], 9);
        expect(frame(s, a, MID).pos).toEqual(standing.pos);
        expect(frame(s, a, L - 0.01).visible, `${e.id} p${a.index} ashore by the end of unload`).toBe(false);
      }
    }
  });
  test('2024 (memory): every passenger stands at their spot all the time, never ashore', () => {
    const s = setup('2024'), pax = s.actors.filter((a) => a.role === 'passenger');
    expect(pax.length).toBeGreaterThan(0);
    for (const a of pax) for (let k = 0; k < 20; k++) {
      const c = 0.37 + k * 17.9, f = frame(s, a, c), tag = `p${a.index} @${c.toFixed(1)}`;
      expect(f.visible, tag).toBe(true);
      expect(f.pose.kind, tag).toBe('stand');
      expect(f.pos, tag).toEqual([a.spot!.pos[0], s.layout.deckY, a.spot!.pos[2]]);
    }
    // the 20 samples cover load, crossing and unload of both legs
    const phases = new Set(Array.from({ length: 20 }, (_, k) => crossingState(0.37 + k * 17.9, createCrossingState()).phase));
    for (const ph of ['load', 'cross', 'unload']) expect(phases.has(ph as never), ph).toBe(true);
  });
  test('everyone stays on the deck; feet and heading move continuously over a round trip', () => {
    for (const e of ERAS) {
      const s = setup(e.id);
      for (const a of s.actors) {
        let prev: ActorFrame | null = null;
        for (let c = 0; c <= 2 * L; c += 0.1) {
          const f = frame(s, a, c), tag = `${e.id} ${a.role}${a.index} @${c.toFixed(1)}`;
          if (f.visible) {
            expect(Math.abs(f.pos[0]), tag).toBeLessThanOrEqual(s.layout.halfLength + 1e-9);
            expect(Math.abs(f.pos[2]), tag).toBeLessThanOrEqual(s.layout.halfBeam + 1e-9);
            if (prev?.visible) {
              expect(Math.hypot(f.pos[0] - prev.pos[0], f.pos[2] - prev.pos[2]), tag).toBeLessThan(0.3);
              expect(wrap(f.yaw - prev.yaw), tag).toBeLessThan(0.8);
              if (f.hasPole && prev.hasPole) {   // poles swing, never pop (≤ 1.5 m per 0.1 s at either end; the brisk stroke swings reach ≈ 1.2)
                expect(Math.hypot(f.poleTip[0] - prev.poleTip[0], f.poleTip[1] - prev.poleTip[1], f.poleTip[2] - prev.poleTip[2]), `${tag} tip`).toBeLessThan(1.5);
                expect(Math.hypot(f.poleTop[0] - prev.poleTop[0], f.poleTop[1] - prev.poleTop[1], f.poleTop[2] - prev.poleTop[2]), `${tag} top`).toBeLessThan(1.5);
              }
            }
          }
          prev = structuredClone(f);
        }
      }
    }
  });
  test('nobody walks through anybody, and no pole through a body (round trip, every era)', () => {
    // Body axes a shoulder width (0.44 m) apart. On the two narrowest decks the only standing rows lie 0.35 m from
    // the lane or the polers' side lane (1925: beside the car slot; 1935: both rows either side of the 0.5 m lane),
    // so shoulders may brush in passing there. A pole's axis ≥ 0.27 m from anyone else's body axis (deck to 1.9 m).
    const poleGap = (f: ActorFrame, x: number, z: number, y0: number) => {
      let best = Infinity;
      for (let k = 0; k <= 40; k++) {
        const u = k / 40, y = lerp(f.poleTip[1], f.poleTop[1], u);
        const dy = y < y0 ? y0 - y : y > y0 + 1.9 ? y - y0 - 1.9 : 0;
        best = Math.min(best, Math.hypot(lerp(f.poleTip[0], f.poleTop[0], u) - x, lerp(f.poleTip[2], f.poleTop[2], u) - z, dy));
      }
      return best;
    };
    for (const e of ERAS) {
      const s = setup(e.id), gap = e.id === '1925' || e.id === '1935' ? 0.34 : 0.44;
      for (let c = 0; c < 2 * L_LEG; c += 0.2) {
        const fs = s.actors.map((a) => frame(s, a, c));
        for (let i = 0; i < fs.length; i++) for (let j = 0; j < fs.length; j++) {
          if (i === j || !fs[i].visible || !fs[j].visible) continue;
          const tag = `${e.id} ${s.actors[i].role}${s.actors[i].index}/${s.actors[j].role}${s.actors[j].index} @${c.toFixed(1)}`;
          if (j > i) expect(Math.hypot(fs[i].pos[0] - fs[j].pos[0], fs[i].pos[2] - fs[j].pos[2]), tag).toBeGreaterThan(gap);
          if (fs[i].hasPole) expect(poleGap(fs[i], fs[j].pos[0], fs[j].pos[2], s.layout.deckY), `${tag} pole`).toBeGreaterThan(0.27);
        }
      }
    }
  });
  test('deterministic', () => {
    const s = setup('1975');
    for (const a of s.actors) expect(frame(s, a, 123.45)).toEqual(frame(s, a, 123.45));
  });
  test('the helmsman crosses the deck only after the passengers have left (unload)', () => {
    for (const id of ['1840', '1900', '1925'] as EraId[]) {
      const s = setup(id), helm = s.actors.find((x) => x.role === 'helmsman')!, pax = s.actors.filter((x) => x.role === 'passenger');
      for (let c = T.load + T.castOff + T.cross + T.dock; c < L; c += 0.1) {
        const h = frame(s, helm, c);
        for (const p of pax) {
          const f = frame(s, p, c);
          if (f.visible) expect(Math.hypot(f.pos[0] - h.pos[0], f.pos[2] - h.pos[2]), `${id} @${c.toFixed(1)}`).toBeGreaterThan(0.6);
        }
      }
    }
  });
});

import { moveEnd } from './crew';

describe('per-era timings', () => {
  test('a longer dock stop moves the whole choreography with it', () => {
    const era = getEra('1975'), T2 = { ...T, load: 40, unload: 30 };
    const spec = vesselSpec(era, T2), layout = deckLayout(spec), actors = castActors(spec, seatAnchors(spec, layout), 1975);
    const ctx = { spec, layout };
    const at = (c: number, a: Actor) => actorFrame(a, crossingState(c, createCrossingState(), T2), c, ctx, createActorFrame());
    const pax = actors.filter((a) => a.role === 'passenger');
    // Nobody leaves before unload starts, and everybody is off before the leg ends.
    const U = moveEnd(T2), Lg = legDuration(T2);
    for (const a of pax) {
      expect(at(U - 0.5, a).visible).toBe(true);
      expect(at(Lg - 0.01, a).visible).toBe(false);
    }
    // Haulers still haul mid-crossing.
    const mid = T2.load + T2.castOff + T2.cross / 2;
    for (const a of actors.filter((x) => x.role === 'hauler')) expect(at(mid, a).pose.kind).toBe('haul');
  });
});

// ---- Look task 15: blends between pose kinds ------------------------------------------------------------------
import { createFigurePose, PART_INDEX, PARTS, poseFigure } from '../people/rig';
import { POSE_BLEND_S } from './crew';

describe('pose blends', () => {
  const WORKING: EraId[] = ['1821', '1840', '1900', '1925', '1935', '1975', '1984'];
  test('pure: a frame at clock t is the same whether or not t − 5 s was evaluated first', () => {
    for (const id of WORKING) {
      const s = setup(id);
      for (const a of s.actors) for (let c = 0; c < 2 * L; c += 1.3) {
        const out = createActorFrame();
        actorFrame(a, crossingState(c - 5, createCrossingState()), c - 5, s, out);
        const again = actorFrame(a, crossingState(c, createCrossingState()), c, s, out);
        expect(structuredClone(again), `${id} ${a.role}${a.index} @${c.toFixed(1)}`).toEqual(frame(s, a, c));
      }
    }
  });
  // Two allowances (Look task 15 report, concerns): (1) the elbows (the forearms' origins) are left out: where a hand
  // target passes close to the IK hint's line or to the shoulder (a pole grip in the turn at the end of a stroke, a rope
  // hand as the hauler turns back while docking), the two-bone IK swings the elbow round the arm within a frame or two;
  // that is the IK's swivel, not a switch of pose kind; in those samples the wrists (the hands' origins) ride the forearm. (2) A walking foot moves up to about twice the body's speed, and
  // the polers run back through the recovery (≈ 3.6 m/s on the long 1840 / 1900 decks): the bound is 0.12 m plus 1.5 ×
  // the figure's own travel in that sample, which is the plain 0.12 m wherever the figure stands still (every hauler,
  // every switch into or out of a stand). (3) A gripping hand's origin is its wrist, a hand's length from the grip point
  // on the pole: where the forearm swings through the pole's line the fist turns over round the grip point (rig.ts
  // GRIP_SIN0..1) and the wrist with it; those samples (a few a stroke) are left out for that hand.
  const ELBOWS = new Set([PART_INDEX.foreArmL, PART_INDEX.foreArmR]);
  test('every hauler, poler and helmsman over a full leg at 60 Hz: no part origin (but the IK elbows) moves more than 0.12 m (+ 1.5 × its own travel) between samples', () => {
    const fp = createFigurePose();
    for (const id of WORKING) {
      const s = setup(id);
      for (const a of s.actors.filter((x) => x.role !== 'passenger')) {
        const body = { height: a.look.height, build: a.look.build, dress: a.look.dress };
        let prev: number[] | null = null, prevPos: V3 = [0, 0, 0], worst = 0, at = '', prevAlong = [false, false];
        for (let k = 0; k <= 60 * L; k++) {
          const c = k / 60, f = frame(s, a, c), cur: number[] = [];
          poseFigure(body, f.pose, fp);
          // (3) a gripping hand whose forearm swings through the pole's line (rig.ts GRIP_SIN1) turns over round its grip point
          const along = (['L', 'R'] as const).map((sd) => {
            const g = sd === 'L' ? f.pose.gripL : f.pose.gripR, o = PART_INDEX[`foreArm${sd}`] * 16;
            if (!g || !f.pose.handL) return false;
            const ax = [fp.parts[o + 4], fp.parts[o + 5], fp.parts[o + 6]], al = Math.hypot(...ax), gl = Math.hypot(...g);
            return Math.hypot(ax[1] * g[2] - ax[2] * g[1], ax[2] * g[0] - ax[0] * g[2], ax[0] * g[1] - ax[1] * g[0]) / (al * gl) < 0.1;
          });
          for (const n of PARTS) {
            const o = PART_INDEX[n] * 16 + 12;
            cur.push(...toDeck([fp.parts[o], fp.parts[o + 1], fp.parts[o + 2]], f));
          }
          if (prev) {
            const bound = 0.12 + 1.5 * Math.hypot(f.pos[0] - prevPos[0], f.pos[2] - prevPos[2]);
            const moved = (n: number) => Math.hypot(cur[3 * n] - prev![3 * n], cur[3 * n + 1] - prev![3 * n + 1], cur[3 * n + 2] - prev![3 * n + 2]);
            const swivel = [moved(PART_INDEX.foreArmL) > 0.12, moved(PART_INDEX.foreArmR) > 0.12];
            for (let j = 0; j < cur.length; j += 3) {
              if (ELBOWS.has(j / 3)) continue;
              if ((j / 3 === PART_INDEX.handL && swivel[0]) || (j / 3 === PART_INDEX.handR && swivel[1])) continue;   // the wrist rides the swivelling forearm
              if ((j / 3 === PART_INDEX.handL && (along[0] || prevAlong[0])) || (j / 3 === PART_INDEX.handR && (along[1] || prevAlong[1]))) continue;
              const d = Math.hypot(cur[j] - prev[j], cur[j + 1] - prev[j + 1], cur[j + 2] - prev[j + 2]) - bound + 0.12;
              if (d > worst) { worst = d; at = `${PARTS[j / 3]} @${c.toFixed(3)}`; }
            }
          }
          prev = cur; prevPos = [...f.pos]; prevAlong = along;
        }
        expect(worst, `${id} ${a.role}${a.index}: ${at}`).toBeLessThanOrEqual(0.12);
      }
    }
  });
  test('the switches blend: each pose kind change comes with a from pose for POSE_BLEND_S', () => {
    for (const id of WORKING) {
      const s = setup(id);
      for (const a of s.actors) {
        let prev = frame(s, a, 0);
        for (let k = 1; k <= 60 * L; k++) {
          const c = k / 60, f = frame(s, a, c);
          if (f.visible && prev.visible && f.pose.kind !== prev.pose.kind && f.pose.from === undefined)
            expect(prev.pose.from === f.pose.kind && (prev.pose.mix ?? 1) < 0.05, `${id} ${a.role}${a.index} @${c.toFixed(3)} ${prev.pose.kind}→${f.pose.kind}`).toBe(true);
          if (f.pose.from !== undefined) expect(f.pose.mix!).toBeGreaterThanOrEqual(0);
          prev = f;
        }
      }
    }
    expect(POSE_BLEND_S).toBe(0.4);
  });
});

// ---- Look task 15 (R21): the fists close along the rope and the poles --------------------------------------------
import * as THREE from 'three';

describe('grip', () => {
  const WORKING: EraId[] = ['1821', '1840', '1900', '1925', '1935', '1975', '1984'];
  const deg = (r: number) => (r * 180) / Math.PI, col = (m: THREE.Matrix4, i: number) => new THREE.Vector3().setFromMatrixColumn(m, i).normalize();
  // rig.ts GRIP_SIN1: a rod within asin 0.1 (≈ 6°) of the forearm and the hand falls back to the limb's roll (it cannot close
  // across a rod along the arm); samples there, or swinging into or out of there, are counted, not held to the 2° / 15°.
  const ALONG = 0.1;
  test('every hauler, poler and helmsman over a full leg at 60 Hz: the fists lie along the rope / pole (≤ 2°) while they hold, turn ≤ 15° a sample, the wrist twists ≤ 70°', () => {
    const fp = createFigurePose(), hm = new THREE.Matrix4(), fm = new THREE.Matrix4();
    for (const id of WORKING) {
      const s = setup(id);
      for (const a of s.actors.filter((x) => x.role !== 'passenger')) {
        const body = { height: a.look.height, build: a.look.build, dress: a.look.dress }, tag = `${id} ${a.role}${a.index}`;
        let all = 0, closed = 0, along = 0, swivels = 0, worst = 0, turn = 0, twist = 0;
        const prevX: (THREE.Vector3 | null)[] = [null, null], prevEl: (THREE.Vector3 | null)[] = [null, null], prevAlong = [true, true];
        for (let k = 0; k <= 60 * L; k++) {
          const c = k / 60, f = frame(s, a, c);
          poseFigure(body, f.pose, fp);
          const holds = f.visible && f.pose.handL !== undefined && f.pose.gripL !== undefined && !(f.pose.fromHandsFree && (f.pose.mix ?? 1) < 1);
          const grip = f.pose.gripL ? new THREE.Vector3(...f.pose.gripL).normalize() : null;
          (['L', 'R'] as const).forEach((sd, i) => {
            hm.fromArray(fp.parts, PART_INDEX[`hand${sd}`] * 16); fm.fromArray(fp.parts, PART_INDEX[`foreArm${sd}`] * 16);
            const x = col(hm, 0), fa = col(fm, 1), el = new THREE.Vector3().setFromMatrixPosition(fm);
            const hx = x.clone().addScaledVector(fa, -x.dot(fa)).normalize();
            twist = Math.max(twist, deg(Math.acos(Math.min(1, col(fm, 0).dot(hx)))));
            const isAlong = !grip || fa.clone().cross(grip).length() < ALONG, swivel = !!prevEl[i] && el.distanceTo(prevEl[i]!) > 0.12;
            if (holds) {
              all++;
              if (isAlong) along++;
              else { closed++; worst = Math.max(worst, deg(Math.acos(Math.min(1, Math.abs(x.dot(grip!)))))); }
              if (swivel) swivels++;
              if (prevX[i] && !isAlong && !prevAlong[i] && !swivel) turn = Math.max(turn, deg(Math.acos(Math.min(1, x.dot(prevX[i]!)))));
            }
            prevX[i] = holds ? x : null; prevEl[i] = el; prevAlong[i] = isAlong;
          });
        }
        if (process.env.GRIP_LOG) console.log('GRIP', tag, { all, closed, along, swivels, worst: +worst.toFixed(2), turn: +turn.toFixed(1), twist: +twist.toFixed(1) });
        expect(closed, tag).toBeGreaterThan(0.85 * all);
        expect(worst, `${tag} off the rod`).toBeLessThanOrEqual(2);
        expect(turn, `${tag} turn`).toBeLessThanOrEqual(15);
        expect(twist, `${tag} wrist twist`).toBeLessThanOrEqual(70.01);   // (float32 parts)
      }
    }
  });
  test('a hauler\'s fists close round the rope in the sense that keeps each palm on its side, the same all leg (no flips)', () => {
    for (const id of ['1935', '1975'] as EraId[]) {
      const s = setup(id);
      for (const a of s.actors.filter((x) => x.role === 'hauler')) {
        let first: V3 | null = null;
        for (let c = 0; c <= L; c += 0.25) {
          const f = frame(s, a, c);
          if (!f.pose.gripL) continue;
          const deckX = toDeck(f.pose.gripL, f)[0] - toDeck([0, 0, 0], f)[0];
          expect(Math.abs(deckX), `${id} hauler${a.index} @${c}`).toBeGreaterThan(0.999);
          first ??= [Math.sign(deckX), 0, 0];
          expect(Math.sign(deckX)).toBe(first[0]);
        }
        expect(first, `${id} hauler${a.index} holds`).not.toBeNull();
      }
    }
  });
});
