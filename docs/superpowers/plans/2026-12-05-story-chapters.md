# Story Chapters (1821 and 2024) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two chapters to the sim: 1821 "The first drawing" (opens as an ink sketch) and 2024 "Living memory" (the museum, the neighbours, the memorial, and a golden see-through memory ferry).

**Architecture:** Both chapters are full eras in `src/data/eras.ts`, so the timeline, URL, facts panel, dip, cameras and sound work with no special cases. Two small devices hang off them: a post effect (`SketchEffect`) mounted only in 1821, and a memory look (dithered gold materials plus a fade) applied to the one `Ancon` instance only in 2024. The 2024 real place (museum paint, yard, memorial, neighbours, present-day bridge cars) is new static geometry in the existing builders.

**Tech Stack:** TypeScript, React 19, three 0.186, @react-three/fiber 9, `postprocessing`, zustand, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-story-chapters-design.md` (approved 2026-12-05). Read it first; section numbers below (§) point into it.

## Global Constraints

- Branch: `story-chapters`, cut from the tip of `load-speed` (it holds the newest code, including the shader warm-up). Never commit to `main`. Do not push or open a PR unless the user asks.
- No new dependencies. No model files. All geometry is code-made.
- Era ids are numeric strings: `'1821'`, `'2024'`. `Number(era.id)` must stay a year.
- The eight old eras: same look, frame rate within 5 % (paired runs, `scripts/dev/perf.mjs`). `SketchEffect` and the memory materials must not exist outside their chapter.
- 1821 and 2024: ≥ 30 fps on a phone (Medium and Low tiers). Keep shader noise calls few.
- `LIMITS` in `src/infrastructure/build.ts`: 12 draw calls, 40 000 triangles, also for 2024. To raise them, write a ruling first.
- Every value in the era tables is `Sourced` (`s(value, sources, confidence, inferred)`). Every fact is bilingual, Spanish first, with source keys from `src/data/sources.ts`, or `inferred: true`.
- No figure, portrait or name on screen stands for a real living person. The burén's frame holds a plain warm tone.
- `DEFAULT_ERA` stays `'1975'`.
- Rulings made while building go in `docs/superpowers/notes/story-chapters-rulings.md`. Fact checks go in `docs/superpowers/notes/story-chapters-factcheck.md`.
- Commit after each task. Commit messages end with: `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`
- Commands: `npm run test` (vitest), `npx vitest run <file>`, `npm run build`, `npm run e2e:fast` (about 39 minutes; run it once, in Task 11). Dev server: the `ancon-dev` entry of `.claude/launch.json` (port 5199).

## Review Focus

Things the spec implies that the plain unit tests would miss. Each has a test in the task named.

1. **Leaving 1821 mid-sketch.** A visitor steps to 1840 two seconds into the sketch. Expected: no paper tint in 1840; coming back to 1821 plays the sketch again from the start. (Task 9, `sketchClock` tests.)
2. **Phone width with ten marks and the note.** At 375 px, in Spanish, no two timeline labels overlap and the title card's note does not cover the timeline. (Task 2, Playwright.)
3. **Cycling eras through the new chapters.** Going 1986 → 2024 → 1986 → 1821 many times must not leak geometries, materials or textures (memory clones, sketch effect). (Task 8 and Task 9, `tests/e2e/leak.spec.ts`.)
4. **`?ancon=0` in 2024.** The ferry is hidden: no memory materials are made, Ride uses its fallback pose, the memorial and the museum still show, nothing throws. (Task 8, e2e.)
5. **Old links and bad links.** `?era=1840` … `?era=1986` load as before; `?era=2025` and `?sketch=abc` fall back to defaults. (Task 1 and Task 9, `url.test.ts`.)

---

## File Structure

| File | Responsibility | Task |
| --- | --- | --- |
| `src/data/eras.ts` | New ids, rows, fields (`memory`, `memorial`, `note`, looks `none`/`museum`, cars `suv20`/`hatch20`) | 1, 6 |
| `src/traffic/dockStops.ts` | Rows for both eras | 1 |
| `src/data/facts.ts` | Fact moves (1), new facts (3) | 1, 3 |
| `src/ancon/spec.ts` | `VesselSpec.memory` | 1 |
| `src/ui/timelineLayout.ts`, `src/ui/Timeline.tsx`, `src/ui/TitleCard.tsx`, `src/ui/EraDip.tsx`, `src/styles.css` | Span to 2024; on-screen note | 2 |
| `src/infrastructure/station.ts` | Layout and paint for `none` and `museum` | 1, 4 |
| `src/infrastructure/museum.ts` (new) | Yard: burén, vivero, container, yellow curb | 4 |
| `src/infrastructure/memorial.ts` (new) | The memorial platform and its lights | 5 |
| `src/infrastructure/parts.ts`, `materials.ts`, `build.ts`, `Infrastructure.tsx` | New `glow` material (lit by the low sun); wire museum and memorial | 4, 5 |
| `src/traffic/models.ts`, `carKit.ts`, `TrafficSet.ts`, `bridgeTraffic.ts`, `plan.ts`, `BridgeTrafficMesh.tsx` | Two present-day cars on the 2024 bridge | 6 |
| `src/community/neighbours.ts`, `Neighbours.tsx` (new) | The people at the museum gate | 7 |
| `src/ancon/memory.ts` (new), `Ancon.tsx`, `crew.ts`, `CrewSet.ts`, `RopeSet.ts` | Memory look, fade, passengers stay aboard | 8 |
| `src/fauna/site.ts`, `waders.ts`, `Fauna.tsx`; `src/sound/events.ts`, `rig.ts` | Memory ferry flushes no birds, makes no sound | 8 |
| `src/scene/post/sketchClock.ts`, `SketchEffect.ts` (new), `Post.tsx`, `src/state/url.ts`, `store.ts`, `src/scene/QualityGovernor.tsx`, `src/quality.ts` | The sketch opening | 9 |
| `tests/e2e/*.spec.ts`, `tests/snapshots/story-chapters/`, `PRODUCT.md`, `README.md`, notes | Checks and docs | 10, 11 |

---

### Task 1: Both eras in the data (they load with existing looks)

**Files:**
- Modify: `src/data/eras.ts`, `src/traffic/dockStops.ts`, `src/data/facts.ts`, `src/ancon/spec.ts`, `src/infrastructure/station.ts` (`stationLayout`, `buildStation` only)
- Test: `src/data/eras.test.ts`, `src/data/facts.test.ts`, `src/traffic/dockStops.test.ts`, `src/ancon/crew.test.ts`, `src/ancon/spec.test.ts`, `src/infrastructure/station.test.ts`, `src/state/url.test.ts`, `src/i18n/bilingual.test.ts`

**Interfaces — Produces:**

```ts
// src/data/eras.ts
export type EraId = '1821' | '1840' | '1900' | '1925' | '1935' | '1959' | '1975' | '1984' | '1986' | '2024';
export type StationLook = 'none' | 'shelter' | 'woodThatch' | 'woodZinc' | 'concrete' | 'concreteCanopy' | 'museum';
export interface Infrastructure { /* existing fields */ memorial: Sourced<boolean> }
export interface AnconEra { /* existing fields */ memory: Sourced<boolean> }
export interface Era { /* existing fields */ note?: Bilingual }
// src/ancon/spec.ts
export interface VesselSpec { /* existing fields */ memory: boolean }   // = era.ancon.memory.value
```

Values (spec §5.1, §6.2, §7.2, §7.5). All `'L'`, `inferred` unless a source is given.

| Table | `'1821'` | `'2024'` |
| --- | --- | --- |
| `ERAS` | label `{ es: 'El primer dibujo', en: 'The first drawing' }`, years `'1821–1823'` both, date `'1822-03-15'`, river `PRE_DAM` | label `{ es: 'La memoria viva', en: 'Living memory' }`, years `{ es: '2019–hoy', en: '2019–today' }`, date `'2024-06-26'`, river `POST_DAM`, `note: { es: 'La barcaza dorada es un recuerdo.', en: 'The golden ferry is a memory.' }` |
| `ERAS` summary | `'Before the official ferry. Around 1821–1823 Auguste Plée draws the river mouth, with a small craft poled across.'` `['S3']` H | `'The bridge carries the traffic. At the old landing, the Colectivo El Ancón de Loíza and the Casa Museo Cortijo keep the ferry\'s memory.'` `['S5','S6']` H |
| `VEG` | coconut 0.3 `['S23']`, casuarina 0 `['S28']`, `ALMOND_EARLY(0.2)` | same values and sources as `'1986'` |
| `LAND` | `cane(0.4)`, `farm(0)`, `age(1)` | as `'1986'` |
| `LOAD` | `[leg({}), leg({ animal: 'horse' })]`, `['S3']` | `[]`, sources `[]`, L, inferred |
| `ANCON` | `timberBarge` `['S3']` M; length 7, beam 2.8, freeboard 0.15; cars 0; `poles` `['S3']` M; crew 1; helmsman false; anconera `NO(['S11'])`; shoreRope false `['S3']`; passengers 2; `WEAR('colonial')`; `memory: s(false, [], 'H')` | copy the `'1975'` values and sources for kind, length, beam, freeboard, cars, propulsion, crew, helmsman, shoreRope, passengers; anconera `NO(['S11'])`; `WEAR('modern')`; `load: LOAD['2024']`; `memory: s(true, [], 'L', true)` |
| `INFRA` | `road('sand')`, `landing('bank')`, station `s('none', ['S3'], 'L', true)`, `NEIGHBOUR_NONE`, `NO_BRIDGE`, memorial false | `road('asphalt')`, `landing('concrete')`, station `s('museum', ['S6'], 'M')`, `NEIGHBOUR_GONE`, bridge `s('open', ['S1', 'S27'], 'H')`, `memorial: s(true, ['S19'], 'M', true)` |
| `TOWN` | `town(0.2, 0, 1)` | `town(1, 0.85, 0)` |

Every other era gets `memory: s(false, [], 'H')` and `memorial: s(false, [], 'H')` (use one shared constant each). The `'1840'` `years` become `{ es: '1824–década de 1890', en: '1824–1890s' }`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/data/eras.test.ts (change the id list test; add the rest)
expect(ERA_IDS).toEqual(['1821', '1840', '1900', '1925', '1935', '1959', '1975', '1984', '1986', '2024']);
expect(ERAS.filter((e) => e.ancon.memory.value).map((e) => e.id)).toEqual(['2024']);
expect(ERAS.filter((e) => e.infrastructure.memorial.value).map((e) => e.id)).toEqual(['2024']);
expect(ERAS.filter((e) => e.note).map((e) => e.id)).toEqual(['2024']);
expect(ERAS.filter((e) => e.ancon.shoreRope.value).map((e) => e.id)).toEqual(['1840']);   // already there: must still pass
const first = getEra('1821').ancon, today = getEra('2024');
expect([first.kind.value, first.crew.value, first.helmsman.value, first.propulsion.value]).toEqual(['timberBarge', 1, false, 'poles']);
expect(getEra('1821').infrastructure.station.value).toBe('none');
expect(today.ancon.load.value).toEqual([]);
expect([today.ancon.kind.value, today.ancon.length.value, today.ancon.crew.value]).toEqual(['woodPlatform', 17, 3]);
expect([today.infrastructure.station.value, today.infrastructure.bridge.value]).toEqual(['museum', 'open']);
expect(ERAS.every((e) => Number.isInteger(Number(e.id)))).toBe(true);
// src/ancon/spec.test.ts
expect(vesselSpec(getEra('2024')).memory).toBe(true);
expect(vesselSpec(getEra('2024')).moored).toBe(false);
expect(vesselSpec(getEra('1975')).memory).toBe(false);
// src/ancon/crew.test.ts
expect([n('1821', 'poler'), n('1821', 'helmsman'), n('1821', 'passenger')]).toEqual([1, 0, 2]);
// src/infrastructure/station.test.ts — use the file's existing pad/dryAt helpers
const none = stationLayout(pad, 'none', false, 1, dry), mus = stationLayout(pad, 'museum', true, 1, dry);
expect([none.house, none.bar, none.canopy, none.shelter]).toEqual([null, null, null, null]);
expect(mus.house).not.toBeNull(); expect([mus.bar, mus.canopy, mus.shelter]).toEqual([null, null, null]);
// src/data/facts.test.ts — move the manatee asserts, add Plée
expect(has('2024', 'manatees', 'S17')).toBe(true); expect(has('2024', 'manatees', 'S18')).toBe(true);
expect(FACTS['1986'].some((f) => /manat/i.test(f.text.en))).toBe(false);
expect(FACTS['1821'].some((f) => f.text.en.includes('Plée'))).toBe(true);
expect(FACTS['1840'].some((f) => f.text.en.includes('Plée'))).toBe(false);
// src/state/url.test.ts
expect(parseUrlState('?era=1821').eraId).toBe('1821'); expect(parseUrlState('?era=2024').eraId).toBe('2024');
expect(parseUrlState('?era=2025').eraId).toBeUndefined(); expect(parseUrlState('?era=1975').eraId).toBe('1975');
```

