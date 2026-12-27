# San Francisco Diorama — Handoff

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
