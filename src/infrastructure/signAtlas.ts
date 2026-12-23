/**
 * One painted texture for every sign and lettered wall of the 1975–86 station (the `sign` material). Pure:
 * the regions are shared by the painter (textures.ts, browser) and the geometry (station.ts, tests).
 * Pixel rectangles on an ATLAS.w × ATLAS.h canvas, y down; `regionUv` turns one into three.js UVs (flipY).
 */
export const ATLAS = { w: 2048, h: 1024 } as const;
export type SignRegion = 'loiza' | 'barFront' | 'barRest' | 'hielo' | 'paseos' | 'stripes';
/**
 * Px of its own edge colour painted around every region (textures.ts). Far away the GPU reads small copies of the
 * atlas (mipmaps); one texel of copy 4 covers 16 px. Without the padding the pale gap leaks onto a sign's edge
 * there, as a white line that comes and goes when the camera moves. Regions stand 2 × PAD apart or more.
 */
export const PAD = 19;
/** [x, y, w, h] px. The sign crops the SVG's panel (y 30–170 of 200), so its aspect is 926:140. */
export const REGIONS: Record<SignRegion, [number, number, number, number]> = {
  loiza: [0, 0, 2048, 310],
  barFront: [0, 348, 2048, 230],
  barRest: [0, 616, 1024, 160],
  paseos: [1544, 616, 504, 210],
  stripes: [0, 864, 512, 128],
  hielo: [1044, 864, 480, 160],
};
/** Width / height of a region, so a plane can be sized to show it undistorted. */
export const regionAspect = (r: SignRegion) => REGIONS[r][2] / REGIONS[r][3];
/** [u0, v0, u1, v1]: left, bottom, right, top. */
export function regionUv(r: SignRegion): [number, number, number, number] {
  const [x, y, w, h] = REGIONS[r];
  return [x / ATLAS.w, 1 - (y + h) / ATLAS.h, (x + w) / ATLAS.w, 1 - y / ATLAS.h];
}
