// src/ancon/wakeConstants.ts — leaf module: shared by the CPU trail (wake.ts, wakeUniforms.ts) and the water shader.

/** Trail samples and their spacing (s). */
export const WAKE_N = 16, WAKE_DT = 0.6;
/** Speed (m/s) that draws a full-strength wake: the cruise on the 122–138 m dock-to-dock line is ≈ 2.6–2.9 m/s. */
export const WAKE_REF = 2.9;
/** Trail half-width: WAKE_W0 · half-beam + WAKE_SPREAD · age (the same ≈ 25 m long, ≈ 8.6 m wide trail as at the old 1 m/s cruise). */
export const WAKE_W0 = 0.6, WAKE_SPREAD = 0.9;

/** A number as a GLSL float literal (always with a decimal point: `1` → `1.0`). */
export const glslFloat = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
