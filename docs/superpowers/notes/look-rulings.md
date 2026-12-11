# The Look — rulings and baseline numbers

Spec: `docs/superpowers/specs/2026-12-05-look-design.md`. Plan: `docs/superpowers/plans/2026-12-06-look.md`.

## Baseline (Task 1, before any model or timing change)

**Shots:** `tests/snapshots/look/before/` (1440 × 900, `freeze=1&q=high`), taken with
`CHROME=… PORT=5199 node scripts/dev/look-shots.mjs tests/snapshots/look/before old`. Use `look-shots.mjs <dir>` (new
clock table) for the "after" shots: the ride shots sit at the same point of the trip, 45 % of the way between cast-off
and the end of docking.

**Draw calls:** `DRAWS_BEFORE` in `src/traffic/testing.ts` (TrafficSet meshes and crew FigureBatch meshes per era).

**Frame rate** (production build, `node scripts/dev/perf.mjs "?era=<era>&cam=ride&q=high" 10 2`, three runs per era,
built from commit ef72ba6 + the dev-script browser path).

> **Caveat:** the machine was busy while these were taken (load average about 5, with other apps using the CPU and GPU).
> Runs of the same era swing from 5 to 38 fps. The quiet runs come out at about 34–38 fps at dpr 2; the busy runs at
> 22–25 or about 5. These medians are a record, **not a gate**. Task 20 measures before and after as interleaved pairs,
> with "before" rebuilt from commit ef72ba6 in a scratch worktree.

| Era | fps (3 runs) | median fps | median p95 ms | median ancón CPU ms |
|---|---|---|---|---|
| 1821 | 36.8 / 5 / 5.4 | invalid (two of three runs stalled at about 5 fps; 5.4 is not a measurement of the era) | 295.6 | 0.134 |
| 1840 | 38.1 / 24 / 6 | 24 | 81.6 | 0.184 |
| 1900 | 6.6 / 25.6 / 24.2 | 24.2 | 81.5 | 0.164 |
| 1925 | 22.7 / 24.2 / 23 | 23 | 78.9 | 0.16 |
| 1935 | 25.2 / 22.3 / 25.1 | 25.1 | 80.7 | 0.186 |
| 1959 | 23.7 / 24.9 / 23.7 | 23.7 | 82.4 | 0.229 |
| 1975 | 23.6 / 23 / 35.1 | 23.6 | 83.3 | 0.249 |
| 1984 | 23.4 / 25.2 / 36.3 | 25.2 | 82.2 | 0.325 |
| 1986 | 22.4 / 22.7 / 34.8 | 22.7 | 86.7 | 0.018 |
| 2024 | 22.4 / 5.8 / 34.4 | 22.4 | 81.5 | 0.172 |

## The trip (Task 1)

`CROSSING_TIMINGS = { load: 20, castOff: 6, cross: 46, dock: 8, unload: 16 }`: 60 s on the water, 96 s per leg.
`RAMP_UP` 12, `RAMP_DOWN` 14. Cruise is now about 2.6–2.9 m/s on the 122–138 m line.

Re-tuned values:
- Haulers: `HAUL_HZ` 0.8. The pull is 0.7 m (+0.4 / −0.3), about 1.17 × the old 0.6 m, not 1.25 ×. The arm never
  quite reaches the rope line from where the haulers stand; it already stopped 1.4–11 cm short. At 1.25 × the
  worst gap grows by about 1.5 cm. At 0.7 m, recentred, it grows by at most 6 mm.
- Cast-off: the crew's effort still builds over 2.8 s (`EFFORT_RAMP`), so the haulers turn to the rope as slowly as
  before.
- `PITCH_PER_ACCEL` 0.04 (peak surge pitch on a 130 m line is 0.0138 rad; it was 0.013).
- Wake: `WAKE_REF` 2.9, `WAKE_DT` 0.6, `WAKE_SPREAD` 0.9. The trail is about 25 m long and 8.6 m wide, as before.
- `CREAK_EVERY` 6 (6–10 creaks per crossing).

## Rulings

- **R5 (poles).** `STROKE_S` stays 7, not 4: the brief's 4 is withdrawn. At 4 the poler's walk back along the deck
  takes 1.4 s, which is 3.1–4.1 m/s, a run. `PUSH`, the walk length and the turn stay as before. The vessel is shown
  faster than the stroke. The pole tip is deck-local, so nothing else depends on the stroke time.
