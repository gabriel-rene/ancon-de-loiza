export type Quality = 'high' | 'medium' | 'low';
export interface QualitySettings {
  dpr: [number, number];
  /**
   * The most pixels the scene is drawn at, in megapixels (see `canvasDpr`). Almost all of a frame's cost is per
   * pixel, so on a large screen the pixel ratio alone is no limit: a 4K window at 1.75 was 5.9 MP and 14 ms a frame.
   */
  pixels: number;
  nearSize: number; farSize: number; reflScale: number; shadowMap: number; shadowHalf: number; ao: boolean;
  /**
   * lod0: full-mesh radius (m); reflLod0: radius (m) within which the water reflection also
   * draws full meshes (0 = reflection uses cards only); farCards: draw impostor cards beyond
   * lod0; farRing: also place the distant ring (far fields, outside the near extent) as cards;
   * groundRadius: ground-cover clump radius (m).
   */
  veg: { density: number; lod0: number; reflLod0: number; farCards: boolean; farRing: boolean; groundRadius: number };
  /** Ferry detail: rope tube segments per water span, tube sides, passenger count multiplier. */
  ancon: { ropeSegments: number; ropeRadial: number; passengers: number };
  /** Phase 4c: cars on the open bridge at once (1986; spec 4c §6, §7). */
  traffic: { bridgeCars: number };
  /**
   * Phase 5: animals per tier (spec 5 §2). Mullet and manatee are on every tier. reflect: draw the animals in the
   * water reflection (off on low, where the 0.25-scale mirror shows no bird: frame-rate budget, spec 5 §5).
   */
  fauna: { flock: number; fishers: number; frigates: number; wadersPerLanding: number; reflect: boolean };
  /** Story chapters, 2024: neighbours standing at the museum gate (the same eight, a prefix per tier). */
  community: { neighbours: number };
  /** Story chapters, 1821: the sketch opening draws ink lines (false: only the paper wash and the colour fade). */
  sketchLines: boolean;
  /** Look: fine surface relief (normal maps on wood, steel, zinc and concrete). */
  relief: boolean;
}
export const QUALITY: Record<Quality, QualitySettings> = {
  // DPR capped at 1.75 and the frame at 3.5 MP: a laptop window keeps about 1.65, a 4K window draws 2592×1350.
  // LOD0 120 m (medium 105 m): past that a pixel is wider than a leaf, so a full mesh is noise that flickers when the
  // camera moves; the card is one filtered picture and stays calm. The far bank seen from a landing is all cards.
  high: { dpr: [1, 1.75], pixels: 3.5, nearSize: 512, farSize: 512, reflScale: 0.5, shadowMap: 4096, shadowHalf: 140, ao: true,
    veg: { density: 1, lod0: 120, reflLod0: 50, farCards: true, farRing: true, groundRadius: 60 },
    ancon: { ropeSegments: 40, ropeRadial: 6, passengers: 1 }, traffic: { bridgeCars: 10 },
    fauna: { flock: 4, fishers: 2, frigates: 3, wadersPerLanding: 5, reflect: true }, community: { neighbours: 8 }, sketchLines: true, relief: true },
  medium: { dpr: [1, 1.5], pixels: 2.2, nearSize: 384, farSize: 256, reflScale: 0.35, shadowMap: 2048, shadowHalf: 110, ao: true,
    veg: { density: 0.7, lod0: 105, reflLod0: 25, farCards: true, farRing: true, groundRadius: 45 },
    ancon: { ropeSegments: 32, ropeRadial: 6, passengers: 1 }, traffic: { bridgeCars: 10 },
    fauna: { flock: 4, fishers: 2, frigates: 3, wadersPerLanding: 5, reflect: true }, community: { neighbours: 6 }, sketchLines: true, relief: true },
  low: { dpr: [1, 1], pixels: 2, nearSize: 256, farSize: 192, reflScale: 0.25, shadowMap: 0, shadowHalf: 0, ao: false,
    // Low keeps cards beyond LOD0 (without them the banks past 90 m were bare while the water
    // still reflected cards) but skips the distant ring (placement cost on slow devices).
    veg: { density: 0.4, lod0: 90, reflLod0: 0, farCards: true, farRing: false, groundRadius: 25 },
    ancon: { ropeSegments: 20, ropeRadial: 4, passengers: 0.5 }, traffic: { bridgeCars: 6 },
    fauna: { flock: 2, fishers: 1, frigates: 2, wadersPerLanding: 3, reflect: false }, community: { neighbours: 4 }, sketchLines: false, relief: false },
};

/** Below this pixel ratio the picture is too soft to read: a huge window on Low stops here and pays for the pixels. */
export const DPR_FLOOR = 0.75;

/**
 * The canvas pixel ratio for a `w` × `h` CSS-pixel canvas on a screen with pixel ratio `device`: the screen's own
 * ratio inside the tier's `dpr` range (what R3F does with a [min, max] pair), then lowered until the frame fits the
 * tier's pixel budget. Rounded down to 0.01 so a 1 px window change does not move it.
 */
export function canvasDpr(q: Pick<QualitySettings, 'dpr' | 'pixels'>, w: number, h: number, device: number): number {
  const tier = Math.min(q.dpr[1], Math.max(q.dpr[0], device));
  const budget = Math.sqrt((q.pixels * 1e6) / Math.max(1, w * h));
  return Math.max(DPR_FLOOR, Math.floor(Math.min(tier, budget) * 100) / 100);
}

/** Spec 7a §2.2: who chose the tier. Only 'auto' runs the governor. */
export type QualityMode = 'auto' | 'hand' | 'url' | 'off';
/** The quality button's choices (spec 7a §3). */
export type QualityChoice = 'auto' | Quality;

/** Start tier (spec 7a §2.1). Safari reports no deviceMemory, so every iPhone starts on medium. */
export function detectQuality(): Quality {
  if (typeof window === 'undefined') return 'high';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (coarse) return mem !== undefined && mem <= 4 ? 'low' : 'medium';
  return cores <= 4 ? 'medium' : 'high';
}

/** Spec 7a §2.2: ?q= beats a saved hand pick beats Auto; ?freeze/?perf/?debug keep Auto's start tier but switch the governor off. */
export function resolveQuality(o: { url?: Quality; saved: QualityChoice; dev: boolean; detected: Quality }): { quality: Quality; mode: QualityMode } {
  if (o.url) return { quality: o.url, mode: 'url' };
  if (o.saved !== 'auto') return { quality: o.saved, mode: 'hand' };
  return { quality: o.detected, mode: o.dev ? 'off' : 'auto' };
}

/** One tier lower, or null on low (spec 7a §2.3 floor). */
export const stepDown = (q: Quality): Quality | null => (q === 'high' ? 'medium' : q === 'medium' ? 'low' : null);
