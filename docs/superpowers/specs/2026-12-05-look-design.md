# The Look — smooth, code-made models and a shorter trip

Date: 2026-12-05. Status: draft for the owner's approval.
Follows: `docs/superpowers/specs/2026-12-04-story-chapters-design.md` (the Story job, branch `story-chapters`).

## 1. Intent

The owner looked at the finished Story job and said: "the graphics themselves seem unchanged. still very blocky
and basic. Next we want to refine the illustration and make it more realistic, less blocky and more fluid. also the
trip needs to be completed faster."

The light, the water and the trees already meet the quality bar (the reference image: cinematic light, haze,
reflective water). The things nearest the Ride camera do not: cars, people, animals, the ferry itself, the
buildings at the landing, and the hard line where the water meets the land. They are sharp boxes and stiff parts
in an otherwise soft picture. This job rebuilds those shapes so they are round where the real thing is round,
catch the light on their edges, and move without snapping. It also cuts the crossing from 3 minutes to 1.

Why: nostalgia and joy. A visitor from Loíza should see a 1975 sedan, a ferryman, a zinc roof — not a diagram of one.

## 2. Goals, non-goals, anti-goals

**Goals**

1. Every car, cart and draught animal reads as a real vehicle or animal of its era from the Ride camera (2–8 m).
2. Every person has one continuous body (no visible joint seams), a simple face, hands with fingers, and limbs
   that bend smoothly.
3. The ferry, the landing, the station / museum / memorial and the near houses have soft edges, round posts and
   surface relief (grain, plate seams, corrugation).
4. The shore is a soft, wet, lapping edge, not a cut line.
5. One crossing (cast-off to dock) takes 60 s at 1× instead of 144 s.
6. Phones stay first-class: the iPhone 16 Pro on Medium holds 30 fps or more in every era's Ride view.

**Non-goals**

- Soft era changes and camera glides between views (the later Motion job).
- New objects, props or people with no source. This job reshapes what exists; it adds no content.
- Model files (glTF), downloaded textures, photo textures. Everything stays made in code (owner's ruling,
  2026-12-05: "Code-made, smooth").
- Any change to `DIMS`, placements, schedules, eras, facts (except the one disclosure in §12), sound design
  (except the re-timing in §12), vegetation, sky, fog, or the post chain.
