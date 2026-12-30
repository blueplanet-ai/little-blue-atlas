# Paris Diorama — Handoff

## Season views and shared sound (Claude, 2026-12-30)
- **Views:** each theme has a `view` in `config.js` and its button flies there (`showView()` in `controls.js`, the same as in San Francisco). Everyday now goes back to the opening view at 14:30; it used to keep the hour. Walkers, flyers and riders stay where they are.
- **Christmas on wide screens (Chuhee, 2026-12-30):** `view.wide` in `config.js` is used when the window is at least 1.5 times as wide as it is tall. It adds the lit Eiffel Tower to the market, the wheel and the Champs-Élysées. It was fitted to a screenshot Chuhee framed, then turned 3° so the buttons at the top left cover less of the tower on small laptops. Narrower windows keep the closer view of the market.
- **Sound:** `js/sound.js` is gone. `../shared/sound.js` makes the sounds for every city and `js/sounds.js` lists the ones heard here. New: streets near the camera, a motor on both rides, the real bell of Notre-Dame, and the seasons: blackbirds in spring, a real fireworks show and the flypast by day on Bastille Day, a café in autumn, "Vive le vent" (Jingle Bells) at the Christmas market.
- **Cues:** `getSoundCues()` in `environment.js`; a theme adds its own in the `sounds` field it returns from `themes.js` (`flights`, `cafes`). `cars` from `traffic.js` now carry a `position`.
- **Download:** ten recordings, about 315 KB, only once sound is turned on.
- **Checked** (Chromium, software WebGL): all five themes at 900 x 560 and 390 x 844, Reduce Motion, walking while a theme is picked, a share link, the loudness of nine recorded views, no console errors, `qa_geometry.py` 0 failures.
- **Not checked:** how it sounds to a person, Safari, a real phone.

## Hand button: grab and slide the land (2026-12-29)
- `js/grab.js` (the same file in both cities) makes the grabbed spot stay under the pointer. On from the hand button under the zoom buttons, or while `Space` is held; right-drag or two fingers then turn. A short tap on `Space` still pauses traffic. Turning stays the starting mode.
- `keepAboveGround()` waits to follow the hills until the land is let go, then catches up over 0.8 s. New code that listens for clicks on the model must ignore presses that moved.
- **Weak:** a drag that starts on a landmark label does nothing, as with turning. Near the horizon the land moves slower than the pointer, on purpose.
- **Not checked:** Safari, a real trackpad and a real phone.

## Weather menu and rare weather (Claude, 2026-12-29)
- **`js/weather_menu.js` (new, the same in every city):** the weather button opens a panel with Live weather, Usual sky and 12 simulated kinds. `SIMULATED` holds made-up Open-Meteo reports that go through `readWeather()`, so real and simulated weather look alike. Simulated weather keeps the chosen hour. It is named on the button, in the panel, and on phones in the note at the top once the menu closes. Share links carry it as `w=`.
- **New in `js/weather.js`, for live reports too:** hail (codes 96 and 99), freezing rain and drizzle (56, 57, 66, 67) with icy ground, blizzard (heavy snow with wind from 13 m/s) and windy dry days (from 11 m/s) with leaves and swaying trees. `FALLING` holds what is in the air. `createWetGround()` now also puts snow and ice on everything solid that faces up, such as landmark roofs, boats and cars, and leaves the bottom of the water alone.
- **Trees** are found by mesh names that end in `TreeCrowns`, no longer through `SOAKS`.
- Thunderstorms no longer bring a bright fog bank.
- **Checked** (Chromium, software WebGL, made-up reports): the menu at 1440 x 900, 390 x 844 and 844 x 390, in dark mode; live, a failed report, quick changes, share links; Reduce Motion (nothing moves); 1,500 moving frames through every weather with labels; both rides in a blizzard; all themes in snow, hail and wind. `qa_geometry.py`: 0 failures.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates, how hail and wind sound.
- **Weak:** hail does not bounce and has no sound of its own beyond louder rain. The shadows of swaying trees stand still.
- The Seine has no whitecaps.

