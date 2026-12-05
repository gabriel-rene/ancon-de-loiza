import { expect, test } from 'vitest';
import { SKETCH, SketchClock, sketchAmountAt } from './sketchClock';

test('the curve: full sketch through the hold, washes to 0 by hold + fade, never rises', () => {
  expect(sketchAmountAt(0)).toBe(1); expect(sketchAmountAt(SKETCH.hold)).toBe(1);
  expect(sketchAmountAt(SKETCH.hold + SKETCH.fade)).toBe(0); expect(sketchAmountAt(99)).toBe(0);
  let prev = Infinity;
  for (let i = 0; i <= 50; i++) {
    const a = sketchAmountAt((i / 50) * 5);
    expect(a).toBeLessThanOrEqual(prev); expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThanOrEqual(1);
    prev = a;
  }
});

test('the clock waits under the dip, plays, cancels clean and plays again from the top (Review Focus 1)', () => {
  const c = new SketchClock(); expect(c.amount).toBe(0); expect(c.active).toBe(false);
  c.tick(1, false); expect(c.amount).toBe(0);                             // idle: ticking does nothing
  c.arm(); expect(c.amount).toBe(1);
  c.tick(3, true); expect(c.amount).toBe(1);                              // covered by the dip: it waits
  c.tick(2, false); expect(c.amount).toBeGreaterThan(0); expect(c.amount).toBeLessThan(1); expect(c.active).toBe(true);
  c.cancel(); expect(c.amount).toBe(0); expect(c.active).toBe(false);     // left 1821 mid-sketch: nothing stays behind
  c.arm(); c.tick(0.1, false); expect(c.amount).toBe(1);                  // coming back starts again from the top
  c.tick(10, false); expect(c.amount).toBe(0); expect(c.active).toBe(false);
});

test('covered again mid-play holds the amount where it is', () => {
  const c = new SketchClock();
  c.arm(); c.tick(2, false);
  const a = c.amount;
  c.tick(1, true); expect(c.amount).toBe(a);
});
