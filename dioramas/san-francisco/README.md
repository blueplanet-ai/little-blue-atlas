# San Francisco 3D diorama (4.5 × 5.1 km)

Downtown San Francisco and the bay in Three.js, built from **OpenStreetMap** buildings, streets, piers and parks laid over **Mapzen / USGS SRTM** elevation.

## Landmarks
Ferry Building, Salesforce Tower, Transamerica Pyramid, Bay Bridge (West Span), Nob Hill and Grace Cathedral, Coit Tower, Lombard Street, Pier 39 and Fisherman's Wharf, Union Square, City Hall and Civic Center, Ghirardelli Square and Aquatic Park, Oracle Park.

## What moves
Cable cars, streetcars, buses, cars (including 10-lane traffic across both decks of the Bay Bridge), ferries and sailboats with foam wakes, gently bobbing moored historic ships and fishing trawlers, pedestrians across sidewalks, major plazas, Pier 39's Bay End, and the Embarcadero Overpass Skybridge, gliding Bay seagulls, and at Pier 39 the double-decker carousel (22 bobbing horses), animated silver **Bay Plunge** drop tower, K-Dock organic float cluster, barking and porpoising swimming sea lions, flags, pennants, 2 SW charter vessels, 2 Pier 41 Blue & Gold ferries, and high-density marina boats. `js/pier39.js` holds Pier 39's chamfered deck, Bay End courtyard village, breakwaters, skybridge, Pier 41, wakes, and sights; `js/living.js` holds the gulls, bridge traffic, and night halos.

Traffic follows working lights, and cars turn from street to street, so they only leave at the slab's edge. There are more of them around 8:00 and 17:30. In Everyday, fog comes in from the west before dawn and is gone by 11:00. In the Christmas theme, fireworks go up off the Ferry Building at midnight. Parrots circle Coit Tower, and now and then a whale comes up in the bay.

## Visual Details & Recent Upgrades
- **Pier 39 Photo-Matched 3-Phase Rebuild (`js/pier39.js`, `js/landmarks.js`, `js/config.js`, `js/buildings.js`, `js/pedestrians.js`, `js/qa.js`)**:
  - **Phase 1 — Chamfered Deck, Courtyard Village & Carousel**: Replaced the rectangular deck + semicircular tip with the real extruded chamfered polygonal footprint (`PIER39_OUTLINE`, `PIER39_DECK.north = -168`, `createPier39DeckGeometry()`, `addPier39Perimeter()`). Updated the mid-pier 16 village shops to tighter spacing (`z = 88 - i * 21.5`) with weathered cool grey-brown coastal siding, crisp off-white fascia trim, low-pitched charcoal-slate roofs (`#353b42`–`#4b535c`), rooftop skylights/HVAC units, and selective awnings. Built `addBayEndVillage()` wrapping the relocated **Carousel (`z = -118`)**: NE *Bubba Gump / Candy Baron / SF Sailing Co. / Lorenzo's* L-block (recessed white rooftop HVAC yard + red-and-white *Lorenzo's* facade), East *Image Arts / Humble Sea Brewing* block (semicircular recessed white upper courtyard opening east), SW *Magnetron / Love on Haight / Sea Lion Viewing Area* cluster (3 angled solar panel arrays + beveled viewing boardwalk with telescopes), repainted **light powder-blue & crisp white Carousel roof** with octagonal silver cupola, 2 matching blue/white ticket booths, cobalt-blue arched canopy tunnel, and animated silver **Bay Plunge** drop tower (`Pier39BayPlungeCar` registered in `animatedNodes`). Widened Pier 39's OSM exclusion box in `js/buildings.js` (`|localX| < 54`, `localZ > -176`).
  - **Phase 2 — Organic K-Dock, Angled Breakwaters & High-Density Marinas**: Replaced the 2×4 barge grid with **11 organically staggered weathered-timber floats** (`kDockSpecs`) beside the small floats from the map (`kDockFloats()`), tucked right off the beveled Sea Lion Viewing Area with an inclined access gangway, **~160 basking/barking sea lions**, and **10 wet-fur swimming sea lions** with feathered V-wakes in surrounding open channels. Replaced boxy breakwaters with the real **2-segment angled East Marina riprap & timber breakwater** (along the mapped outer dock, clear of every slip) and the **single NW Pier 41 pale-concrete/timber breakwater arm** (keeping the bay mouth in front of K-Dock open) plus red/green harbor navigation beacons. Upgraded `layoutMarina()` to populate **both sides** of East Marina's 5 long OSM docks (~120–135 mostly white yachts/cruisers), added **2 shorter West Marina docks** south of K-Dock (clear channel at `z = -66..-88`), and moored **2 larger white/navy SW charter vessels** (`charterSpots`).
  - **Phase 3 — Skybridge, Sculpted Aquarium, Terracotta Plaza, Pier 41 & Pedestrians**: Added `addPier39WaterfrontApproach()` featuring the **Embarcadero Pedestrian Overpass Skybridge** (`x = -22.5, z = 126..210, y = deckTop + 5.1`, clearing streetcars/traffic with sidewalk/median-only piers ending at the mapped Pier 39 Garage, with stairs down to the Entrance Plaza), warm **terracotta brick Entrance Plaza inlay** + circular stone fountain medallion + *Flyer Thrill Zone* / *Pier Market* signage, **Plaza de California** curved lawns & 10 fan palms, and the angled **Pier 41 Wooden Pier** (`(-58, 104)` → `(-118, 8)`) with gatehouse and **2 bobbing Blue & Gold Fleet excursion ferries**. Reshaped **Aquarium of the Bay** with a bright ocean-blue wave roof (`#2e78a6`) + adjoining beige-limestone wedge wing. Updated `isOnPier39Deck()` in `js/pedestrians.js` with **18 Bay End strollers** and **8 Overpass Skybridge walkers** (flush at `floorY = baseY + top + 5.44`). Added the **`pier39_bay_end`** diagnostic shot to `js/qa.js`.
  - **Core Pier 39 Props Retained**: Entrance Info Kiosk, *Guardians of the Gate* bronze sea lion sculpture, Fog Harbor / Hard Rock / Wipeout / Swiss Louis signage, **Musical Piano Stairs**, twin curved brass Carousel stairs (`CAROUSEL_STEPS = 15`), bistro lights, pennants, and Christmas 60-ft Musical Tree (`p39Xmas`).
