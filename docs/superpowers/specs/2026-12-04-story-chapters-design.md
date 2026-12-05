# Story chapters — 1821 "The first drawing" and 2024 "Living memory" (draft, not yet approved)

Parent spec: [`2026-09-26-ancon-loiza-design.md`](2026-09-26-ancon-loiza-design.md). Last shipped look work:
[`2026-09-30-phase-6a-design.md`](2026-09-30-phase-6a-design.md) and the station photos
([`../notes/station-photos-rulings.md`](../notes/station-photos-rulings.md)).

## 1. Intent

The user wants the sim to tell the whole story: "from the beginnings, when [a] French cartographer mapped the area,
to now, the museum and the collective memory shared by the community", with "nostalgia and joy, preserving
historical facts".

Today the sim starts at the 1840 era and stops at the 1986 bridge. This job adds one chapter at each end. It is job 1
of 3 ("Story first", user, 2026-12-04). Job 2 (rounder models) and job 3 (soft era changes, smooth camera) follow
and are **not** in this doc.

User rulings so far:

- **Story first**, then look, then motion.
- **Today chapter: yes to the memory ferry** (a golden, see-through ferry, labelled as a memory).
- **Use the Archivo Negro photos of the place today** for the today chapter.
- **The old bar and the steel canopy are gone today** (user, 2026-12-05). The 2024 chapter does not show them.

Not yet ruled by the user (my proposals, marked "my call" below): the ink-sketch opening for 1821; that the
"French cartographer" is Auguste Plée; everything in §9.

## 2. Goals, non-goals, anti-goals

**Goals**

- Two new chapters on the timeline: **1821** before 1840, **2024** after 1986. Ten chapters in all.
- Each new chapter works like the other eight: 3 views (Ride, Shore, Sky), Spanish and English, phones, facts with
  sources, URL (`?era=1821`, `?era=2024`), keyboard, screen reader announcement.
- 1821 feels like the first record of the place. 2024 feels warm: a living community place, not a ruin.
- Every new claim shows its source. Every guess is marked inferred. The memory ferry and the sketch look are
  disclosed as our devices.

**Non-goals (later jobs or never)**

- Rounder cars, people, ferry, houses; a better Sky view (job 2).
- Soft era changes; smooth camera moves; an auto-play story tour (job 3).
- The museum interior. New sound recordings. A chapter for the hurricanes (1989, 2017). The planned new barge
  (not built; it stays a fact in the panel).
- Changing the default era (`DEFAULT_ERA` stays `'1975'`).

**Anti-goals (a failure even if it works)**

- The memory ferry reads as a real 2024 boat.
- The 1821 sketch reads as Plée's own drawing, or copies it.
- A figure or portrait that looks like a real, living person.
- The today chapter looks sad or abandoned.
- The eight old eras lose frame rate or change their look.

## 3. Constraints

- **Stack as is.** All models stay code-made. No model files, no new dependencies.
- **Frame rate.** The eight old eras stay within 5 % (paired runs, `scripts/dev/perf.mjs`, desktop Chromium). They must not pay for
  the new code: the sketch effect and the memory materials are not mounted outside their chapter. The two new
  chapters hold ≥ 30 fps on a phone. As in phase 7a, the test phone is the user's iPhone 16 Pro: the builder
  gets as close as desktop tools allow (`?q=medium`, `?q=low`, `?fps=1`), and the user checks both chapters on
  the phone before sign-off. Keep shader noise calls few.
- **Only what is framed.** Build only what the three views can show. The visitor can turn 360° in Shore, so the
  museum house and its yard, upstream of the ramp, are in frame.
- **Budgets.** `LIMITS` in `src/infrastructure/build.ts` (12 draw calls, 40 000 triangles) hold for 2024 with the
  museum, yard and memorial. If they cannot, the builder writes a ruling and raises them with a reason.
- **Sources.** Rules of `PRODUCT.md`: Spanish first; every claim shows its source; inference is labelled; respect
  for the family and the community.
- **Era ids stay numeric strings.** `Number(era.id)` places the mark on the timeline, drives the counting year in
  `EraDip.tsx` and seeds the crew.
- **Sound taste.** Minimal mix. No new clips.

