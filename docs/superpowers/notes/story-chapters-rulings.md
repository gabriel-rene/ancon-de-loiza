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
    (`close-2024-dusk.png`). At a = −2 it spans a = −3.6 … −0.4 and stands at the water's edge. It is not afloat:
    the waterline runs under it in the real 2024 layout, so a good part of it (about half) stands on the bank and
    only its river side is over the water (the fauna's bank line, 0.5 m onto land, passes about 1.25 m riverward of
    its centre). The walkway runs from its inland edge 3 m up the bank (a = −0.4 … 2.6), over grass.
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

## Task 8: the memory ferry (2024)

- Final `MEMORY` = `{ opacity: 0.5, rideFloor: 0.3, gold: 0xf2c46b, glow: 0.6, fadeS: 3 }`. Changed from the brief's
  starting values: `glow` 0.35 → 0.6 (at 0.35 the backlit haulers and passengers read as dark silhouettes at golden
  hour; at 0.6 they read as gold light and the deck as a warm glow, not as a boat); `rideFloor` 0.25 → 0.3 (at 0.25
  the docked deck under the rider was a sparse glitter, 12.5 % coverage; 0.3 keeps a faint floor). `opacity` stays
  0.5: the water and the far bank show through the deck in Ride and Shore, and the ferry is still the clearest thing
  on the river. `gold` and `fadeS` unchanged.
- Look: colour × gold (vertex / instance colours and maps kept, so planks and clothes keep their shading), emissive
  gold × `glow`, `alphaHash` coverage = fade × `opacity`. Fade 0 sets `visible = false` (no colour, depth or shadow).
- Material ownership: only the hull used module singletons (`vesselMaterials()`); 2024 draws the hull with clones,
  disposed on unmount. `CrewSet` and `RopeSet` already made their materials per set (figure, pole, rope, post), so
  the look goes on those in place; every era rebuilds both sets. `applyMemoryLook().dispose()` also restores every
  property it changed. e2e `2024 → 1975` checks the live scene has no alpha-hashed, gold-emissive or opaque
  opacity < 1 material after the switch; the leak spec now cycles all ten eras.
- Ropes: the rope material is a `three-custom-shader-material` whose `csm_Position` replaces three's `begin_vertex`,
  the chunk that writes the alpha-hash coordinate `vPosition`. The rope vertex shader now writes `vPosition` itself
  under `#ifdef USE_ALPHAHASH` (no change to the compiled shader of other eras). The figure material
  (`onBeforeCompile`, fixed cache key) needs nothing: three keys programs on `alphaHash` as well.
- Shadows: every hull, crew, pole, rope and post mesh has `castShadow = false` in 2024 (the posts' shadows on the
  ramp are gone; checked in Shore). No wake: `clearWakeUniforms()` each frame instead of `updateWakeUniforms`.
- Reflection kept: the water shows a soft gold smear under the ferry, which reads right; no ruling needed.
- Post chain: object-space alpha hash is stable while the camera rides the ferry (Ride); in Shore the dither is a
  fine gold grain that SMAA does not smear into blocks; the film grain sits on top unchanged. No dark AO halo around
  the figures or the deck edges (N8AO sees the hashed depth as scattered points, too small to occlude). Low tier
  (lower DPR) shows a coarser grain, still read as glow.
- Fade: a pure function of the crossing state (`memoryFade`), so `?freeze=1` is steady. Shore: gone 3 s into
  unload, back over the last 3 s of load; ropes and posts fade with it. Ride: floor 0.3. Reduced motion: steady 1.
- Silence and birds: `ferryEvents` returns nothing for `memory`; `FaunaWorld.quiet` stops the flush (so no flap).
- Perf (Mac dev server, DPR 2, 8 s): 1975 Ride high 102.4 → 102.7 fps, Shore medium 181.4 → 184.0 fps (before →
  after: noise). 2024 Ride high 97.4, Shore medium 178.8, Ride low 451 fps.

## Task 9: the sketch opening (1821)

- **postprocessing sorts effects inside an EffectPass.** In postprocessing 6.39.5, `EffectPass.setEffects` runs
  `this.effects = effects.sort((a, b) => b.attributes - a.attributes)` (node_modules/postprocessing/build/index.js:15580).
  That is a stable, descending sort: CONVOLUTION (2), then DEPTH (1), then 0. `@react-three/postprocessing` merges our
  whole chain into one EffectPass, so the real order there is SMAA, HeightFog, Bloom, Grade, ToneMapping, Vignette,
  Noise. SMAA runs first because it is a convolution effect; the JSX order does not show this. A DEPTH-reading
  SketchEffect would run before Bloom and ToneMapping wherever it sits in the JSX: bloom glow lands on the paper and
  the paper gets tone-mapped.