Also update every test that lists the eight eras or the eight `years` strings (`src/i18n/bilingual.test.ts`, `src/ui/Timeline.test.tsx` is Task 2).

- [ ] **Step 2: Run them; they fail**

Run: `npx vitest run src/data src/ancon/spec.test.ts src/ancon/crew.test.ts src/infrastructure/station.test.ts src/state/url.test.ts`
Expected: FAIL (type errors on `'1821'` / `'2024'`).

- [ ] **Step 3: Add the ids, fields and rows** from the table above to `eras.ts`; `memory` to `vesselSpec()`.

- [ ] **Step 4: `DOCK_STOPS`.** Add both rows. The numbers are whatever `eraTimings(getEra(id))` returns; `dockStops.test.ts` already compares the table with `eraTimings`, so run it and copy the numbers it reports. (`'2024'` should come out as `{ load: 20, unload: 16 }`, the empty-ferry stop.)

- [ ] **Step 5: `FACTS`.** `'1821'`: the Plée fact, moved out of `'1840'`. `'2024'`: the "Hoy el Colectivo…" fact and the manatee fact, moved out of `'1986'`. New facts come in Task 3.

- [ ] **Step 6: `station.ts`, minimum only.** `stationLayout`: `'none'` → no shelter, no house, no bar, no canopy, and no house dirt (keep `neighbourGone` handling as is). `'museum'` → the concrete house footprint and the street dirt patches, no bar, no canopy. `buildStation`: `'museum'` builds `casaCortijo` as today (its paint changes in Task 4).