## 4. Approaches

Three ways to add the chapters were considered.

| | What | Trade-off |
| --- | --- | --- |
| **A. Two full eras** (picked) | `'1821'` and `'2024'` become real `EraId`s with a row in every era table. Two small new devices hang off them: the sketch opening and the memory ferry. | Most work. Touches every `Record<EraId, …>` table and many tests. But the timeline, URL, facts panel, dip, sound and cameras all work with no special cases, and each chapter can differ from its neighbour where the facts differ. |
| B. Modes of the neighbours | 1821 = the 1840 scene with a sketch filter. 2024 = the 1986 scene with an overlay and a ghost. No new era rows. | Cheap. But wrong on screen: 1821 has no official ancón and no shore rope (that is the 1840s Lombera plan); 2024 has the museum paint, no barge, the memorial, 38 more years. The facts panel would have to share rows too. |
| C. Story cards | An HTML card with text and an image before 1840 and after 1986. | Cheapest. Breaks "the scene leads" (`PRODUCT.md`). No ride, no views. Does not give the nostalgia the user asked for. |

The user talks about outcomes and left the "how" to me. **A is picked** because it is the only one where what is
on screen can be true to each date.

## 5. Shared changes (both chapters)

### 5.1 Era data

`src/data/eras.ts`:

- `EraId` gains `'1821'` and `'2024'`. `ERAS` order: 1821, 1840, …, 1986, 2024.
- Every table (`VEG`, `LAND`, `LOAD`, `ANCON`, `INFRA`, `TOWN`) gains both rows. So does `DOCK_STOPS` in
  `src/traffic/dockStops.ts` (it must equal what `eraTimings` computes; `dockStops.test.ts` checks this), and `FACTS`.
- The 1840 era's `years` change from "1820s–1890s" to **"1824–1890s"** (es: "1824–década de 1890"), because 1821
  now has its own chapter and the official ancón dates from 1824 [S3]. (My call.)

### 5.2 Timeline

`src/ui/timelineLayout.ts`: `TIMELINE.to` becomes `2024` (`from` stays 1820). The line stays true-scale, so the
38-year gap after 1986 shows. Ten marks. Decade ticks run to 2020. Labels stay ≥ 44 px touch targets and never
overlap; the two-row layout and the phone scroll strip already handle this, and the builder checks it at 375 px.
The `data-edge` rule (first two, last two marks) stays.

### 5.3 Facts

`src/data/facts.ts`. All text is bilingual, Spanish first. Moves:

- The Plée fact moves from `'1840'` to `'1821'`.
- The "Hoy el Colectivo…" fact and the 2026 manatee fact move from `'1986'` to `'2024'`. `'1986'` keeps the
  bridge, La Paseadora (1987) and the hurricane that took the barge.

New facts are listed per chapter in §6.4 and §7.6. Before any new fact ships, the builder checks it against its
source and records the check in `docs/superpowers/notes/story-chapters-factcheck.md` (the project's usual
fact-check note). A fact that the source does not support is cut or marked inferred.

### 5.4 Docs

`PRODUCT.md` says "eight eras (1840–1986)": update to ten (1821–2024). Update `README.md` if it lists the eras.
Rulings made while building go in `docs/superpowers/notes/story-chapters-rulings.md`.

## 6. Chapter 1821 — "El primer dibujo" / "The first drawing"

`id: '1821'`, `years: '1821–1823'`, `date: '1822-03-15'` (the day is inferred; any dry-season day).

### 6.1 Who drew it (fact note)

The user said "French cartographer". The research names **Auguste Plée**, who drew the river mouth in 1821–1823
with a craft crossing under a pole; the original is at the Muséum d'Histoire Naturelle, Paris [S3, H]. The maps of
the area in the research are Spanish (Surville 1775, Tomás López 1791) [S3]. So the chapter is about Plée's
drawing. I told the user this and got no correction. What Plée was (naturalist, traveller, map maker) is **not**
in the project's research: the builder checks S3 (and adds a source if needed) before the panel calls him
anything more than "Auguste Plée". If the user names a different person, this section changes.

### 6.2 The scene (data row)

All values are inferred (L) except where noted.