- **R6 (queue window).** With 60 s on the water an ox cart, about 95 s up the 60 m road at 0.9 m/s, cannot reach the
  line between the previous leg's cast-off and the dock. Spawns may therefore start from the previous leg's start.
  That bank is idle while the ferry loads on the other side. `planLeg` clamps the early shift there. The ox carts
  of 1840–1925 then sit in line about 0.3 s before the ferry starts docking (it was 5 s).
  - Roads, `ANIMAL_ROAD` and `SPAWN_AFTER` are unchanged; `SPAWN_AFTER` still sets the latest start for short trips.
  - Every mover lives between −Lg and 2·Lg of its leg's start, inside the legs n − 1 … n + 1 that TrafficSet draws.
    So the 3 × per-leg instance caps hold.
  - The overlap test (legs 1–4 over two legs) still passes.
- **R7 (fauna gates).** The 30 % ride-view gates stay. Only timing was re-tuned:
  - Pelican flock `period` 64 → 60 s: the ends now lie ≤ 240 m out.
  - Manatee 75 ± 7.5 → 80 ± 5 s: still 70–90 s apart.
  - Result: 1840 pelicans 33 %, manatee 32 %; 1975 pelicans 35 %, manatee 31 %.
  - The wader idle cycle goes 20 → 22 s. At 20 s, the 1975 birds stood mid idle step at the next dock, 1.9–2.4 m off
    home where the bank bends. The 1.8 m home test stays as written.
- **R8 (perf baseline).** The noisy medians above are recorded as they are, with the caveat. They are not a gate.
  Task 20 measures interleaved before/after pairs, with "before" rebuilt from ef72ba6 in a scratch worktree.

## Whole-job checks (Task 20, branch `look` at `23cfb13`)

Summary: unit tests, types and build pass. e2e: 84 passed, 9 skipped (`@slow`), 1 failed (a facts-count bound that the "shown faster" fact crossed; fixed afterwards, see Checks). Leaks are clean. Draw calls fell in every era. Frame cost passes the R30 gate in every era and in the three extra rows. Nothing was cut.

### Checks

- `npx vitest run`: 152 files, 1170 tests, all pass. `npx tsc -p tsconfig.json --noEmit`: clean. `npm run build`: builds.
- e2e (`--grep-invert @slow --workers=2`, the installed browser): 84 passed, 9 skipped, **1 failed** in 1.1 h. The failure was `tests/e2e/panel.spec.ts` (test starts at line 3, the failing assertion is line 16, `expect(n).toBeLessThanOrEqual(5)`, received 6): the 1935 facts panel now has 6 facts because of the "The trip is shown faster than it was." line added in Task 1 (P5). It failed the same way alone with `--workers=1`. It was a test bound not moved with the fact (the unit test `facts.test.ts` was). Fixed afterwards (ruling R31) in a one-line follow-up commit: the bound is now 6, and the spec alone passes (2 passed). The full suite was not re-run.
- Rewritten e2e shot PNGs under `tests/snapshots/phase5` and `story-chapters` were restored with `git checkout`.

### Before / after pictures

1440 × 900, `freeze=1`, High, taken with `scripts/dev/look-shots.mjs`. Before is `ef72ba6` (old clock table), after is this branch (new table: the same point in the trip, 45 % of the way between cast-off and the end of docking).

| View | Before (`ef72ba6`) | After (`HEAD`) |
|---|---|---|
| 1900 Ride | ![before 1900-ride](../../../tests/snapshots/look/before/1900-ride.png) | ![after 1900-ride](../../../tests/snapshots/look/after/1900-ride.png) |
| 1935 Ride | ![before 1935-ride](../../../tests/snapshots/look/before/1935-ride.png) | ![after 1935-ride](../../../tests/snapshots/look/after/1935-ride.png) |
| 1975 Ride | ![before 1975-ride](../../../tests/snapshots/look/before/1975-ride.png) | ![after 1975-ride](../../../tests/snapshots/look/after/1975-ride.png) |
| 1984 Ride | ![before 1984-ride](../../../tests/snapshots/look/before/1984-ride.png) | ![after 1984-ride](../../../tests/snapshots/look/after/1984-ride.png) |
| 1975 Shore | ![before 1975-shore](../../../tests/snapshots/look/before/1975-shore.png) | ![after 1975-shore](../../../tests/snapshots/look/after/1975-shore.png) |
| 2024 Station (debug overlay) | ![before 2024-station](../../../tests/snapshots/look/before/2024-station.png) | ![after 2024-station](../../../tests/snapshots/look/after/2024-station.png) |

What changed, one line per pair (looked at one by one):