- [ ] **Step 7: Fix what the one-poler barge breaks.** Run `npx vitest run src/ancon src/traffic src/fauna src/town src/vegetation`. For each failure caused by crew 1 / no helmsman on `timberBarge` (seats, pole rig, docking, plan), fix the code so one poler works; add `'1821'` to the era lists in `src/ancon/docking.test.ts`, `src/traffic/motion.test.ts`, `src/traffic/room.test.ts`, `src/traffic/schedule.test.ts` where they list "eras with a load" or "eras that cross"; add `'2024'` where they list eras that cross.

- [ ] **Step 8: All green, and it loads**

Run: `npm run test && npm run build` → PASS.
Then open `http://localhost:5199/ancon-de-loiza/?era=1821&freeze=1` and `?era=2024&freeze=1`: both render, no console error. (2024 shows a solid 1975 ferry for now.)

- [ ] **Step 9: Commit** — `feat(eras): add the 1821 and 2024 chapters to the era data`

---

### Task 2: Timeline to 2024 and the on-screen note

**Files:**
- Modify: `src/ui/timelineLayout.ts`, `src/ui/Timeline.tsx` (doc comment only), `src/ui/TitleCard.tsx`, `src/ui/EraDip.tsx` (`EraAnnouncer`), `src/styles.css`
- Test: `src/ui/timelineLayout.test.ts`, `src/ui/Timeline.test.tsx`, `src/ui/picker.test.ts`, `src/ui/SceneFrame.test.tsx` or a new `src/ui/TitleCard.test.tsx`, `tests/e2e/picker.spec.ts`

**Interfaces — Consumes:** `Era.note?: Bilingual` (Task 1).

- [ ] **Step 1: Failing unit tests**

```ts
// timelineLayout.test.ts
expect(TIMELINE.to).toBe(2024); expect(TIMELINE.from).toBe(1820);
expect(yearFrac(2024)).toBeCloseTo(1 - TIMELINE.pad); expect(yearFrac(1821)).toBeGreaterThan(yearFrac(1820));
// Timeline.test.tsx
expect(btns.map((b) => b.textContent)).toEqual(['1821', '1840', '1900', '1925', '1935', '1959', '1975', '1984', '1986', '2024']);
// picker.test.ts
expect(stepEra('1821', -1)).toBe('1821'); expect(stepEra('1821', 1)).toBe('1840');
expect(stepEra('1986', 1)).toBe('2024'); expect(stepEra('2024', 1)).toBe('2024');
// TitleCard.test.tsx
// era 2024, lang es → document contains 'La barcaza dorada es un recuerdo.' in an element with class 'title-card__note'
// era 1975 → no element with class 'title-card__note'
// EraDip.test.tsx: after setEra('2024') in English, the aria-live text ends with 'The golden ferry is a memory.'
```

- [ ] **Step 2: Run; they fail.** `npx vitest run src/ui`

- [ ] **Step 3: Implement.** `TIMELINE.to = 2024`. `TitleCard`: after the label and span, `{era.note && <span className="title-card__note">{t(era.note)}</span>}`. `EraAnnouncer`: append `` ` ${t(e.note)}` `` when the era has a note. CSS `.title-card__note`: one small line, same family and colour as `.title-card__span`, wraps inside the card's width.

- [ ] **Step 4: Phone check (Review Focus 2).** Add to `tests/e2e/picker.spec.ts`:

```ts
test('375 px, Spanish: ten era labels do not overlap and the 2024 note clears the timeline', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('?era=2024&lang=es&freeze=1&q=low');
  // wait for __ANCON_READY__, as the other tests do
  const boxes = await page.locator('.timeline__btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  expect(boxes).toHaveLength(10);
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
    const [a, b] = [boxes[i], boxes[j]], apart = a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
    expect(apart, `labels ${i} and ${j}`).toBe(true);
  }
  const note = await page.locator('.title-card__note').boundingBox(), line = await page.locator('#timeline').boundingBox();
  expect(note!.y + note!.height).toBeLessThanOrEqual(line!.y);
});
```

Run: `npx playwright test tests/e2e/picker.spec.ts` → PASS. If labels overlap, fix the layout (`layoutLabels` / CSS), not the test.

- [ ] **Step 5: Run `npx vitest run src/ui` → PASS. Commit** — `feat(ui): timeline to 2024 and the memory note on the title card`

---

### Task 3: Facts for both chapters, with the fact check