- The Sky view and the far town. Only what the Ride and Shore views frame near gets the full treatment
  (owner's standing rule: build only what is framed).

**Anti-goals** (failure even if it works)

- Uncanny faces. A face is planes and shadow, never a likeness and never a cartoon.
- A toy or "low-poly art" look. Round means real curvature, not inflated shapes.
- Wrong history: a car, vessel, garment or building that changes type, size or era because the new builder
  made it easier.
- A phone that drops under 30 fps, or a page that loads noticeably slower.

## 3. Constraints

- Stack unchanged: three 0.186, @react-three/fiber 9, no new runtime dependency.
- All geometry is built once per era on mount, as now. No per-frame geometry rebuilds except the ropes (unchanged).
- The crossing stays a pure function of the clock (`crossingState`); so does every pose. No stateful smoothing
  in anything that a screenshot test or `?c=` depends on.
- `?freeze=1`, `?c=`, reduced motion, the quality governor and all URL parameters keep working.
- Existing public shapes of the data stay: `CarModel`, `MoverDims`, `Silhouette` fields (new optional fields
  may be added), `PoseInput`, `FigurePose.parts` (17 matrices, same order), `FigureLook`, `VesselPart`,
  `Builders`. Callers (`crew.ts`, `TrafficSet.ts`, `build.ts`, …) should need small or no changes.
- Budgets in §4 are hard limits enforced by unit tests, like today's `CAR_TRIS`, `FIGURE_TRI_BUDGET_*`,
  `TRI_BUDGET`, `LIMITS`.
- Never add `docs/assets/logo-drafts/` to git. No downloads.

## 4. Budgets

Triangles per object (hard, tested). "hi" = on the ferry and at the landing; "lo" = bridge traffic and far people.

| Thing | hi now | hi new | lo now | lo new |
|---|---|---|---|---|
| Car body (all parts) | 2400 | 9000 | 600 | 1400 |
| Wheel (each) | 160 | 520 | 88 | 120 |
| Person (body + hat + hair) | 2500 | 6500 | 720 | 1000 |
| Ox / horse | see `ANIMAL_TRIS` | × 3 at most | — | — |
| Vessel | 4000–7000 | 20000 | — | — |
| Infrastructure per era (`LIMITS`) | 40000, 12 draws | 70000, 12 draws | — | — |
| Town (`TOWN_LIMITS`) | 40000, 8 draws | 60000, 8 draws | — | — |

The budgets are ceilings, not targets.

**Near and far.** Today every ferry car and every person is built `hi`, wherever it stands (1975 can hold 18
`hi` cars across the two banks and the deck; `CrewSet.ts:47` and `NeighboursMesh.tsx:31` are `'hi'`). With the
new budgets that is too much. Cars and people therefore switch by distance to the camera: `hi` within 30 m,
`lo` beyond, with a 3 m hysteresis so nothing flickers. `TrafficSet` and `FigureBatch` own the switch (two
instanced meshes per kind, an instance lives in one of them). In the Ride view this leaves the deck load and the
near bank `hi` and the far bank `lo`.

**Draw calls per era must not rise in total.** People fall (about 21 → 8 or fewer per batch, §7); that pays
for the `lo` twins and for a second wheel mesh where an era mixes spoked and disc wheels.

**Frame cost — the gates** (measured with the Story job's script and method,
`docs/superpowers/notes/story-chapters-rulings.md`; not a CI test):

1. On the development laptop, every era's Ride view on High still holds the 60 fps floor it holds today.
2. On the owner's iPhone 16 Pro, Medium holds 30 fps or more.

If a gate fails, the builder spends less than the ceilings (fewer sections, smaller `hi` radius, fewer bevels)
until it passes. The gates win over the budgets. The frame-rate change per era is reported, whatever it is.

## 5. Approaches

Three ways were considered.

1. **Code-made, smooth (chosen by the owner).** Rebuild each shape in code with lofted surfaces, bevels, smooth
   normals and procedural relief. Small page, full control of each era, consistent style. Cost: more build work;
   the result is a fine hand-made model, not a photo.
2. **Model files.** Finished glTF models, downloaded or AI-generated. Closer to a photo per object, but free,
   licence-clean, period-correct models of 1970s Puerto Rico cars and Loíza people are rare; styles clash; the
   page gets heavier; every download needs permission. Rejected by the owner.
3. **Shading only** (normal maps, better light, no new geometry). Cheapest, but a box with a normal map is still
   a box in silhouette, and silhouettes are what the owner sees. Kept only as a part of approach 1.

## 6. The shape kit (shared, built first)

New folder `src/shape/`. Pure functions, unit-tested, no React.

- **`bevelBox(size, bevel)`** — a box with one chamfer segment on every edge and face-weighted vertex normals
  (flat faces stay flat, edges catch a highlight). 44 triangles. `bevel` is clamped to a quarter of the smallest
  side. `PartBuilder.box` (`src/ancon/vessels/common.ts:52`) gains an `opts.bevel` (metres, default 0 = today's
  box), so vessels, infrastructure, houses and the church all get it through the helper they already use.
- **`loft(rings, opts)`** — a closed surface through a list of rings (each ring: the same number of 3D points).
  Indexed, smooth normals; a ring may be marked `crease` (duplicated, so the normal breaks there); ends may be
  capped or open. This is the body builder for cars, animals, limbs and trunks.
- **`roundRect(w, h, r, n)` / `superRing(...)`** — ring makers for loft sections (rounded rectangle, superellipse).
- **`cutHole(geometry, test, lip)`** — removes the triangles a predicate selects from an indexed mesh after
  snapping the boundary vertices to the hole's edge, and returns the boundary loop so a lip and a liner can be
  lofted from it (wheel arches, window openings).
- **Round things:** `PartBuilder.cylinder` default sides rise from 8 to 14 for parts built at `hi`; callers that
  pass 5–7 sides for near parts (tholes, lamp posts, landing piles) are raised to 10–12.
- **Relief maps** — `src/shape/relief.ts`: tiling 512² height-derived normal maps painted on a canvas, one each
  for wood grain with plank nail heads, steel plate with weld beads, corrugated zinc and cast concrete. The
  existing UVs cannot carry them (`worldUv` projects each face along its dominant axis, so UVs jump across bevels
  and round parts). The wood, steel, zinc and concrete materials therefore perturb their normal in the shader
  from a lookup by object-space position and normal (triplanar, or dominant-axis where that is enough). Corrugated
  zinc runs down the roof slope. On for quality `high` and `medium`, off for `low`. Cars and people get no relief
  map (they have no UVs and do not need one).

Normals rule for the whole job: paint, cloth and skin surfaces are **indexed with smooth normals**; a hard edge
exists only where the builder marks a crease. `toNonIndexed()` followed by `computeVertexNormals()` (today's
flat look, `carKit.ts:61, 258`) is not used on those surfaces.

## 7. People

Files: `src/people/` (geometry, figureBatch, material), callers unchanged.

**What stays.** The rig (`rig.ts`): 17 parts, `poseFigure`, the IK solver, `FigurePose.parts`. All of `crew.ts`.
Looks and palettes. Hats and hair as separate instanced meshes on the head bone (with more segments on `hi`).
One rig change is needed, below ("roll").

**What changes.**

- **One body mesh.** `buildBody(detail)` returns a single indexed geometry for the whole figure in place of 14
  separate part geometries. Trunk (hips + torso + shirt tail) is one loft. Each arm (upper arm → forearm → wrist)
  and each leg (thigh → shin → ankle) is one loft with rings across the elbow and knee. Head and neck are one
  piece joined to the trunk at the collar. Hands and feet are welded to the wrist and ankle rings.
- **Skinning without a skeleton.** Each vertex carries two part indices and two weights. The 17 part matrices
  are the bones. Because a part matrix already contains the body's proportions (it maps a *unit* segment onto
  the limb, `segmentMatrix`, `rig.ts:60`), each vertex stores its position in the unit space of both of its parts
  (`position` and `positionB`), and the vertex shader blends `M_a · position` and `M_b · positionB`. Normals are
  transformed with the scale divided out, then blended and normalised. Away from a joint, weight is 1 / 0 and the
  result equals today's rigid part exactly; across a joint band (about ± 12 % of the segment) the weights ramp,
  so the **elbow, knee, wrist, ankle, waist and neck** bend as one skin.