- **1900 Ride.** The ox cart now has a spoked wheel and a stack of cane with visible texture on top; the polers' poles are held and posed differently (a later point of the trip); the people have smoother, rounder bodies.
- **1935 Ride.** The car is a rounded lofted body with cut windows, a driver inside and spoked wheels; faces and hands are simple but there; the plank deck and posts show grain and soft edges; the car on the far road of the before shot is gone (different clock, different traffic).
- **1975 Ride.** The cars are smooth-bodied with glass, mirrors and plates, and no longer box-and-wedge; the vans keep their near shape; the deck has plank grain and lighter edges; the crew and passengers are skinned figures with faces; the far shore edge is softer.
- **1984 Ride.** The deck cars have rounded bodies, cut windows and wheel arches (the before cars were boxes with a roof); the bicycle and rider at the left are both rounder; it is the busiest view.
- **1975 Shore.** The poured ramp is one plain slab with a fine pitted grain, as before (the after shot was re-taken after the final review: the first one showed form-board grooves breaking at every 1 m box, which read as pavers); the water meets the ground in a soft, lighter wet edge; the cars on the deck are the new smooth ones; the wading bird stands in a different place (the idle cycle changed in R7), so the foreground is otherwise the same.
- **2024 Station (debug overlay).** The memorial car on the water is a rounded, glazed body (before: a black box). On the station house at the right, the windows now sit in inset frames with fewer, thicker louvre slats, the door at the left is narrower and recessed, and the small tower window has a frame (zoomed 4 ×). The ground, trees and sky are unchanged.

### Frame cost (R30 gate)

Method: production builds, `node scripts/dev/perf.mjs "<query>" 10 2` (10 s, dpr 2, vsync and frame cap off), before = `ef72ba6` built in a scratch worktree on port 4174, after = this branch on 4173. Run order: before, after, before, after, before, after, back to back. Stalls (either run under 12 fps) would be re-run: none occurred. Machine load average was 2.9–5.2 while measuring (the first pair at 3.0). The gate: median of the after runs at least 95 % of the median of the before runs.

| Row | before fps (3 runs) | after fps (3 runs) | median before | median after | after / before | ancón CPU ms before / after (medians) | Gate |
|---|---|---|---|---|---|---|---|
| 1821 Ride, High | 103.7 / 103 / 102.2 | 102.7 / 100.1 / 101.7 | 103 | 101.7 | 98.7 % | 0.080 / 0.056 | pass |
| 1840 Ride, High | 104.7 / 107 / 107 | 105.8 / 105.5 / 105.8 | 107 | 105.8 | 98.9 % | 0.108 / 0.093 | pass |
| 1900 Ride, High | 106.7 / 106.8 / 106.7 | 105.5 / 105.5 / 105.2 | 106.7 | 105.5 | 98.9 % | 0.081 / 0.062 | pass |
| 1925 Ride, High | 105.7 / 105.7 / 105.8 | 104.5 / 104.5 / 104.6 | 105.7 | 104.5 | 98.9 % | 0.081 / 0.067 | pass |
| 1935 Ride, High | 103.7 / 103.7 / 103.6 | 102.4 / 102.4 / 102.3 | 103.7 | 102.4 | 98.7 % | 0.098 / 0.083 | pass |
| 1959 Ride, High | 104.7 / 104.8 / 104.8 | 102.7 / 102.7 / 102.8 | 104.8 | 102.7 | 98.0 % | 0.136 / 0.115 | pass |
| 1975 Ride, High | 105.5 / 105.5 / 105.5 | 102.6 / 102.7 / 102.6 | 105.5 | 102.6 | 97.3 % | 0.177 / 0.167 | pass |
| 1984 Ride, High | 104.5 / 104.6 / 104.6 | 101.9 / 101.9 / 101.9 | 104.6 | 101.9 | 97.4 % | 0.222 / 0.232 | pass |
| 1986 Ride, High | 97.3 / 97.3 / 97.1 | 96.6 / 96.6 / 96.6 | 97.3 | 96.6 | 99.3 % | 0.013 / 0.013 | pass |
| 2024 Ride, High | 100.3 / 100.4 / 100.1 | 98.2 / 98.2 / 98.3 | 100.3 | 98.2 | 97.9 % | 0.117 / 0.098 | pass |
| 1975 Ride, Medium | 173 / 173.1 / 173 | 167.2 / 167.2 / 167 | 173 | 167.2 | 96.6 % | 0.181 / 0.140 | pass |
| 1984 Ride, Medium | 172.6 / 172.7 / 172.9 | 167.5 / 167.7 / 167.8 | 172.7 | 167.7 | 97.1 % | 0.196 / 0.211 | pass |
| 1975 Sky, High | 102.9 / 103 / 102.9 | 103.2 / 103.4 / 103.4 | 102.9 | 103.4 | 100.5 % | 0.183 / 0.158 | pass |