**Files:**
- Create: `docs/superpowers/notes/story-chapters-factcheck.md`
- Modify: `src/data/facts.ts`, `src/data/sources.ts` (only if a new source is needed)
- Test: `src/data/facts.test.ts`

- [ ] **Step 1: Fact check.** For each fact in spec §6.4 and §7.6, open the cited source (S3, S4, S4b, S5, S6, S19) and record in the note: the fact, the source's own words (short), verdict (confirmed / reword / cut / mark inferred). Three checks must be explicit: (a) what S3 calls Auguste Plée (if S3 gives no role, the panel says only his name); (b) whether S6 names the nursery's partner (if not, leave the name out); (c) the Mellon amount and date in S5.

- [ ] **Step 2: Failing tests**

```ts
expect(FACTS['1821'].length).toBeGreaterThanOrEqual(4); expect(FACTS['2024'].length).toBeGreaterThanOrEqual(7);
expect(FACTS['2024'][0].inferred).toBe(true);                      // the memory disclosure is first
expect(FACTS['2024'][0].text.en).toMatch(/memory/i); expect(FACTS['2024'][0].text.es).toMatch(/recuerdo/i);
expect(FACTS['1821'].some((f) => f.inferred && /sketch/i.test(f.text.en))).toBe(true);
expect(has('2024', 'burén', 'S6')).toBe(true); expect(FACTS['2024'].some((f) => f.sources.includes('S19'))).toBe(true);
```

The file's existing tests already check that every fact is bilingual and that every source key exists.

- [ ] **Step 3: Write the facts** that passed the check, in the order of §6.4 and §7.6, Spanish first. The two disclosures use this copy:
  - 2024, first: es "Hoy ninguna barcaza cruza aquí. La barcaza dorada de esta escena es un recuerdo de la plataforma de madera de las décadas de 1960 y 1970. No es una embarcación real." / en "No ferry crosses here today. The golden ferry in this scene is a memory of the wooden platform of the 1960s–70s. It is not a real boat." `sources: []`, `inferred: true`.
  - 1821: es "Este capítulo abre como un boceto a pluma. Es nuestra escena en estilo de boceto, no el dibujo de Plée. La barcaza, el hombre con la pértiga y la orilla son nuestra reconstrucción." / en "This chapter opens as a pen sketch. It is our scene in a sketch style, not Plée's drawing. The barge, the poler and the bank are our reconstruction." `sources: ['S3']`, `inferred: true`.

  If `InfoPanel` renders badly with an empty `sources` list, show only the "Inferred" tag for that fact (small fix in `src/ui/InfoPanel.tsx`, with a test).

- [ ] **Step 4: `npx vitest run src/data src/ui` → PASS. Commit** — `feat(facts): facts for 1821 and 2024, with the fact-check note`

---

### Task 4: The museum (`'museum'` look) and its yard

**Files:**
- Create: `src/infrastructure/museum.ts`, `src/infrastructure/museum.test.ts`
- Modify: `src/infrastructure/station.ts`, `src/infrastructure/parts.ts`, `src/infrastructure/materials.ts`, `src/infrastructure/build.ts`, `src/infrastructure/Infrastructure.tsx` (new `sun` prop, calls `setGlow`), `src/scene/World.tsx` (passes `sun`)
- Test: `src/infrastructure/station.test.ts`, `src/infrastructure/build.test.ts`

**Interfaces — Produces:**

```ts
// parts.ts
export type InfraMaterialId = 'wood' | 'concrete' | 'zinc' | 'thatch' | 'iron' | 'sign' | 'glow';
// materials.ts: `glow` = MeshBasicMaterial({ vertexColors: true, toneMapped: false }); and
export function setGlow(level: number): void;   // 0..1, scales the glow material's colour; Infrastructure.tsx calls it from the sun
// station.ts
export interface StationLayout { /* existing */ yard: MuseumYard | null }
// museum.ts
export interface MuseumYard { buren: Footprint; vivero: Footprint; container: Footprint; curb: Footprint }
export function museumYard(p: LandingPad, up: 1 | -1, house: Footprint, dryAt: (x: number, z: number) => boolean): MuseumYard;
export function buildMuseumYard(b: Builders, y: MuseumYard, g: GroundAt): void;
export const MUSEUM_PAINT = { wall: 0xefebe2, coral: 0xe2674a, trim: 0xe07a3f, curb: 0xe9c636, container: 0x9c2f26, sunflower: 0xf2b521, frame: 0xc9a06a };
```

Decisions (spec §7.3; positions are inferred starting values in the pad frame `fp(p, inland, lateral, hx, hz)` — adjust by screenshot, keep them in the landing clearing and on dry ground with `fitInland`):

- House: the `'concrete'` footprint, unchanged. `casaCortijo` takes a new last parameter `paint: 'eighties' | 'museum'`. In `'museum'`: walls `wall`; fascia `trim`; yard wall, its caps and all pillars `coral`; **no** striped awning and **no** red iron gate (the wire gate stays as the chain-link gate); the roof room stays.
- Burén: `fp(p, 5.5, up * 13.5, 0.9, 0.6)`. A masonry block 0.8 m high (`concrete`), a dark fire opening, and on top: a frame 0.35 × 0.45 m in `frame` colour (flat, no image), a vase with three sunflowers (`sunflower` discs on thin green stems), a candle whose flame is one small `glow` quad.
- Vivero: `fp(p, 4, up * 18, 2.5, 2)`. Two low wooden tables with 12–16 small pots; plants are simple green crossed quads or cones (`wood` builder, vertex colour).
- Container: `fp(p, 6.5, up * 20.5, 1.22, 3.05)`, 2.6 m high, `iron` builder in `container` colour, with a few ribs.
- Curb: a strip 0.15 m high, 0.2 m wide, `curb` yellow, along the street side of the yard wall for the wall's full length.
- Dirt: `stationLayout` adds `dirtOf` patches for the burén and the vivero.
- Glow level: `Infrastructure.tsx` calls `setGlow(smoothstep(12°, 0°, sunElevation))`-style (bright when the sun is low, 0 at midday). Take the sun from `useSun()`; pass it in as a prop from `World.tsx`.

- [ ] **Step 1: Failing tests**

