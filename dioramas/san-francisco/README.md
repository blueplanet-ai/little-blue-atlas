# San Francisco 3D diorama (3.6 × 4.2 km)

Downtown San Francisco and the bay in Three.js, built from **OpenStreetMap** buildings, streets, piers and parks laid over **Mapzen / USGS SRTM** elevation.

## Landmarks
Ferry Building, Salesforce Tower, Transamerica Pyramid, Bay Bridge (West Span), Nob Hill and Grace Cathedral, Coit Tower, Lombard Street, Pier 39 and Fisherman's Wharf, Union Square, City Hall and Civic Center, Ghirardelli Square and Aquatic Park.

## What moves
Cable cars, streetcars, buses, cars (also on both decks of the Bay Bridge), ferries and sailboats, people, seagulls, and at Pier 39 the carousel, sea lions, flags and moored boats. `js/pier39.js` holds Pier 39's shapes and sights, `js/living.js` the gulls, bridge traffic and night halos.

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
