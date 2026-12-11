import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Era } from '../data/eras';
import { stationOf } from '../infrastructure/build';
import { BRIDGE_WAY_POINTS, dryAtFor } from '../infrastructure/Infrastructure';
import { FigureBatch } from '../people/figureBatch';
import { createFigureMaterial } from '../people/material';
import { createFigurePose, poseFigure, type Body, type FigurePose, type PoseInput } from '../people/rig';
import { useStore } from '../state/store';
import { sampleField, type WorldFields } from '../terrain/fields';
import { landingPadsFor, placementFields } from '../terrain/placementFields';
import { neighbourSpots, WEIGHT_SHIFT } from './neighbours';

const SEED = 2024;
const _w = new THREE.Matrix4();

/**
 * Story chapter 2024 (spec 7.3): the neighbours at the museum gate. Mounted by World only for the 'museum' station,
 * so no batch, material or geometry exists in any other era. One 'hi' FigureBatch and one material, disposed on
 * unmount. The station layout comes from `stationOf` (the infrastructure's own layout call, no geometry), so the
 * infrastructure is not built twice. They stand and shift weight slowly; frozen, they hold their pose. Like the crew
 * they are drawn near or far by distance to the main camera, every frame (frozen too: the camera still moves).
 */
export function NeighboursMesh({ near, era, n }: { near: WorldFields; era: Era; n: number }) {
  const bank = era.river.bankOffset.value, frozen = useStore((s) => s.frozen);
  const place = useMemo(() => placementFields(bank, near), [bank, near]);
  const house = useMemo(() => stationOf({ infra: era.infrastructure, pads: landingPadsFor(bank), bridgeWay: BRIDGE_WAY_POINTS, dryAt: dryAtFor(place) }), [era, bank, place]);
  const set = useMemo(() => {
    if (!house.house) return null;
    const spots = neighbourSpots(house.house, -house.up as 1 | -1, n, SEED);
    const material = createFigureMaterial(), batch = new FigureBatch(Math.max(1, spots.length), material, 'hi');
    spots.forEach((s, i) => batch.setLook(i, s.look));
    const bodies: Body[] = spots.map((s) => ({ height: s.look.height, build: s.look.build, dress: s.look.dress }));
    return { spots, material, batch, bodies, poses: spots.map(createFigurePose) as FigurePose[],
      inputs: spots.map((_, i): PoseInput => ({ kind: 'stand', phase: 0, t: 0, seed: SEED + i })), shift: spots.map((s) => WEIGHT_SHIFT(s.phase)) };
  }, [house, n]);
  useEffect(() => () => { set?.batch.dispose(); set?.material.dispose(); }, [set]);
  // Ground heights under the figures never change: read once per layout and terrain, not every frame.
  const ys = useMemo(() => set?.spots.map((s) => sampleField(near, near.height, s.x, s.z)) ?? [], [set, near]);
  const t = useRef(0), dirty = useRef(true);
  useEffect(() => { dirty.current = true; }, [set, near]);
  useFrame((state, dt) => {
    if (!set) return;
    if (frozen && !dirty.current) { set.batch.commit(state.camera.position); return; }
    if (!frozen) t.current += Math.min(dt, 0.1);
    const { spots, batch, bodies, poses, inputs, shift } = set;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i], w = shift[i];
      const sway = w.yaw * Math.sin(2 * Math.PI * (t.current / w.period + s.phase));
      _w.makeRotationY(s.yaw + sway).setPosition(s.x, ys[i], s.z);
      inputs[i].t = t.current;
      batch.set(i, _w, poseFigure(bodies[i], inputs[i], poses[i]));
    }
    batch.commit(state.camera.position); dirty.current = false;
  });
  return set ? <primitive object={set.batch.group} /> : null;
}