```ts
// museum.test.ts
const y = museumYard(pad, 1, house, dry);
for (const f of [y.buren, y.vivero, y.container]) expect(corners(f).every(([x, z]) => dry(x, z))).toBe(true);
// no yard item overlaps the house footprint or another yard item (axis-aligned check in the pad frame)
const b = makeBuilders(); buildMuseumYard(b, y, () => 1); const parts = finish(b);
expect(parts.glow).toBeDefined(); expect(triangleCount(parts.glow!)).toBeLessThanOrEqual(8);          // the candle flame only
const tris = Object.values(parts).reduce((n, g) => n + triangleCount(g!), 0); expect(tris).toBeLessThanOrEqual(3500);
// station.test.ts
expect(stationLayout(pad, 'museum', true, 1, dry).yard).not.toBeNull();
expect(stationLayout(pad, 'concreteCanopy', true, 1, dry).yard).toBeNull();
// build.test.ts — add '1821' and '2024' to the era loop that asserts drawCalls ≤ LIMITS.drawCalls and triangles ≤ LIMITS.triangles;
// and: 2024's parts have no 'thatch'; the 2024 'sign' part is absent (no awning, no lettering).
// colour test in the style of src/ancon/vessels/steel.test.ts: the 2024 concrete part's mean colour is lighter than 1986's.
```

- [ ] **Step 2: Run; fail.** `npx vitest run src/infrastructure`
- [ ] **Step 3: Implement** `glow` (parts, materials, `setGlow`), `museum.ts`, the `paint` parameter, the layout and build wiring.
- [ ] **Step 4: `npx vitest run src/infrastructure` → PASS.**
- [ ] **Step 5: Art check.** Screenshot `?era=2024&cam=station&debug=1&freeze=1` and `?era=2024&cam=shore&freeze=1` (turned toward the house). Compare with the S6 exterior photo (white house, coral posts and wall, orange roof edge, yellow curb). Fix colours that read wrong at golden hour. Record any moved position in the rulings note.
- [ ] **Step 6: Commit** — `feat(infrastructure): the Casa Museo Cortijo look and its yard (2024)`

---

### Task 5: The memorial at the landing

**Files:**
- Create: `src/infrastructure/memorial.ts`, `src/infrastructure/memorial.test.ts`
- Modify: `src/infrastructure/build.ts`
- Test: `src/infrastructure/build.test.ts`

**Interfaces — Consumes:** `Builders` with `glow` (Task 4). **Produces:**

```ts
export function memorialFootprint(p: LandingPad, up: 1 | -1): Footprint;          // fp(p, 0.5, -up * 7, 2.2, 1.6): at the water's edge, downstream of the ramp
export function buildMemorial(b: Builders, f: Footprint, waterY: number, g: GroundAt): void;
export const MEMORIAL = { deck: 0.35, blue: 0x2f5f9e, car: 0x16171a, tail: 0x8b1e1a, post: 0x2a2622, orange: 0xd9552f, bulbs: 14 };
```

What it builds (spec §7.4, from S19): a blue platform 4.4 × 3.2 m, deck `MEMORIAL.deck` above the water; a plank walkway from the bank to the platform; a dark compact car body on it (a simple closed shell: body, cabin, four wheels; black with red tail lights; no interior); two dark posts 3.2 m tall at the platform's river-side corners, one with a frayed top; a sagging string between them with `MEMORIAL.bulbs` bulbs (each bulb a small `glow` octahedron, warm white `0xffe2a8`); two orange-red posts behind the car; one black-and-white striped pole 2.6 m, leaning about 12°. `build.ts` calls it when `infra.memorial.value` is true, with `waterY = 0`.

- [ ] **Step 1: Failing tests**

```ts
const b = makeBuilders(); buildMemorial(b, memorialFootprint(pad, 1), 0, () => 0.4); const parts = finish(b);
expect(triangleCount(parts.glow!)).toBe(MEMORIAL.bulbs * 8);
const all = Object.values(parts).reduce((n, g) => n + triangleCount(g!), 0); expect(all).toBeLessThanOrEqual(2500);
// bounding box of everything: min y ≥ -0.6 (hull under water), max y ≤ 3.8; x/z extent within 6 m of the footprint centre
// build.test.ts: buildInfrastructure for '2024' has a glow part; for '1986' it has none; LIMITS still hold for '2024'.
```

- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: `npx vitest run src/infrastructure` → PASS.**
- [ ] **Step 5: Art check** against S19 (`https://commons.wikimedia.org/wiki/File:2_Anc%C3%B3n_de_Lo%C3%ADza.jpg`): screenshot `?era=2024&cam=station&debug=1&freeze=1` and Shore. The bulbs glow at the default golden hour and do not bloom into blobs. If the platform sits in the ferry's berth, move it downstream and record it.
- [ ] **Step 6: Commit** — `feat(infrastructure): the memorial platform with string lights (2024)`

---

### Task 6: Present-day cars on the 2024 bridge

**Files:**
- Modify: `src/data/eras.ts` (`CarModel`), `src/traffic/models.ts`, `src/traffic/carKit.ts`, `src/traffic/TrafficSet.ts` (`CAR_KEYS` list), `src/traffic/plan.ts` (`PAINT`), `src/traffic/bridgeTraffic.ts`, `src/traffic/BridgeTrafficMesh.tsx`
- Test: `src/traffic/models.test.ts`, `src/traffic/carKit.test.ts`, `src/traffic/bridgeTraffic.test.ts`

**Interfaces — Produces:**

```ts
export type CarModel = /* existing */ | 'suv20' | 'hatch20';
// bridgeTraffic.ts
export function bridgeModels(eraYear: number): readonly CarModel[];   // ≥ 2000 → ['suv20', 'hatch20']; else BRIDGE_MODELS
export function bridgeCars(n: number, eraYear?: number): BridgeCar[]; // default 1986: output unchanged for the old eras
```

Dimensions (inferred, L): `suv20` length 4.4, width 1.82, height 1.65, wheelbase 2.66, wheelR 0.36; `hatch20` length 4.0, width 1.75, height 1.47, wheelbase 2.55, wheelR 0.32. Both use the `modern()` builder with new `SILHOUETTES` rows: high belt line, short hood, steep tail, `chrome: false`. `PAINT[2024]`: white, silver, grey, black, dark blue, red (`0xe8e8e6, 0xb9bcc0, 0x6c7075, 0x1b1c1f, 0x24395c, 0x9a2a25`). `BridgeTrafficMesh` passes `Number(era.id)`.

- [ ] **Step 1: Failing tests**

