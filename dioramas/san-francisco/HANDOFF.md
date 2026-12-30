# San Francisco Diorama — Handoff

## Review of the ground map (Claude, 2026-12-30)

Changes on top of the section below, whose numbers are from before the review:

- **Landmarks:** 57 trees, 33 hedge pieces and some shrubs stood inside City Hall, Davies Symphony Hall, the Asian Art Museum, the Fairmont and others, because hand-built landmarks are not in the building data and `qa_geometry.py` can't see them. `createSolidIndex()` in `ground.js` reads their footprints, and the raised freeway's, from the finished models. It took 0.3 to 0.4 s in a slow software browser. 11,906 trees remain.
- **Edges:** one canvas pixel is about 1.1 m, so paths were blurred up close. The ground shader now tightens edges near the camera only (`gEdge`).
- **Brick squares:** footpaths mapped across them no longer show as grey stripes. The remaining grey ring in Embarcadero Plaza is mapped concrete.
- **Trees and shrubs:** near crowns have 258 triangles instead of 100 (148 in lite), so they look round from the street. At most about 790 are near at once.
- **Places:** the boat's bow in Sue Bierman Park stood beside the hull; the Yerba Buena waterfall is white strands over dark granite instead of blue and white bars; café tables stand only on paving.
- **Known:** the real Great Meadow of Fort Mason lies west of the model's edge. What is modelled is the upper park beside it. One hedge piece stands under an Embarcadero tree.
- **Measured:** opening view 1,052 draw calls and 2.36 million triangles (2.32 million in lite). Flicker in 21 views is the same as before within 2%.
- **Not checked:** Safari, a real phone, real frame rates.

## Ground map, mapped trees, planting and six finished places (`gemini/san-francisco-ground`, 2026-12-30)

