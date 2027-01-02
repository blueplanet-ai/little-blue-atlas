# Sydney Harbour Diorama — Handoff

## Done / Next
- **Done:** Part 1 merged in PR #39 (`e4d4235`). Part 2 items 1–9 finished on `gemini/sydney-details` (not merged), with refreshed `images/sydney/` assets and passing QA checks.
- **Review (Claude, 30 December 2026):** Fixes on top of Part 2, listed under "Changed in the review" below.

## Finished (Part 2)
1. **City towers (`tower_styles.js`, `buildings.js`):** Procedural GLSL facades across 47 named towers plus varied CBD styles (pale concrete, dark glass, bronze, sandstone, white fins), rounded `bSeed` randomness, sub-pixel `stripe()` fading, shopfronts, louvred mechanical bands, setbacks, and instanced `RoofKit`.
2. **City at night (`buildings.js`, `terrain.js`):** Smaller, warmer, uneven window lights and deep navy harbour water with 3-octave ripple shimmer, shore rim glow, 5 city reflection pools, and a Harbour Bridge reflection ribbon.
3. **Themes (`config.js`, `themes.js`):** Fly-to `view` targets on all 4 buttons (`Everyday` returns to `14:30` and the opening view). *New Year's Eve:* 5 barges, 16 large bursts, 220 deck waterfall sparks, amber comet tails, and 3 soft Gaussian ripple-modulated water glow pools. *Winter lights:* lights the bridge, Opera House, Circular Quay, Customs House, and MCA. *Boxing Day sails:* tighter racing yacht fleet heading east with spectator boats flanking.
4. **Train ride camera (`controls.js`, `ui.js`):** Moved west-outboard of the Harbour Bridge track, clear of the steel arch trusses and hangers.
5. **Flicker reduction (`controls.js`, `st_marys.js`, `the_rocks.js`, `buildings.js`, `streets.js`, `roads_transit.js`):** Distance-scaled `camera.near` (`(y-355)*0.15`, clamped `[1.5, 1200]`) and vertical separation on coplanar surfaces.
6. **Landmarks close up:** Walsh Bay and Woolloomooloo Finger Wharf switched to dark timber cladding with no HVAC `RoofKit`. Luna Park got its boardwalk, smiling gateway, Coney Island, horizontal-vault Big Top, midway stalls, Ferris wheel, and coaster. Government House rebuilt from its exact 30-vertex OSM footprint (`b[308]`) with tower, porte-cochère wing, battlements, and corner turrets.
7. **Extras (`traffic.js`, `explore.js`):** 68 signalized CBD intersections (38 lite) with 2-phase lights and queueing; search box and clickable building/landmark/vehicle cards.
8. **Weather menu & visible weather:** Byte-identical `weather.js`, `weather_menu.js`, and `share.js` copied from Paris, with Paris's weather panel HTML/CSS/icons, Sydney `SOAKS` surfaces, `Fig`/`Eucalypt`/`PalmTreeCrowns`, northern sun preserved, lightning/precipitation/wet-ground shaders, `uBlow` whitecaps, and sound cues. Simulated modes always show "Simulated" on desktop, phones, and `#w=` share links.
9. **Part 1 leftovers:**
   - **Walk mode:** Starts on nearest dry street/quay/path, keeps Harbour Bridge, Pyrmont Bridge, Circular Quay promenade/wharves, OPT apron, and Luna Park boardwalk walkable, and blocks walking into the harbour.
   - **Mid-street car fades:** Tapered bridge lane offsets to exact OSM junction nodes, widened `isCQViaduct`, converged directed-sink pruning (60 passes across all edges including bridges), and tightened portal margin to `19 m` (`+ 9 m` fade `< 30 m`).
   - **Cahill Expressway east end:** Smooth ramped continuation from `(6.5, 253)` onto the Botanic Garden bluff road (`(77, 267.5)`) with piers clear of Macquarie St, abutment, and City Circle rail tunnel portal.
   - **Botanic Garden pond trees:** Moved pond-overlapping OSM trees onto lawn (`moveOutOfBasin`, Check 12 in `qa_geometry.py`).
   - **Circular Quay ferry wharves:** Continuous foreshore promenade deck and 73 m Wharf 2–6 aprons joined flush with zero water gap.
   - **Sound:** see the review below.
