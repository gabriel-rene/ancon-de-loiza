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
| 1821 | 36.8 / 5 / 5.4 | 5.4 | 295.6 | 0.134 |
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
