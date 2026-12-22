import { useEffect, useState } from 'react';
import { canvasDpr, type QualitySettings } from '../quality';

const read = (q: QualitySettings) => canvasDpr(q, window.innerWidth, window.innerHeight, window.devicePixelRatio);

/**
 * The canvas pixel ratio for the tier and the window (the canvas fills the window): `canvasDpr`, kept current on
 * resize and when the window moves to a screen with another pixel ratio (that fires `resize` too).
 */
export function useCanvasDpr(q: QualitySettings): number {
  const [dpr, setDpr] = useState(() => read(q));
  useEffect(() => {
    const on = () => setDpr(read(q));
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [q]);
  return dpr;
}