```ts
expect(bridgeModels(2024)).toEqual(['suv20', 'hatch20']); expect(bridgeModels(1986)).toEqual(BRIDGE_MODELS);
expect(bridgeCars(10)).toEqual(bridgeCars(10, 1986));                         // old eras unchanged
expect(new Set(bridgeCars(10, 2024).map((c) => c.model))).toEqual(new Set(['suv20', 'hatch20']));
// carKit.test.ts / models.test.ts: add both models to the loops that check DIMS, triangle budgets and that wheels touch the ground.
```

- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: `npx vitest run src/traffic` → PASS.**
- [ ] **Step 5: Look.** `?era=2024&cam=bridge&debug=1&freeze=1`: the cars read as present-day, not 1980s. `?era=1986&cam=bridge&debug=1&freeze=1`: unchanged.
- [ ] **Step 6: Commit** — `feat(traffic): present-day cars on the 2024 bridge`

---

### Task 7: The neighbours at the museum gate

**Files:**
- Create: `src/community/neighbours.ts`, `src/community/neighbours.test.ts`, `src/community/Neighbours.tsx`
- Modify: `src/quality.ts`, `src/scene/World.tsx`, `src/infrastructure/build.ts` (export what is needed to get the station layout without building twice)
- Test: `src/quality.test.ts`

**Interfaces — Produces:**

```ts
// quality.ts
interface QualitySettings { /* existing */ community: { neighbours: number } }   // high 8, medium 6, low 4
// neighbours.ts
export interface Neighbour { x: number; z: number; yaw: number; look: FigureLook; phase: number }
export function neighbourSpots(house: Footprint, zs: 1 | -1, n: number, seed: number): Neighbour[];
```

