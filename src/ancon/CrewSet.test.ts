// src/ancon/CrewSet.test.ts
import type * as THREE from 'three';
import { expect, test } from 'vitest';
import type { EraId } from '../data/eras';
import { castActors } from './crew';
import { CrewSet } from './CrewSet';
import { computeVesselPose, createVesselPose } from './pose';
import { seatAnchors } from './seats';
import { ctxFor } from './testing';
import { CROSSING_TIMINGS as T } from './crossing';

const MID = T.load + T.castOff + T.cross / 2;

test.each([['1925', 2], ['1935', 0], ['1840', 3]] as [EraId, number][])('%s: one pole per poler/helmsman, all matrices finite', (id, poles) => {
  const ctx = ctxFor(id), set = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1));
  set.update(computeVesselPose(MID, ctx, createVesselPose()), ctx);
  expect(set.poleCount).toBe(poles);
  set.group.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) expect(Array.from((o as THREE.InstancedMesh).instanceMatrix.array).every(Number.isFinite)).toBe(true);
  });
});
test('1986: nobody aboard — no figure or pole mesh is drawn; dispose empties the group', () => {
  const ctx = ctxFor('1986'), set = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1));
  set.update(computeVesselPose(MID, ctx, createVesselPose()), ctx);
  let drawn = 0;
  set.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh && o.visible) drawn++; });
  expect(drawn).toBe(0);
  set.dispose();
  expect(set.group.children.length).toBe(0);
});
test('1975 mid-crossing: the figures are one near and one far mesh (no part, hat or hair meshes), plus the poles', () => {
  const ctx = ctxFor('1975'), set = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1975));
  set.update(computeVesselPose(MID, ctx, createVesselPose()), ctx);
  let drawn = 0, total = 0;
  set.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) { total++; if (o.visible) drawn++; } });
  expect(total).toBe(3);
  expect(drawn).toBe(1);   // everyone near (no eye), no pole in 1975
  set.dispose();
});
test('ctx.eye: the crew switch near / far by distance to it; no eye = all near', () => {
  const ctx = ctxFor('1975'), set = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1975)), pose = computeVesselPose(MID, ctx, createVesselPose());
  const figs = () => set.group.children.flatMap((g) => g.children).filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh);
  const counts = () => figs().map((m) => (m.visible ? m.count : 0));
  set.update(pose, ctx);
  const [near, far] = counts();
  expect(near).toBeGreaterThan(0); expect(far).toBe(0);
  set.update(pose, { ...ctx, eye: pose.position.clone().setY(pose.position.y + 500) });
  expect(counts()).toEqual([0, near]);
  set.update(pose, { ...ctx, eye: pose.position.clone().setY(pose.position.y + 2) });
  expect(counts()).toEqual([near, 0]);
  set.dispose();
});
test('.materials: the set owns its own figure and pole materials (never shared between sets)', async () => {
  const { Material } = await import('three');
  const ctx = ctxFor('1975'), a = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1975));
  const b = new CrewSet(castActors(ctx.spec, seatAnchors(ctx.spec, ctx.layout), 1975));
  expect(a.materials.length).toBeGreaterThan(0);
  for (const m of a.materials) { expect(m).toBeInstanceOf(Material); expect(b.materials).not.toContain(m); }
  a.dispose(); b.dispose();
});