| Field | Value | Why |
| --- | --- | --- |
| River | `PRE_DAM` | Before the 1950s dam, as 1840. |
| Vegetation | Coconut 0.3, casuarina 0, almendro 0.2; the rest as 1840 | A little wilder than 1840. |
| Landscape | Cane 0.4, no coconut farm blocks, full-grown wild palms | Less cane than 1840. |
| Road, landing | Sand; bare bank | As 1840. |
| Station | **New look `'none'`**: no building, only the trodden patch of dirt at the bank | The official *ancón de pasaje* was ordered in 1824 [S3]. Before it we show no station. |
| Town | `houseShare` 0.2, all thatch | Slightly smaller than 1840. |
| Vessel | `timberBarge`, 7 m × 2.8 m, freeboard 0.15 | Smaller than 1840's 8 × 3. |
| Crew | **One man with a pole**, no helmsman | Plée shows the craft with a pole [S3]: existence H, count L. |
| Shore rope | No | The rope is from the 1840s Lombera plan [S3]. |
| Passengers, load | 2 walkers; legs alternate "walkers only" and "a led horse" | Inferred from function. No cart: the craft is small. |
| Clothing | `colonial` | As 1840. |

The builder confirms that the timber barge, crew and docking code accept one poler and no helmsman (1840 uses two
plus a helmsman) and fixes what does not.

### 6.3 The sketch opening (my call; the user has not objected)

When the visitor arrives at 1821, the scene first shows as **dark ink lines on warm paper**. Over about 5 seconds
the colour washes in, and the scene ends in the normal look of the sim. It plays once per arrival (each time the
era becomes 1821, and on a first load at `?era=1821`). It starts when the dip opens, so the visitor sees the
start.

```
t = 0 s          t ≈ 2.5 s            t ≈ 5 s
┌────────────┐   ┌────────────┐   ┌────────────┐
│ paper, ink │ → │ ink + pale │ → │ full colour│
│ lines only │   │ colour     │   │ (normal)   │
└────────────┘   └────────────┘   └────────────┘
```

Rules:

- It is **our** scene drawn in a sketch style. It does not copy Plée's drawing. The panel says so (§6.4).
- **Reduced motion:** no animation; the scene shows in normal colour at once.
- **Frozen (`?freeze=1`):** the sketch amount is fixed at 0 so old snapshots stay stable. A dev URL parameter
  (`?sketch=0..1`) pins the amount for screenshots and tests.
- **Where:** one new post effect (`SketchEffect`) in the chain of `src/scene/post/Post.tsx`, with one `amount`
  value (1 = sketch, 0 = normal). Lines come from edges in depth and brightness; paper is a warm tint with a
  little grain.
- It is mounted only in the 1821 chapter. The eight old eras and 2024 do not carry it.
- No visible hitch when it starts or ends (shader compile happens behind the dip).
- **Tiers (builder check, my call).** iPhones start on Medium (`detectQuality()` in `src/quality.ts`), so the
  phone target applies to Medium and Low. On either tier, if the ink lines cannot hold 30 fps, that tier shows
  only the paper wash and the colour fade, with no lines.
- **The quality governor pauses while the sketch plays**, and for its usual settle time after. A 5-second effect
  must not push a phone down a tier for the rest of the visit.

Left to the builder: the edge method, the number of samples, its place in the effect order, the exact timing
curve, paper colour and grain.

### 6.4 Facts for 1821

- (moved) Plée drew the river mouth around 1821–1823; a craft crosses the river; original in Paris. [S3]
- A 1775 map (Surville) shows Loíza as a growing settlement. [S3]
- A 1791 map (Tomás López) shows a coast road from Cangrejos that crosses the river to Loíza. [S3]
- The crossing is older than the official ferry: the governor's order came in 1824. [S3] (inferred wording: "so
  people already crossed here")
- Disclosure, marked inferred: "This chapter opens as a pen sketch. It is our scene in a sketch style, not
  Plée's drawing. The barge, the poler and the bank are our reconstruction."

Summary line (`Era.summary`: data only, not shown on screen): "Before the official ferry. Around 1821–1823 Auguste Plée draws the river mouth,
with a small craft poled across." [S3]

