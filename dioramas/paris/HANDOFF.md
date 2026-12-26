# Paris Diorama — Handoff

## Finished
- **Map data pipeline (`scripts/fetch_data.py`, stdlib only):** Bakes 5.1 × 3.0 km (`48.8490..48.8760`, `2.2840..2.3535`) from Mapzen Terrarium elevation (10 m grid, integer decimetres, `28.5 m` river offset, Seine bed carved to `-2.0 m` from OSM water relations), **IGN BD TOPO® V3** (`BDTOPO_V3:batiment`, Licence Ouverte 2.0, `21,430` fetched / `20,003` slab-interior buildings with `2,257` open courtyard inner rings and `hauteur` gutter heights), and Overpass OSM roads, bridges, raised Métro track, parks with holes, water polygons, and trees.
- **City fabric (`terrain.js`, `buildings.js`, `roads_transit.js`, `environment.js`, `street_details.js`, `pedestrians.js`):** Vertical stone quay walls, Parisian limestone strata skirt, Seine water shader, 5 procedural Haussmann/limestone facade styles with night-lit windows, 3D zinc mansard roofs with dormers and instanced chimneys, level arched Seine bridges (clearing river boats), European white dashed markings with right-hand traffic, and Paris streetlamps/crosswalks.
- **All 11 landmarks (`js/landmarks/*.js`, all `mergeStatic`):** Eiffel Tower (open 330 m wrought-iron lattice, night sparkles, rotating beacon), Notre-Dame de Paris, The Louvre & I. M. Pei Pyramid, Arc de Triomphe (open vaults & eternal flame), Trocadéro (Palais de Chaillot & Warsaw Fountain), Grand Palais & Petit Palais, Pont Alexandre III (single arch, 4 pylons with gilded Pegasi), Les Invalides (107 m gilded dome & Cour d'Honneur), Place de la Concorde (Luxor Obelisk & twin fountains), Musée d'Orsay (glazed train shed & twin golden clocks), and Palais Garnier. Plus 12 secondary zoom-aware district labels and verified tour notes.
- **Rides, seasons & interface:** Seine river boat (terrain-verified deep-water centerline passing under bridges) and elevated Métro Line 6 train (Passy -> Pont de Bir-Hakeim -> Dupleix). All 6 seasons/holidays (`Everyday`, `Valentine`, `14 July` with fireworks by the Eiffel Tower, `Autumn`, `Christmas`, `Lunar New Year`), `Europe/Paris` clock, `°C`/`km/h` live weather (Open-Meteo), Web Audio river/wind/bells/Métro ambience, `paris_diorama_bookmarks_v1` storage key, Walk/Jetpack/Tour/Share links.
- **Home page & QA:** Added `images/paris/` (`cover.jpg` 2400×1350, 4 close-ups 1000×750, 4 transparent 1616×804 WebP slab cutouts with front SW corner aligned at `(764, 798)`), prepended Paris to `dioramas.js`, updated `README.md` with credits, and added `scripts/qa_geometry.py` (0 failures).

## Weak or Missing
- **Bridge decks & quays:** Generic Seine bridges use clean segmented stone decks and piers rather than individual historic bridge architectures (except Pont Alexandre III). Minor pedestrian/quay ramp transitions next to lower stone quays are simplified.
- **Landmark close-up sculpture detail:** Sculptural elements (Pont Alexandre III Pegasi, Arc de Triomphe high reliefs, Palais Garnier Apollo, Concorde fountains) are crisp low-poly architectural massings to stay within triangle/draw-call budgets rather than high-poly statuary.
- **Place de la Concorde basins:** The underlying OSM blue basin polygons sit slightly offset from the modelled fountain circles in oblique close-ups.
- **Lite mode reduction:** `?quality=lite` drops triangles by ~22.5% (`1.79M -> 1.38M`) and lowers shadow map/pixel ratio/facade resolution; further mobile savings are possible by simplifying distant ordinary mansard roofs or instancing fewer trees on phones.

## Fixed in Review (2026-12-26)
- Took in the San Francisco fixes merged after this branch started: the label loop that froze the page, the camera going under the city, and the tabbed phone menu.
- `tidy_buildings()` in `fetch_data.py` lowers 166 free-standing kiosks that stood as towers and removes 7 blocks (mostly Métro stations) from the line 6 viaduct. The stations themselves are not modelled.
- Place de la Concorde moved about 19 m onto its mapped fountains. Ride cameras no longer pass through houses and bridge decks.

## What Was Checked vs. Not Checked
- **Checked:** Headless Chromium (Playwright + SwiftShader) on `http://localhost:8080/` and `/dioramas/paris/`: 0 console/page errors across home page (both pins, globe turning, 4 hours, Paris slab pin alignment), desktop `1440×900` (all 11 landmarks day & night, slab edges, both rides full loop, walk, jetpack, tour, all 6 seasons, share link restore), mobile `390×844` touch + `?quality=lite`, San Francisco regression check, `scripts/qa_geometry.py` (0 failures), and `git diff main --stat` (only allowed paths modified).
- **Not checked:** Real hardware GPU frame rate, real touch gestures on a physical phone, audible Web Audio output (headless browser has no speaker), and live Open-Meteo network fetch during an interactive click (tested via code review only; no console errors on load).

## Metrics
- **Compressed Paris page download (excl. Three.js & fonts):** **1.53 MB** (`4.96 MB` raw — `data/` 1,256 KB, `cutout-13.webp` 195 KB, `js/` 108 KB, HTML/CSS 11 KB; limit ≤ 4.00 MB).
- **Desktop High (`renderer.info`, opening view):** **204 draw calls**, **1,786,134 triangles** (limits ≤ ~900 calls, ≤ 2.5M triangles).
- **Mobile Lite (`?quality=lite`, 390×844):** **203 draw calls**, **1,384,835 triangles** (1024 shadow map, 512 facade textures, buildings < 48 m² and mansards < 240 m² skipped).