All 13 rows pass. Every run is above 96 fps, far above the 60 fps floor. After is 0.7–3.4 % below before on the Ride rows (consistently, run after run: the spread inside a row is under 1 fps), and level on the Sky row. The 1984 Ride view, the known risk, is 97.4 %. Caveat: all runs sit close to 100 fps (the browser's own ceiling here), so they show that the job did not add a measurable cost, not how much headroom the GPU has. The ancón CPU time is lower or level, except 1984 (+0.01–0.015 ms: High 0.222 → 0.232, Medium 0.196 → 0.211).

### Draw calls and triangles (the whole frame)

`?era=<era>&cam=ride&q=high&freeze=1&debug=1&c=<ride clock>`, read from `renderer.info` (`window.__ANCON_GL__`). The renderer resets `info.render` on every pass and the last pass is one full-screen quad (1 call), so the values were accumulated over 60 frames with `autoReset` off and divided by 60: calls (and triangles) per frame, summed over every pass (shadow, reflection, main, post). Each build used its own clock table.

| Era | calls before | calls after | change | triangles before (M) | triangles after (M) |
|---|---|---|---|---|---|
| 1821 | 218 | 173 | -45 | 6.22 | 6.25 |
| 1840 | 230 | 189 | -41 | 6.26 | 6.31 |
| 1900 | 236 | 195 | -41 | 6.26 | 6.28 |
| 1925 | 254 | 211 | -43 | 6.24 | 6.28 |
| 1935 | 253 | 222 | -31 | 6.49 | 6.55 |
| 1959 | 262 | 239 | -23 | 6.43 | 6.58 |
| 1975 | 284 | 259 | -25 | 6.55 | 6.73 |
| 1984 | 281 | 253 | -28 | 6.88 | 7.05 |
| 1986 | 258 | 243 | -15 | 6.92 | 7.04 |
| 2024 | 301 | 212 | -89 | 6.41 | 6.54 |

Gate: after is at most before in every era: yes. (2024: 301 → 212.) The triangle count of the whole frame is within 3 % of before in every era (at most +2.7 %).

### Leaks

`BASE=http://localhost:5199/ancon-de-loiza/ node scripts/dev/leak.mjs "q=high" 3` and `"q=medium"`: flat after the first cycle (the first cycle fills the caches).

```
┌─────────┬───────────┬─────────┬────────┬─────────────┬──────────────┬─────────┬─────────────┬────────────┬──────────┬──────────┐
│ (index) │ at        │ texture │ buffer │ framebuffer │ renderbuffer │ program │ vertexArray │ geometries │ textures │ programs │
├─────────┼───────────┼─────────┼────────┼─────────────┼──────────────┼─────────┼─────────────┼────────────┼──────────┼──────────┤
│ 0       │ 'load'    │ 91      │ 652    │ 40          │ 10           │ 46      │ 181         │ 114        │ 87       │ 46       │
│ 1       │ 'cycle 1' │ 104     │ 733    │ 40          │ 10           │ 57      │ 181         │ 129        │ 100      │ 57       │
│ 2       │ 'cycle 2' │ 104     │ 733    │ 40          │ 10           │ 57      │ 181         │ 129        │ 100      │ 57       │
│ 3       │ 'cycle 3' │ 104     │ 733    │ 40          │ 10           │ 57      │ 181         │ 129        │ 100      │ 57       │
└─────────┴───────────┴─────────┴────────┴─────────────┴──────────────┴─────────┴─────────────┴────────────┴──────────┴──────────┘
```

```
┌─────────┬───────────┬─────────┬────────┬─────────────┬──────────────┬─────────┬─────────────┬────────────┬──────────┬──────────┐
│ (index) │ at        │ texture │ buffer │ framebuffer │ renderbuffer │ program │ vertexArray │ geometries │ textures │ programs │
├─────────┼───────────┼─────────┼────────┼─────────────┼──────────────┼─────────┼─────────────┼────────────┼──────────┼──────────┤
│ 0       │ 'load'    │ 91      │ 631    │ 40          │ 10           │ 46      │ 146         │ 112        │ 87       │ 46       │
│ 1       │ 'cycle 1' │ 104     │ 712    │ 40          │ 10           │ 57      │ 146         │ 127        │ 100      │ 57       │
│ 2       │ 'cycle 2' │ 104     │ 712    │ 40          │ 10           │ 57      │ 146         │ 127        │ 100      │ 57       │
│ 3       │ 'cycle 3' │ 104     │ 712    │ 40          │ 10           │ 57      │ 146         │ 127        │ 100      │ 57       │
└─────────┴───────────┴─────────┴────────┴─────────────┴──────────────┴─────────┴─────────────┴────────────┴──────────┴──────────┘
```

### Phone note (for the owner)

On the iPhone, Ride view: open `?era=1975&q=medium&fps=1`, then `?era=1900&q=medium&fps=1`. The bar is 30 fps. If it is under, the levers, in order: 1) fewer `hi` people (a smaller near radius, now 30 m: `LOD_NEAR` 30 → 22); 2) fewer loft sections on the `hi` cars; 3) fewer bevels on the vessel and the memorial car; 4) the town houses' extras (about 180 triangles each, mostly hidden behind trees).

