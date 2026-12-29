# Sydney in 3D

An interactive 3D diorama of Sydney Harbour (`3.1 × 3.4 km`, from Milsons Point and Luna Park to Circular Quay, the CBD and Fort Denison / Muddawahnyuh) built with plain ES modules and Three.js 0.164.1 — no build step, no frameworks, and zero downloaded models or textures.

## Highlights

- **4,135 OpenStreetMap buildings and parts** laid over Geoscience Australia bare-earth 5 m LiDAR elevation (`-2.0` m carved harbour bed to `44.8` m Observatory Hill ridge), with top-30 skyline heights audited against published sources, 5 procedural facade styles (glass/concrete towers, sandstone, brick, terraces and red terracotta pitched roofs), and windows that light up at night.
- **Southern-hemisphere detail:** sun travels across the northern sky (`-z`) so noon shadows point south (`+z`), left-hand traffic on roads, the Harbour Bridge and railways, golden Hawkesbury sandstone strata slab sides, evergreen Moreton Bay figs, eucalypts and palms (no snow or bare winter trees), and official NSW dual Aboriginal/English names where gazetted.
- **11 landmarks:** Sydney Opera House (two main groups and restaurant shells cut from `75.2 m` radius spheres, `183 × 120 m`, `67 m` peak), Sydney Harbour Bridge (`503 m` open Warren steel arch, `134 m` summit, `49 m` clearance and deck width, four `89 m` granite-faced pylons, Patyegarang northern cycleway ramp opened January 2026), Circular Quay (Wharves 2–6, elevated railway station beneath the Cahill Expressway, 1845 Customs House), The Rocks (Campbell's Stores and the Overseas Passenger Terminal), Luna Park (original Art Deco smiling gateway, Ferris wheel and rides), Barangaroo (headland sandstone ledges and `271 m` Crown Sydney), Sydney Tower (`309 m` spire, 56 hyperboloid cables, Westfield podium), Queen Victoria Building (extruded Romanesque arches and 21 copper domes), St Mary's Cathedral (`107 m` sandstone Gothic Revival with twin `74.6 m` south spires and rose window tracery), Royal Botanic Garden and Government House (curved Farm Cove / Wahganmuggalee sea wall), and Fort Denison / Muddawahnyuh (island fort and 1857 Martello tower).
- **Two rides & harbour life:** a green-and-cream double-ended harbour ferry loop (Circular Quay ↔ Opera House ↔ Harbour Bridge ↔ Milsons Point) and a 4-car Waratah train crossing the Harbour Bridge's western tracks (keeping left), plus 8-lane bridge traffic, wire-free George Street light rail, cruising sailboats with wakes, background ferries, a cruise ship at the Overseas Passenger Terminal, and silver gulls.
- **Themes & features:** Everyday, Winter lights (late May to mid June, inspired by Vivid Sydney), Boxing Day sails (26 December, 1 pm), and New Year's Eve (31 December, 9 pm fireworks from the bridge arch, deck and barges reflected in the harbour), plus live Sydney weather (°C and km/h, `Australia/Sydney` DST), Walk, Jetpack, Guided Tour, Web Audio harbour ambience (water, wind, ferry horn, gulls and bridge train rumble), and shareable views.

## Regenerating Map Data & QA

All static data in `data/` can be rebuilt using only the Python standard library:

```bash
python3 dioramas/sydney/scripts/fetch_data.py
python3 dioramas/sydney/scripts/qa_geometry.py
```

## Data Sources & Licences

- **Buildings, streets, bridges, rail, parks, trees & harbour water:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0 (via Overpass API).
- **Bare-earth elevation:** [Geoscience Australia](https://www.ga.gov.au/) DEM derived from LiDAR 5m Grid (`DEM_LiDAR_5m_2025`), CC BY 4.0.
- **Live weather:** [Open-Meteo](https://open-meteo.com/).
- **3D rendering:** Three.js 0.164.1 (MIT).