## Live weather you can see (Claude, 2026-12-29)
San Francisco's live weather, now in Paris. Future cities copy it from here.
- **`js/weather.js`:** the same file in every city. It reads the Open-Meteo report and makes the rain, snow, wet ground and lightning.
- **`environment.js`:** `look` eases towards the report in about two seconds and is mixed into the sky, sun, haze, clouds and mist (`cover`, `gloom`, `gray...`). `SOAKS` lists what gets wet or white here, by mesh or material name: streets, pavements, roofs, gardens, lawns and trees. Landmark roofs share the material name `LandmarkRoof`. `createWetGround()` must run after everything is in the scene and before the shaders compile.
- **`main.js`:** passes `gray` to the Seine and `lamps` to windows and headlights, so a dark day lights some of them.
- **`terrain.js`:** `updateWater()` takes `gray`. **`ui.js`:** `readWeather()` replaces the old list of codes. **`shared/sound.js`:** rain, and thunder after each flash.
- Live weather shows only what really falls, so the Christmas theme's own snow stops while it is on.
- **Checked** (Chromium, software WebGL, made-up reports): 13 weather codes on the button on desktop and in lite at 390 x 844, clear to snow by day and night, Christmas and spring themes, 1,500 moving frames with labels in a storm (one frame in 60 drawn), both rides in the rain or snow, Reduce Motion (rain hangs still, no flash), an empty report, thunder level (peak 0.5 of full scale).
- **Not checked:** Safari, a real phone, a real graphics card, frame rates, a real rainy report, how rain and thunder sound to an ear.
- **Weak:** landmark walls, terraces and bridge stone do not get wet or white. The people keep their clothes and carry no umbrellas.
- **Opening view:** 262 calls and 2,240,335 triangles as before; at most 263 calls and 2,258,335 in a storm.