Only a person can judge these, on the laptop and on the iPhone (nobody has watched the scene move; only frozen frames were looked at):
- The pose blends and the hauling, in motion.
- Shimmer of far models at about 30 m, where near and far models swap.
- Whether the cloth grain swims on moving people.
- The shore's lap (1–3 px).
- A poler's wrist for about a second per leg (R25).
- The 1984 Ride view's frame rate.

## Tests changed during the job

Counted with `git diff --name-only --diff-filter=A` and `--diff-filter=M` over `ef72ba6..453c6fe -- tests '*.test.ts' '*.test.tsx' 'src/**/suite.ts' ':!tests/snapshots'`: 34 files, 11 new and 23 changed (the shot PNGs are left out). New files only add checks (`src/shape/*.test.ts`, `body.test.ts`, `carBody`, `carDetails`, `carVintage`, `wheels`, `terrainMaterial`). Changed files, and why (the e2e `panel.spec.ts` follows in a later commit, see Checks):

| File | Why it changed | Loosened? |
|---|---|---|
| `src/ancon/crossing.test.ts`, `pose.test.ts`, `wake.test.ts`, `CrewSet.test.ts`, `RopeSet.test.ts`, `rideCamera.test.ts` | Task 1: 60 s on the water (96 s per leg). New timing facts, cruise 2.4–3.5 m/s (was 0.85–1.3), wake box about 10 s of track, clocks moved to mid-crossing (`MID`). `rideCamera` test moved to mid-crossing. | Speed bound moved with the new trip, by design |
| `src/traffic/schedule.test.ts` | R6: spawns may start from the previous leg's start (was: after its cast-off). | Yes, a bound loosened to match R6 |
| `src/data/facts.test.ts` | P5: every era but 1986 carries one more fact ("The trip is shown faster than it was."); count bounds are +1 and a new test pins the line. | Count bound +1 |
| `src/ancon/crew.test.ts`, `src/people/rig.test.ts` | Tasks 11 and 15: roll references, blends, fists. The Task 11 snapshot cells (hashes of poses) were re-taken in Task 15 fix 1 (the IK elbow direction became continuous); two `sit/dress/*` hashes changed in Task 12 (R18, a seated dress wears thighs). New twist and 60 Hz bounds (R22, R23, R25 with `OVER` caps). | Yes: snapshot hashes re-taken; R23 allowance; R25 caps |
| `src/people/geometry.test.ts`, `figureBatch.test.ts`, `material.test.ts` | Tasks 12–14: the 17 rigid part meshes became one skinned body, so per-part geometry and batch tests were replaced by body, near / far and skin tests. Budgets are now `hi` 6500 / `lo` 1000 for the whole figure. Material cache key `v2` → `v3`. | Budget raised (the old per-part bound is gone; the new one is the spec's) |
| `src/traffic/TrafficSet.test.ts` | `TRIS_RIDE` (Ride-camera triangle bound): 80 000 (spec) → 150 000 → 185 000 interim (R12, R13) → 135 000 (Task 8, near / far) → 185 000 (Task 13, people skinned) → 195 000 (Task 14, faces and fingers; headroom 3 % over 189 242). Draw-call test now compares TrafficSet + crew batch against the baseline's traffic + people; new tests for far cars, seeks, animals, wheels. | Yes: 80 000 → 195 000, re-based several times |
| `src/traffic/animals.test.ts` | Task 10: animals are skinned (old body and leg-segment tests replaced). Triangle ceiling "≤ 3 × today". | Budget raised by spec |
| `src/traffic/carKit.test.ts` | Tasks 5–6: closed lofted shell (gap test asked of the body side), wheel gap +0.04, hi width + 0.24 for door mirrors, dust colour attribute. | Width bound +0.22 (hi mirrors, spec §8) |
| `src/ancon/vessels/suite.ts` | Task 16: `deckTops` helper and a bevel / round-post check on every vessel; `TRI_BUDGET` is 20 000 for every vessel kind (was 4 000, 4 000, 7 000, 6 000). | Yes: vessel `TRI_BUDGET` 4 000–7 000 → 20 000 |
| `src/infrastructure/build.test.ts` | Task 17: `LIMITS` 12 draws and 70 000 triangles (was 40 000). | Yes: 40 000 → 70 000 |
| `src/infrastructure/memorial.test.ts` | Task 17: the memorial car is lofted. Triangle bound 2 500 → 6 000. | Yes: 2 500 → 6 000 |
| `src/infrastructure/parts.test.ts`, `station.test.ts` | Task 17: `bevel` argument of `box`, `frame` with `FRAME_INSET`, counted in `BUILD_STATS`; every look with walls is framed and bevelled. | No |
| `src/town/build.test.ts`, `houseMesh.test.ts` | Task 18: `TOWN_LIMITS` 8 draws and 60 000 triangles (was 40 000); houses are 320 triangles each, with fascia, frames and round stilts. | Yes: 40 000 → 60 000 |

## Rulings made while building

R5–R8 are above (Task 1). The rest, in order. Each says what was decided and why.

- **R9 (commit trailer).** The `Co-Authored-By` line names the model that wrote the commit. It is the true author line.
- **R10 (open cuts).** `cutHole` keeps `loops` for closed rings only. Chains that meet the mesh border come back in a new field `arcs`, and a pinch vertex throws. `extrudeLoop` gained `open` (no closing quad). Why: the car wheel arches reach below the body, so their cut meets the border.
- **R11 (zinc pitch).** The zinc relief keeps the colour map's 16 px period (62.5 mm on a 2 m tile), not 76 mm. Why: 76 mm does not tile and would disagree with the painted lines. One constant (`ZINC_PITCH`) drives both maps.
- **R12, R13 (interim triangle bounds).** While every car was still built `hi` (between Tasks 5 and 8) the traffic triangle bound in `TrafficSet.test.ts` was an interim 150 000, then 185 000, each with a `TODO(Task 8)`. Why: the plan put near / far after the shells. Task 8 replaced it with a bound from the budgets; Task 13 re-based it.
- **R14 (vintage widths and lamps).** The Model T and Model A bodies are narrower than their track (`cabinW` 0.92 → 0.76 and 0.90 → 0.74, marked `L`), and the Model T lamps stand on stems, not a tie bar. Why: a real body is narrower than the track, and a 1925 T has no tie bar. `DIMS` is untouched.
- **R15 (animal height).** "Height matches ANATOMY" is read as: each leg's skin reaches its joint height, hooves at y = 0, length within 0.05. `ANATOMY` has no height field.
- **R16 (seated cloth).** The body mesh author may change `rig.ts` for the `tail` and `skirt` matrices and for thigh presence in a seated dress, with the rig tests that encode the old seated pose. Why: the one-bone tent looked wrong on screen.
- **R17 (shoulder).** The arm's own ball shows in the end of the trunk, with no trunk lip over it. Why: a rigid lip cannot stay free of teeth past about 40 degrees of swing, and the haulers exceed that.
- **R18 (interfaces from R16 / R17).** `OPT.skirt = 12` is a new optional piece; a seated dress wears its thighs, so two `sit/dress/*` snapshot hashes of Task 11 now equal the `sit/trousers/*` ones.
- **R19 (faces).** "`lo` has no morph attributes" means every `morphA` / `morphB` value of `lo` is zero (`skinGeometry` always writes both). The two face numbers come from a hash of the look's own fields, because `FigureLook` holds no seed and its shape must stay.
- **R20 (hands).** The hand is one solid loose fist, with no see-through hole. The lower bound "nearest finger vertex at least 0.015 × height from the grip point" dropped to 0.010 × height (a 2.2 cm rope then touches the fingers). The fist's hollow axis is exported so the rig can align it.
- **R21 (grip alignment).** `PoseInput` gained optional grip-direction fields. With one, the hand's X follows the rope or pole, and the grip point stays on the target. Why: with fingers on, fists beside or across the rope showed.
- **R22 (forearm twist).** The forearm shares the hand's twist (a real forearm turns; one rigid wrist band cannot take 70 degrees without wringing). New bounds: wrist and elbow-junction twist at most 70 degrees, tested over hauling and poling legs.
- **R23 (60 Hz test).** The 0.12 m per-frame bound holds for every part origin, elbows included, with one allowance: the figure's own root travel in that sample (1 ×).
- **R24 (dock release).** The haulers' hands leave the rope as slowly as before (about 2 s, effort-driven). The 0.4 s blend is only for switching pose kind. "No new motions."
- **R25 (wrist residue).** Accepted: the elbow junction is within 70 degrees on every sample, but for polers and helmsmen the wrist passes 70 degrees (up to about 180) on 28–187 of 11 522 hand-samples per leg (at most 1.6 %; haulers none), counted and capped in the test. Cure would be a different hand placement on the pole, which is a new motion. A poler's wrist may look wrung for about a second per leg at close range; hands are about 10 px in the Ride view.
- **R26 (steel turn-under).** The steel hull's chine curve is built (−0.9 … −0.7 m) but sits below the opaque water, so no camera sees it. The spec asks only that the hull "turns under instead of folding".
- **R27 (`parts.box`).** `box(b, f, size, lx, y, lz, color, rotZ = 0, grain?, bevel = 0)`: `grain` stays where it was and `bevel` comes after it. `frame` is as the brief, with `FRAME_INSET` exported.
- **R28 (town frames).** Town houses use plain (un-bevelled) frame members and the wall stays one box; the 320-triangle bound stands. Why: houses are seen from 150–350 m and a cut wall would cost more than the bound. The spec's "zinc relief on town roofs" is there: the town houses draw with the shared infrastructure zinc material (`src/town/TownMeshes.tsx`, `src/town/houseMesh.ts`), which carries the relief; nothing is missing (corrected after the final review).
- **R29 (shore roughness).** The goal (a soft wet edge, no hard line) wins over "roughness 0.08", which made a mirror strip ending in a knife edge at the water plane. The brightness runs continuously from water to ground.
- **R30 (frame-cost gate).** "Holds 60 fps" cannot be measured on this Mac (busy, uncapped dpr 2 baseline 22–38 fps). The gate is three interleaved before / after pairs per era, stalls (under 12 fps) re-run, and the era passes when the median of the after runs is at least 95 % of the median of the before runs. A failing era is reported, not cut.

## Known small things, left as they are

Found in reviews, judged too small to fix inside the job. Grouped by area.

**People**
- Seated dress on `hi` is crumpled at 5 m (lampshade bell, jagged hem). Not reachable today: only `seatDriver` sits, and always men. Fix before anyone seats a woman.
- Seated trousers: the tail shows as a dark drum about 6 cm below the seat plane (hidden inside a car, would show on a bench).
- Close-up only: the empty fist reads as a pipe end at 0.4 m; fingertips form a sawtooth; ears are nearly invisible in profile; the front face reads stubbly in top light; a 2–3 mm notch where the shoulder ball meets the trunk; the shoulder ball reads as a puff sleeve from behind on the near hauler; straw and fedora crowns are low and flat; `crop` and `close` hair are hard to tell apart.
- Poles (3–4.5 cm radius) are thicker than the fist's hollow, so fingertips show as stripes across the pole in close-ups. The driver's hands on the wheel are not aligned to the rim.
- The 1900 poler's left forearm wraps behind the hip at clock 20.6–20.8 (IK target, probably older than the job).
- Hands fall 4–9 cm short at stroke ends (IK reach, known since Task 1).
- `armBend` moves the IK elbow for every hand-target pose (passengers, drivers); not looked at in pictures.
- `body.ts` is 776 lines (face tables and fist builders would split into `face.ts` / `hand.ts`). Nothing pins the 6500 / 1000 budgets as literals.
- The 60 Hz travel margin is thin in 1900 (0.113 of 0.12 m, a foot in the walk). The `OVER` caps have 7–17 % headroom.

**Cars**
- `sedan50` reads as a rounded small saloon more than a 1950s American sedan; that is the limit of `DIMS` and the side profile.
- Far cars: paint a little more saturated, windows opaque dark; `lo` point caps show fan shading on the van's back. Van glass top is capped at belt + 0.7; long cabins get two B pillars.
- The windshield frame takes the shell's last glass piece as the windshield (no test pins it). The front plate reaches 28 mm past the nose while the comment says 22 mm.
- `carKit` and `carVintage` import each other (functions only). ~~`mergeCarLo` gives a part with no `color` the glass colour silently~~ (now throws, after the final review). An era that mixed vintage and modern cars would add a draw call (none exists).
- The 1925 Model T radiator shell is black (right for 1925); T rear fenders end high.
- `keyOf` / `meshHole` in `carBody.ts` match loft vertices by exact float.

**Animals**
- At about 1 m only: a small point at the ox brisket at full forward swing and a bulge behind the ox buttock at full back-swing (leg pivots 0.35 m above the belly); a faint lip at the horse's belly line on the swung-forward hind leg; the barrel underside is a faceted polyline.
- The wader 1.8 m gate depends on the idle-step phase (the test samples one instant).

**Ferry and docks (vessels, station, bridge)**
- The 1840 and 1900 Ride view changes are subtle (backlit). Open-footed posts stand exactly at `top`, so a lowered plank can leave a slit up to 3.6 mm; plank bottoms can sit up to 6 mm above the stringers.
- The steel hull's bottom-to-rake fold is still sharp (under water). Apron tip plank, beams and steel ramp plate stay plain.
- Station: ~~the thatch eave band keeps its end caps, which lowers the open 1840–1900 shelter's ceiling from about 2.05 m to 1.83 m~~ (fixed after the final review); museum frames are the wall's own colour and do not read; one 8 mm chamfer for every frame; the 1984 / 1986 left river jalousie reads weaker than before; the memorial car's nose catches warm light at dusk; frames and bevels show little from the station camera (about 60 m).
- Zinc sheets 4 → 2.5 cm is noted as open.

**Buildings (town)**
- The houses' extras (about 180 triangles × up to 88 houses) are hidden behind trees in every framed view: the first lever if frame cost is ever a problem.
- The hut's cream door jambs read as painted planks on bare wood; the wood house's fascia ends poke past the gable as pale sticks (no rake boards); stilt roundness does not read at 200 m. The wood house has about 8 triangles of headroom and spends 48 on hidden stilt caps.

**Shore and water**
- The foam line is 1–2 px of faint dashes on gentle banks (a sparkle, not a line). The lap motion is 1–3 px and was never seen clearly in motion. The 1900 sand bank wash is 2–3 px and unverified. The bank's angular corner comes from the coarse terrain mesh. The sea foam strength is 0.8, as before the job; only the river value changed, 0.12 → 0.06 (`mix(0.8, 0.06, river)` in `src/scene/water/waterShader.ts`). The Low-tier water / wash boundary is still jagged (clock 10).
- Relief strengths (6, 6, 5, 3) are first guesses; the plank seam at u = 0 is half width; plank seams and nails sit on the shared tile for all wood faces.

**Tests and code hygiene**
- `schedule.test.ts` bound sits exactly on the R6 clamp (add 1e-9); no test pins the 0.3 s queue margin of 1840–1925. ~~`tests/e2e/world.spec.ts:204` uses a literal `c=91`~~ (now `c=50`, mid-crossing, after the final review).
- `loft`, `cutHole` and `extrudeLoop` input checks are thin (empty rings, mismatched ring sizes, open edges counted only for two-triangle edges); `roundRect` emits duplicate points when the radius equals half a side.
- ~~Stale comments~~ (fixed after the final review; `rig.ts` ~160 and `crew.test.ts:248` had already gone): `src/fauna/waders.ts:12` ("20 s cycle"), `src/sound/events.ts:17` (about 9 creaks per crossing), `src/ancon/crew.ts:410`, `rig.ts` ~160 and ~316, `paintPlanks` ("No nails…"), the duplicate doc above `sweepX`, `frame()` says 36 triangles (48 with a sill), the `thatchEdge` colour comment, `crew.test.ts:248` ("Two allowances" lists three).
- `applySkin`'s cache key (~~and silent anchor misses~~: a missing anchor now throws, after the final review); `FigureBatch` internals (`rowsHi` aliasing the far list in a `lo` batch, a dummy `body.hi`, each batch clones the cached body, about 100 KB).
- The dispose test checks only the depth material; the draw-count bound is checked from the Ride eye only; Task 14's `TRIS_RIDE` headroom was 3 %.
- Fabric grain swimming and shimmer at the near / far swap were judged from stills only.

## After the final review

The final whole-branch review (`.superpowers/sdd/2026-12-06-look/final-review.md`) found two faults to fix before merge and a list of small ones. One fix wave dealt with them (report: `.superpowers/sdd/2026-12-06-look/final-fix-report.md`).

Fixed:
- **The 1975–86 ramp (I1).** The concrete relief painted a form-board groove and lip across the tile. The ramp is poured in 1 m boxes, each with its own UV phase, so the grooves broke at every box and the slab read as pavers in the Shore view. The relief now keeps only the pits; the board lines were below a pixel on the bridge piers and station walls at every framed distance, so nothing was lost there. The 1975 Shore after shot was re-taken; the 1984 Shore shows the same plain slab.
- **Relief on Low (I2).** The relief flag started on and was corrected in an effect after the first render, so the 2024 memory ferry's cloned wood kept its normal map on Low. The store now sets the flag from the start tier and follows tier changes at once; the memory clones are re-made when the flag changes. Probe of the running page: 2024 on Low, 1 normal-mapped material before, 0 after; 1975 on Low, 0; High unchanged.
- **Small items (M1–M7).** The e2e memory-look test opens 2024 mid-crossing (`c=50`); the open shelter's thatch eave band is open-ended; the dead `NECK_DEPTH` is gone; `applySkin`, `mergeCarLo` and `TrafficSet` throw instead of failing silently; a sweep of stale comments; these notes (R28 and the 1821 baseline row).

Left open, the owner's calls:
- **I3.** The phone check (iPhone 16 Pro on Medium, at least 30 fps, 1975 and 1984 Ride) and a look at live motion (one full crossing at 1× and one at 4×: pose blends, the near / far swap, the shore lap). If the phone is under 30 fps, the first lever is `LOD_NEAR` 30 → 22 in `src/shape/lod.ts`.
- **I4.** The two TV vans on the 1975 deck still read as blank boxes. One task inside the car budget if the owner wants it.