- **Home page images:** Regenerated `images/sydney/` (`cutout-{8,13,18,20}.webp` `1616×804` leveled `az=48.062°` with `corner_alpha=[0,0,0,0]`, `cover.webp` `2400×1350`, `share.jpg` `1200×630`, and 4 `1000×750` WebP close-ups).

## Changed in the review
- **Sound (step 10):** `js/sound.js` is gone. Sydney uses `../shared/sound.js` with its own list in `js/sounds.js`: harbour, gulls by day, ferry horn, train and ferry motors, and per season New Year's Eve fireworks (the shared recording) with crowd and cheers, Boxing Day horns from the spectator boats, Winter lights crowd at Circular Quay. `themes.js` passes `bursts` and `spectators` through `getSounds()`. The bursts' ages stand still with Reduce Motion, so the show is silent then.
- **Walk mode (`controls.js`):** the walkable boxes at Circular Quay and Luna Park took in open water, and the one for the cruise terminal lay on the hill in The Rocks. They are now the outlines of the decks that are drawn (`QUAY_DECKS`). `standingY()` keeps a walker on, or under, a bridge: walking below the Harbour Bridge no longer lifts them onto it. Pressing a key while landing no longer leaves them in the air.
- **Season buttons:** `controller.showView()` as in Paris: they leave the 2D map, stop the tour, back off on phones (`width`), and leave people who walk, fly or ride where they are. Winter lights shows the whole bridge and the Opera House.
- **Night:** towers glow from far away instead of going dark (`facadeRooms`), Sydney Cove is less gray, Crown Sydney is less bright.
- **Search** finds Crown Sydney.
- Levels measured, not listened to: New Year's Eve -23 LUFS (Paris Bastille Day -23), Winter lights -28, Boxing Day -28, Everyday -32, train -23, ferry -25.

## Roads (31 December 2026)
- **Raised roads (`decks.js`):** every mapped bridge and viaduct is planned once (`planDecks`: heights, at most 6.5 % slope) and drawn as one kind of deck with asphalt, lane lines, parapets and columns. The Cahill Expressway runs unbroken from the Bradfield Highway over Cumberland, Harrington and George Streets to the garden. Short "bridges" with nothing below them are ordinary road. `fitBuildingsUnderDecks` lowers or drops mapped buildings that would come up through a deck.
- **Lanes (`config.js` `laneLayout`):** road width, lane lines and the lanes cars drive in all come from the mapped number of lanes. Solid edge lines on motorways only. `planTapers` in `junctions.js` eases a road into a narrower one.
- **Bridge approach (`terrain.js` `gradeMotorways`, `bridges.js`):** the ground under the Bradfield Highway is levelled, so its carriageways are separate roads instead of one slab. The railway goes into a portal at Wynyard, where the train turns back out of sight.
- **Western Distributor:** both carriageways enter a covered way near King Street instead of stopping in a square. Four tunnel mouths that no road needed are gone, one is new.
- **Weak:** in a few places a low deck passes less than 3 m over another road (near `(-846, 1561)`, `(-930, 1622)`, `(530, 1058)`), so a car there can touch it. Upper Fort Street still ends bluntly beside the highway, as mapped. Merging roads leave a few short, uneven edge lines.
- **Checked** in Chromium with software graphics: `qa_geometry.py` 0 failures; 10 simulated minutes of traffic (280 cars, 0 jumps); 12 minutes of train and ferry; Walk mode on four routes; 1,500 camera frames with labels; flicker at 63 views; themes, tour, jetpack and search at desktop and phone size; New Year's Eve and rain; home page, Paris and San Francisco open without errors. **Not checked:** Safari, a real phone, a real graphics card.
- **Opening view now:** 472 draw calls and 962,495 triangles; lite 436 and 914,067.