## 7. Chapter 2024 — "La memoria viva" / "Living memory"

`id: '2024'`, `years: '2019–hoy'` / `'2019–today'`, `date: '2024-06-26'` (the day the Casa Museo Cortijo opened
[S6]; it sets the sun).

### 7.1 Photo sources

- **S6** (Archivo Negro, museum opening, 26 June 2024): the museum house outside, the burén, the yard, the
  neighbours at the door.
- **S19** (Wikimedia Commons, "2 Ancón de Loíza.jpg", 5 June 2026): the memorial platform at the old landing.
- **S19b**: dense green bank across the river.
- S9 (the Colectivo's site) was closed for a redesign on 2026-12-04 and gave no photos.

### 7.2 The real place (data row)

| Field | Value | Source |
| --- | --- | --- |
| River, plants, landscape | As 1986 | S19b for the dense bank (visual). Inferred that little changed. |
| Road, landing | Asphalt; the concrete ramp | Inferred (L): the ramp is not in the photos. |
| Bridge | `open`, with traffic | S1, S27. |
| Station | **New look `'museum'`** (§7.3) | S6. |
| Neighbour's house | Gone | As 1986. |
| Memorial | **New field `memorial: true`** (§7.4), false in all other eras | S19 (M: what it is, is our reading). |
| Town | All lots, concrete share 0.85, no thatch | Inferred (L). |
| Bridge cars | At least one present-day body shape (a small SUV or hatchback) so the bridge does not show only 1980s cars. Built with the existing car kit. | Inferred (L). Job 2 rounds all cars later. |

### 7.3 The museum (`StationLook: 'museum'`)

The Casa Cortijo of 1975–86 already stands in the scene (`casaCortijo()` in `src/infrastructure/station.ts`),
upstream of the ramp. In 2024 the same house shows in its museum paint [S6, visual M]:

- White walls. Coral-orange posts. A low coral-orange yard wall. An orange roof edge.
- Louvred (slat) windows. A porch. A chain-link gate. A yellow curb along the street.
- The shape stays as in 1986. S6 says the floor shows the family's expansions, but gives no new outline.

In the yard [S6]:

- **The burén**: a low masonry hearth. On it: a framed portrait, a vase of sunflowers, a lit candle. The frame
  holds a plain warm tone, **no face**. The candle may glow softly.
- **The vivero** (plant nursery): a few rows of potted plants. Existence H [S6]; its look and place are inferred.
- **A red shipping container** behind the burén (visual, M).
- Where each yard item stands is inferred (L): S6 does not show a plan. Keep them where Shore and Ride can see
  them.

**Neighbours.** A small group of people stands at the museum gate on the street, as in the opening-day photo
[S6, H that a crowd gathered that day]. About 8 on High, fewer on lower tiers. They stand and shift a little;
they do not walk. Generic figures in today's clothes (the `modern` clothing set is enough), built with the
existing figure batch (`src/people/`). No figure stands for a real person.

**The old bar and the steel canopy are gone** (user ruling, 2026-12-05; no photo we have shows that spot today).
The `'museum'` look builds the house and its yard only: no `bar()`, no `canopy()`, no El Ancón sign, no
"PASEOS FINES DE SEMANA" board. In `station.ts` the bar, the canopy and the street's dirt patches hang off the
same branch of `stationLayout()`, and the Shore eye stands at the top of the ramp where the canopy's posts were;
the builder gives `'museum'` its own layout. What covers the bar's old ground (bare bank, grass, trees) is
inferred (L); the 2026 photo shows trees at the water's edge [S19]. With both gone, the museum, the neighbours,
the memorial and its lights must carry the Shore view so it does not read as abandoned (an anti-goal). The panel
does not say when or why they went: we have no source for that.

### 7.4 The memorial at the landing (S19)

The June 2026 photo shows, at the water's edge of the old landing:

- A small, low, blue platform, afloat or on the bank edge, with a plank walkway from the bank.
- On it, a dark compact car body (black, 1990s shape).
- Two dark posts with a string of festoon lights between them. Orange-red posts stand behind the car.
- A black-and-white striped pole, leaning.

Build it as a **static prop in `Infrastructure`** (not as the era's vessel; §7.5 says why). Place it beside the
ramp, as in the photo, clear of the berth where possible. The festoon bulbs glow when the sun is low (the
default time is golden hour). What the installation is (a memorial or art piece) is our reading: mark it
inferred in the panel.

### 7.5 The memory ferry

**What the visitor sees.** A wooden ferry made of soft gold light crosses the river on its two ropes. Three men
haul it. A few passengers stand on deck. You can see the water and the far bank through it. It casts no shadow
and leaves no wake. At each bank it fades away; when it leaves again it fades back in. In Ride view the visitor
stands on it, and it never fades out fully there.

**Which ferry (my call).** The 1960s–70s wooden platform (the `'1975'` vessel: `woodPlatform`, 17 m × 6.6 m,
ropes, crew 3, 7 passengers), with **no cars**. Reason: it is the "weekend outings" ferry that most living
visitors remember, and its shape differs from the steel barge that the visitor has just seen moored in 1986.
The alternative is the 1984 steel barge with the anconera hauling alone.

**Data.** The `'2024'` `ancon` row copies the 1975 vessel values (same sources), with `load: []` (so `eraTimings` gives
it the short dock stops of an empty ferry, as 1986), and one new field **`memory: Sourced<boolean>`**: `true` only in 2024, no sources, `inferred: true`.
It is false in every other era. The facts panel and the tests read it; it is how the data says "this ferry is
not a claim about 2024".

**Why the memorial is not the vessel.** `Ancon.tsx` drives shared, single values each frame (the vessel pose,
the ride camera, the wake). Only one `Ancon` can run. The memory ferry needs the crossing clock and the Ride
view, so it is the `Ancon`; the memorial is static and goes in `Infrastructure`.

**Look rules.**

- Every part is in the memory look: hull, aprons, ropes and rope posts, crew, passengers.
- Warm gold tint with a soft glow; about half see-through.
- No shadow casting. No wake (the wake uniforms stay cleared). No effect on the water.
- One shared fade value drives all memory materials. It eases to 0 while docked and back up on departure. In
  Ride view its floor is about 0.25.
- The memory materials are made only in 2024. The shared vessel, rope and figure materials of the old eras do
  not change.
- Reduced motion: the fade does not animate (steady, see-through); the ferry still crosses, as in every era.

**Recommended method (builder may change it):** dithered ("screen-door" / alpha-hash) opacity on otherwise
opaque materials, not true transparency. It needs no sorting against the water and its reflections, and stays
cheap. The builder checks it against SMAA, the film grain and the AO pass (`opaqueAO.ts`).

**Sound.** The memory ferry is silent: no rope, pole, deck or engine voices in 2024. The river, the birds and
the bridge traffic play as in 1986. (My call, from the "minimal mix" taste.)

**Honesty (builder check, my call).** `Era.summary` is never shown on screen (only a test reads it) and the
facts panel is closed until the visitor opens it. So the label must also be on screen:

- A new optional field on `Era`, **`note?: Bilingual`**. Only `'2024'` has one: es "La barcaza dorada es un
  recuerdo." / en "The golden ferry is a memory."
- `src/ui/TitleCard.tsx` (bottom left, always visible) shows the note as one small line under the era's name and
  span. It must fit at 375 px and must not cover the timeline. Screen readers hear it with the era announcement
  (`EraAnnouncer` in `src/ui/EraDip.tsx`).
- The first fact in the 2024 panel says the same in full (§7.6).
- 1821 gets no on-screen note: after 5 seconds it looks like every other era. Its disclosure is the panel fact
  (§6.4).

**Other effects on the real scene (builder check, my calls).**

- The memory ferry does **not** flush the wading birds at the landings, so no wing-flap sound either.
- Its passengers **stay aboard**. Nobody walks off onto the real street and nobody boards.
- It **stays in the water reflection** (a see-through ferry with no reflection looks pasted on). The builder may
  drop the reflection if it looks wrong, with a ruling.

### 7.6 Facts for 2024

- Disclosure, first, marked inferred: "No ferry crosses here today. The golden ferry in this scene is a memory of
  the wooden platform of the 1960s–70s. It is not a real boat."
- (moved) Colectivo El Ancón de Loíza, founded 2019; Casa Museo Cortijo opened 26 June 2024; the Colectivo hopes
  to build a new barge. [S5, S6]
- Dec 2022: a Mellon Foundation grant of $700,100. [S5]
- The house is painted in colours that recall how it looked in the 1980s. Its different floor tiles show how the
  family enlarged it. [S6]
- Outside is the burén where Amelia "Tanén" Rosario cooked. [S6, S4]
- The yard has a plant nursery, an agroecology project. [S6] (The partner's name only if the fact check
  confirms it.)
- Afrojuventudes Fest was held at the site in 2021 and 2023. [S4b]
- A June 2026 photo shows a small platform at the old landing with a car body, string lights and a striped
  pole. [S19] (what it is: inferred)
- (moved) June 2026: manatees trapped behind the closed river mouth; DRNA cut a channel. [S17, S18]

Summary line (`Era.summary`: data only, English, not shown on screen, as for the other eras): "The bridge
carries the traffic. At the old landing, the Colectivo El Ancón de Loíza and the Casa Museo Cortijo keep the
ferry's memory." [S5, S6]

## 8. Left to the builder

- The exact types and names for the new fields (`'none'`, `'museum'`, `memorial`, `memory`), as long as each is
  a `Sourced` value and the tests in §10 can read them.
- How `stationLayout()` / `buildStation()` take the two new looks; the paint values (match S6 by eye, check at
  golden hour); how the yard items and the memorial are modelled inside the budgets.
- Where the neighbours' figure set lives and how many show per tier.
- The sketch effect internals (§6.3) and the memory material method (§7.5).
- The build order. Suggested: (1) both era rows, timeline, fact moves — the chapters load with existing looks;
  (2) the 2024 real place; (3) the memory ferry; (4) the sketch opening; (5) checks.

## 9. Open questions and my calls

**For the user:** none open. Question 1 (do the old bar and the steel canopy still stand?) was answered
2026-12-05: they are gone (§7.3).

**Calls I made (the user checks these when reading):**

- The "French cartographer" is Auguste Plée (§6.1).
- 1821 opens as an ink sketch and ends in full colour (§6.3).
- 1821 has no station building and one poler (§6.2).
- The 1840 era's years become "1824–1890s" (§5.1).
- The today chapter is `2024`, dated to the museum's opening day, with the label "La memoria viva" (§7).
- The memory ferry is the 1960s–70s wooden platform, with people and no cars, silent, fading at the banks
  (§7.5).
- The memorial platform is in the scene, from the 2026 photo (§7.4).
- A small line on screen in 2024 says "The golden ferry is a memory." (§7.5). The user agreed to a label in the
  panel; the on-screen line is extra.
- The memory ferry does not scare the birds, its passengers stay aboard, and it shows in the water reflection
  (§7.5).
- The user checks both chapters on their phone before sign-off (§3).
- No real person's face or likeness anywhere (§7.3).
- The default era stays 1975.

## 10. How we know it is done

- `npm run test` passes. Updated or new unit tests cover: the era list and order; every era table has both new
  rows; `memory` is true only in 2024 and `memorial` only in 2024; only 2024 has a `note`, and the title card shows it; `shoreRope` still only in 1840; the 1821 crew
  (one poler, no helmsman); the 2024 load is empty; the timeline span and ten marks; the fact moves (manatees in
  2024, Plée in 1821); every new fact is bilingual and has known source keys or is marked inferred.
- `npm run build` passes.
- e2e: both chapters load in Ride, Shore and Sky, in both languages; new snapshots for them; the old eras'
  snapshots do not change (except the timeline strip, which gains two marks). The full `e2e:fast` run takes
  about 39 minutes.
- Frame rate: paired runs show the old eras within 5 %; the user's phone holds ≥ 30 fps in 1821 (through the
  sketch) and in 2024, and the sketch does not make the governor step down.
- Art check by screenshot: the museum against the S6 photos; the memorial against S19; the memory ferry reads as
  not real at first glance; the sketch opening at start, middle and end.
- The fact-check note and the rulings note exist.
- The user sees both chapters in the browser and approves.
