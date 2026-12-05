# El Ancón de Loíza

![El Ancón de Loíza at golden hour, 1975](public/share-card.jpg)

A cinematic, historically accurate 3D reconstruction of the **Ancón de Loíza** — the hand-powered river ferry that crossed the Río Grande de Loíza, Puerto Rico, from the 1820s until the PR-187 bridge ("Puente de la Restauración") replaced it in 1985–86. In Spanish and English.

**Live:** https://gabriel-rene.github.io/ancon-de-loiza/

## What you can do

- **Pick an era** on the route line at the bottom, ten eras from 1821 to 2024 (true scale; hover a year for the era's name; drag the gold marker): the ferry, the crew, the landings, the town, the plants, the animals and the traffic change with it.
- **Three views:** Ride (on the deck), Shore (standing on the Loíza landing) and Sky. Drag to look around; the view stays where you leave it; Recenter brings it back.
- **Facts:** 3–6 sourced facts per era (nine for 2024), each with its source links. Inferred items are labelled.
- **Sound** (off by default) and **Quality** (Auto, High, Medium, Low).

### Keyboard

| Key | Does |
|---|---|
| Tab | Moves through the controls; the first stop skips to the timeline |
| ← → | Previous / next era (when the scene, Facts or the Quality menu do not have focus) |
| ← → ↑ ↓ on the scene (Tab to it) | Look around |
| + − on the scene | Zoom |
| 1 · 2 · 3 | Ride · Shore · Sky |
| R | Recenter |
| Esc | Closes Facts or the Quality menu |

### Accessibility

Every control works by keyboard and has a spoken name; era changes are announced. With *reduce motion* set in the system, era changes and camera moves are instant (the ferry and the river keep moving: they are the subject). Text over the scene meets WCAG AA contrast. Without WebGL the page still shows the facts for every era.

## Research

All scene details come from a sourced dossier: [`docs/research/ancon-research.md`](docs/research/ancon-research.md). Every claim has a citation and a confidence level. Inferred details are labelled as such, in the docs and in the app.

## Design

The interface is the landing's own painted signage: the station sign, small green placards, a cream facts board and a route line. Its colours come from the sign vector ([`docs/assets/el-ancon-de-loiza-sign.svg`](docs/assets/el-ancon-de-loiza-sign.svg)); the rules are in [`DESIGN.md`](DESIGN.md) and the product record in [`PRODUCT.md`](PRODUCT.md). `node scripts/dev/ui-shots.mjs` (with `npm run dev` running) captures every UI state at desktop and phone size.

The scene: [`docs/superpowers/specs/2026-09-26-ancon-loiza-design.md`](docs/superpowers/specs/2026-09-26-ancon-loiza-design.md), with one spec per phase in [`docs/superpowers/specs/`](docs/superpowers/specs/) and the rulings for each phase in [`docs/superpowers/notes/`](docs/superpowers/notes/).

## Roadmap

- [x] Phase 0 — Repo, research, design, plan
- [x] Phase 1 — Terrain, river, sky, light, water
- [x] Phase 2 — Vegetation: mangroves, palms, casuarinas, buttonwood, sea grape, almendros, ground cover, cane and era landscapes
- [x] Phase 3 — The ancón per era: crossing loop, crew, era picker; 3b: sourced facts panel
- [x] Phase 4 — The landings, the town, the ferry's load and the 1986 bridge traffic
- [x] Phase 5 — Birds and water life
- [x] Phase 6 — True-scale timeline, era fade, three views (6a); sound (6b)
- [x] Phase 7 — Phones and speed (7a); accessibility and launch (7b)
- [x] Story chapters — 1821, the first drawing (opens as an ink sketch), and 2024, living memory (the museum, the memorial, a golden memory ferry)

Open items (fact checks, art notes) are listed in the rulings notes of each phase.

## Development

`npm run dev` · `npm test` · `npm run build` · `npm run e2e` (Playwright on the production build; the GPU leak probe is tagged `@slow`, and `npm run e2e:fast` skips it with `--grep-invert @slow`).

Launch images are made by hand and committed: `node scripts/make-icons.ts` (favicon PNGs from `public/favicon.svg`) and `node scripts/make-share-card.ts` (with `npm run preview` running).

## Stack

Vite · React · TypeScript · React Three Fiber · drei · postprocessing · zustand. All 3D models and sound are made in code. The typeface is Archivo (Omnibus-Type, SIL OFL 1.1), self-hosted in `public/fonts/`. Deployed to GitHub Pages.

## Acknowledgements

The Cortijo family, the Colectivo El Ancón de Loíza, and the Archivo Negro collection *El Ancón de Loíza: Un Vínculo Histórico*, whose photographs and testimony make this reconstruction possible.

Map data © OpenStreetMap contributors (ODbL). The derived geography bundle `src/data/geo/loiza.json` is licensed under ODbL 1.0 — see [`src/data/geo/README.md`](src/data/geo/README.md); the rest of the repository is MIT ([LICENSE](LICENSE)).
