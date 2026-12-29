# Sydney Harbour Diorama — Handoff

## Done / Next
- **Done:** Part 1 Steps 1–7 complete and pushed on `gemini/sydney` (PR #39 updated, awaiting owner review/merge). Not merged.
- **Next:** Part 2 (`gemini/sydney-details`, branched from `main`) once Part 1 is live.

## Finished (Part 1)
- **Merged `main` & Paris viewer parity:** Kept all of `main` + Sydney in `README.md`; linked `atlas-icon.ico`, `atlas-icon.svg`, and `atlas-touch-icon.png`; ported `grab.js`, `tips.js`, `#view-hint`, `people.js` (with Sydney summer `WARDROBE`, camera distance arg, pond exclusion), labelled ride buttons, collapsed Camera pad, and short mobile tour card.
- **Home page & assets:** Updated `globe.js` pitch (`facing(d)` southern-hemisphere `58°` + opening spin `facing(place)[1]`), added Sydney link above Paris in `#entries`, converted cover and 4 close-ups to WebP (`share.jpg` kept), and remade all `images/sydney/` assets. Cutouts recaptured at `fov = 13.8°`, leveled NE azimuth `48.062°`, unclipped bottom corner (`164..2236, 175..1186` scaled to `1605×783` at `(4, 15)` on `1616×804`, `corner_alpha = [0, 0, 0, 0]`).
- **Harbour Bridge approaches:** Replaced `isHarbourBridgeCore` whole-road skip with `clipPolylineOutsideMainBridge` in `bridges.js` and removed stub ramps in `harbour_bridge.js`. Built unified shared road+rail viaducts joining the mapped Bradfield Highway / Warringah Freeway (north) and Western Distributor / city streets (south), switched centre lines to double white, and smoothed `NORTH_RAIL_SPINE` (`max grade 0.0271`, `1 in 36.9 <= 1 in 25`).
- **Sydney Opera House:** Placed world-aligned (`rotY = 0`) at OSM `relation 9596872` (`OPERA_PODIUM_RING`, 57 verts, centre `(245.7, -235.7)`), stepped podium + flush Monumental Steps (`rotY = -0.218`), and 12 overlapping forward-leaning `R = 75.2 m` spherical shells aligned to OSM bearings (`67 m` peak).
- **Continuous left-hand traffic:** Ported `junctions.js` (21 tunnel mouths, gap bridging `<= 14 m`, `ow` respected) and `traffic.js` (left-hand `(+tz*lane, -tx*lane)`, smooth slope pitch, edge/tunnel fade-out); removed jumping cars and old `createBridgeTraffic`.
- **Smaller fixes:** Removed Botanic Garden pink flower-bed grid overlapping pond/paths; expanded Circular Quay exclusion + skipped overlapping wharf piers and unnamed `t >= 4` wharf boarding gangways; added Central Barangaroo Harbour Park turf & fenced construction site; skipped Luna Park elevated boardwalk stubs and switched its apron to paved concrete/stone; switched bare foreshore sand to paved stone tones; added the 3 fault bullets to `AGENTS.md` and Checks 10–11 to `qa_geometry.py`.

## Weak or Missing (deferred to Part 2)
- **City towers:** ~180 of 207 towers over 60 m still share one grey-blue glass facade (replace with procedural tower shader styles).
- **City at night:** Coarse white window dots and flat dark harbour water reflections.
- **Themes:** Theme buttons need `view` fly-to targets; NYE fireworks are too few/small from the overview and the water glow disc has a hard edge.
- **Train ride camera:** Partially obstructed by bridge steel beams near the arch/approach.
- **Z-fighting:** Minor flicker near St Mary's Cathedral, MCA, and Observatory (needs dynamic near plane + surface separation).
- **Close-up detail & extras:** Luna Park midway, Walsh Bay / Finger Wharf timber walls, Government House outline/battlements; traffic lights, search, and clickable buildings (`explore.js`).

## What Was Checked vs. Not Checked
- **Checked:**
  - `node --check` on all 40 Sydney JS modules + `globe.js` + `dioramas.js`: 0 errors.
  - `python3 dioramas/sydney/scripts/qa_geometry.py` (11 checks): `RESULT: PASS (0 failures)` — 4,135 buildings / 0 overhangs, 0/643 CBD street hits, 11 water loops, 0/789 wet garden paths, bridge joins N/S `0.07 m / 0.05 m`, max rail grade `0.0271`, Opera House podium `57` verts / `0` outside parts, 0 Paris/SF leftovers.
  - **10-min continuous traffic test** (`3,000 × 0.2 s`): `280` cars (`107` bridge init, `67` end), `jumps=0`, `uturns=0`, `wrongOneWay=0`, `wrongLaneSide=0`, `respawns=3,945`, `badRespawns=0`.
  - **Headless Chromium (Playwright + SwiftShader):** 0 console/page/local HTTP errors on `/`, `/dioramas/paris/`, `/dioramas/san-francisco/`, and `/dioramas/sydney/`; `16/16` images loaded on `/` at `1440×900` and `390×844`; all 3 `atlas-icon.*` returned HTTP `200`.
  - **1,500 moving camera frames with labels ON:** `8.22 s`, `21` pins, up to `11` visible, `15` rendered frames, `0` freezes.
  - Rides (`#btn-follow-boat` `978.8 m` mid-disp, `#btn-follow-metro` `1,002.5 m` mid-disp, both unobstructed & labelled), all 4 themes + notes, Walk/Jetpack/Tour/Share reload (`#v=600,380,-700,0,20,0&t=18.3` -> `hour=18.3`), `#btn-grab` toggle, collapsed Camera pad, first-visit `#view-hint`, `1440×900` light & dark, `390×844` touch (`Scene`/`Camera`/`More` + short tour card `390×309`), Reduce Motion (`identical=True`), `?quality=lite`, and visual inspection of remade WebPs/cutouts + review screenshots (both bridge ends & Opera House from above, home `1440×900` & `390×844`).
- **Not checked:** Hardware GPU frame rate / animation smoothness, Safari, real mobile phone touch gestures, and audible Web Audio playback.

## Metrics
- **Desktop, opening view (`?quality=high`):** `430` draw calls, `816,748` triangles (`397` geometries, `40` textures; limits `900` / `2,500,000`).
- **Lite, opening view (`?quality=lite`):** `394` draw calls, `782,068` triangles (`361` geometries, `40` textures; limit `1,800,000`).
- **Compressed page download (excl. Three.js CDN & fonts):** `0.53 MB` gzipped across `47` files (`1.93 MB` raw; `0.69 MB` including loader `cutout-13.webp`; limit `4 MB`).