## Stacked buildings (31 December 2026)
- **Fault:** the map often stacks several shapes in one place (the terraces of the hotel on Elizabeth Street are 15 shapes). `buildings.js` nudged the lower ones outward by up to 0.54 m, but the cap gave most of them the same nudge, so their walls shared a plane again and broke into patches.
- **Now (`buildings.js`, Phase 2):** a shared wall is drawn once. The taller shape draws it, except when a tower of another look rises out of a wider building: that tower starts at the wider building's roof. Shapes wholly inside a taller one are left out, terraces of one building share one look, and roof units stay off courtyards and out of taller shapes. Don't bring back the nudge.

## Weak or Missing
- **Lawns:** gray patches where the ground pokes through the grass, at Observatory Hill and by the Art Gallery. They were there before Part 2.
- **Walk mode:** walkers pass through hand-built landmarks and wharf sheds, as before.
- **Cover clouds:** Two faint sky clouds pass over the Royal Botanic Garden / Barangaroo region in `cover.webp` and `share.jpg`.
- **Government House annex:** The plain adjacent OSM office block connects visually to the porte-cochère wing.
- **Circular Quay piers:** Narrow yellow seawall edge segments remain visible alongside Wharves 2–6.
- **QA clock quirk:** Calling `qa.js` `setHour()` while paused updates the 3D sky but leaves `#time-readout` showing its previous text.

## What Was Checked vs. Not Checked
- **Checked (Headless Chromium + SwiftShader):**
  - `node --check` on all 44 Sydney JS modules, `diff -u` parity on `weather.js` / `weather_menu.js` / `share.js` vs Paris, and `qa_geometry.py` (12 checks, `0` failures).
  - `0` console/page errors across `/`, Paris, San Francisco, and Sydney (desktop `1440×900` light/dark & phone `390×844` touch + lite + dark).
  - `1,500` moving camera frames with labels ON (`1.7 s`, up to `12` visible pins, no freeze).
  - 10-minute traffic run (`6,000 × 0.1 s`): `280` cars, `68` signals, `33` bridge edges, `0` interior sinks, `0` jumps, `0` U-turns, `0` mid-street fades (`> 30 m` from edge/tunnel), `bridgeNB=25,145`, `bridgeSB=9,562`, `cahill=44,821`, `sigChanged=True`.
  - Weather suite (Step 8): all 12 simulated kinds, mocked live weather (`22°C, light rain`), `Usual sky` reset (`diff=0.23`), Reduce Motion stillness (`diff=0.0` over 10 s), and fresh `#w=storm` share link showing `"Simulated"` on desktop & phone.
  - Walk mode (`overview` `(-104, 5.3, 160)`, `harbour_bridge` `minY=55.45`, `circular_quay` `minY=5.0`, wharf edge blocked at `z=106.53`), Search (`Opera House`), Tour, Jetpack, and all 4 themes (`Everyday` returned to `14.5`).
  - Visual inspection of all 12 `"after"` screenshots and all 10 regenerated `images/sydney/` files.
- **Not checked:** Hardware GPU frame rate / animation smoothness, Safari, real mobile phone touch gestures, and audible Web Audio playback.

## Metrics (Before → After)
- **Desktop, opening view (`?quality=high`):** `430 → 461` draw calls (`<= 900`), `816,748 → 881,071` triangles (`<= 2,500,000`); `427` geometries, `49` textures.
- **Lite, opening view (`?quality=lite`):** `394 → 426` draw calls (`<= 900`), `782,068 → 839,879` triangles (`<= 1,800,000`); `392` geometries, `49` textures.
- **Compressed download (excl. Three.js CDN & fonts):** `0.53 → 0.55 MB` gzipped (`2.01 MB` raw; limit `4 MB`).

## Landmark views and labels (2026-12-30)

- Barangaroo and Sydney Tower stand further back and aim higher, so the whole tower and its label are on screen. A landmark's label sits at `labelHeight`, so check that point fits below the top menus when changing `aimHeight` or `camOffset`.
- The chosen landmark's label is placed first, so neighbours make way for it (St Mary's lost its own label on an upright phone before).
- Checked in headless Chromium (software graphics) at 1667×975, 1440×900, 1280×650, 390×844 and 375×667. Not checked: Safari, a real phone.