- **Roll.** `segmentMatrix` (`rig.ts:60`) builds each limb frame with `setFromUnitVectors(DOWN, d)`, so the roll
  about the limb's own axis is arbitrary and differs between the two segments of one limb; a blend across the
  elbow or knee would twist. The rig therefore gives both segments of a limb the same roll reference: the normal
  of the limb's bend plane (the IK solver already has it), with a stable fallback when the limb is straight.
  This is the only change to the rig. Tests that pin limb matrices are updated.
- **Shoulders and hips are not blended.** The top of each arm and leg stays a rounded cap that sits inside the
  trunk, as today, and the sleeve opening and the trouser or dress top are real lips in the trunk that cover the
  junction. (A blend there would need twist-consistent frames between trunk and limb, which the rig does not have.)
- **Hidden parts.** The rig hides a part with an all-zero matrix (thighs under a dress, the shirt tail, the
  skirt; `rig.ts:203, 214, 241`). In the shader a part whose matrix is zero has weight 0: a vertex that blends
  with it follows its other part alone, and a vertex whose parts are both hidden collapses to a point.
- **Bone texture.** `FigureBatch.set()` writes the 17 matrices of figure *i* into row *i* of a float
  `DataTexture` instead of 17 instance matrices. One `InstancedMesh` draws all bodies of a batch; an instanced
  attribute gives the row. The depth material used for shadows uses the same vertex code.