## Finished
- **Map data pipeline (`scripts/fetch_data.py`, stdlib only):** Bakes 5.1 × 3.0 km (`48.8490..48.8760`, `2.2840..2.3535`) from Mapzen Terrarium elevation (10 m grid, integer decimetres, `28.5 m` river offset, Seine bed carved to `-2.0 m` from OSM water relations), **IGN BD TOPO® V3** (`BDTOPO_V3:batiment`, Licence Ouverte 2.0, `21,430` fetched / `20,003` slab-interior buildings with `2,257` open courtyard inner rings and `hauteur` gutter heights), and Overpass OSM roads, bridges, raised Métro track, parks with holes, water polygons, and trees.
- **City fabric (`terrain.js`, `buildings.js`, `roads_transit.js`, `environment.js`, `street_details.js`, `pedestrians.js`):** Vertical stone quay walls, Parisian limestone strata skirt, Seine water shader, 5 procedural Haussmann/limestone facade styles with night-lit windows, 3D zinc mansard roofs with dormers and instanced chimneys, 20 modelled Seine bridges, joined-up streets with European white markings and right-hand traffic, garden paths and Paris streetlamps.
- **All 11 landmarks (`js/landmarks/*.js`, all `mergeStatic`):** Eiffel Tower (open 330 m wrought-iron lattice, night sparkles, rotating beacon), Notre-Dame de Paris, The Louvre & I. M. Pei Pyramid, Arc de Triomphe (open vaults & eternal flame), Trocadéro (Palais de Chaillot & Warsaw Fountain), Grand Palais & Petit Palais, Pont Alexandre III (single arch, 4 pylons with gilded Pegasi), Les Invalides (107 m gilded dome & Cour d'Honneur), Place de la Concorde (Luxor Obelisk & twin fountains), Musée d'Orsay (glazed train shed & twin golden clocks), and Palais Garnier. Plus 12 secondary zoom-aware district labels and verified tour notes.
- **Rides, seasons & interface:** Seine river boat (terrain-verified deep-water centerline passing under bridges) and elevated Métro Line 6 train (Passy -> Pont de Bir-Hakeim -> Dupleix). Five themes (see below), `Europe/Paris` clock, `°C`/`km/h` live weather (Open-Meteo), Web Audio river/wind/bells/Métro ambience, `paris_diorama_bookmarks_v1` storage key, Walk/Jetpack/Tour/Share links.
- **Home page & QA:** Added `images/paris/` (`cover.webp` 2400×1350, 4 close-ups 1000×750, 4 transparent 1616×804 WebP slab cutouts with front SW corner aligned at `(764, 798)`), prepended Paris to `dioramas.js`, updated `README.md` with credits, and added `scripts/qa_geometry.py` (0 failures).

## Weak or Missing
- **Sculptural statuary:** Hero sculptures (Pont Alexandre III Pegasi, Arc de Triomphe reliefs, Palais Garnier Apollo, Concorde fountain deities, Récipon quadrigas) are expressive low-poly silhouettes rather than high-poly carved statuary to stay well inside triangle and draw-call budgets.
- **Lite mode headroom:** `?quality=lite` cuts triangles ~21% (`2.24M -> 1.77M`, staying under `1.80M` across all 5 themes, peaking at `1.78M` in `spring` and `christmas`). Further mobile savings would come from simplifying distant mansards or lowering lite tree count.
- **Traffic & secondary paths:** Garden paths cover the main gardens only.

## Fixed in Review (2026-12-26)
- Took in the San Francisco fixes merged after this branch started: the label loop that froze the page (`cur.sy = hit.sy + gap + 1` in `ui.js`), `keepAboveGround()` & `screenSpacePanning = false` in `controls.js`, and the tabbed phone menu (`data-group`).
- `tidy_buildings()` in `fetch_data.py` lowers 166 free-standing kiosks and removes 7 blocks on the line 6 viaduct. Place de la Concorde sits centred between its mapped fountains. Ride cameras clear houses and bridge decks.

## Upgrades (2026-12-26)
- **Streets (`streets.js`), trees (`environment.js`), bridges (`bridges.js`), river walls (`terrain.js`), garden paths (`data/park_paths.json`), Métro stations (`metro.js`), Louvre/Notre-Dame & themes (`themes.js`):** Joined asphalt & kerbs, 11,900 instanced trees (4,500 lite), 20 real-profile Seine bridges + ramps, Passy/Bir-Hakeim/Dupleix elevated stations, and 5 lazy-built seasonal themes.

## City of Light & Landmark Upgrades (`paris-city-of-light`)
- **Phase 1 — Budget Reclaim & Night Illumination Engine:** Merged Parisian tree crowns into a single two-lobe geometry with 3-sided open trunks (`environment.js`) and tuned tiny courtyard shed/chimney cutoffs (`buildings.js`), reclaiming ~263K desktop triangles. Added directional architectural uplight shader (`applyUplightShader` in `js/landmarks/shared.js`) across all 10 limestone landmarks, single-draw-call `ParisNightHalos` (`js/night_halos.js`), Seine riverbank golden shimmer (`terrain.js`), bridge evening arch glow (`bridges.js`), and *Bateau-Mouche* twin bow searchlights (`roads_transit.js`).
- **Phase 2 — Eiffel Tower, Arc de Triomphe & Bastille Day:** Added 4-sided 1st-deck pavilions, arcade mullions, 72-scientists frieze, dual 2nd-deck balconies, denser upper X-bracing, elevator core, per-bulb strobe *scintillement* shader (`900` desktop / `420` lite), summit flare, and Tricolore/Christmas shaders (`eiffel_tower.js`). Added sculpted high-reliefs, coffered vault rosettes, animated Bastille Day hanging Tricolore flag, and Christmas arch lights (`arc_de_triomphe.js`). Upgraded Bastille Day fireworks to 10 multi-stage shells + glowing Tricolore drone swarm (`environment.js`), and extended Pont d'Iéna (`bridges.js`).
- **Phase 3 — Notre-Dame, The Louvre & Pont Alexandre III:** Excluded 3 stray IGN blocks in Square Jean XXIII and 2 beneath Arc du Carrousel (`buildings.js`). Added Neo-Gothic Sacristy, pierced transept gables with glowing oculi, bell-tower louver blades, open spire lantern colonnettes, and oxidized-copper 12 Apostles & 4 Evangelists (`notre_dame.js`). Trimmed Cour Napoléon plaza overhang, added Perrault's East Colonnade, refined Pyramid daylight transparency & night lantern glow, and rebuilt Arc du Carrousel with 3 open semicircular vaults, 8 rose-marble columns, and a bronze Quadriga (`louvre.js`). Upgraded Pont Alexandre III (`pont_alexandre_iii.js`) with sculpted rearing winged Pegasi & Fame, seated figures, smooth abutment/roadway joins with European lane markings, gilded crests/rosettes, and 5-globe candelabras.
- **Phase 4 — Grand & Petit Palais, Les Invalides, Palais Garnier, Concorde, Musée d'Orsay & Trocadéro:** Applied `getScaledPalaceFacadeTextures()` + `applyBoxBayUVs()` across stretched palace wings. Added dark nave depth, sculpted Récipon quadrigas, and animated Christmas *"Le Grand Palais des Glaces"* vault lighting to Grand Palais, plus Beaux-Arts arched *Porte Dorée* entrance, stairs, mansards, and peristyle garden pools to Petit Palais (`grand_petit_palais.js`). Added mansards, drum clerestories, and gold-on-charcoal cupola flutes/trophies to Les Invalides (`les_invalides.js`). Rebuilt Palais Garnier's 7-arch South Facade, rose-marble loggia, ribbed copper dome & Apollo/Pegasi, and re-aimed its camera (`config.js`, `qa.js`) to Place de l'Opéra. Skipped the 2 offset Concorde OSM basins (`terrain.js`), added gilded obelisk hieroglyphs & animated Bastille blue/red fountains (`concorde.js`), gave Musée d'Orsay 7 semicircular riverfront glass arches & parapet statues (`musee_dorsay.js`), and sculpted Trocadéro rooftop bronzes & surging theme-lit Warsaw Fountain cannons (`trocadero.js`).
- **Phase 5 — Seasonal Illuminations, Christmas Paris & District Landmarks:** Added merged **Colonne Vendôme** (44.3 m) and **Sainte-Chapelle** (75 m spire, excluding only its IGN footprint) in `js/landmarks/district_accents.js`. Overhauled Christmas (`themes.js`) with custom shimmering `ShaderMaterial` lights: full Champs-Élysées Blachère champagne-gold canopy (`~663` trees + braids), Avenue Montaigne white/blue trees, 18.5 m Notre-Dame Parvis tree, Place Vendôme 8 conical firs & arcade garlands, Hôtel de Ville drifting blue-and-white snowflake curtain & Enchanted Forest, Galeries Lafayette / Printemps / Concorde palace garlands, Tuileries light arches & chasing-bulb Grande Roue, theme-filtered night halos (`landmarks.js`), and expanded Spring blossom orchards (`environment.js`).
- **Phase 6 — Home Images & Final QA:** Re-rendered `images/paris/` (`cover.webp` 2400×1350, `share.jpg` 1200×630, 4 close-ups 1000×750, and 4 transparent 1616×804 WebP slab cutouts aligned at `(764, 798)` with `bg_alpha=0`). *Since replaced:* the cutouts, cover and share picture now use a long lens so the slab looks level; follow the recipe in `dioramas.js` when remaking them.

## Fixed in Review (2026-12-27)
- **Bridges:** Pont d'Iéna's parapets no longer stand in the road on the Trocadéro side, and a short street in `roads_transit.js` joins it to the Quai Jacques-Chirac. Pont Alexandre III stops at the kerb instead of covering a zebra crossing.
- **Landmarks:** Arc du Carrousel stood about 8 m above the ground. Musée d'Orsay, the Grand Palais and the Petit Palais have proper arched openings.
- **Themes:** Avenue Montaigne's lights followed a line that missed the avenue. Far bulbs are dimmed so the Champs-Élysées does not turn into one white glare. The flag under the Arc keeps its colours at night.
- **Tested:** 1,500 moving frames with labels (Everyday and Christmas), both rides, all five themes. Safari, a real phone and real frame rates are still untested.

## Bridge Ends and Traffic (2026-12-27)
- **`junctions.js`:** `joinStreets()` runs before anything is placed beside the streets. It carries every road bridge on to its quay road where the map leaves a gap, and keeps the short underpasses at Pont d'Iéna on the surface. Seven mouths of longer tunnels (Alma, Cours la Reine, Concorde, Tuileries) have low walls and a darkening roadway instead of a blunt end.
- **`traffic.js`:** cars follow a network of streets and bridges and pick their next street at each junction. They leave only at the edge of the model or in a tunnel, and another car comes in elsewhere. 220 cars, 110 in lite.
- **Checked:** 10 simulated minutes at 30 steps a second: no car turned round, jumped or changed height suddenly, and cars crossed 15 of the 16 road bridges (all 16 are connected). Both ends of all 16 road bridges from above, 1,500 moving frames (Everyday and Christmas), both rides, five themes on desktop and phone size, Reduce Motion.
- **Simplified:** the map data has no one-way streets, so cars use both directions everywhere. Cars don't wait for each other or stop at crossings. OpenStreetMap marks the real Pont d'Iéna as closed to private cars; here they still cross it.

## What Was Checked vs. Not Checked
- **Checked:** Headless Chromium (Playwright + SwiftShader, serving local Three.js r164 because CDN DNS is disabled in this VM): post-render desktop & `?quality=lite` draw calls and triangles across all 5 themes, visual inspection of every upgraded landmark (day & night), all 5 themes, refreshed `images/paris/` assets, and homepage `/` Paris cutout alignment; `1440×900` UI buttons (River boat, Métro 6, Walk, Jetpack, Tour, Labels, Reset), `390×844` touch phone menu (`Scene`, `Camera`, `More`, 17 `data-group` controls), live rAF camera/labels tick (0 freezes), 0 Paris console/page errors, `scripts/qa_geometry.py` (0 failures), and `git diff main --stat` (changes confined to `dioramas/paris/` and `images/paris/`).
- **Not checked:** Hardware GPU frame rate, physical phone touch gestures, and audible Web Audio output.

## Metrics
- **Desktop, opening view (Everyday / peak theme):** 264 calls & 2,262,145 tris (`spring` peak: 2,273,089 tris; `autumn`: 309 calls; limits 900 and 2.5M).
- **Lite, 390×844 (Everyday / peak theme):** 264 calls & 1,787,368 tris (`spring` peak: 1,796,008 tris; limit 1.8M).
- **Compressed page download (without Three.js and fonts):** 1.41 MB (`~1.61 MB` with `cutout-13.webp`; limit 4 MB).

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
- Walkers on the squares keep out of the mapped ponds and basins. Some used to stand in the pond on the Champ de Mars.
- People cast shadows here now, as they do in San Francisco.
- **Checked** (Chromium, software WebGL): 1,550 moving frames with labels, every theme, day and night, walk, jetpack, tour, rides started, 390 x 844 with touch, dark mode with Reduce Motion. No console errors.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates.
- People keep walking with Reduce Motion on, as before.

| Opening view, no shadow pass | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 265 calls, 2,262,145 tris | 263 calls, 2,240,335 tris |
| Lite 390 x 844 | 265 calls, 1,787,688 tris | 263 calls, 1,765,908 tris |
