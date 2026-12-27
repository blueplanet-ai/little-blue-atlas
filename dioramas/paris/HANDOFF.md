# Paris Diorama — Handoff

## Finished
- **Map data pipeline (`scripts/fetch_data.py`, stdlib only):** Bakes 5.1 × 3.0 km (`48.8490..48.8760`, `2.2840..2.3535`) from Mapzen Terrarium elevation (10 m grid, integer decimetres, `28.5 m` river offset, Seine bed carved to `-2.0 m` from OSM water relations), **IGN BD TOPO® V3** (`BDTOPO_V3:batiment`, Licence Ouverte 2.0, `21,430` fetched / `20,003` slab-interior buildings with `2,257` open courtyard inner rings and `hauteur` gutter heights), and Overpass OSM roads, bridges, raised Métro track, parks with holes, water polygons, and trees.
- **City fabric (`terrain.js`, `buildings.js`, `roads_transit.js`, `environment.js`, `street_details.js`, `pedestrians.js`):** Vertical stone quay walls, Parisian limestone strata skirt, Seine water shader, 5 procedural Haussmann/limestone facade styles with night-lit windows, 3D zinc mansard roofs with dormers and instanced chimneys, 20 modelled Seine bridges, joined-up streets with European white markings and right-hand traffic, garden paths and Paris streetlamps.
- **All 11 landmarks (`js/landmarks/*.js`, all `mergeStatic`):** Eiffel Tower (open 330 m wrought-iron lattice, night sparkles, rotating beacon), Notre-Dame de Paris, The Louvre & I. M. Pei Pyramid, Arc de Triomphe (open vaults & eternal flame), Trocadéro (Palais de Chaillot & Warsaw Fountain), Grand Palais & Petit Palais, Pont Alexandre III (single arch, 4 pylons with gilded Pegasi), Les Invalides (107 m gilded dome & Cour d'Honneur), Place de la Concorde (Luxor Obelisk & twin fountains), Musée d'Orsay (glazed train shed & twin golden clocks), and Palais Garnier. Plus 12 secondary zoom-aware district labels and verified tour notes.
- **Rides, seasons & interface:** Seine river boat (terrain-verified deep-water centerline passing under bridges) and elevated Métro Line 6 train (Passy -> Pont de Bir-Hakeim -> Dupleix). Five themes (see below), `Europe/Paris` clock, `°C`/`km/h` live weather (Open-Meteo), Web Audio river/wind/bells/Métro ambience, `paris_diorama_bookmarks_v1` storage key, Walk/Jetpack/Tour/Share links.
- **Home page & QA:** Added `images/paris/` (`cover.jpg` 2400×1350, 4 close-ups 1000×750, 4 transparent 1616×804 WebP slab cutouts with front SW corner aligned at `(764, 798)`), prepended Paris to `dioramas.js`, updated `README.md` with credits, and added `scripts/qa_geometry.py` (0 failures).

## Weak or Missing
- **Landmark close-up sculpture detail:** Sculptural elements (Pont Alexandre III Pegasi, Arc de Triomphe high reliefs, Palais Garnier Apollo, Concorde fountains) are crisp low-poly architectural massings to stay within triangle/draw-call budgets rather than high-poly statuary.
- **Place de la Concorde basins:** The underlying OSM blue basin polygons sit slightly offset from the modelled fountain circles in oblique close-ups.
- **Lite mode reduction:** `?quality=lite` drops triangles by ~22.5% (`1.79M -> 1.38M`) and lowers shadow map/pixel ratio/facade resolution; further mobile savings are possible by simplifying distant ordinary mansard roofs or instancing fewer trees on phones.

## Fixed in Review (2026-12-26)
- Took in the San Francisco fixes merged after this branch started: the label loop that froze the page, the camera going under the city, and the tabbed phone menu.
- `tidy_buildings()` in `fetch_data.py` lowers 166 free-standing kiosks that stood as towers and removes 7 blocks (mostly Métro stations) from the line 6 viaduct. The stations themselves are not modelled.
- Place de la Concorde moved about 19 m onto its mapped fountains. Ride cameras no longer pass through houses and bridge decks.

## Upgrades (2026-12-26)
- **Streets (`streets.js`):** One sheet of asphalt over a pavement edging, with smoothed curves, filled bends and round street ends. Lane lines and zebra crossings keep clear of junctions. Before this, each street was loose rectangles, which left notches on bends and pavements across side streets.
- **Trees (`environment.js`):** All 15,251 mapped spots, moved to the kerb, kept off buildings and the Métro, thinned to 11,900 (4,500 in lite).
- **Bridges and river walls (`bridges.js`, `terrain.js`):** Real arch counts, widths and materials, ramps to street level, and clean quay walls along a fine water mask.
- **Garden paths (`data/park_paths.json`):** `python3 scripts/fetch_data.py paths` refreshes only this file. Lawns now follow the ground.
- **Métro stations (`metro.js`):** Passy, Bir-Hakeim and Dupleix, on one viaduct with both tracks. The train stops at each.
- **Louvre and Notre-Dame:** Real wing outlines, bays, dormers and pavilions; three portals, kings' gallery, rose windows and buttresses.
- **Themes (`themes.js`, `APPEARANCES` in `config.js`):** Everyday, Spring blossom, Bastille Day, Golden autumn, Christmas. Each theme's props are built the first time it is picked. `findAppearance()` sends old Valentine links to Spring blossom and Lunar New Year links to Everyday. Picking a theme shows its note.
- **Still simplified:** Cars turn round at the end of their street. Garden paths cover the main gardens only.

## City of Light & Landmark Upgrades (In Progress on `paris-city-of-light`)
- **Phase 1 — Budget Reclaim & Night Illumination Engine:** Compacted Parisian tree crowns into a single two-lobe merged geometry (`environment.js`) and tuned tiny courtyard shed/chimney thresholds (`buildings.js`), reclaiming ~263K desktop triangles. Added reusable architectural floodlight uplight shader (`applyUplightShader` in `js/landmarks/shared.js`) across all 10 limestone landmarks; added single-draw-call `ParisNightHalos` (`js/night_halos.js`, wired in `js/landmarks.js`); added Seine riverbank night reflection shimmer (`terrain.js`), bridge evening arch glow (`bridges.js`), and *Bateau-Mouche* twin bow searchlights (`roads_transit.js`).
- **Phase 2 — Eiffel Tower, Arc de Triomphe & Bastille Day:** Upgraded the Eiffel Tower (`eiffel_tower.js`) with 4-sided 1st-deck pavilions, gallery arcade mullions, 72-scientists golden frieze, dual cantilevered 2nd-deck balconies, denser upper X-bracing, central elevator core, per-bulb independent strobe *scintillement* shader (`900` desktop / `420` lite bulbs), summit starburst flare, and vertical Tricolore Bastille Day / champagne-gold Christmas lighting shaders. Upgraded Arc de Triomphe (`arc_de_triomphe.js`) with sculpted high-relief groups, coffered central barrel-vault rosettes, animated Bastille Day hanging Tricolore flag beneath the vault, and Christmas champagne-gold arch/cornice lights. Upgraded Bastille Day fireworks (`environment.js`) to 10 multi-stage shells plus a glowing Tricolore LED drone swarm over Champ de Mars, and extended Pont d'Iéna (`bridges.js`) to meet Quai Jacques-Chirac cleanly. Verified with `qa_geometry.py` (0 failures) and Playwright desktop/lite visual checks (0 console errors).

## What Was Checked vs. Not Checked
- **Checked:** Headless Chromium (Playwright + SwiftShader) on `http://localhost:8080/dioramas/paris/`: Phase 2 desktop (`237` calls, `2,229,849` tris) & `?quality=lite` (`237` calls, `1,759,244` tris), 0 console/page errors, visual checks of Eiffel Tower (day, night scintillement, Bastille Tricolore + fireworks + drones) and Arc de Triomphe (day reliefs, Bastille hanging flag, Christmas lights), `scripts/qa_geometry.py` (0 failures).
- **Not checked:** Real hardware GPU frame rate, physical phone touch gestures, and audible Web Audio output (headless environment has no speaker).

## Metrics
- **Desktop, opening view:** 237 draw calls, 2,229,849 triangles (limits ~900 and 2.5M).
- **Lite, 390×844:** 237 draw calls, 1,759,244 triangles (limit 1.8M).
- **Compressed page download (without Three.js and fonts):** 1.39 MB (`~1.59 MB` with cutout; limit 4 MB).