- **Waterfront & Harbor (`js/roads_transit.js`, `js/landmarks.js`, `js/terrain.js`)**: Textured granite Embarcadero seawall with world-scaled UVs, cast-iron mooring bollards and promenade benches, gentle swell bobbing across the 4 Embarcadero/Pier 45 historic ships, 3 Hyde Street Pier ships, and 22 Fisherman's Wharf crab trawlers, plus rippling warm city-light shoreline reflections in the Bay water shader at night. **South Beach Harbor** (`js/south_beach.js`) has its docks, breakwater and moored sailboats, and the Bay Bridge shows its full first span out to the center anchorage.
- **Downtown Streets, Plazas & Rooftops (`js/street_details.js`, `js/pedestrians.js`, `js/buildings.js`, `js/living.js`)**: Bay Bridge West Span traffic fading cleanly past the Rincon Hill anchorage, BART Embarcadero / Montgomery / Powell / Civic Center station canopies, Market Street *Path of Gold* triple-globe bronze streetlamps, North Beach and Union Square sidewalk cafe umbrellas, aligned plaza walkers across Pier 39, Union Square, Civic Center Plaza, and Ghirardelli Square terraces, plus instanced mid-rise rooftop skylights, brick chimneys, and cedar wooden water towers.

## Controls
- **Model**: drag to turn, scroll or pinch to zoom, right-drag or two fingers to slide, double-click to fly to a spot. The hand button, or holding `Space`, lets you grab the land and slide it (`js/grab.js`); right-drag or two fingers then turn it. Tapping `Space` pauses traffic.
- **Walk (`G`) and Jetpack (`J`)**: `WASD` or the on-screen pad to move, drag to look, `Shift` to go faster, `Space`/`E` up and `Q` down with the jetpack, `Esc` to return. Walkers stop at walls.
- **Tour and rides**: landmark stories, the Powell-Hyde cable car (out by Jackson, back by Washington) and the bay ferry. Click any car, bus, streetcar or ferry to ride along.
- **Look things up**: click a building for its name, address, year, height and use. Search (`/`) finds streets, landmarks, parks, piers, buildings and addresses.
- **Scene**: Everyday, Lunar New Year, Pride, July 4, Fleet Week and Christmas (Pride and Fleet Week live in `js/themes.js` and load when first picked), the hour of the day, and the weather: live, or one of 12 simulated kinds such as snow or hail. On phones these are behind the Scene button.
- **Share view** copies a link such as `#v=300,200,-300,0,20,0&t=20&s=christmas` (camera, hour, season).
- **Sound** is off until turned on. Most of it is made in the browser (`js/sound.js`). It follows the view, theme, hour and weather: waves, wind, streets, rain, gulls, sea lions, horns and bells, fireworks on July 4 and at New Year, Fleet Week's jets, and the vehicle being ridden.