- **Colours and options.** Each vertex carries a region id (skin, shirt, trousers or dress, shoes, …). The
  per-figure colours (`look.colors`) go into the same texture row. Optional pieces (skirt, flared hems, bare feet,
  shirt tail) are present in the one mesh with a mask bit; a per-figure mask collapses the pieces not worn.
- **Face** (`hi` only): brow ridge, eye sockets, nose, mouth line, chin, jaw and ears, made by displacing the
  head. Eyes are a dark inset, no whites, no pupils. Faces vary slightly by the figure's seed (nose width, jaw).
  No face is modelled on a real person.
- **Hands** (`hi`): four fingers as one curled group plus a thumb, so a hand closes on the rope and the pole.
  `lo` keeps mittens.
- **Clothes:** collar, sleeve hems, belt line, trouser cuffs and the dress hem are real lips in the mesh. The
  existing fabric noise and sheen stay as they are.
- **`lo`** is the same one-mesh pipeline with fewer rings and no face, used beyond 30 m (§4).

Result: about 8 draw calls per batch instead of about 21, and no seams.

**Smooth motion.** Skinning removes the snapping at joints. In addition, where `crew.ts` switches a person's
pose kind at a phase boundary (stand → haul, walk → sit), the switch becomes a blend over a short window computed
from the clock (pure, no state). The builder lists the switches that pop today and blends those; no new motions.

## 8. Cars, carts and animals

Files: `src/traffic/carKit.ts`, `animals.ts`, `materials.ts`. `models.ts` (`DIMS`) is not touched, so wheel
contact points, deck slots and all traffic motion stay valid.

**Modern cars** (sedan50, publico, sedan70, wagon70, tvVan, sedan80, compact80, suv20, hatch20).
`SILHOUETTES` keeps its side profiles (they hold the period research). Each model gains a few optional numbers
for the third dimension: plan taper at nose and tail, body-side curvature (tumblehome and the "coke-bottle" or
slab side of its decade), and corner radius (large for the 1950s, crisp for the 1970s–80s, soft for 2024).

- The body is a **loft** of cross-sections every 10–15 cm from tail to nose. A section is a rounded ring whose
  top follows the side profile and whose width follows the plan taper. The hood, roof and deck get a slight crown.
- The cabin (greenhouse) is a second loft with leaning sides. Window openings are cut (`cutHole`); the glass is
  set a few millimetres inside the frame and follows the surface. Pillars come from the openings, not from boxes.
- Wheel arches are real openings with a rolled lip and a dark liner.
- Details on `hi`: bumpers as rounded bars (chrome where `chrome: true`), a grille with bars, headlights with a
  rim and a domed lens, tail lights, door seams as fine dark grooves, door handles, mirrors, wipers, a windshield
  frame, the público sign and the TV mast as today. Licence plates are blank plates in the era's colours.
- The interior (seats, dark cabin) stays and stays visible through the glass; seated people still fit.
- `lo` (bridge): the same lofts with fewer sections, no cut-outs (glass as surface bands), no small details.

**Vintage cars** (modelT, modelA). Same kit, different recipe: a lofted, tapering hood; a curved cowl; an upright
body with rounded corners and a slightly crowned roof; crescent fenders lofted with a rounded section and running
boards; a radiator shell with a core; drum headlamps; **wire or wooden-spoke wheels** on `hi`.

