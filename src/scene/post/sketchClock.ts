/** The 1821 sketch opening (story chapters spec §6.3), in seconds: full ink sketch, then the colour washes in. 5 s in all. */
export const SKETCH = { hold: 0.6, fade: 4.4 };

/** Sketch amount `t` s after the scene opened: 1 through the hold, a smoothstep down, 0 from hold + fade. */
export function sketchAmountAt(t: number): number {
  const k = Math.min(1, Math.max(0, (t - SKETCH.hold) / SKETCH.fade));
  return 1 - k * k * (3 - 2 * k);
}

type Phase = 'idle' | 'waiting' | 'playing';

/**
 * Timing of the sketch opening. Pure (no three, no React, no window): the driver arms it when the era becomes 1821,
 * ticks it every frame with `covered` (the dip still hides the scene, or the scene is not ready), and cancels it when
 * the era leaves 1821.
 */
export class SketchClock {
  /** 0 = the normal look, 1 = ink on paper. */
  amount = 0;
  private phase: Phase = 'idle';
  private t = 0;

  /** Armed or playing (amount > 0): the quality governor pauses while this is true. */
  get active(): boolean { return this.phase !== 'idle' && this.amount > 0; }

  /** 1821 is now the era: full sketch, waiting for the scene to show. Re-arming starts from the top. */
  arm() { this.phase = 'waiting'; this.t = 0; this.amount = 1; }

  tick(dt: number, covered: boolean) {
    if (this.phase === 'idle' || covered) return;
    this.phase = 'playing';
    this.t += dt;
    this.amount = sketchAmountAt(this.t);
    if (this.amount <= 0) { this.phase = 'idle'; this.amount = 0; }
  }

  /** Left 1821 (or unmounted): the normal look, idle. */
  cancel() { this.phase = 'idle'; this.t = 0; this.amount = 0; }
}

/** The one clock, driven by Post's sketch driver. */
export const sketchClock = new SketchClock();