- **Ruling (controller): option A for the lines variant.** With `sketchLines`, the effect lives in its own pass
  (`<EffectGroup>`). The 1821 chain is `[Fog, Bloom, Grade, ToneMapping] | [Sketch] | [SMAA, Vignette, Noise] | [Copy]`.
  The trailing `CopyPass` is not ours: `@react-three/postprocessing` 3.1.2 appends one after all passes whenever the
  chain holds an `EffectGroup` (`node_modules/@react-three/postprocessing/dist/index.js:418–424`), and disposes it
  on every rebuild (no leak). Disabling the sketch pass does not remove it. (Corrected after the final review.)
  We ruled out luma-only lines (noisy on foliage, no silhouettes) and binding the depth texture by hand (relies on
  postprocessing internals).
- **Without lines, no extra pass.** The variant declares no attribute (NONE) and its `mainImage` takes no depth, so it
  stays in the merged pass at the brief's place. Live list at `?era=1821&q=low`:
  `EffectPass[SMAA, HeightFog, Bloom, Grade, ToneMapping, Sketch, Vignette, Noise]`.
- **Idle cost.** Once the amount reaches 0 (no `?sketch` pin), the driver sets `enabled = false` on the sketch's own
  pass, and the composer skips it. Disabled and enabled-at-0 frames are identical (mean difference 0.257 of 255,
  max 2: the film-grain floor, the same as two disabled runs). Settled 1821 on High or Medium pays **two** extra
  full-screen passes against the single merged pass of the other eras: the split (Fog…ToneMapping and SMAA…Noise in
  two passes instead of one) and the wrapper's trailing copy. While the sketch plays it pays **three** (the sketch
  pass too). On Low it pays one uniform branch. The desktop numbers below (about 5 % settled and 8 % pinned against
  1840, Medium) were measured on the real chain, so they already include the copy pass; what changes is the cause and
  the size of the phone risk, since full-screen passes at phone DPR cost far more than on a desktop GPU.
- **Automated cover (after the final review).** `world.spec.ts` "1821 live (q=medium, not frozen)" loads 1821
  un-frozen at Medium and polls the `?debug=1` read-out `window.__ANCON_SKETCH__` (`{ amount, pass }`, set only in
  1821): the sketch is on after the load card in its own pass, ends at amount 0 with the pass disabled, and the shot
  taken while it played is brighter and paler than the settled one; then it steps to 1840 mid-sketch and checks that
  the read-out is gone and the 1840 frame matches a fresh 1840 load (no paper tint). `qualityGovernor.test.ts` covers
  the pause (paused after the first check → `settle` while paused and for the settle time after). **Leak cover at
  Medium stays the hand script** `node scripts/dev/leak.mjs "q=medium"` (against `npm run dev`): a committed
  `leak.spec.ts` cycle at `q=medium` (1986 → 2024 → 1986 → 1821, 960 × 600, frozen) was tried twice and timed out
  inside the spec's 200 s on this machine's software GPU both times, so it was not committed. The committed leak
  spec still runs at `q=low`, where the sketch merges into the one pass.