**Wheels.** Tyre with a rounded shoulder (lathe, 20 sides `hi`, 12 `lo`), a dished rim and a hubcap; white-wall
or black as the era had it (builder's call from the same period photos the silhouettes used; marked L, inferred).
One disc-wheel mesh serves a whole batch, as today; differences between cars (hubcap colour, white wall) ride on
instance colour. An era that has Model T / Model A cars beside later ones may add one spoked-wheel mesh.

**Paint.** The existing clearcoat paint stays. Add a dust gradient toward the sills in vertex colour. The sky
environment map rises from 128 to 256 px on `high` and `medium` so paint and chrome have something to reflect.

**Carts and animals** (oxCart, caneCart, horse, the oxen). They are the "cars" of 1900–1925 and stand in the
foreground. Bodies become lofts (barrel, neck, head with muzzle and jaw, ears, horns on oxen, a tail); legs
become lofted limbs with a knee and hock, using the people's two-part blend; hooves are distinct. Carts get
bevelled planks, round axles and spoked wheels with a rounded rim. The yoke and harness shapes stay.

## 9. The ferry

Files: `src/ancon/vessels/*`, `ancon/materials.ts`, `ancon/textures.ts`.

- Every plank, beam, rail, bitt and plate the Ride camera can see gets a bevel (6–12 mm on planks, up to 25 mm on
  beams and steel edges). Parts under the waterline or under the deck stay plain boxes.
- Deck planks get a small per-plank height and tilt variation (± 3 mm, ± 0.3°, seeded) so the deck is not a
  sheet. The walkable surface used by `crew.ts` stays flat.
- Posts, tholes, rails and bitts are round (12–14 sides); bitt tops are domed.
- The steel pontoon's raked ends and chine get an extrusion bevel, so the hull turns under instead of folding.
- Relief maps: wood grain with nail heads on timber; plate seams and weld beads on steel. The painted colour
  maps and the vertex-colour weathering stay as they are.
- No new deck furniture.

## 10. Buildings and the landing

Files: `src/infrastructure/*`, `src/town/*`.

- **Near** (the landing ramps and piles, the station in each of its looks, the museum and its yard, the memorial,
  the bridge rail and lamps where the Shore view sees them): bevels through `PartBuilder`, round posts, door and
  window frames set 4–6 cm into the wall with sills, roof eaves with real thickness and overhang, zinc and
  concrete relief maps. Text and signs are untouched.
- **Town houses** (seen across the water). Their roofs already have eaves and true gable ends
  (`houseMesh.ts:12, 31–38`) and stay. Added: a fascia so the eave has thickness, one inset frame per opening,
  round stilts, the zinc relief on the roof. `HOUSE_TRIANGLES` 160 → at most 320, and the builder first checks
  that the house count still fits `TOWN_LIMITS`; if not, only the houses the Shore and Ride views face get the
  extras. No bevels at this distance.
- The memorial car (2024) is rebuilt with the car kit as a closed dark shell; its glass colour ruling
  (`0x1c2228`) stays.

## 11. The shore

Files: `src/scene/terrainMaterial.ts`, `src/scene/water/waterShader.ts`. No geometry change.

The water shader cannot soften the edge by itself: its depth and shore-distance fields are 8-bit values on a
5–10 m grid (`fields.ts:76`), far coarser than a 15–25 cm edge. The land side can: the terrain fragment knows
its exact height. So the soft edge is painted on the land.

- The terrain shader already darkens and glosses a wet band from 0.05 to 0.7 m (`terrainMaterial.ts:76–81`).
  That band stays as it is.
- New, on the terrain, in the first centimetres above the water plane: a thin wash that takes the water's
  colour and gloss at the plane and fades into the wet band, with a broken foam line at its upper edge. Its
  upper edge rises and falls a few centimetres on a slow two-sine lap, which on the gentle bank reads as the
  water moving in and out about 15 cm. It is still under reduced motion and `?freeze=1`.
- The water shader's own foam band stays; its strength may be lowered so the two do not double.

## 12. The trip

Files: `src/ancon/crossing.ts`, `crew.ts`, `pose.ts`, `wakeConstants.ts`, `src/sound/events.ts`,
`src/traffic/schedule.ts`, `src/fauna/clock.ts`, tests, and one line in the 2026-09-26 design (§13) and
`src/data/facts.ts`.

- `CROSSING_TIMINGS` becomes `{ load: 20, castOff: 6, cross: 46, dock: 8, unload: 16 }`: 60 s on the water,
  96 s per leg (was 144 s and 180 s). `RAMP_UP` 12, `RAMP_DOWN` 14. Era overrides in `eraTimings` still only
  lengthen `load` and `unload`.
- The vessel now moves about three times faster than a hand-hauled ferry did. To keep it calm:
  the haulers' cadence rises (0.5 Hz → at most 0.9 Hz) with a longer reach; the pole stroke time (`STROKE_S`)
  shortens in proportion while the walk along the deck keeps its length; `PITCH_PER_ACCEL` and the wake reference speed are re-tuned so peak pitch and peak wake look as
  they do today; the rope-creak rule is re-tuned to keep 6–10 creaks per crossing.
- Everything that reads the timings (traffic queue windows, wader flush, ride-camera turn, memory-ferry fade)
  is re-checked; their tests are updated where they hard-code seconds.
- The haulers' hands already slide on the rope today (they move in the vessel's frame, `crew.ts:278–282`). At
  the new speed a locked grip is impossible at a calm cadence, so the hands still slide, and more than now. That
  is accepted; the closed fingers (§7) and the calm cadence carry the picture.
