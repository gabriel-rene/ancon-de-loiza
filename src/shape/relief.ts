import * as THREE from 'three';

/*
 * Fine surface relief: normal maps made from painted height canvases. Same world UVs as the colour
 * maps, so seams and nail heads sit on the painted ones. Three builds the tangent frame from the UV
 * derivatives, so no tangents are needed.
 */

/**
 * Greyscale height (one byte per texel, w × hgt, tiling) → RGBA tangent-space normal map bytes, tiling.
 * `strength` is the height of a full-white texel in texel widths (a bigger number makes steeper slopes).
 * Canvas row 0 is v = 1 (CanvasTexture flips Y), so green follows the slope down the canvas.
 */
export function heightToNormal(h: Uint8ClampedArray, w: number, hgt: number, strength: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * hgt * 4), k = strength / (2 * 255);
  for (let y = 0; y < hgt; y++) {
    const y0 = ((y + hgt - 1) % hgt) * w, y1 = ((y + 1) % hgt) * w, row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = (x + w - 1) % w, x1 = (x + 1) % w;
      const nx = -(h[row + x1] - h[row + x0]) * k, ny = (h[y1 + x] - h[y0 + x]) * k, inv = 1 / Math.hypot(nx, ny, 1);
      const o = (row + x) * 4;
      out[o] = (nx * inv * 0.5 + 0.5) * 255; out[o + 1] = (ny * inv * 0.5 + 0.5) * 255; out[o + 2] = (inv * 0.5 + 0.5) * 255; out[o + 3] = 255;
    }
  }
  return out;
}

/** A painted height canvas (the red channel is the height) as a tiling normal map. */
export function reliefTexture(height: HTMLCanvasElement, strength: number): THREE.CanvasTexture {
  const w = height.width, h = height.height, src = height.getContext('2d')!.getImageData(0, 0, w, h).data;
  const grey = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) grey[i] = src[i * 4];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const bytes = heightToNormal(grey, w, h, strength), img = c.getContext('2d')!.createImageData(w, h);
  img.data.set(bytes);
  c.getContext('2d')!.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

const pairs = new Map<THREE.MeshStandardMaterial, THREE.Texture>();
let on = true;

/** Give `m` the normal map `tex` (scaled by `scale`) and remember the pair, so `setRelief` can take it off and put it back. */
export function addRelief(m: THREE.MeshStandardMaterial, tex: THREE.Texture, scale = 1): void {
  pairs.set(m, tex);
  m.normalScale.set(scale, scale);
  if (on) m.normalMap = tex;
  m.needsUpdate = true;
}

/** Quality switch: off clears the normal map of every remembered material; on puts it back. */
export function setRelief(value: boolean): void {
  if (value === on) return;
  on = value;
  for (const [m, tex] of pairs) { m.normalMap = on ? tex : null; m.needsUpdate = true; }
}
