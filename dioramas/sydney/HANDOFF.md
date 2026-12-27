# Sydney Harbour — Handoff

## Done / Next
- **Done:** Phase 1 — baked open map data (`terrain.json`, `osm_roads.json`, `osm_parks.json`, `park_paths.json`, `buildings.json`) with `scripts/fetch_data.py` (stdlib only), deduplicated Sydney Harbour/Port Jackson water polygons, verified Fort Denison island, verified GA 5 m LiDAR bare-earth elevation vs published points, audited top-30 skyline heights, and visually inspected top-down map (`phase1_map.png`).
- **Next:** Phase 2 — build base Sydney diorama without landmarks (northern sun, left-hand traffic, reversed southern-hemisphere seasons, sandstone slab, harbour shader, 5 facade styles, piers, rail, UI, QA hook).

## Phase 1 Data Summary
- **Area:** 3050.6 m E–W × 3395.3 m N–S (`-33.8745..-33.8440`, `151.1960..151.2290`), centre `-33.85925, 151.2125`.
- **Elevation:** Geoscience Australia `DEM_LiDAR_5m_2025` (CC BY 4.0) via WCS 1.0.0 GeoTIFF, sampled to `306×341` (~10 m grid), harbour bed carved to `-2.0 m` from OSM water polygons.
  - Circular Quay: `2.59 m` (expected ~2–4 m)
  - Opera House (Bennelong Pt): `3.35 m` (expected ~3–5 m)
  - Martin Place: `18.87 m` (expected ~18–20 m)
  - Observatory Hill: `43.04 m` (expected ~40–44 m)
  - Milsons Point: `32.42 m` (expected ~30–35 m)
- **Water:** 1 deduplicated harbour polygon (`Sydney Harbour`, `4,774,631 m²`, 2 island inner rings including Fort Denison), 33 inland ponds/basins, 12 seawall chains.
- **Roads / Rail / Piers:** 1,846 road segments (439 bridge segments, 85 tunnels skipped), 68 rail/light-rail segments (78 underground skipped), 165 piers/wharves (timber & concrete).
- **Parks / Trees:** 402 parks/gardens, 3,681 trees, 374 garden paths, 11 plazas.
- **Buildings:** 4,025 buildings/parts (380 `building:part` pieces, 90 parent outlines skipped, 18 skyline height corrections applied including Sydney Tower 309 m and Crown Sydney 271 m).
- **Data size:** `1276 KB` raw, `325 KB` gzipped.