### Recordings
Fireworks and firecrackers are real recordings in `assets/sounds/` (142 KB), loaded the first time sound is turned on. All are CC0, cut and levelled for the model.

| File | Source |
| --- | --- |
| `firework-1.mp3` | [Single Firework](https://freesound.org/people/richwise/sounds/455453/) by richwise |
| `firework-2.mp3` to `firework-4.mp3` | [Fire crackers, New Year 2023](https://commons.wikimedia.org/wiki/File:Fire_crackers_-_New_Year_2023_-_2022-12-31T23-53-56.ogg) by Almanta |
| `rocket.mp3` | [Firework Single Rocket #1](https://freesound.org/people/Kinoton/sounds/347163/) by Kinoton |
| `firecrackers.mp3` | [Chinese Firecrackers](https://freesound.org/people/Lenguaverde/sounds/380157/) by Lenguaverde, recorded in Beijing |

## How it stays fast
- `js/batch.js` merges parts that never move and share a material, which cuts draw calls to about a third.
- `js/device.js` gives touch devices smaller textures and shadows. Add `?quality=high` or `?quality=lite` to force one.
- `js/main.js` redraws shadows every few frames and lowers the resolution if the frame rate drops.
- Textures are WebP.

## Run Locally
```bash
cd dioramas/san-francisco
python3 -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

## Refresh OSM / Elevation Data
```bash
python3 scripts/fetch_sf_data.py
```

Ground paving, lawns, paths, water basins, planting and mapped trees (`data/ground.json`, made by `scripts/build_ground.py`) come from OpenStreetMap and the **San Francisco Street Tree Inventory** ([data.sf.gov](https://data.sf.gov/), public domain). `js/ground.js` paints the 4096 px (2048 px lite) ground map canvas, builds missing water basins, and runs dynamic near/far tree LOD plus distance-culled shrubs, flowers, hedges and path-facing benches. `js/places.js` finishes Embarcadero Plaza (open red brick without the concrete Vaillancourt Fountain removed in 2026), Sue Bierman Park, Washington Square (Benjamin Franklin statue and Marini Plaza fountain), Yerba Buena Gardens (MLK Memorial Waterfall, East Garden and playgrounds), Levi's Plaza (Hard Park carnelian granite fountain and Soft Park meandering stream) and Fort Mason's Great Meadow, along with court lines, planters, café sets and playground pieces.

Building addresses, years and uses (`data/building_info.json`) come from San Francisco's open data: the Assessor's secured property tax rolls (`wv5m-vpq2`, PDDL) and land use (`c5ge-t6pj`, CC0). They are stored by building index, so run this after every data refresh:
```bash
python3 scripts/build_building_info.py
```

The raised I-80 and its ramps (`data/freeway.json`) come from OpenStreetMap motorway ways, which the main download flattens. Run this after a data refresh, with map files saved from `api.openstreetmap.org/api/0.6/map`:
```bash
python3 scripts/build_freeway.py map1.osm map2.osm
```
It also marks the flat copies of those roads in `osm_roads.json` and lowers or empties buildings in `osm_buildings.json` that would poke through the deck.

Buildings that OpenStreetMap draws as relations (with courtyards, or several blocks under one name) carry `"r": 1` in `osm_buildings.json`, and their courtyards are in `"i"`. To renew only those, or the waterfront lots in `data/lots.json`, use map files that cover the area:
```bash
python3 scripts/add_building_relations.py tile1.osm tile2.osm ...
python3 scripts/build_lots.py tile1.osm tile2.osm ...
```
`js/tower_styles.js` lists about 45 named towers with their wall colour, window pattern and glass, read by eye from photographs on Wikimedia Commons (no photo is used in the model). Names are matched against `n` in `osm_buildings.json`. Towers without an entry get a plausible mix. The shader in `js/buildings.js` draws the patterns, shopfronts and top floors.

`js/ballpark.js` (Oracle Park) and `js/cathedral.js` (Saint Mary's roof) are built by hand on mapped outlines. The cars and buses in the lots are made up.