- Honesty: one disclosure line in the facts (both languages, `sources: []` like the 1821 disclosure): the
  crossing is shown faster than it was. No number for the real time is claimed, because the research file has none.
- The `?debug=1` speed slider stays.

## 13. Order of work

Each stage ships on its own and is checked by eye before the next starts.

1. The trip (§12) — small, independent, the owner sees it first.
2. The shape kit and relief maps (§6).
3. Cars, then carts and animals (§8).
4. People (§7).
5. The ferry (§9).
6. Buildings and the landing (§10).
7. The shore (§11).
8. Whole-job checks: budgets, frame cost on every era, leak script, screenshots, phone.

The plan may split this into two plans (stages 1–4, then 5–8) if one is too long.

## 14. Left to the builder

- Exact section counts, bevel sizes, crown heights, ring shapes and weights, inside the budgets.
- The data layout of the bone texture and the attribute packing.
- How `cutHole` snaps and triangulates.
- Which pose switches pop today and need the blend (§7).
- Whether quality `low` needs the levers in §4.
- New optional `Silhouette` fields and their values per model (inferred from the same period types; marked L).

## 15. Open questions and my calls

The owner chose the approach and did not object to the order or the 1-minute trip. These are my calls:

1. Animals and carts are in scope with the cars (they fill the foreground of 1900–1925).
2. Faces are generic planes-and-shadow faces with seeded variation; no eyes beyond a dark inset.
3. No new props on the ferry or at the landing, even where a real deck would have had some.
4. 60 s on the water, with load and unload unchanged, is what "about 1 minute" means.
5. One disclosure fact says the trip is shortened; it claims no real duration.
6. The far town and the Sky view get only the cheap house fixes.
7. Work goes on a new branch `look`, cut from the tip of `story-chapters`.
8. Cars and people are full detail only within 30 m of the camera; beyond that they use the light version.
9. The speed gates are: the laptop keeps 60 fps on High, the phone keeps 30 fps on Medium. Detail gives way to
   them, not the reverse.
10. At the 1-minute speed the haulers' hands slide on the rope more than they do now.
11. Shoulders and hips stay overlapped joints hidden by sleeve and waist lips; elbows, knees, wrists, ankles,
    waist and neck are one skin.
12. The soft shore is painted on the land side; the water plane itself keeps its edge.

## 16. How we know it is done

- Unit tests: every budget in §4; `loft` / `bevelBox` / `cutHole` produce closed, consistently wound,
  NaN-free meshes; no paint, cloth or skin mesh has flat (per-face) normals away from marked creases; car
  bounding boxes and wheel contacts still match `DIMS`; a skinned figure with all weights 1 / 0 equals the rigid
  pose; an elbow bent 90° has no twist (the ring at the joint stays a ring, no fold-over); the crossing still starts and ends at rest and is continuous in position and speed; 6–10 creaks.
- All existing unit and e2e tests pass (updated only where they pin seconds or triangle counts).
- Before / after screenshots of six fixed shots (`?freeze=1`, fixed `?c=`): 1900 Ride, 1935 Ride, 1975 Ride,
  1984 Ride, 1975 Shore, 2024 station. The owner approves the "after" set.
- The two frame-cost gates of §4 pass and the per-era change is reported; `node scripts/dev/leak.mjs` clean on
  High and Medium.
- The owner's iPhone 16 Pro on Medium holds 30 fps or more in the 1975 and 1900 Ride views.
