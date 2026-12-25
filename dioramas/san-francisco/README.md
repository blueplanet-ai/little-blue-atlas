# San Francisco · Northeast 3D Diorama (3.1 × 2.7 km)

Interactive Three.js 3D diorama of Northeast San Francisco built from real **OpenStreetMap** building footprints, street networks, piers, and parks combined with **Mapzen / USGS SRTM Terrarium** elevation data.

## Included Landmarks
- **Ferry Building & Embarcadero**
- **Salesforce Tower** (with animated evening LED crown)
- **Transamerica Pyramid**
- **Bay Bridge (West Span)** (with animated evening Bay Lights)
- **Chinatown & Portsmouth Square**
- **Nob Hill & Grace Cathedral**
- **Coit Tower (Telegraph Hill)**
- **Lombard Street** (crooked red-brick switchbacks & hydrangeas)
- **Pier 39 & Fisherman's Wharf**

## Controls
- **Model View**: Drag to orbit, scroll to zoom, right-drag to pan, double-click anywhere to focus.
- **Walk (`G`) / Jetpack (`J`)**: `WASD` to move, drag or arrow keys to look, `Shift` to sprint, `Space`/`E` to ascend and `Q` to descend (Jetpack), `Esc` to return to Model View.
- **Tour & Transit Follow**: Open **Tour** for guided landmark stories, Auto Tour, or **Follow Cable Car** / **Follow Bay Ferry**.
- **Atmosphere**: Switch between **Spring**, **Karl Fog**, **Golden**, and **Winter** (rain), scrub the 24-hour clock (`T` to play/pause), or pause traffic (`Space`).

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