Decisions (spec §7.3): the group stands on the street in front of the yard wall, 1.2–4 m out from it, spread along 6 m centred on the gate; nobody closer than 0.7 m to another; most face the house, two or three face each other. Looks: `dressFigure('modern', seed + i, female)`, about half women. Pose: `poseFigure` with kind `'stand'`; a slow weight shift (each figure's `phase`, period 5–8 s, amplitude small); frozen → no motion. `Neighbours.tsx` owns one `FigureBatch` and one `createFigureMaterial()`, mounted by `World.tsx` only when `era.infrastructure.station.value === 'museum'`; it disposes both on unmount. Shadows as the crew's.

- [ ] **Step 1: Failing tests**

```ts
const ns = neighbourSpots(house, 1, 8, 7);
expect(ns).toHaveLength(8);
for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) expect(Math.hypot(ns[i].x - ns[j].x, ns[i].z - ns[j].z)).toBeGreaterThanOrEqual(0.7);
// every spot is outside the house footprint (incl. yard) and within 5 m of its street side
expect(neighbourSpots(house, 1, 8, 7)).toEqual(ns);                    // deterministic
expect(neighbourSpots(house, 1, 4, 7)).toEqual(ns.slice(0, 4));        // lower tiers show a subset, nobody moves
// quality.test.ts
expect([QUALITY.high, QUALITY.medium, QUALITY.low].map((q) => q.community.neighbours)).toEqual([8, 6, 4]);
```

- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: `npx vitest run src/community src/quality.test.ts` → PASS.**
- [ ] **Step 5: Look.** Shore in 2024, turned to the house: a warm small crowd; feet on the ground; nobody inside a wall. In 1986 no neighbours exist.
- [ ] **Step 6: Commit** — `feat(community): neighbours at the museum gate (2024)`

---

### Task 8: The memory ferry

**Files:**
- Create: `src/ancon/memory.ts`, `src/ancon/memory.test.ts`
- Modify: `src/ancon/Ancon.tsx`, `src/ancon/crew.ts`, `src/ancon/CrewSet.ts`, `src/ancon/RopeSet.ts`, `src/fauna/site.ts`, `src/fauna/waders.ts`, `src/fauna/Fauna.tsx`, `src/fauna/testing.ts`, `src/sound/events.ts`, `src/sound/rig.ts`
- Test: `src/ancon/crew.test.ts`, `src/ancon/CrewSet.test.ts`, `src/ancon/RopeSet.test.ts`, `src/fauna/waders.test.ts`, `src/sound/events.test.ts`, `tests/e2e/leak.spec.ts`, `tests/e2e/world.spec.ts`

**Interfaces — Consumes:** `VesselSpec.memory` (Task 1). **Produces:**

```ts
// src/ancon/memory.ts
export const MEMORY = { opacity: 0.5, rideFloor: 0.25, gold: 0xf2c46b, glow: 0.35, fadeS: 3 };
/** 0..1. 1 while under way; eases to `floor` over the first fadeS seconds of unload; back to 1 over the last fadeS seconds of load. */
export function memoryFade(st: CrossingState, T: CrossingTimings, riding: boolean, reduced: boolean): number;   // floor = riding ? rideFloor : 0; reduced → 1
export interface MemoryLook { setFade(fade: number): void; dispose(): void }
/** Turns materials into the memory look in place: alphaHash, not transparent, gold emissive × MEMORY.glow. setFade sets opacity = fade × MEMORY.opacity; fade 0 hides them. */
export function applyMemoryLook(mats: readonly THREE.Material[]): MemoryLook;
// CrewSet, RopeSet
get materials(): THREE.Material[];
// fauna/site.ts
export interface FaunaWorld { site: FaunaSite; T: CrossingTimings; moored: boolean; quiet: boolean }   // quiet: the ferry flushes no birds
// sound/events.ts
export interface FerrySpec { propulsion: Propulsion; moored: boolean; memory: boolean }
```

Decisions (spec §7.5):

- `Ancon.tsx`, when `spec.memory`: the hull meshes use **clones** of `vesselMaterials()` (never the shared ones); `applyMemoryLook` runs on those clones plus `crew.materials` and `ropes.materials`; every mesh of the ferry has `castShadow = false`; each frame it calls `look.setFade(memoryFade(...))` and `clearWakeUniforms()` instead of `updateWakeUniforms`; the look and the clones are disposed on unmount. `riding` = the store's `camera === 'ride'`; `reduced` = `prefersReducedMotion()`.
- `crew.ts`: with `spec.memory`, a passenger's frame is always "standing at the spot" (no boarding walk, no leaving walk, never ashore).
- `waders.ts`: the flush condition becomes `s.flush && !w.moored && !w.quiet`. `Fauna.tsx` passes `quiet: spec.memory`.
- `events.ts`: `ferryEvents` returns nothing when `s.memory` (as it does for `moored`). `rig.ts` copies `memory` into its spec. With no flush there is no flap sound.
- The reflection keeps the ferry (no change). If it looks wrong, drop it there and write a ruling.

- [ ] **Step 1: Failing unit tests**

```ts
// memory.test.ts — build states with crossingState(clock, createCrossingState(), T), T = eraTimings(getEra('2024'))
expect(memoryFade(mid-crossing state, T, false, false)).toBe(1);
expect(memoryFade(state at unload + MEMORY.fadeS + 0.1, T, false, false)).toBe(0);
expect(memoryFade(same state, T, true, false)).toBe(MEMORY.rideFloor);
expect(memoryFade(same state, T, false, true)).toBe(1);                          // reduced motion: steady
// monotonic: sample unload start → +fadeS in 10 steps: non-increasing from 1 to 0; load end − fadeS → load end: non-decreasing to 1
const m = new THREE.MeshStandardMaterial({ color: 0x808080 }), look = applyMemoryLook([m]);
expect([m.alphaHash, m.transparent, m.emissive.getHex()]).toEqual([true, false, MEMORY.gold]);
look.setFade(1); expect(m.opacity).toBeCloseTo(MEMORY.opacity); expect(m.visible).toBe(true);
look.setFade(0); expect(m.visible).toBe(false);
// crew.test.ts: for '2024', every passenger's actorFrame position equals its spot at 20 clock samples across load, crossing and unload; `ashore` never true.
// crew.test.ts: for '1975' the existing boarding tests still pass (unchanged behaviour).
// waders.test.ts: worldFor('2024') with quiet true → no wader is in flight at any of 200 clock samples; worldFor('1975') still flushes.
// events.test.ts: ferryEvents(prev, cur, { propulsion: 'ropes', moored: false, memory: true }, []) → [].
// CrewSet.test.ts / RopeSet.test.ts: `.materials` is non-empty and every entry is a THREE.Material.
```

- [ ] **Step 2: Run; fail.** `npx vitest run src/ancon src/fauna src/sound`
- [ ] **Step 3: Implement** in the order: `memory.ts`; `materials` getters; `crew.ts`; fauna `quiet`; sound `memory`; `Ancon.tsx` wiring.
- [ ] **Step 4: `npm run test` → PASS.**
- [ ] **Step 5: e2e (Review Focus 3 and 4).** In `tests/e2e/leak.spec.ts` set `ERAS` to all ten ids, so the cycle passes through 2024 and 1821. Add to `tests/e2e/world.spec.ts`:

```ts
test('2024 with ?ancon=0: no ferry, no errors, the memorial still builds', async ({ page }) => {
  // collect pageerror + console errors as views.spec.ts does
  await page.goto('?era=2024&ancon=0&cam=ride&freeze=1&q=low'); /* wait ready */
  expect(errors).toEqual([]);
});
```

Run: `npx playwright test tests/e2e/leak.spec.ts tests/e2e/world.spec.ts -g "2024|leak"` → PASS.

- [ ] **Step 6: Look.** `?era=2024` in Ride, Shore, Sky, at golden hour and at `&t=12`: the ferry reads as light, not as a solid boat, at first glance; the far bank shows through it; no shadow, no wake; it is gone at the bank in Shore and faint under the rider in Ride. Check the dither against SMAA, the grain and AO (`src/scene/post/opaqueAO.ts`): no crawling noise, no dark AO halo. Tune `MEMORY` values; record them in the rulings note. `?era=1975`: unchanged.
- [ ] **Step 7: Commit** — `feat(ancon): the golden memory ferry (2024)`

---

### Task 9: The sketch opening (1821)

**Files:**
- Create: `src/scene/post/sketchClock.ts`, `src/scene/post/sketchClock.test.ts`, `src/scene/post/SketchEffect.ts`, `src/scene/post/SketchEffect.test.ts`
- Modify: `src/scene/post/Post.tsx`, `src/scene/World.tsx`, `src/state/url.ts`, `src/state/store.ts`, `src/scene/QualityGovernor.tsx`, `src/quality.ts`
- Test: `src/state/url.test.ts`, `src/quality.test.ts`, `tests/e2e/world.spec.ts`

**Interfaces — Produces:**

```ts
// sketchClock.ts
export const SKETCH = { hold: 0.6, fade: 4.4 };                       // seconds: full sketch, then the wash-in; 5 s in all
export function sketchAmountAt(t: number): number;                    // 1 for t ≤ hold; smoothstep down; 0 for t ≥ hold + fade
export class SketchClock {
  amount: number;                                                      // 0 = normal look
  get active(): boolean;                                               // amount > 0 and playing
  arm(): void;                                                         // 1821 is now the era: amount = 1, waiting
  tick(dt: number, covered: boolean): void;                            // covered = the dip still hides the scene or the scene is not ready: stay at 1
  cancel(): void;                                                      // left 1821: amount = 0, idle
}
export const sketchClock: SketchClock;
// SketchEffect.ts
export class SketchEffect extends Effect { constructor(camera: THREE.Camera, lines: boolean); setAmount(a: number): void }
// url.ts / store.ts
interface UrlState { /* existing */ sketch?: number }                 // ?sketch=0..1, pins the amount (dev, tests)
// quality.ts
interface QualitySettings { /* existing */ sketchLines: boolean }     // true on all three tiers to start
```

Decisions (spec §6.3):

- `Post` gets `sketch: boolean` (= era is 1821) and `sketchLines: boolean`. When `sketch` is true it adds one `SketchEffect` after `ToneMapping` and before `Vignette`; when false the effect is not in the chain. A `useFrame` in `Post` sets `effect.setAmount(pinned ?? sketchClock.amount)`.
- Driver (in `Post` or a small component beside it): on era → 1821, `sketchClock.arm()`; each frame `tick(dt, eraDip.opacity() > 0 || !window.__ANCON_READY__)`; on era ≠ 1821 or unmount, `cancel()`. Reduced motion: never arm. `frozen`: never arm; the amount is `store.sketch ?? 0`.
- Shader: paper = warm tint `vec3(0.93, 0.88, 0.76)` with a little grain from one hash (no noise texture); ink = dark brown lines where depth or luma changes sharply (the effect declares the depth attribute); output = `mix(scene, paper × ink, amount)`, with the scene's colour coming in pale first. With `lines` false, skip the edge samples (paper wash and fade only).
- `QualityGovernor.tsx`: `paused` also when `sketchClock.active`.

- [ ] **Step 1: Failing tests (Review Focus 1 and 5)**

```ts
// sketchClock.test.ts
expect(sketchAmountAt(0)).toBe(1); expect(sketchAmountAt(SKETCH.hold)).toBe(1);
expect(sketchAmountAt(SKETCH.hold + SKETCH.fade)).toBe(0); expect(sketchAmountAt(99)).toBe(0);
// non-increasing over 50 samples from 0 to 5 s
const c = new SketchClock(); expect(c.amount).toBe(0); expect(c.active).toBe(false);
c.arm(); expect(c.amount).toBe(1);
c.tick(3, true); expect(c.amount).toBe(1);                              // covered by the dip: it waits
c.tick(2, false); expect(c.amount).toBeGreaterThan(0); expect(c.amount).toBeLessThan(1); expect(c.active).toBe(true);
c.cancel(); expect(c.amount).toBe(0); expect(c.active).toBe(false);     // left 1821 mid-sketch: nothing stays behind
c.arm(); c.tick(0.1, false); expect(c.amount).toBe(1);                  // coming back starts again from the top
c.tick(10, false); expect(c.amount).toBe(0); expect(c.active).toBe(false);
// url.test.ts
expect(parseUrlState('?sketch=0.5').sketch).toBe(0.5); expect(parseUrlState('?sketch=1').sketch).toBe(1);
for (const bad of ['abc', '-1', '2', '']) expect(parseUrlState(`?sketch=${bad}`).sketch).toBeUndefined();
// SketchEffect.test.ts
const e = new SketchEffect(new THREE.PerspectiveCamera(), true); e.setAmount(0.4);
expect(e.uniforms.get('uAmount')!.value).toBe(0.4);
// quality.test.ts
expect([QUALITY.high, QUALITY.medium, QUALITY.low].every((q) => typeof q.sketchLines === 'boolean')).toBe(true);
```

- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: `npm run test` → PASS.**
- [ ] **Step 5: e2e.** In `tests/e2e/world.spec.ts`: `?era=1821&freeze=1&sketch=1`, `&sketch=0.5`, and no `sketch` load with no console error and produce three different screenshots (compare pixel means: sketch=1 is brighter and less saturated than sketch=0). `?era=1840&freeze=1&sketch=1` equals `?era=1840&freeze=1` (the effect does not exist outside 1821).
- [ ] **Step 6: Look and feel, live.** Step 1840 → 1821 with the keyboard: the dip opens on ink and paper, then colour comes in; no hitch at the start or the end. Step away at 2 s and back: clean. Turn on "reduce motion" in the OS: 1821 shows in colour at once. With `?q=medium` and `?q=low` and `?fps=1`: note the fps during the sketch. If a tier drops under 30, set its `sketchLines` to `false` and note it in the rulings.
- [ ] **Step 7: Commit** — `feat(post): the ink-sketch opening for 1821`

---

### Task 10: Snapshots and docs

**Files:**
- Modify: `tests/e2e/world.spec.ts` (shot list), `tests/e2e/panel.spec.ts`, `tests/e2e/a11y.spec.ts`, `PRODUCT.md`, `README.md`
- Create: `tests/snapshots/story-chapters/` (via the shot list), `docs/superpowers/notes/story-chapters-rulings.md`

- [ ] **Step 1: Shots.** Add to the shot list, following its existing entries: `1821` × `ride`, `shore`, `sky` (plus `sketch=1` and `sketch=0.5` in `ride`); `2024` × `ride` (mid-crossing), `shore` (ferry mid-river), `sky`, `station`, `bridge`. Output folder `tests/snapshots/story-chapters/`.
- [ ] **Step 2: Panel and a11y.** `panel.spec.ts`: in 2024 the first fact contains "memory" (en) / "recuerdo" (es) and carries the Inferred tag. `a11y.spec.ts`: run its checks in `?era=1821` and `?era=2024` too. One new test loads each new chapter in Ride, Shore and Sky with `&lang=es` and with `&lang=en` (`&freeze=1&q=low`) and expects no console error and the era label in that language on the title card.
- [ ] **Step 3: Docs.** `PRODUCT.md`: "one of eight eras (1840–1986)" → ten eras (1821–2024), and one sentence each on the sketch opening and the memory ferry as disclosed devices. `README.md`: the era list, if it has one. Write the rulings note: every value tuned by eye, every moved position, tier decisions, anything cut.
- [ ] **Step 4: Commit** — `test, docs: story chapters snapshots, panel checks and notes`

---

### Task 11: Whole-branch checks

- [ ] **Step 1: Unit and build.** `npm run test && npm run build` → PASS.
- [ ] **Step 2: Full e2e.** `npm run e2e:fast` (about 39 minutes; run it in the background). Expected: PASS. Old-era snapshots change only in the timeline strip (two more marks) and the 1840 span text; any other diff in an old era is a bug.
- [ ] **Step 3: Frame rate, old eras.** Build and preview each side (`npm run build && npm run preview`), then paired runs, three each, alternating base (`load-speed` tip) and branch:

```bash
node scripts/dev/perf.mjs "?era=1975&cam=ride&q=high" 10
node scripts/dev/perf.mjs "?era=1840&cam=shore&q=high" 10
node scripts/dev/perf.mjs "?era=1986&cam=ride&q=high" 10
```

Expected: branch fps within 5 % of base for each. Then the new chapters, for the record: `?era=1821&cam=ride&q=medium&sketch=1`, `?era=2024&cam=ride&q=medium`, and both at `q=low`. Put the table in the rulings note.

- [ ] **Step 4: Art pass.** Put side by side: the museum shots and the S6 photos; the memorial shot and S19. List what differs; fix what is cheap; note the rest.
- [ ] **Step 5: Anti-goals, one by one** (spec §2): the memory ferry does not read as real; the sketch does not copy Plée; no likeness; 2024 does not look abandoned; old eras unchanged. Write one line each in the rulings note.
- [ ] **Step 6: Hand to the user.** Give the user the two URLs to open on the laptop and on the iPhone 16 Pro (`?era=1821`, `?era=2024`, with `&fps=1`). Done only when the user approves both chapters and the phone holds ≥ 30 fps. Do not merge, push or open a PR until asked.