### What changed
- **Size limits & data prep (`af07ea1`):** delta-packed `data/osm_buildings.json` in `unit: 0.1` m integer steps keeping exact building order (saves ~262 KB gzipped, 0 round-trip mismatches) and updated all 5 Python readers/writers (`fetch_sf_data.py`, `add_building_relations.py`, `build_building_info.py`, `build_freeway.py`, `qa_geometry.py`). Added `data/ground.json` (95 KB gz) and `scripts/build_ground.py` (OpenStreetMap + San Francisco Street Tree Inventory from `data.sf.gov`, public domain). Removed `data/osm_parks.json` (`main.js` now derives `parksData` from unpacked `ground.json`).
- **Ground map & water basins (`js/ground.js`, `js/environment.js`, `js/main.js`, `4f6c162`):** reusable city-agnostic 4096 px (2048 px lite) 2D ground canvas with `{ willReadFrequently: true }`, batched draws, 1024×1024 `at(x, z)` lookup, RGB excess-sum channel decoding (zero edge halos), Nyquist anti-shimmer (`gNyquist`), and live `uParkColor` uniform. Patches both `TerrainMesh` and `OSMParkLawns` at `#include <map_fragment>` before `createWetGround()` runs, with distinct `customProgramCacheKey` values so weather layers rain, snow, hail and ice cleanly on top. Clips edge parks (Fort Mason) via `clipToSlab`, subdivides long hill triangles, and builds basins for unbuilt mapped `water` polygons (skipping the covered Lombard Reservoir under Alice Marble courts and existing landmark/rooftop water).
- **Trees, planting & walker avoidance (`js/ground.js`, `js/environment.js`, `js/pedestrians.js`, `01c0941`):** replaced the 1,800 guessed trees (~778k–814k tris) with `12,013` desktop (`12,009` lite) mapped + city-listed trees using dynamic camera-driven near/far LOD (`NearTreeCrowns`/`FarTreeCrowns`, soft 2-lobe near crowns, 14-tri desktop / 12-tri lite far domes, 5-sided near trunks) plus distance-culled shrubs (`1,971` / `995` lite), flowers (`469` / `279` lite), hedges (`441`) and path-facing benches (`426`). Kept clear of roads, buildings, piers, mapped paths, water basins, pitches/playgrounds, Ferry Building & median terrace, Salesforce Transit Center, Embarcadero palms, Path of Gold lamps, Muni shelters, BART canopies, tram stops and landmark plazas. Connected `planting.setTreePalette()` and `ground.setParkColor()` to all themes, and wired `obstacleIndex` into `pedestrians.js` so walkers avoid trees, beds, hedges, benches, water basins and fixtures.
- **Six hand-finished places & sidewalk life (`js/places.js`, `js/street_details.js`, `js/main.js`, `index.html`, `d0b6098`):** merged `waterBasins.rimGeoms` + static stone/granite/bronze/court lines/nets/fences into one `PlacesSolid` mesh and `waterBasins.waterGeoms` + MLK waterfall curtain + Levi's water into one `ParkWaterBasins` mesh. Replaced `street_details.js`'s 3 non-culled `cafeUmbrellas` calls with distance-culled `CafeSets`, alongside `StreetPlanters`, `PlayStructures` and `PlaySwings` (hidden > 900 m desktop / 550 m lite). Built: (1) **Embarcadero Plaza** (open red brick, low granite seat walls, planters, cafés; NO Vaillancourt Fountain removed in 2026), (2) **Sue Bierman Park** (curved-path benches, fenced nautical boat-shaped playground), (3) **Washington Square** (Ben Franklin statue on central oval lawn, Marini Plaza fountain on mapped basin, west playground), (4) **Yerba Buena Gardens** (MLK Memorial Waterfall with granite piers, foam ribbons and walk-behind glass alcove NW of bldg #2451, East Garden terrace, playgrounds), (5) **Levi's Plaza** (Hard Park pink carnelian granite monolith + stepped boulder fountain; Soft Park meandering stream, boulders, timber footbridge and seating wall clear of buildings), and (6) **Fort Mason's Great Meadow** (open clipped lawn, bluff overlook benches and trail bollards).
- **Credits & docs:** credited San Francisco Street Tree Inventory (`data.sf.gov`, public domain) in `index.html` help modal, `dioramas/san-francisco/README.md`, and root `README.md`; added the reusable ground section to `AGENTS.md`.

### Startup timing & metrics
| Metric | Before (`main`) | After (`gemini/san-francisco-ground`) | Limit |
| --- | --- | --- | --- |
| Opening view desktop (`1440×900`) | `1,054` calls, `2,979,956` tris | **`1,052` calls**, **`2,357,226` tris** | `≤ 1,054` calls, `≤ 2,500,000` tris |
| Opening view lite (`390×844&quality=lite`) | `1,054` calls, `2,381,244` tris | **`1,052` calls**, **`2,317,354` tris** | `≤ 1,054` calls |
| Compressed download (gz, excl. scripts/docs/Three/fonts) | `4.003 MB` | **`3.849 MB` (`3.671 MiB`)** | `≤ 4.000 MB` |
| Software-Chromium boot time (desktop / lite) | `56.10 s` / `28.00 s` | **`32.04 s` / `26.55 s`** | not noticeably longer |
| Ground canvas paint (4096 / 2048 px) | n/a | `219.9 ms` / `170.5 ms` | — |
| Tree & planting placement | n/a | `255.8 ms` / `333.8 ms` | — |

### What was checked and how
- **Static & geometry QA:** `node --check` on every changed JS file; `python3 dioramas/san-francisco/scripts/qa_geometry.py` (`PASS`, `0` failures, `38` JS modules, `12,900` kept trees checked with `0` road/building hits, `1,859` planting points across `19` active basins with `0` water hits, `7` `PLACE_ANCHORS` verified, plus non-tautological code gates on `isClearForTree`, `isClearForPlanting`, `ground.js` and `places.js`).
- **Headless browser QA (Playwright + Chromium SwiftShader software WebGL; Three.js r164 served locally via `page.route` because outbound CDN DNS is blocked):**
  - 15 exact-camera Before/After views (overview, Telegraph Hill, UN Plaza, and all 6 named SF places overhead + low oblique) inspected visually side by side; `0` console/page errors.
  - Runtime InstancedMesh audit near `[403, 120, -920]`: `12,013` trees (`628` near, `11,385` far), `0` water trees, `0` Ferry terrace hits, `0` palm hits (`119` palms), `919` nearby planting/fixture items, `0` in water.
  - All 6 themes (`normal`, `lunar`, `pride`, `july4`, `fleetweek`, `christmas`) day & night: tree colors and grass `uParkColor` update immediately; Fleet Week & Christmas visually inspected.
  - Weather menu: clicked `rain`, `snow`, `hail`, `ice`, `blizzard`, `windy`, and `usual`; all simulated modes display `Simulated: <kind>` and restore cleanly with `Usual sky`; visually inspected rain, snow (day & night), ice, and usual.
  - Slow camera slide shimmer check across Embarcadero Plaza, Washington Square, and Fort Mason (6 steps each): smooth parallax diffs with no flicker spikes (`maxDiff` spread `0.19`–`1.05`).
  - `1,500` moving camera frames with labels on (`3.01 s`, no freeze).
  - Cable car & Bay Ferry ride loops (`60 × 1 s` each): `ccBad: 0` (`y = 51.7..85.3`), `feBad: 0` (`y = 23.4`).
  - Walk, Jetpack, Tour toggle, `13` landmark bar buttons, `390×844` touch + dark mode + Reduce Motion + `?quality=lite` + `#...&w=snow` share link (`tabs: Scene, Camera, More`, `wLabel: Simulated: snow`, `0` errors).
  - Smoke loads: `/dioramas/paris/` (`0` errors), `/dioramas/sydney/` (`0` errors), `/` (only expected 2 offline CDN DNS errors for `d3-geo`/`topojson-client`).

### What was NOT checked
- Real hardware GPU / frame rates (Chromium ran on SwiftShader software WebGL), Safari, physical phone touch gestures, and audible Web Audio output.
- Full end-to-end visual inspection of every individual landmark close-up outside the 6 named places, full multi-minute outside-follow ride videos, and live Open-Meteo API calls (stubbed offline).

### Weak or simplified
- Lite opening view sits at `2,317,354` tris (already above the `1.8 M` `AGENTS.md` target before this PR at `2,381,244`, improved by `-63,890` tris).
- Hand-finished details (Ben Franklin statue, Marini Plaza fountain, Sue Bierman boat, MLK Memorial Waterfall piers/foam ribbons, Levi's carnelian monolith & Soft Park stream/bridge) are clean low-poly architectural approximations rather than sculpted photogrammetry.
- `places.js` uses a fixed terracotta-and-cream umbrella stripe across `CafeSets` rather than mixed per-umbrella stripe hues.
- Traffic and pedestrians still move on boot under `prefers-reduced-motion: reduce` unless paused (pre-existing).

## Building walls, roofs and landmarks (2026-12-29)

- **Walls:** the shader in `buildings.js` (`enhanceFacadeMaterial`) draws seven tower patterns, shopfronts, a top band and lit offices from two attributes, `aFacade` (metres along the wall, above the street, below the roof) and `aKind`. No new pictures. Stripes thinner than a pixel fade to their average, and the seed is rounded (`bSeed`); without either, windows shimmer or speckle.
- **Towers:** `js/tower_styles.js` holds about 45 named towers, read by eye from photographs. The first match wins, so list the longer name first. All other towers are a made-up mix.
- **Roofs:** grey, with instanced air conditioners, ducts and vents. They stay clear of courtyards and cast no shadow in lite.
- **Landmarks:** City Hall (windows, arches, grey roof), Grace Cathedral (stone, spire, arched belfries, portal), Coit Tower (arches at the top), Westin St. Francis (stone colour), Dewey Monument (bronze figure), Ferry Building ends (three arches each).
- **Weak:** colours are judged by eye. The Ferry Building's end arches repeat its long sides; no photograph of the ends was found.
- **Checked:** `qa_geometry.py` 0 failures, no console errors, six themes, both rides (start only), walk, jetpack, tour, share link, 1440 × 900, phone with lite, dark mode, Reduce Motion, 1,500 frames with labels (one in 100 drawn). Over 81 views, flickering pixels went from 11,448 to 9,591. A small camera slide changes the picture about 5% less overall, but more in the closest view of Embarcadero Center.
- **Not checked:** Safari, a real phone, a real graphics card, full ride loops.
- **Metrics, after the bigger map:** opening view 1,055 calls and 2.98 M triangles (`main` before: 1,052 and 2.89 M, already above the limits); lite 2.38 M. Download 3.87 MB (before 3.86 MB).

## Fleet Week air show and bigger fleet (2026-12-29)

- **Air show (`js/airshow.js`):** six plain grey jets, larger than life, on a 60 second loop: a six-jet pass, two jets crossing, a four-jet loop and a climb that bursts apart. It starts from the top each time Fleet Week is picked. Smoke trails are built once and the shader shows the part just flown. Hidden at night. Still no Blue Angels name, colours or lettering.
- **Fleet (`js/themes.js`):** ten ships in two lines, with a tall ship and two fireboats, visiting ships at Piers 27 and 35, and 48 small sailboats kept over 100 m away from the lines. Outline lights at night now show from the theme's own view.
- **Sky:** deeper blue and almost no clouds, so the smoke stands out.
- **Weak:** the acts are made up for the model, not copied from a real programme.
- **Metrics:** Fleet Week view 140 calls and 2.57 M triangles; from the opening view 1,067 calls and 2.93 M (Everyday: 1,052 and 2.89 M). Download 3.87 MB (before 3.86 MB).

## Bigger map and longer Bay Bridge (2026-12-29)

- **Map:** 0.9 km more bay to the north and to the east, now 4.5 × 5.1 km. `CENTER` stays where it was, so nothing moved and old share links still work, but the slab is no longer centred on 0. Use `MAP`, `inMap`, `clampX` and `clampZ` from `js/config.js`, never half the width. The same box is in `scripts/fetch_sf_data.py`; `qa_geometry.py` checks that `MAP` and `data/terrain.json` agree.
- **Bay Bridge:** both towers of the first span stand at their mapped places, and the deck and cables run to the center anchorage at the edge of the map.
- **South Beach Harbor:** `js/south_beach.js`. Docks and breakwater follow OpenStreetMap lines; the finger docks and boats are spaced evenly, not mapped one by one.
- **Weak:** the new water is flat seabed, with no real depths. Three more sailboats cross it on an ordinary day.
- **Home page:** cutouts, cover and both link previews are new. The model now fills less of the picture, because there is more water.
- **Metrics:** opening view 1,085 calls and 2.80 M triangles (before: 1,059 and 2.71 M, already above the limits); lite 1,085 and 2.20 M (before 2.12 M). Download 3.76 MB (before 3.75 MB).

## Empty places filled (2026-12-29)

- **Cause:** `fetch_sf_data.py` asked OpenStreetMap only for building ways. Buildings drawn as relations were left out, Oracle Park and the Palace Hotel among them. The script now asks for both.
- **Buildings:** 162 outlines from 153 relations, placed last in `osm_buildings.json` so the colours of the others stay the same. `buildings.js` cuts out courtyards of 12 m² or more. City Hall, the Fairmont and Oracle Park are skipped because they are built by hand. Towers on low bases are listed in `SPLIT_RELATIONS`.
- **Oracle Park:** `js/ballpark.js`, the 12th landmark. **Saint Mary's Cathedral:** `js/cathedral.js`. **Lots:** `js/lots.js` with `data/lots.json`.
- **Weak:** where the map has no height, a building gets 13.5 m. Heights inside the ballpark are fitted to its mapped 45 m total. Lots at the east edge are cut by the slab.
- **Metrics:** opening view 1,059 calls and 2.71 M triangles (`main` before: 1,042 and 2.65 M, already above the limits); lite 2.12 M (before 2.07 M). Download 3.75 MB (before 3.72 MB).

## Pride & Fleet Week Theme Swap (`gemini/san-francisco-themes`)

### What Changed
- **Theme buttons, config, and closable note (`index.html`, `styles.css`, `js/config.js`, `js/ui.js`, `README.md`):**
  - Replaced `valentine` with **Pride** (`id: pride`, opens `11:00` June clear sky with green trees) and `thanksgiving` with **Fleet Week** (`id: fleetweek`, opens `14:00` October crisp blue sky with slightly golden light and lawns).
  - Reordered buttons to **Everyday, Lunar New Year, Pride, July 4, Fleet Week, Christmas**, replacing `.dot.rose` and `.dot.autumn` with `.dot.pride` and `.dot.fleetweek`.
  - Removed `valentine`, `thanksgiving`, `autumn`, and `leavesIntensity` across `dioramas/san-francisco/`, and removed the unused falling leaves particle system from `js/environment.js`.
  - Added Paris-matched closable `#theme-note` (`role="status"`, light/dark mode tokens, desktop `bottom: 78px`, phone `top: 126px`, landscape `top: 72px`) shown only for Pride and Fleet Week, using the exact requested historical copy.
  - Left `share.js` ignoring unknown theme names so old `#...&s=valentine` and `#...&s=thanksgiving` links open Everyday while keeping the camera and hour from the link.
  - Merged `origin/main` (`e3ddec3`, PR #23 renamed Atlas icon files) cleanly into the branch.
- **Lazy-built theme props (`js/themes.js`, connected in `js/environment.js`, `js/street_details.js`, `js/roads_transit.js`, `js/main.js`, `js/qa.js`):**
  - **Pride:** Market Street route from Beale `(866, 146)` to 8th `(-699, 1705)` extracted from `data/osm_roads.json` (handling the split dual carriageway west of 6th Street); 6-stripe rainbow kerb flags (`4.8 m × 3.6 m`, bottom at `8.8 m` on `13.0 m` poles, red top → violet bottom) every ~25 m on both kerbs skipping side streets and street obstacles (`4.2 m` padding to clear overhead `6.9 m` signal gantries, palms, lamps, shelters, and BART canopies); large grounded `22 m × 13.2 m` rainbow flag on a `36 m` pole at Civic Center Plaza; 8 bright generic floats (no logos/text; float 0 coral-red), 1 long flat `52 m` carried rainbow flag (`26` carriers), and marching contingents with small flags fading smoothly at both ends and staying clear of all 13 F-Market boarding islands; instanced sidewalk crowd thickest near Powell St and Civic Center; Market Street traffic closed during Pride (Market St buses hidden, cars in closed corridor & cross-street intersection smoothly scaled to 0, Embarcadero F-streetcars left running, everything restored when leaving Pride).
  - **Fleet Week:** 6 plain pale-grey generic jets (no Blue Angels name, lettering, emblem, or paint scheme) in a tight triangle trailing `960 m` pure-white smoke from `(-2600, -1900)` to `(2600, -1500)` at `y = 300` with pass + pause cycle and hidden at night; parade of 3 generic grey naval ships (largest 155 m × 20 m, no ship names/hull numbers/seals/weapons firing) led by a red fireboat spraying water with wakes along `z = -1990`, kept strictly within `x ∈ [-1650, +1650]` with fade in/out; visiting grey naval ship moored parallel to Pier 27's east side near `(553, -1323)` with bow-to-stern signal flags, mooring lines, and a non-bobbing gangway grounded flush at Pier 27 (`y = 2.40 m`), clear of Pier 27's east edge (`+5.3 m`) and Pier 23, leaving `SS Jeremiah O'Brien` untouched; Embarcadero US flags, signal flags, and spectators (Pier 27–39) kept clear of roads, tram tracks, and pier shops.
  - **Reduce Motion (`prefersCalm`):** Both themes call `update(0, 0)` upon lazy build so the parade, ships, and jets open in full showcase pose and hold still when Reduce Motion is enabled.
  - **Pre-QA & visual polish (`themes.js`):** Guarded end-of-route `lookAt` targets for floats and long-flag segments, removed an unused UV attribute on jet wings, moved the Pier 27 gangway/mooring lines to a non-bobbing sibling `gangwayGroup`, oriented Embarcadero flags parallel to the promenade facing broadside toward the bay, raised Pride kerbside flags above `6.9 m` signal gantries, enlarged the Civic Center Plaza flag / carried flat flag / jet smoke trails for better readability, and lowered crowd/marcher head (`4×3`) and torso (`4` radial) segment counts to cut triangle overhead.
- **Landmark night lighting (`js/landmarks.js`):**
  - Replaced Salesforce Tower crown `uPatternMode` `1` & `3` and Transamerica Pyramid spire `uMode` `1` & `3` (leaving `0`, `2`, `4`, `5` untouched) with 6 distinct rainbow bands for Pride and navy blue/white/gold for Fleet Week (avoiding white glare/washout).
  - Updated Coit Tower `goldenLoggia` for `normal || christmas || fleetweek`.
  - Replaced City Hall's 2 bay materials with a 7-material `chBayMats` map so Pride displays 6 crisp rainbow colors across facades & dome drum and Fleet Week displays navy/white/gold, preserving original parity on all other themes.
  - Warm distance-attenuated outline light strings added along all Fleet Week ships.

### What Was Checked and How
- **Static & geometry QA:**
  - `node --check` passed on every modified/created JS file (`themes.js` and earlier commits).
  - `python3 dioramas/san-francisco/scripts/qa_geometry.py` passed (`JS Modules Checked: 20`, `Slab-Interior OSM Buildings: 11293 / 11456`, `Major Boulevard Samples: 3025`, building hits: `0`, `Slab Edge Overhangs: 0`, `RESULT: PASS (0 failures)`).
  - `rg` confirmed zero remaining references to `valentine`, `thanksgiving`, `leavesIntensity`, `.dot.rose`, `.dot.autumn`, or `autumn` in `dioramas/san-francisco/`.
- **Headless browser QA (Playwright + Chromium with SwiftShader software WebGL; CDN DNS is disabled in this VM, so Three.js r164 was served locally via `page.route` and Google Fonts/Open-Meteo stubbed with empty 200 responses):**
  - Desktop `1440×900`: `0` console/page errors. Visually inspected opening views (day & night, with and without `#theme-note`), Market St at Beale, Powell, and split carriageway west of 6th, street-level parade, Civic Center Plaza flag base, City Hall night (Pride & Fleet Week), Salesforce Tower crown night (Pride & Fleet Week), Transamerica Pyramid night (Pride, Fleet Week, July 4, Lunar New Year, Christmas), Fleet Week bay ships & jets, Fleet Week bay night outline lights, Pier 27 visiting ship & pier-side gangway, Embarcadero waterfront flags & spectators, Market/Embarcadero junction overhead, and Powell-Hyde cable car / Bay Ferry ride views.
  - Switching through all 6 themes twice in two different orders: `OK` (no leaked theme objects; `#theme-note` shown only for Pride & Fleet Week; close button hides note).
  - Pride traffic closure & restore: Market St buses hidden (`true`), Embarcadero/Van Ness buses visible (`true`), F-Market streetcars visible (`true`), `0` cars inside closed Market St corridor (`32` total Market cars); restored cleanly on exit (`marketBusesVisible: true`, `marketCarsRestored: 24`).
  - Pride parade full loop (`0..1150 s`): `8` floats, `minFloatSpacing: 210 m`, `minIslandClear: 0.02 m` against all `13` F-Market boarding island anchors, `badLookAt: 0`, `maxEndScale: 0`.
  - Fleet Week full loop (`0..300 s`): hulls strictly within `x ∈ [-1620.4, 1609.4]` (limit `±1650`), `minHullGap: 518.5 m` (limit `≥ 250 m`), `minFerryDistZ: 212.8 m`, `minSailDistZ: 243.1 m`, jets at `y = 300` with pass + pause and hidden at night, Pier 27 gangway stays grounded (`gangwayStaysGrounded: true`) while visiting ship bobs (`visitingBobbed: true`), `SS Jeremiah O'Brien` present at `(-21, -1621)`.
  - `1,500` moving camera frames with labels on: `OK` (no freezes). Tour/cable car/ferry/walk/jetpack modes all toggle cleanly (`ccBad: 0`, `feBad: 0`, `minFerryY: 1.35`).
  - Share links (`s=valentine`, `s=thanksgiving`, `s=pride`): `valentine` → Everyday `16.5` (camera restored to `[300, 209, -300]` after glide, note hidden, `0` errors); `thanksgiving` → Everyday `19.0` (note hidden, `0` errors); `pride` → Pride `11.0` (note visible, `0` errors).
  - Dark mode (`1440×900`): `#theme-note` readable and crisp for both Pride and Fleet Week (`0` errors).
  - Mobile `390×844` touch + `?quality=lite`: all 6 theme buttons fit cleanly in a 3×2 grid inside the Scene tab (`y = 578..702`), `#theme-note` (`y = 126..231`) clears top bar and bottom bar (`y = 790..844`), `0` errors.
  - Reduce Motion (`prefers-reduced-motion: reduce`): Pride parade and Fleet Week ships/jets open in showcase pose and hold still (`OK`, `0` errors).
  - Smoke loads: `/dioramas/paris/` `0` errors; `/` had 2 `ERR_NAME_NOT_RESOLVED` from `cdn.jsdelivr.net` (`d3-geo`, `topojson-client`) because outbound CDN DNS is disabled in this VM.

### What Was NOT Checked
- **Real graphics card / frame rates:** This VM has no hardware GPU (Chromium ran on SwiftShader software WebGL), so no frame rates are reported.
- **Safari**, **physical phone touch gestures**, and **audible Web Audio output**.

### Weak or Simplified
- **Pre-existing Everyday draw-call / triangle baseline:** `origin/main`'s San Francisco Everyday baseline already sits above the `AGENTS.md` limits (`900` calls / `2.5M` desktop / `1.8M` lite). It was left untouched so Everyday, Lunar New Year, July 4, and Christmas remain identical; our changes add `+4` calls / `+0` tris to Everyday (`+5` City Hall bay materials, `-1` removed falling leaves).
- **Wide opening-view visibility:** At the full-slab NE opening camera (`[3699, 2805, -3699]`), Pride's street-level parade sits down inside the Market Street tower canyon (the enlarged Civic Center Plaza flag is faintly visible); Fleet Week's ships, red fireboat plumes, and `960 m` jet smoke trails now read cleanly across the bay and north waterfront from the opening view, and both themes are unmistakably clear up close and at night (rainbow/navy-gold City Hall dome, Salesforce crown, Transamerica spire, Fleet Week ship outline lights).
- **Generic low-poly craft:** Parade floats, naval vessels, jets, and spectators use clean low-poly geometric silhouettes with no logos, ship names, hull numbers, emblems, or weapons firing.
- **Unrelated pre-existing issue spotted separately (not modified in this PR):** The Bay Bridge West Span suspension tower (`towerZ = spanLen * 0.66` in `js/landmarks.js`) sits on dry land west of The Embarcadero and passes through OSM building `#8582` (`37.78888, -122.38885`), and the west anchorage overlaps a corner of `399 Fremont` (`#2978`). Proposed fixes reported to the owner for a separate PR.

### Metrics
| View | Desktop (`1440×900`) | `?quality=lite` (`390×844`) |
| --- | --- | --- |
| Everyday (`14:30`) | `1,034` calls, `2,637,134` tris | `1,034` calls, `2,053,934` tris |
| Pride (`11:00`) | `1,038` calls (`+4`), `2,720,366` tris (`+83,232`) | `1,038` calls (`+4`, via UI), `2,105,722` tris (`+51,788`) |
| Fleet Week (`14:00`) | `1,054` calls (`+20`), `2,651,660` tris (`+14,526`) | `1,054` calls (`+20`), `2,066,700` tris (`+12,766`) |

- **Compressed page download** (`dioramas/san-francisco/` excluding `scripts/`, `README.md`, `HANDOFF.md`, Three.js, and fonts): **`3.53 MB` gzipped** (`6.11 MB` raw; limit `4.00 MB`).

## Review fixes (Claude, 2026-12-27)

- Fleet Week: Embarcadero flagpoles and signal flags keep their own colours. An instance colour was multiplied over the painted colours, which turned poles black and white stripes dark.
- Fleet Week: the fireboat's water is thin arching streams, not a row of balls.
- Pride: groups of walkers fill both outer lanes of Market Street, 4.5 and 5.4 m from the centre, clear of the boarding islands and the kerb. Pride at the opening view is now about 2.81 million triangles on desktop, with the same 1,038 draw calls.

## Bay Bridge West Span (`gemini/san-francisco-bay-bridge`)

Resolves the pre-existing Bay Bridge collision noted above by moving the West Span onto the real I-80 alignment (Option 2).

### What Changed
- **`js/config.js`:**
  - Set `BAY_BRIDGE.west` to `[37.78648, -122.39037]` and `BAY_BRIDGE.east` to `[37.7899, -122.3867]` (span `499.17 m`, `upperDeckY: 58`, `lowerDeckY: 48.5`).
  - Updated `LANDMARKS` `bay-bridge` to `lat: 37.7886, lon: -122.3881, labelHeight: 155, aimHeight: 70, camOffset: [160, 225, 430]` so the button view frames the full `162 m` tower, beacons, cables, and skyline comfortably inside the HUD.
- **`js/landmarks.js`:**
  - Moved the Art Deco suspension tower from `spanLen * 0.66` to fixed `towerZ = 466` m (within `[456, 468]`), placing the caisson and timber fender in open water at world `≈ (1742.3, 492.8)` between Pier 26 and the slab east edge (`x = 1781.3`, caisson `max_x = 1765.4`, `+15.9 m` margin).
  - Removed the concrete East approach pier (`endPierZ`).
  - Split each main suspension cable into west (`38` steps) and east (`6` steps) `TubeGeometry` curves meeting at the tower saddle `(side, 158, towerZ)`, keeping the original east slope (`eastSlopeSpan = 209`) so the `33.17 m` east tail drops cleanly to `y = 139.59 m` at the slab edge instead of squeezing a full curve. Kept east suspenders/collars at `towerZ + 14` (`480 m`) and `towerZ + 28` (`494 m`), both `<= spanLen - 5` (`494.17 m`).
  - Updated Christmas cable LED contour strings (`bbXmas`, shared `xmasCableMat`) to follow both split curves.
  - Kept the three low buildings under the deck (`lowerDeckY = 48.5 m`): Pier 24 (`9 m`), Pier 26 (`21 m`), and the building near Spear and Harrison (`10 m`).
- **`js/living.js`:**
  - Hardened `createBridgeTraffic` wrap-around modulo to `(((c.z + c.dir * c.speed * dt) % length) + length) % length` so traffic stays strictly inside the span.
- **`js/qa.js`:**
  - Updated the `bay_bridge_edge` shot to `latLon: [37.7889, -122.3877], camOffset: [-220, 195, 250]`.

### What Was Checked and How
- **Static & geometry QA:**
  - `node --check` passed on `js/config.js`, `js/landmarks.js`, `js/living.js`, and `js/qa.js`.
  - `python3 dioramas/san-francisco/scripts/qa_geometry.py` passed (`JS Modules Checked: 20`, `Slab-Interior OSM Buildings: 11293 / 11456`, `Major Boulevard Samples: 3025`, building hits: `0`, `Slab Edge Overhangs: 0`, `1` pre-existing minor steep-slope road dip warning, `RESULT: PASS (0 failures)`).
- **Headless browser QA (Playwright + Chromium with SwiftShader software WebGL; no hardware GPU, so no frame rates are reported; Three.js r164 served locally via `page.route` because outbound CDN DNS is disabled in this VM):**
  - Final `towerZ = 466` + `camOffset: [160, 225, 430]` polish visually verified (`0` console/page errors) in `bb_button_view.png`, `bb_east_tower_base.png`, `bb_east_tower_north.png`, and `bb_overhead.png`: full `162 m` tower and beacons fit inside the HUD, caisson/fender stand cleanly in open water off Pier 26 without `endPierZ`, east cable tail cuts cleanly at the slab edge, and the deck clears 399 Fremont, 388 Beale, and Hills Plaza.
  - Full suite run at `towerZ = 464` before the `2 m` tower nudge / camera framing polish (traffic, theme, and shader logic did not change between `464` and `466`): `0` console/page errors on SF and `/dioramas/paris/` (`/` showed 2 `ERR_NAME_NOT_RESOLVED` from `cdn.jsdelivr.net` due to disabled VM DNS); 120 s bridge traffic bounds check (`480` steps × `0.25 s`, `70` cars) returned `minZCenter = 34.03`, `maxZCenter = 494.2`, `minBack = 34.01`, `maxFront = 494.23`, `overflowCount = 0`, `nonFinite = 0`; `1,500` moving frames with labels on (`OK`, no freeze); both sides, overhead, west end, tower base, opening view, and night views across all 6 themes (Everyday, Lunar New Year, Pride, July 4, Fleet Week, Christmas); `?quality=lite` at `390×844` touch; modes (cable car, ferry, walk, jetpack); share link (`#v=1760,170,920,1640,60,612&t=21.5&s=normal`).

### What Was NOT Checked
- **Real graphics card / frame rates:** Chromium ran on SwiftShader software WebGL with no hardware GPU; no frame rates are reported.
- **Re-running the full 120 s traffic loop, 6-theme night set, rides, share link, mobile lite, and 1,500-frame test after the `towerZ = 464 → 466` and `camOffset` polish** (those code paths were unchanged; only the targeted 4 views were re-captured).
- **Safari**, **physical phone touch gestures**, and **audible Web Audio output**.

### Weak or Simplified
- **Pre-existing draw-call / triangle baseline:** `origin/main` already exceeds `AGENTS.md`'s `900` calls / `2.5M` desktop / `1.8M` lite limits; this fix reduces triangles by `6,284` without altering the baseline.
- **Pre-existing Reduce Motion behavior:** `state.trafficPlaying` starts `true` in `js/main.js`, so bridge/road traffic continues moving under `prefers-reduced-motion: reduce` unless paused. Left untouched to keep scope to the Bay Bridge fix.

### Metrics
| View | Desktop (`1440×900`) | `?quality=lite` (`390×844`) |
| --- | --- | --- |
| Everyday (`14:30`, measured at `towerZ = 464`) | `1,034` calls, `2,630,850` tris (`-6,284` vs `origin/main`) | `1,034` calls, `2,047,650` tris (`-6,284` vs `origin/main`) |

- **Compressed page download** (`dioramas/san-francisco/` excluding `scripts/`, `README.md`, `HANDOFF.md`, Three.js, and fonts): **`3.53 MiB` (`3.70 MB` decimal) gzipped** (`6.11 MiB` / `6.40 MB` raw; limit `4.00 MB`).


## Raised I-80, flicker and season views (Claude, 2026-12-29)

### What changed
- **Piers:** outlines that cross the slab edge are cut there (`clipToSlab` in `js/spatial.js`). They used to be squashed onto the edge, which pushed Pier 26 under the Bay Bridge tower.
- **I-80:** `js/freeway.js` builds a raised road on columns from the bridge to the slab edge, with ramps and lamps, from `data/freeway.json` (made by `scripts/build_freeway.py`). Bridge cars drive the whole way. The bridge anchorage is open in the middle so both decks pass through.
- **Buildings:** the strips 3164 and 3165 under the freeway have empty outlines, so indexes stay the same. 2982 is 7 m high instead of the default 13.5 m.
- **Flicker:** the near plane follows the camera distance in the model view (`js/controls.js`). Walk, jetpack and rides keep 1.5 m up to 900 m height. The library's glass corner, Union Square's paving and overlapping mapped buildings no longer share planes.
- **Seasons:** each theme in `APPEARANCES` has a `view` and the camera flies there. Everyday goes to 14:30 and the overview. Live weather keeps the real hour. Walkers, flyers and riders stay where they are.
- **Fireworks:** more and larger sparks that fade later and skip tone mapping.

### Checked (Chromium with software WebGL)
- `node --check` on every file; `qa_geometry.py`: 0 failures. No console errors on any run.
- Flicker scan, 81 views, near plane nudged and changed pixels counted: 50,617 before, 11,414 after (77% fewer). Union Square's ring and lawns were raised a little after that scan.
- Bridge and freeway cars, 10 simulated minutes: no jumps except between the two ends, no sharp turns.
- Cable car and ferry, 10 simulated minutes each from their own camera; walk, jetpack, tour, two share links, all six themes at desktop and 390 x 844; dark mode; Reduce Motion; 1,500 camera steps with labels.
- Every landmark from its button view and from above, day and night. Freeway curves and the bridge end from above.
- The home page and Paris load.

### Not checked
- Safari, a real phone, a real graphics card, frame rates. Rides from outside. Landmarks from low at their base.

### Weak or simplified
- Heights of the freeway are worked out from the bridge deck, the streets below and a 5% grade, not surveyed. Eastbound I-80 over Rincon Hill is at ground level in reality and is raised here, because the model's bridge deck is high.
- Thin edges of far roofs still shimmer a little.
- Traffic keeps moving with Reduce Motion on, as before.

### Metrics
| Opening view | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 1,034 calls, 2,630,850 tris | 1,044 calls, 2,674,939 tris |
| Lite 390 x 844 | 1,034 calls, 2,047,650 tris | 1,044 calls, 2,091,739 tris |
| Download, gzipped | 3.71 MB | 3.72 MB |

The call and triangle limits were already exceeded before this change.

## First-visit camera hint (2026-12-29)
- `#view-hint` in `index.html`, `showViewHint()` in `js/ui.js`, called from `js/main.js`. It shows once the model is ready and goes at the first touch, scroll or key, or after 15 seconds. `localStorage` key `little-blue-atlas-view-hint` is shared by all cities, so it appears on the first visit only. It stays away when a theme note is open.

## Simpler viewer (2026-12-29)
- **Rides** are named buttons (`#ride-group`) under Tour and the ways to explore. The **Camera** panel starts closed and now also holds Turntable and Level view. On phones `placeTools()` in `js/ui.js` moves all four into the Menu panel.
- **Icon names** appear at once on hover or keyboard focus (`js/tips.js`). Give a new icon button a `title` and one of the classes listed there.
- **Tour on phones** opens as a short card. "All landmarks" unfolds the list.

## Detailed people (Claude, 2026-12-29)
- `js/people.js` draws the people; it is the same file in every city. `WARDROBE` in `js/pedestrians.js` sets the city's clothes, hats and mix of figures. Copy both for a new city.
- Eight figures (casual, summer, dress, coat, backpacker, hat, dog walker, pram) and some children, each with their own skin, hair and clothes colours. Arms and legs swing in the vertex shader, at a pace that matches the walking speed.
- Within 260 m of the camera people are detailed. Beyond that they are one simple shape, lighter than the old figures.
- Prams and dogs only appear on nearly level paths, because they reach ahead of the person.
- Civic Center Plaza's walkers were centred about 9 m from the plaza's own centre, so some stood in the pool. Both now use the same point.
- **Checked** (Chromium, software WebGL): 1,550 moving frames with labels, every theme, day and night, walk, jetpack, tour, rides started, 390 x 844 with touch, dark mode with Reduce Motion. No console errors.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates.
- People keep walking with Reduce Motion on, as before.

| Opening view, no shadow pass | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 1,044 calls, 2,674,939 tris | 1,042 calls, 2,650,429 tris |
| Lite 390 x 844 | 1,044 calls, 2,091,739 tris | 1,042 calls, 2,067,229 tris |

## Hand button: grab and slide the land (2026-12-29)
- `js/grab.js` (the same file in both cities) makes the grabbed spot stay under the pointer. On from the hand button under the zoom buttons, or while `Space` is held; right-drag or two fingers then turn. A short tap on `Space` still pauses traffic. Turning stays the starting mode.
- `keepAboveGround()` waits to follow the hills until the land is let go, then catches up over 0.8 s. New code that listens for clicks on the model must ignore presses that moved.
- **Weak:** a drag that starts on a landmark label does nothing, as with turning. Near the horizon the land moves slower than the pointer, on purpose.
- **Not checked:** Safari, a real trackpad and a real phone.

## Traffic network, search, riding along, fog (Claude, 2026-12-29)

The ideas came from looking at smallsf.com. No code, picture or model was copied.

### What changed
- **Traffic (`js/traffic.js`):** cars used to drive one fixed street and vanish at its end, and only about 15 long streets had any. Now every named street has lanes and cars turn into the next street (`findTurns`, `plan`). They come and go only at the slab's edge, except when the hour changes how many are out (`DEMAND`). Lights have green, yellow and red. Cars queue at the painted line and keep out of a full junction. A car that stands still for 80 seconds fades out (`STUCK`), as a last resort. Buses and streetcars turn round where their line ends inside the model.
- **Finding things (`js/explore.js`):** click a building or vehicle for a card, ride along with any vehicle, and search. `data/building_info.json` loads on the first click or search. It is stored by building index, so rerun `scripts/build_building_info.py` after a data refresh.
- **Fog (`js/fog.js`):** a stack of noise sheets (12, or 6 in lite), driven by the hour in Everyday and by live weather. It replaces the old sprites and `karlOpacity`.
- **Overlap rule (`js/buildings.js`):** an L-shaped building whose middle falls on its neighbour is no longer dropped as a duplicate. Five came back, the Marriott Vacation Club among them.
- **Small surprises:** New Year fireworks (Christmas theme, 23:30 to 0:30), parrots and a whale (`js/living.js`).

### Checked (Chromium with software WebGL)
- `node --check` on every file; `qa_geometry.py`: 0 failures. No console errors.
- Traffic, simulated at 8:00, 14:30, 17:24 and 22:00: no jumps and no red lights run. Pride's closure of Market Street and its end.
- 1,500 camera steps with labels, all six themes, walk, jetpack, tour, share link, at 1440 x 900 and 390 x 844. Every kind of vehicle ridden for four simulated minutes. Dark, Reduce Motion, lite. The home page and Paris load.

### Not checked
- Safari, a real phone, a real graphics card, frame rates. Live weather with real fog. Riding from outside.

### Weak or simplified
- The map download does not say which streets are one-way, so many one-way streets have traffic both ways.
- Alleys, unnamed roads and the crooked block of Lombard Street have no cars.
- City records match 9,706 of 11,618 buildings. The assessor's year can differ from the opening year in other sources (the Hobart Building shows 1922).
- Cable cars and buses still brush past oncoming cars on narrow streets.
- The fog has hard edges where a sheet meets a hillside.

### Metrics
| Opening view | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 1,059 calls, 2.71 M tris | 1,026 calls, 2,803,721 tris |
| Lite 390 x 844 | 1,059 calls, 2.12 M tris | 1,026 calls, 2,210,081 tris |
| Download, gzipped | 3.75 MB | 3.85 MB |

The call and triangle limits were already exceeded before this change.

## Shared sound (Claude, 2026-12-30)
- `js/sound.js` became `../shared/sound.js`, one file for every city, and its recordings moved to `../shared/sounds/`. What is heard here is now a list in `js/sounds.js`. The section below still holds; read `shared/sound.js` where it says `js/sound.js`.
- **Checked:** the old and the new code were run on the same scripted camera, vehicles and random numbers for two minutes in each of 11 scenes (every theme, fog and rain at night, two rides). They asked for exactly the same sounds at the same moments, pitches and loudness.

## Sound upgrade (Claude, 2026-12-29)

### What changed
- **`js/sound.js`** is made in the browser, except for fireworks and firecrackers. Those are CC0 recordings in `assets/sounds/` (142 KB, sources in `README.md`), loaded the first time sound is turned on. `beds` play all the time and only change volume (surf, wind, streets, rain, jets, crowd, the ridden vehicle). Calls are short and start on their own (fireworks, gulls, parrots, horns, bells, sea lions, holiday sounds). `loudness()` and `sideOf()` give each one its distance and side.
- **What it follows:** `environment.getSoundCues()` gives the theme, night, rain, fog, wind, firework bursts, jets and parade ships. A theme adds its own moving sounds in the `sounds` field it returns from `themes.js`.
- **Fireworks and lion dance (changed 2026-12-30):** both are now real recordings in `../shared/sounds/`. One 36 second stretch of a whole show repeats while bursts are in the sky. Its booms don't match single bursts, on purpose: single booms played for each burst sounded fake.
- **Fixed:** the July 4 view had no waves; gulls called at night after the birds had gone; the foghorn sounded on clear days (now only in fog); the California Street cable car had no bell.

### Checked (Chromium)
- Recorded 14 views from the running model and measured them: about -18 to -32 LUFS, no clipping.
- `node --check`, `qa_geometry.py` (0 failures), no console errors, 390 x 844 lite, sound off suspends the audio. Reduce Motion: still fireworks and jets are silent. Updating the sound takes about 0.02 ms.

### Not checked
- How it sounds to a person, Safari, a real phone, live rain.

### Weak or simplified
- Sea lions, jets and the crowd are imitations made from tones and noise, not recordings.
- The lunar drums have no dancers to go with them in the model.

## Live weather you can see (Claude, 2026-12-29)

### What changed
- **`js/weather.js` (new):** `readWeather()` turns an Open-Meteo report into a look (`KINDS`). It also makes the rain and snow, the wet ground and the lightning. `environment.js` eases towards that look in about two seconds and mixes it into the sky, sun, haze and sound cues.
- **Sky and light:** overcast, fog, drizzle, rain, storm and snow close the sky with gray cloud. Sun, moon and stars go behind it. Live weather used to keep the theme's blue sky.
- **Rain:** 9,000 streaks (4,500 in lite) in a box round the camera, falling the way the wind blows. It replaces 3,000 lines spread over the whole map. Drizzle and light, normal and heavy rain differ.
- **Wet ground:** `createWetGround()` adds to the shaders of streets, sidewalks, piers, roofs, terrain and lawns, found by mesh name (`SOAKS`, now in `environment.js`, because `weather.js` is the same file in every city). A new ground mesh needs a name that matches. It runs after `scene.add(group)` and before the shaders compile.
- **Bay and windows:** `updateWater()` takes `gray`; `lamps` lights some windows and headlights on dark days.
- **Storm:** one soft flash every 14 to 34 seconds, then thunder if Sound is on. No flash with Reduce Motion, and the rain hangs still.
- **Labels:** snow codes said "Clear"; now light, normal and heavy snow and rain have names. Rain in the past hour with a dry sky now means wet streets, not falling rain.

### Watch out
- The near plane is far out in the overview, which cut the rain off. The rain's shader holds it just inside.

### Not checked
- Safari, a real phone, a real graphics card, frame rates. A real rainy report: the reports were made up. How the thunder sounds to an ear.

## Weather menu and rare weather (Claude, 2026-12-29)
- **`js/weather_menu.js` (new, the same in every city):** the weather button opens a panel with Live weather, Usual sky and 12 simulated kinds. `SIMULATED` holds made-up Open-Meteo reports that go through `readWeather()`, so real and simulated weather look alike. Simulated weather keeps the chosen hour. It is named on the button, in the panel, and on phones in the note at the top once the menu closes. Share links carry it as `w=`.
- **New in `js/weather.js`, for live reports too:** hail (codes 96 and 99), freezing rain and drizzle (56, 57, 66, 67) with icy ground, blizzard (heavy snow with wind from 13 m/s) and windy dry days (from 11 m/s) with leaves and swaying trees. `FALLING` holds what is in the air. `createWetGround()` now also puts snow and ice on everything solid that faces up, such as landmark roofs, boats and cars, and leaves the bottom of the water alone.
- **Trees** are found by mesh names that end in `TreeCrowns`, no longer through `SOAKS`.
- Thunderstorms no longer bring a bright fog bank.
- **Checked** (Chromium, software WebGL, made-up reports): the menu at 1440 x 900, 390 x 844 and 844 x 390, in dark mode; live, a failed report, quick changes, share links; Reduce Motion (nothing moves); 1,500 moving frames through every weather with labels; each ride, walk mode and jetpack in a blizzard; all six themes in snow, hail and wind; lite. `qa_geometry.py`: 0 failures.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates, how hail and wind sound.
- **Weak:** hail does not bounce and has no sound of its own beyond louder rain. The shadows of swaying trees stand still.
- **Bay:** strong wind draws whitecaps (`uBlow` in `terrain.js`).
- **Opening view:** 1,054 calls and 2,979,956 triangles, at most 1,056 and 2,997,980 in snow or hail. The code is about 3 KB larger, gzipped.