- **Tier defaults (controller ruling, replaces the brief's "true on all three"):** `sketchLines` is high `true`,
  medium `true`, low `false`. We cannot measure the extra passes (two settled, three while the sketch plays) on a
  phone here, and Low is where weak phones land. If this is wrong, Low devices get paper and wash with no ink lines.
  **The user's phone check (iPhone, Medium, ≥ 30 fps is the bar):** open `?era=1821&q=medium&fps=1` and read the
  counter both during the fade (the first ~5 s after the load card goes) and settled after it; compare with
  `?era=1840&q=medium&fps=1`. Then `?era=2024&q=medium&fps=1`. If 1821 is under 30 fps, the levers (not taken on this
  branch, they wait for that check): `sketchLines: false` on medium (one line in `quality.ts`), or mount the lines
  variant as our own `EffectPass` through `<primitive>`, which adds no copy pass.
- **Settled 1821 vs before.** SMAA now runs after tone mapping instead of first in the merged pass. Against the base
  commit (`?era=1821&cam=ride&c=95&freeze=1&q=medium`), only edge pixels change (1.1 % of the scene > 8/255). The
  palm fronds and trunks are, if anything, a touch cleaner: before, they had faint light fringes from SMAA blending
  the raw pre-fog input. A visitor would not notice. The old eras are not reordered.
- **Timing:** `SKETCH = { hold: 0.6, fade: 4.4 }`, smoothstep. The clock waits at 1 while `eraDip.opacity() > 0` or
  before `__ANCON_READY__`. The driver clamps dt to 0.1 s so a long first frame cannot skip the hold.
- **Shader constants (tuned on Shore and Ride at medium):**
  - Paper is the brief's `(0.93, 0.88, 0.76)`, taken as a display (sRGB) colour and converted to linear, so it shows as
    that colour. Grain is ±3.5 % from one hash12 on 2 px cells (no sin, no texture).
  - Ink is sRGB `(0.24, 0.15, 0.08)` (dark brown) at 0.85 opacity.
  - Depth edges lead: a 4-tap cross Laplacian of 1/z, relative to the centre 1/z, smoothstep 0.06 → 0.25. 1/z is
    linear across a plane on screen, so the water and the ground at grazing angles stay clean while silhouettes and
    folds ink.
  - Brightness edges are a light second voice: `fwidth(luma) / (luma + 0.06)`, smoothstep 0.4 → 1.0, weight 0.3,
    no taps.
  - Distance: depth lines fade to 0.3 and brightness lines to 0 between 150 and 600 m. The first tuning (0.04–0.12,
    luma weight 0.6, no luma fade) turned the far tree line into dense dark speckle, which read as an edge filter, not
    a hand.
  - Line offset 1 px. Wash darks are ×0.74 with lines and ×0.5 without (the wash carries the drawing alone on Low).
  - Order of colour: paper → a pale wash (half-saturated scene mixed 50 % with paper) → the scene. Ink lifts last
    (smoothstep 0.1 → 0.55 of the amount), so the middle of the fade is "ink + pale colour" as in spec §6.3.
- **Taps per pixel:** lines: 0 extra colour taps (the pass's own read), 4 depth taps (the centre depth is shared).
  No lines: 0 extra taps. At amount 0 there is an early return on the uniform (and the lines pass is disabled).
- **fps (headless Mac prod preview, DPR 2, frozen, 6 s; relative signal only):** Medium Ride 1821 settled 144.6 fps,
  with the sketch pinned at 1 140.3 (+0.2 ms); Shore 159.4 → 140.3 (+0.9 ms). Low Ride 402.8 → 429.6 and Shore
  441.3 → 434.7 (noise; no extra pass on Low). 1840 Ride for reference: Medium 151.8, Low 400.6. No GPU leak over
  repeated ten-era cycles on Medium (the lines pass) or Low (the merged wash).

## Tasks 1, 2, 3 and 6, tooling, user rulings (recorded in Task 10)

- **Task 1:** `DOCK_STOPS` (load, unload seconds) for 1821 = {34, 23} and for 2024 = {20, 16}. Lone poler fix in
  `crew.ts` (`polerWalkStart`): with no helmsman the walk now starts after the pole is lifted from the water, not 0.5 s
  after the move ends (the pole top jumped 3 m in 0.1 s).
- **Task 2:** `Era.note` is an always-visible line on the title card ("La barcaza dorada es un recuerdo." / "The golden
  ferry is a memory."). `Era.summary` is never rendered and the facts panel is closed by default, so without the note a
  first-time visitor would take the golden ferry for a real one.
- **Task 3:** 2024 has 9 facts (the other eras have at most 6): the chapter carries more that is true and checkable.
  The nursery's partner name was left out (S6 does not say what the partner is). S3 (El Adoquín) returned 403, so the
  four S3 facts for 1821 rest on `docs/research/ancon-research.md`. Plée is given no role (S3 blocked; the research
  gives none).
- **Task 4:** `setGlow` floor 0.6 (glow colour = 0.6 + 1.8 × level) accepted; the museum colour test was narrowed to
  the house walls.
- **Task 6:** `suv20` and `hatch20` are bridge-only (excluded from the deck-slot test). Their shapes were accepted as
  they are for the far bridge camera; rounder cars belong to the later "Look" job.
- **Cut:** nothing in the spec was dropped from the build. Small things left out: the nursery partner's name (above),
  one gate pillar (Task 4, the wall is closed there), a Plée role.
- **Tooling:** the e2e runs and snapshots of this branch were produced with the installed chromium build 1255, not the
  1243 that Playwright 1.63.0 expects (no download was made). The shots in `tests/snapshots/story-chapters/` come from
  `tests/e2e/world.spec.ts` (the "story chapters" tests); the 2024 station shot is a `heavy` one (software GPU, slow).
- **User rulings (2026-12-05):** the memory ferry is shown (not cut); the old bar and the steel canopy are gone in 2024
  (the museum replaced them).

## Task 11: whole-branch checks

- **Unit and build:** `npm run test` 141 files, 903 tests passed (904 after the car-glass test below); `npm run build`
  (tsc + vite) built.
- **e2e:** full `--grep-invert @slow` run on the installed chromium 1255 (software GPU, default workers): 76 passed,
  8 failed, 9 skipped in 62 min. All 8 failures were timeouts or timing under load (ready flag not set in 90 s, the era
  dip or panel heading not changed in time); the machine's load average was 21–28 on 12 cores. The same 8 re-run with
  `--workers=1 --last-failed`: 8 passed (6.6 min). No branch bug found.
- **Old-era look:** the committed `tests/snapshots/phase5/` files date from phase 6a (October) and predate the new UI, so
  they cannot isolate this branch. Instead the base (`55a3680`) and branch production builds were shot side by side
  on the real GPU with the same 22 frozen queries (`freeze=1&q=medium`, the e2e times and crossing clocks; 8 eras,
  Ride, Shore, Sky, fields, town, station, bridge, mouth). Scene area (y 70–720): mean difference 0.11–0.32 of 255,
  max 2–3, 0.00 % of pixels > 8 in every shot (the film-grain floor; two runs of the same 2024 shot differ the same
  way). The UI band changes in every shot: the timeline gains the 1821 and 2024 marks. The old stations (1900, 1925,
  1959, 1975, 1984) are unchanged.
- **Frame rate (desktop only, Mac real GPU via Metal, headless chromium 1255, DPR 2, 1440 × 900, 10 s; phone frame
  rate is not measured here).** During every run another process on the Mac held the GPU at 99–100 % utilisation
  (`ioreg` "Device Utilization %", with no browser of ours open), so fps swings between two regimes (~40–50 fps and
  ~10 fps) and absolute numbers are far below Task 8's (~100 fps). Read pairs, not absolutes. Two rounds of three
  alternating pairs (B, N, B, N, B, N):

  | query | round | base fps (3 runs) | branch fps (3 runs) | base mean | branch mean | Δ |
  |---|---|---|---|---|---|---|
  | `?era=1975&cam=ride&q=high` | 1 | 39.1, 34.5, 23.4 | 38.9, 39.6, 39.7 | 32.3 | 39.4 | +21.9 % |
  | | 2 | 39.3, 10.2, 12.3 | 38.7, 11.2, 13.0 | 20.6 | 21.0 | +1.9 % |
  | `?era=1840&cam=shore&q=high` | 1 | 41.7, 10.9, 12.4 | 41.7, 12.6, 12.6 | 21.7 | 22.3 | +2.8 % |
  | | 2 | 50.2, 49.9, 50.1 | 49.9, 48.1, 49.0 | 50.1 | 49.0 | −2.1 % |
  | `?era=1986&cam=ride&q=high` | 1 | 23.9, 39.1, 37.5 | 37.5, 37.6, 37.7 | 33.5 | 37.6 | +12.2 % |
  | | 2 | 45.2, 43.5, 8.7 | 43.0, 44.4, 11.2 | 32.5 | 32.9 | +1.2 % |

  Clean pairs only (both runs of a pair steady, p95 within 1.2 × the mean frame): 1975 −0.5, −1.5 % (mean −1.0 %);
  1840 0.0, −0.6, −3.6, −2.2 % (mean −1.6 %); 1986 −3.8, +0.5, −4.9, +2.1 % (mean −1.5 %). Verdict: every query is
  within the 5 % bar, by side means and by clean-pair means. **Plainly: this verdict was measured on a contended GPU**
  (another process held it at 99–100 % throughout), and the "clean pairs" were picked after the runs; single pairs
  reach −4.9 %. It is weak evidence. **A re-run on an idle GPU is recommended** before the 5 % claim is relied on. The
  code evidence that the old eras are untouched is stronger (identical geometry, identical effect chain).
- **New chapters, for the record (branch only, same setup; steady-regime runs):** 1821 Ride medium `sketch=1` 71.4 fps;
  2024 Ride medium 70.8; 1821 Ride low `sketch=1` 244.1; 2024 Ride low 223.5; 1821 Ride medium settled (no pin)
  73.3, 73.3; 2024 Shore medium 76.3. References in the same minutes: 1840 Ride medium 76.7, 77.3; 1975 Ride medium
  75.4. So settled 1821 (the split and the wrapper's copy pass) costs about 5 % against 1840 Ride on Medium (13.6 vs
  13.0 ms), the pinned sketch (three extra passes) about 8 %; 2024 Ride Medium about 8 % against 1975 Ride Medium. A first pass of the 1821 `sketch=1` and 2024
  Ride medium runs fell in the slow regime (22.2, 20.7 fps) and was re-run.
- **Art pass (shots in the task-11 scratchpad `art/`, `seq/`):**
  - Memorial car: at 18.5 h the glass band `0x36414c` caught the sun and read as a light box behind a dark cab, like
    a pickup. **Glass `0x36414c` → `0x1c2228`**: the cabin now reads dark at golden hour and noon, one compact car
    shape (`car-before-after.png`). New unit test "a dark car" in `memorial.test.ts` (fails on the old value).
    `story-chapters/2024-station.png` was regenerated after the change (the only change: the car's cabin and its
    reflection). The other nine story shots were kept: the car does not show in them, except a 10 × 30 px sliver at
    the right edge of `2024-shore.png` (and one pixel in `2024-sky.png`). Re-shot, `2024-shore.png` also differed in the
    UI band: the controls had begun their idle fade (`useIdle`, 7 s after mount, before the slow software-GPU ready
    flag). That is timing, not this branch (the 1821 re-shots showed the same fade), so the committed shot was kept.
  - Coral `0xee8f7a`: orange-salmon at 18.5 h, dusty salmon-pink at noon (`house-crop.png`). Within the range of S6's
    coral-pink; not clearly off, left (Task 4 already tuned it twice).
  - Memory ferry dither in motion (Shore, live, 12 frames 100 ms apart, departing, Medium and High): the hash pattern
    re-rolls frame to frame on the moving hull and figures (mean change 9/255 in the ferry box, 3 % of pixels > 40;
    still ground 0.3/255). It is gold on gold, so at 1× it reads as a fine shimmer, which suits a memory; figure edges
    crawl a little. Not distracting; left. Levers if the user disagrees: `MEMORY.opacity`, or a screen-space stable
    pattern.
  - Gold rope posts on the bank: they read as two grainy gold columns at the ramp in Shore, part of the gold rope line.
    Since the rope posts are gone today, a memory look fits; left.
  - Ride at the bank (default start, load fading in): the deck at `rideFloor` 0.3 reads as a gold-dust carpet under
    the rider, clearly "not solid"; it fills to the full look within the first seconds of cast-off. Left at 0.3.
  - 2024 mood (station view at 18.5 h and noon): white house with orange edge, coral wall, red container, plants,
    six neighbours at the gate, string lights over the blue platform, golden ferry ropes. Warm and lived-in, not
    abandoned. The Shore view at the default hour shows mostly the empty ramp and the fading ferry; the people and the
    house are in the station view and to the right of Shore.
  - 1821 at `sketch=0.5`, Medium (Ride and Shore, frozen): paper, brown ink outlines on the figures, ferry and tree
    line, and a pale warm wash; reads as a drawing being washed in, not a grey overlay. Colour is still faint at 0.5
    (mostly sepia; hue arrives in the second half). Left.
- **Anti-goals:**
  - The memory ferry does not read as a real 2024 boat: it is see-through gold dust on the water with gold figures,
    no shadow and no wake (`seq/med-00.png`, `art/a-03.png`), and the title card says "The golden ferry is a memory."
    (e2e `2024: the first fact says the golden ferry is a memory…` passed).
  - The 1821 sketch does not read as Plée's drawing and copies none: it is an edge-and-wash filter over our own 3D
    scene (shader in Task 9; `art/a-04.png`, `art/a-05.png`); no image or composition from a real drawing is used.
  - No figure looks like a real living person: the neighbours, crew and passengers are the shared low-poly figures with
    generic dress (`dressFigure('modern', …)`), no faces or portraits; the burén's picture is a flat warm panel
    (`art/house-crop.png`).
  - 2024 does not look sad or abandoned: station view at 18.5 h and noon (`art/a-00.png`, `art/a-01.png`, see mood
    above).
  - The eight old eras kept their look (22 base-vs-branch shots, scene max difference 2–3/255, timeline marks only) and
    their frame rate (all three queries within 5 %, clean-pair means −1.0 to −1.6 %; desktop only, measured on a
    contended GPU, so weak evidence: a re-run on an idle GPU is recommended).
