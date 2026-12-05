# Story chapters (1821 and 2024): rulings (2026-12-05)

Rulings made while building the two story chapters (spec `docs/superpowers/specs/2026-12-04-story-chapters-design.md`).
Each says what was decided and why. Positions are in the pad frame: `a` m inland of the ferry's shore point, `v` m
to the side (× `up`, so + is the upstream, bridge side).

## Task 4: the museum look and its yard (`station.ts`, `museum.ts`)

- The old bar and the steel canopy do not stand today (user, 2026-12-05): the `museum` look builds the house and
  its yard only, with no awning, no lettering and no El Ancón sign, so 2024 has no `sign` part.
- The house keeps the 1975–86 concrete shape and footprint. `museum` paint: white walls, orange roof edge, coral
  yard wall, caps and pillars. No striped awning, no red iron gate; the yard wall runs on where the iron gate
  stood, and its pillar there goes with it. The wire gate stays, as the chain-link gate. The roof room keeps its
  white walls, with the orange edge.
- Yard positions (brief starting values → final), with why:
  - Burén `(5.5, 13.5)` → `(6.5, 13)`: it was in front of the vivero as seen from the river; now it stands just
    riverward of the house (0.6 m clear of it), off to the ramp side of the vivero, so both read from the river.
  - Vivero `(4, 18)` → `(2.5, 16)`: to make room for the container at the upstream edge of the clearing; it stays
    between the house and the river.
  - Container `(6.5, 20.5)`, length across the bank (hx 1.22, hz 3.05) → `(4.4, 19.9)`, length along it (hx 3.05,
    hz 1.22), doors to the river. The brief's spot overlapped the vivero and reached 23.6 m from the clearing
    centre (limit 22). A first fix at `(−0.3, 17.3)` cleared both but stood as a long red wall at the water's
    edge, in front of the house in the station view (`station-2024.png`). End-on at the upstream edge it no longer
    hides the house, and it is still behind the burén. Review round 1 moved it 0.3 m toward the ramp (v 20.2 → 19.9),
    so its far corner is 0.37 m inside the clearing (was 0.08 m); the vivero gap is 0.68 m.
  - All three items are ≥ 0.5 m apart and clear of the house. The house and the yard slide inland as one group
    (`fitMuseum`), so wet ground can never push the yard into the house (review round 1). In 2024 nothing slides.
    The gate side of the house (the street, −up of the yard wall) has no yard items.
- The curb: 0.15 m high, 0.2 m wide, outside the street face of the yard wall, the wall's full length.
- Colour changes (golden-hour art check, t = 18.5): coral `0xe2674a` → `0xee8f7a`; it read as deep brick red in
  shade, and S6 shows coral-pink. Trim `0xe07a3f` → `0xec8a3e`; it read red, and S6 shows orange. Curb
  `0xe9c636` → `0xf0d03e`; it read olive in shade.
- The burén's frame holds a flat warm panel (no image, no face). Its fire mouth faces inland. A dark griddle lies on
  top: that is the burén itself.
- `glow` (unlit; the candle flame now, the festoon bulbs in Task 5): `setGlow(level)` sets the material colour to
  0.6 + 1.8 × level. At midday the flame shows as a pale dab, not a black speck. At night (level 1, sun ≤ 0°) it
  passes the bloom threshold. Level = 1 − smoothstep(0°, 12°, sun elevation). The flame is two crossed quads,
  4 triangles, double-sided.
- The colour test compares the area-weighted mean luminance of the house's walls only: concrete triangles on the
  house footprint, between the yard wall's top and the fascia. It is 0.833 in 2024 against 0.788 in 1986, and the
  test asks for a margin of 0.03. Over the whole concrete part, the bar's cream walls and the canopy's white columns
  (gone in 2024) outweigh the house paint.
- Coral re-checked in review round 1, close up at 18.5 h and at noon. `0xee8f7a` reads salmon-coral in golden
  light and salmon-pink at noon. `0xec876a` (less blue) was coral at noon but orange in golden light. Kept
  `0xee8f7a`, because golden hour is the main look.

## Task 5: the memorial at the landing (2024)

