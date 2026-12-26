# San Francisco 3D diorama (3.6 × 4.2 km)

Downtown San Francisco and the bay in Three.js, built from **OpenStreetMap** buildings, streets, piers and parks laid over **Mapzen / USGS SRTM** elevation.

## Landmarks
Ferry Building, Salesforce Tower, Transamerica Pyramid, Bay Bridge (West Span), Nob Hill and Grace Cathedral, Coit Tower, Lombard Street, Pier 39 and Fisherman's Wharf, Union Square, City Hall and Civic Center, Ghirardelli Square and Aquatic Park.

## What moves
Cable cars, streetcars, buses, cars (including 10-lane traffic across both decks of the Bay Bridge), ferries and sailboats with foam wakes, gently bobbing moored historic ships and fishing trawlers, pedestrians across sidewalks and major plazas, gliding Bay seagulls, and at Pier 39 the double-decker carousel (22 bobbing horses), K-Dock barges, barking and porpoising swimming sea lions, flags, pennants, and marina boats. `js/pier39.js` holds Pier 39's shapes, wakes, and sights; `js/living.js` holds the gulls, bridge traffic, and night halos.

## Visual Details & Recent Upgrades
- **Pier 39 & K-Dock (`js/pier39.js`, `js/landmarks.js`, `js/config.js`)**: Weathered reclaimed-redwood vertical-plank siding, planked boardwalk with extended entrance apron (`PIER39_DECK.south = 136`), Entrance Info Kiosk, *Guardians of the Gate* bronze sea lion sculpture, Fog Harbor / Hard Rock / Wipeout / Bubba Gump / Swiss Louis signage and wrap-around Bay End restaurant decks, **Musical Piano Stairs**, animated 2-story Venetian Carousel with twin curved exterior stairs, **Sea Lion Center** pavilion on the raised K-Dock viewing deck, flush K-Dock float sea lions, sculpted wet-fur swimming sea lions with feathered V-wakes, waterline-aligned marina finger piers with guide pilings, and creosote-timber wave-attenuator breakwaters enclosing East and West Marinas.
- **Waterfront & Harbor (`js/roads_transit.js`, `js/landmarks.js`, `js/terrain.js`)**: Textured granite Embarcadero seawall with world-scaled UVs, cast-iron mooring bollards and promenade benches, gentle swell bobbing across the 4 Embarcadero/Pier 45 historic ships, 3 Hyde Street Pier ships, and 22 Fisherman's Wharf crab trawlers, plus rippling warm city-light shoreline reflections in the Bay water shader at night.
- **Downtown Streets, Plazas & Rooftops (`js/street_details.js`, `js/pedestrians.js`, `js/buildings.js`, `js/living.js`)**: Bay Bridge West Span traffic fading cleanly past the Rincon Hill anchorage, BART Embarcadero / Montgomery / Powell / Civic Center station canopies, Market Street *Path of Gold* triple-globe bronze streetlamps, North Beach and Union Square sidewalk cafe umbrellas, aligned plaza walkers across Pier 39, Union Square, Civic Center Plaza, and Ghirardelli Square terraces, plus instanced mid-rise rooftop skylights, brick chimneys, and cedar wooden water towers.

## Controls
- **Model**: drag to turn, scroll or pinch to zoom, right-drag or two fingers to slide, double-click to fly to a spot.
- **Walk (`G`) and Jetpack (`J`)**: `WASD` or the on-screen pad to move, drag to look, `Shift` to go faster, `Space`/`E` up and `Q` down with the jetpack, `Esc` to return. Walkers stop at walls.
- **Tour and rides**: landmark stories, the Powell-Hyde cable car (out by Jackson, back by Washington) and the bay ferry.
- **Scene**: Everyday, Valentine, July 4, Autumn, Christmas and Lunar New Year, the hour of the day, and live weather. On phones these are behind the Scene button.
- **Share view** copies a link such as `#v=300,200,-300,0,20,0&t=20&s=christmas` (camera, hour, season).
- **Sound** is off until turned on. It is made in the browser, so there are no audio files.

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
