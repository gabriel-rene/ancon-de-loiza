import { describe, expect, it } from 'vitest';
import { PartBuilder } from '../ancon/vessels/common';
import { bevelBox } from './bevelBox';
import { hasNaN, openEdges, flippedEdges, signedVolume, tris } from './testing';

describe('bevelBox', () => {
  it('is a closed 44-triangle solid with exact bounds', () => {
    const b = bevelBox([1, 0.5, 2], 0.02); b.computeBoundingBox();
    expect(tris(b)).toBe(44); expect(b.boundingBox!.max.toArray()).toEqual([0.5, 0.25, 1]);
    expect(b.boundingBox!.min.toArray()).toEqual([-0.5, -0.25, -1]);
    expect(b.index).toBeNull();
    expect(openEdges(b)).toBe(0); expect(flippedEdges(b)).toBe(0); expect(signedVolume(b)).toBeGreaterThan(0);
  });
  it('face vertices carry face normals', () => {
    const g = bevelBox([1, 1, 1], 0.1), n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1);
    expect(Math.max(...Array.from({ length: n.count }, (_, i) => Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))))).toBe(1);
    expect(Math.min(...Array.from({ length: n.count }, (_, i) => Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))))).toBe(1);
  });
  it('clamps the bevel to a quarter of the smallest side', () => {
    const g = bevelBox([1, 0.02, 1], 0.5); g.computeBoundingBox();
    expect(tris(g)).toBe(44); expect(hasNaN(g)).toBe(false);
    g.boundingBox!.max.toArray().forEach((v, i) => expect(v).toBeCloseTo([0.5, 0.01, 0.5][i], 6));   // float32
    expect(openEdges(g)).toBe(0); expect(signedVolume(g)).toBeGreaterThan(0);
  });
});

describe('PartBuilder.box bevel', () => {
  it('bevels with the same attributes as a plain box', () => {
    const pb = new PartBuilder().box([1, 1, 1], [0, 0, 0], 0xffffff, 0, 0, { bevel: 0.01 }).build();
    expect(tris(pb)).toBe(44); expect(pb.getAttribute('uv')).toBeDefined(); expect(pb.getAttribute('color')).toBeDefined();
    expect(pb.getAttribute('normal')).toBeDefined();
  });
  it('without a bevel the box is unchanged', () => {
    expect(tris(new PartBuilder().box([1, 1, 1], [0, 0, 0], 0xffffff).build())).toBe(12);
    expect(tris(new PartBuilder().box([1, 1, 1], [0, 0, 0], 0xffffff, 0, 0, { bevel: 0 }).build())).toBe(12);
  });
  it('merges bevelled and plain boxes', () => {
    const pb = new PartBuilder().box([1, 1, 1], [0, 0, 0], 0xffffff, 0, 0, { bevel: 0.05, sideAO: [0.5, 1] }).box([1, 1, 1], [2, 0, 0], 0xffffff).build();
    expect(tris(pb)).toBe(56);
  });
});