- Footprint: the brief's starting value `fp(p, 0.5, -up * 7, 2.2, 1.6)` → `fp(p, -2, -up * 8, 1.6, 2.2)`.
  - Sizes swapped (ruling 1): the platform's long side (4.4 m) now runs along the bank, as in S19, so the car
    (3.6 m) parks along it. At 3.2 m along the bank the car would not fit lengthwise.
  - Downstream 7 → 8 m: with the long side along the bank, the near edge at 7 m was 4.8 m from the pad axis,
    inside the pad (half-width 5). At 8 m the near edge is 5.8 m out: clear of the pad, and 2.5 m clear of the
    2024 ferry's side (beam 6.6 m) and of its rope line (the bank posts stand on ±ropeZ, 4 m inland).
  - Riverward 0.5 → −2 m: at a = 0.5 the whole platform stood on the grass, 2–3 m from the water
    (`close-2024-dusk.png`). At a = −2 it spans a = −3.6 … −0.4 and reads as afloat at the water's edge; the
    walkway runs from its inland edge 3 m up the bank (a = −0.4 … 2.6).
  - Clear of the museum house, the yard items and the curb by > 0.5 m (tested for both `up` signs and in the
    real 2024 layout).
- Car: a closed black hatchback shell (body, shoulder, glass band, roof, four wheels with grey hubs, two red tail
  lights); no plate, lettering, interior or figure. The glass band `0x36414c` reads dark navy at noon and catches
  the low sun at 18.5 h.
- The striped pole stands at the platform's inland edge beside the walkway and leans 12° inland, away from the car
  (leaning riverward it would cut through the car). S19 does not fix its place (L).
- Bulbs: 14 octahedra, radius 0.05 m, vertex colour `0xffe2a8`, on a sagging wire (0.55 m sag) between the two
  dark posts on the river side. At 18.5 h they read as small warm-white dots, no bloom blobs; at noon as pale tan
  dots. `setGlow` unchanged.
- Budget: the memorial is 944 triangles (wood 348, concrete 60, iron 424, glow 112). 2024 infrastructure: 5 draw
  calls (no new one), 9060 triangles (was 8116); LIMITS 12 / 40 000 unchanged. The eight old eras and 1821 build
  byte-identical geometry (buffer hashes before/after).

## Task 7: the neighbours at the museum gate (2024)

- The component is `src/community/NeighboursMesh.tsx`, not `Neighbours.tsx`: on a case-insensitive disk
  `./Neighbours` resolves to `neighbours.ts` (the same trap as `BridgeTrafficMesh`).
- The layout reaches the component without a second infrastructure build: `stationOf()` in `build.ts` is the one
  `stationLayout` call, used by `buildInfrastructure` and by `NeighboursMesh` (pure, no geometry). `dryAtFor(place)`
  and `BRIDGE_WAY_POINTS` are exported from `Infrastructure.tsx` so both use the same dry-ground test.
- `neighbourSpots(house, zs, n, seed)` keeps the brief's signature: the street side is `zs` (= −up, as `casaCortijo`
  takes it) and the gate is `gateX(house)` = `hx − 1.2`, now exported from `station.ts` and used by `casaCortijo`.
- Layout: 1.2–4 m out from the footprint's street edge, ±3 m of the gate, ≥ 0.9 m apart (test floor 0.7 m). The
  first eight are laid out in order and sliced, so a lower tier shows the same people in the same places. Figures 2
  and 3 stand 1 m apart and face each other; figure 6 turns to figure 5; the rest face the wall near the gate (±0.35 rad).
- Weight shift: `poseFigure` `'stand'` with the clock for breathing and head turns, plus a body turn of 0.03–0.06 rad
  with a period of 5–8 s from each figure's `phase` (`WEIGHT_SHIFT`). Frozen: the clock stops, and after the first
  write the batch is not touched again.
- Looks: `dressFigure('modern', 2024 + i, i even)`; half women. Feet: `sampleField(near, near.height, x, z)`.
- Nothing exists outside 2024: World mounts `NeighboursMesh` only for station `'museum'`, which only 2024 has (tested).
