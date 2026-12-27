# Sydney Harbour — Handoff

## Done / Next
- **Done:**
  - Phase 1 (`3cab004`): baked open map data (`fetch_data.py`), GA 5 m LiDAR DEM (CC BY 4.0) verified, 1 deduplicated harbour polygon (`4,774,631 m²`, Fort Denison=True), top-30 skyline audit, `phase1_map.png` visually inspected.
  - Phase 2: base Sydney Harbour diorama without landmarks — Hawkesbury sandstone strata slab, sandstone seawalls (`MIN_QUAY=2.4`), turquoise-navy harbour shader + `uFireworkGlow`, 5 procedural facade styles + terracotta pitched roofs, Walsh Bay timber & concrete piers, rail & wire-free George St light rail, northern sun (`-z`, noon shadows confirmed pointing south `+z`), reversed seasons (zero snow/bare trees), Moreton Bay figs / eucalypts / coastal palms, left-hand road traffic, UI (`sydney_diorama_bookmarks_v1`, `Australia/Sydney`, Open-Meteo), `window.__SYDNEY_QA__`. Fixed Overpass `out geom;` relation members (restored `Royal Botanic Garden`, `Barangaroo Reserve`, 36 building relations; 425 parks, 4,135 buildings, `343 KB` gz), fixed palm frond `NaN` bounding sphere, deepened CBD glass tower facades, moved cumulus clouds to perimeter.
- **Next:** Phase 3 — register & verify 11 landmarks sequentially in Part A order (Opera House → Harbour Bridge → Circular Quay → The Rocks → Luna Park → Barangaroo → Sydney Tower → QVB → St Mary's Cathedral → Royal Botanic Garden & Government House → Fort Denison).

## Phase 2 Metrics & Verification
- Opening NE view: `66` draw calls, `705,571` triangles, `51` geometries, `23` textures.
- Console errors: `0` Three.js/JS errors (only expected `cutout-13.webp` 404 until Phase 5).
- Verified visually: `p2_overview.png`, `p2_noon_top.png` (north-up shadows point south `+z`), `p2_waterfront.png`.
- Shared-module edits from `dioramas/paris/js/`:
  - `spatial.js`: comment updated (`landmarks`).
  - `streets.js`: removed `rond-point` regex, renamed `Paris*` meshes to `Sydney*`.
  - `night_halos.js`: renamed `ParisNightHalos` to `SydneyNightHalos`, updated `THEME_IDS` (`normal`, `vivid`, `boxingday`, `nye`).
  - `batch.js`, `device.js`, `share.js`: copied verbatim.
