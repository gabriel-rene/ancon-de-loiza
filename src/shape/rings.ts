export type P3 = [number, number, number];

/** n points on a rounded rectangle w × h (corner radius r, clamped), centred, counter-clockwise from the +x side; every corner gets about n / 4 points. */
export function roundRect(w: number, h: number, r: number, n: number): [number, number][] {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2)), cx = w / 2 - rr, cy = h / 2 - rr;
  const corners: [number, number][] = [[cx, cy], [-cx, cy], [-cx, -cy], [cx, -cy]], out: [number, number][] = [];
  for (let c = 0; c < 4; c++) {
    const k = Math.floor(n / 4) + (c < n % 4 ? 1 : 0);
    for (let i = 0; i < k; i++) {
      const a = (c + (k > 1 ? i / (k - 1) : 0.5)) * (Math.PI / 2);
      out.push([corners[c][0] + rr * Math.cos(a), corners[c][1] + rr * Math.sin(a)]);
    }
  }
  return out;
}

/** n points on |x/a|^e + |y/b|^e = 1, counter-clockwise from +x. e = 2 is an ellipse; larger e squares it. */
export function superRing(a: number, b: number, e: number, n: number): [number, number][] {
  const out: [number, number][] = [], k = 2 / e;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    out.push([a * Math.sign(c) * Math.abs(c) ** k, b * Math.sign(s) * Math.abs(s) ** k]);
  }
  return out;
}

/** Ring coordinates (x, y) → origin + x·u + y·v. */
export function place(ring: [number, number][], origin: P3, u: P3, v: P3): P3[] {
  return ring.map(([x, y]) => [origin[0] + x * u[0] + y * v[0], origin[1] + x * u[1] + y * v[1], origin[2] + x * u[2] + y * v[2]]);
}
