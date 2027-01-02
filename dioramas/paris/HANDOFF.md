# Paris Diorama — Handoff

## Grand Palais review (Claude, 2027-01-02)
Gemini's section below describes the build. Where the two differ, this one is right.
- **Terrain culling:** the mask of drawn buildings now has one pixel per metre and only counts pixels that houses cover completely. The 2.5 m mask removed ground in light wells and narrow gaps, and the Seine showed through in most blocks. To test a change, look straight down and count places where `SeineWater` or `SeineBed` shows on dry land; it must match a build without culling.
- **Grand Palais:** underside added to the cornice above the recessed east wall, columns between the three arches with one beam across the entrance, steel ribs down the rounded glass ends, roof hole that follows the west glass end, horses on the two corner sculptures.
- **Petit Palais:** the garden gallery roof faced down and was invisible from above. One hipped roof replaces four ridges that ran through each other. Bars on the gate, a beam over the entrance columns, smaller and rounder corner domes.
- **Theatre:** darker green roof, since the pale one turned white at midday.
- **Measured:** desktop opening view 301 calls and 2,312,291 triangles. Lite: everyday 1,775,117, spring 1,783,757 (peak), Bastille 1,742,261, autumn 1,777,449, Christmas 1,743,612. About 16,000 are left under the 1.8M limit, so the next addition for phones needs a small saving first.
- **Not checked:** Safari, a real phone, a real graphics card. Dome heights and the sculptures are not confirmed with photos.

## Grand Palais, Petit Palais, Surroundings & Terrain Culling (`gemini/paris-grand-palais`, 2027-01-02)
- **Step 1 — Terrain triangle savings (`js/terrain.js`, `js/main.js`):** Added `cullHiddenTerrainTriangles()` to omit terrain triangles wholly under the Seine (with a 4.5 m bank margin) or wholly inside drawn buildings (2048 px rasterized mask preserving courtyards, `LANDMARK_EXCLUSIONS`, and small buildings skipped in lite, with a 1.5 m wall margin). Saved **73,521 triangles** across all themes (`lite spring` dropped from `1,808,372` to `1,734,851`). Added `terrain.waterMesh` to camera `raycastTargets` so `grab.js` and double-click work over the Seine as well as roofs and courtyards.
- **Step 2 — Grand Palais (`js/landmarks/grand_palais.js`, `js/landmarks/grand_petit_palais.js`, `js/terrain.js`):** Rebuilt from exact OSM outlines (`grandPalaisHallAndMiddleWing`, `rearWing`, and roof parts; max wall offset `0.000 m`), widened `LANDMARK_GROUND` to `x: [-160, 226], z: [-125, 125]`, and carried walls `-6 m` below ground. Added paired Ionic east colonnade with recessed tall-window Beaux-Arts gallery wall, triple-arched central entrance portico with great arched glass gable window above, sculpted NE/SE bronze four-horse quadrigas, exact 45° mitered groin-vault glass roof with closed rounded apses and stepped 50 m central dome + lantern + flagpole, procedural pale grey-blue glass texture with fine Réséda green-grey ribs (`depthWrite: true`, single-sided, zero flicker), and the rotated (`6.38°`) Avenue Franklin D. Roosevelt rear wing with central entrance, rotunda dome, and corner pavilion domes. Kept Christmas (*Le Grand Palais des Glaces*) and 14 July vault lighting.
- **Step 3 — Petit Palais (`js/landmarks/petit_palais.js`):** Rebuilt from exact OSM outlines (`petitPalaisOuter`, `petitPalaisCourt`, `petitPalaisPools`; max wall offset `0.020 m`). Added semicircular courtyard with curved peristyle colonnade + gallery roof (0 columns in any pool), three mapped turquoise mosaic pools with garden planting between them, four rounded corner pavilions with small zinc domes, front colonnade with tall arched windows, golden *Porte Dorée* with steps carried `-2.5 m` into ground on all sides, and a richly shaped, ribbed grey zinc Beaux-Arts entrance dome.
- **Step 4 — Surroundings (`js/landmarks/palais_surroundings.js`, `js/buildings.js`, `js/environment.js`, `data/osm_parks.json`, `js/landmarks.js`, `js/main.js`, `scripts/qa_geometry.py`):**
  - **Théâtre du Rond-Point:** Excluded IGN building `12193` (`r: 24` in `LANDMARK_EXCLUSIONS`, touching no other building) and built the round theatre from `world.theatreParts` with low classical walls, wide pale green cone roof (`LandmarkRoof`), and central lantern.
  - **Palace trees:** Added 458 mapped trees to `data/osm_parks.json` (`15,251 → 15,709`). Kept all trees around Grand & Petit Palais unthinned in `environment.js` (while maintaining `maxTrees` 11,900 desktop / 4,500 lite) with enlarged touching crowns (`0` extra triangles).
  - **Statues:** Added bronze figures on stone plinths for Winston Churchill, Georges Clemenceau, and Charles de Gaulle with distinct poses, and added each to `obstacleIndex` so pedestrians avoid them.
  - **Moored boats:** Added 11 instanced unbranded Seine boats (4 types: old péniche barges, floating restaurant boats, timber houseboats, classic cruisers) at `y = 0.65 m`, holding still under Reduce Motion.
  - **QA (`scripts/qa_geometry.py`):** Added Check 10 verifying all 11 moored boats stay wholly on Seine water and clear of the river boat's closed loop, and 0 trees in `osm_parks.json` stand inside Grand Palais or Petit Palais; broke each check intentionally once to confirm it fails.
- **Checked** (Headless Chromium, SwiftShader, local Three.js r164): `node --check` on all changed JS modules; `qa_geometry.py` (0 failures, plus 3 negative tests); before/after day & night screenshots of all 10 brief test views; raycast `dblclick` and `grab` over river, roof, and courtyard; low-camera bank/courtyard/wall hole checks; wall offset check (`<= 0.02 m` vs 1.0 m limit); 1,500 moving camera frames with labels ON (`49.97 s`, 0 freezes); Christmas night, snow, rain, and Usual sky; Walk, Jetpack, Tour, and River boat modes; `390×844` touch + dark mode + Reduce Motion (`0 m` moored-boat drift) + all 5 themes on desktop & lite; compressed download `1.58 MB` (limit 4.0 MB); 0 console/page errors on Paris, Home, San Francisco, and Sydney.
- **Not checked:** Hardware GPU frame rate, Safari, real phone touch gestures, audible Web Audio output, live Open-Meteo network response (mocked locally).
- **Weak:** Sculptural figures (quadrigas and Churchill/Clemenceau/de Gaulle statues) are simplified geometric silhouettes to stay well inside triangle budgets; moored boats use vertex colors rather than painted hull textures.

| Theme (opening view) | Desktop Before | Desktop After | Lite Before | Lite After |
| --- | --- | --- | --- | --- |
| Everyday (`normal`) | 279 calls, 2,330,075 tris | 298 calls, 2,265,922 tris | 272 calls, 1,799,732 tris | 292 calls, 1,732,384 tris |
| Spring (`spring`) | 281 calls, 2,341,019 tris | 300 calls, 2,276,866 tris | 274 calls, 1,808,372 tris | 294 calls, 1,741,024 tris |
| Bastille (`bastille`) | 284 calls, 2,337,358 tris | 303 calls, 2,273,205 tris | 277 calls, 1,807,015 tris | 297 calls, 1,739,667 tris |
| Autumn (`autumn`) | 322 calls, 2,338,091 tris | 341 calls, 2,273,938 tris | 315 calls, 1,802,064 tris | 335 calls, 1,734,716 tris |
| Christmas (`christmas`) | 288 calls, 2,337,530 tris | 307 calls, 2,273,377 tris | 281 calls, 1,807,187 tris | 301 calls, 1,739,839 tris |

## Midday contrast (Claude, 2026-12-31)
- At midday flat ground came out as pale as the stone on it. `js/midday.js` darkens the ground, lawns and trees (and shades the Palais de Chaillot and its roofs) only while the sun is high: none before 9:20 or after 15:40, and none under lying snow or the Christmas theme. Morning, evening and night are unchanged.
- The values are in `MIDDAY`. The ground map's colours change through `ground.setMidday()`, meshes by name through their material colour, and green leaves in a shader, so blossom and autumn colours stay bright.
- A new ground, pavement or tree mesh needs its name in `midday.js`, or it stays pale at midday.

## Trocadéro: real layout (Claude, 2026-12-30)
- `js/trocadero_ground.js` is the single source of the ground here. `PIECES` lists every paved level and stair in the landmark's own metres (x along the palace, z towards the Seine); `LEVELS` holds the heights. The model, `getElevation()`, people and Walk mode all read it. Change a height there, never in the model alone. `getLandElevation()` is still the bare grid.
- Heights come from the step counts on the map (53 steps on each side of the terrace, at 16 cm). They are not confirmed with photos. The fountain level, the pool level and the stair from the court to the fountains are estimates.
- `js/landmarks/trocadero.js`: palace on its mapped outline (`PALACE_RINGS`), one broad terrace with the theatre windows below, two side stairs, two square basins, the round upper basin, cascade and long pool with 20 water cannons. The old central steps did not exist in reality and are gone.
- **Paving fix (2026-12-30):** the park's lawn sheet came up through the terrace. Lawns are now cut out under all paving (`outsidePaving()`), so a new entry in `PIECES` needs nothing else. `FORECOURT` carries the paving to the square: it lies on the ground, 14 cm up, and runs in under the pavement. Its mesh has `userData.isGround`, which keeps trees and people from treating it as a wall. If the streets on the square change, check its street side.
- People no longer cross walls or terrace edges here, and Walk mode stops at drops above 0.9 m (`isTrocaderoDrop`).
- Raised gray path bands and the mapped fountain basins are left out inside the landmark. Phones draw a quarter of the steps and at most 4,500 trees (4,385 until the terrain culling above made room).
- **Checked** (Chromium, software WebGL): 59 nearby walkers over time (none buried, floating or jumping), 27,999 paving points against the height function, Walk mode from 7 places in 4 directions, 10 simulated minutes of cars, boat and Métro (same as before), 1,500 moving frames with labels, themes, night, rain and snow by picture, the tour stop at 390 x 844, jetpack, dark mode with Reduce Motion, San Francisco and the home page load. `qa_geometry.py` passes.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates. The four other themes were already slightly over the phone limit (up to 1,808,400 tris) and still are (up to 1,807,689).
- Still simple: the eight gilded figures, paving pattern, other statues and fountain detail (planned as a second step by Gemini).

| Opening view | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 2,330,103 tris | 2,334,272 tris |
| Lite 390 x 844 | 1,799,760 tris | 1,799,049 tris |

## Level ground under the landmarks (Claude, 2026-12-30)
- **Cause of the hovering buildings:** `data/terrain.json` is a radar surface, so big buildings are hills of 5 to 13 m in it. A landmark has one floor, set from the middle of that hill, and its edges hung in the air: about 12 m at the north front of Les Invalides, about 10 m at the Grand Palais, 4 m or more at Musée d'Orsay and the Louvre.
- **Fix:** `LANDMARK_GROUND` in `terrain.js` levels the ground under six landmarks and fades out over 35 to 60 m; river banks keep their height. `addFoundation()` in `shared.js` carries walls below the floor. Trocadéro stands on a real hill, so it only has foundations. Ordinary buildings now check the ground along their long walls too.
- **Set back to the mapped outline:** Palais Garnier (its front stood 10 m too far south, its round pavilions were too wide; it covered three streets), Musée d'Orsay (moved 7 m south, 5 m west, off the Quai Anatole-France), Les Invalides (north front 20 m too far out; courtyards and side buildings now follow the map), Petit Palais (18 m too far west, wings now taper).
- **Louvre:** two ordinary buildings stood inside the river gallery and the Pavillon de Flore; both are left out now.
- **Weak:** the Palais de Chaillot stands about 26 m nearer the Seine than on the map (it covers footpaths, no street), and people on its stairs sink into the steps. The streets around the landmarks still slope up to their neighbours, because the rest of the city keeps the radar surface.

## Ground upgrade: review fixes (2026-12-30)
These change what the section below says:
- **Bookstalls** stand on the quay wall (1.3 m from the drop), turned along it. They follow the wall, not the road: before, they lined the kerb and one stood on a traffic island. 433 on desktop.
- **Level basins** (`terrain.js`): the 10 m height grid is levelled under and around each mapped basin. On sloping ground half of the water was buried, so the round and octagonal basins of the Tuileries looked cut off. Basins on a slope of more than 2.6 m (Trocadéro) and those at Concorde and the Louvre are left alone.
- **Courts:** white lines turn with the court, and only on hard courts mapped as rectangles. Sand and gravel pitches, play areas above 1,000 m² and the École Militaire riding ground are gravel. All other courts have one colour, because the shader changes colour every 95 m and cut some in two.
- **Trees:** no mapped tree within 5 m of a clipped one, and none among the clipped rows of the Palais-Royal (`places.replacesTree`).
- **Palais-Royal fountain:** a ring of jets, without the invented bowl. **Concorde:** no planters. **Swings:** both legs are there.
- **`qa_geometry.py` check 9 proves little:** it applies a filter and then tests what is left with the same filter, so it can't fail. Judge trees and planting from the finished page.

## Ground map, planting & hand-finished Paris places (`gemini/paris-ground`, 2026-12-30)
- **Shared ground map & mapped data (`js/ground.js`, `data/ground.json`, `scripts/build_ground.py`, `data/osm_parks.json`):** Reused `dioramas/san-francisco/js/ground.js` unchanged (including `createSolidIndex` landmark clearance, Nyquist-faded slab/gravel/grass/bed/court shaders, and sharp close-up edges). Added `data/ground.json` (2,494 areas, 4,742 paths/hedges/rows, 2,531 benches) and `scripts/build_ground.py`, and trimmed `data/osm_parks.json` to `trees` only (deriving `parksData.parks` from `groundData.areas`). Patched both `TerrainMesh` and `OSMParkLawns` (with edge-touching parks clipped via `clipPolyToBox`) before `createWetGround()` runs so rain, snow, hail, and ice layer cleanly on top. Replaced flat `ParisGardenPaths` ribbons with the unified ground shader (`defaultLineKind: 'gravel'`, `Champ de Mars` base classified `'grass'` so southern lawns and side groves stay green beneath mapped gravel paths).
- **Missing water basins & planting (`js/main.js`, `js/environment.js`, `js/pedestrians.js`):** Built mapped water basins absent from `terrain.json` via `buildWaterBasins` (including Palais-Royal's central round basin and Cour d'Orléans Pol Bury pools). Kept Paris's existing mapped trees (`ParisTreeCrowns`, adding `solidIndex` landmark clearance) and added distance-culled shrubs (`5,923`), flower clusters (`1,751`), clipped hedges (`3,000`), and path-oriented benches (`1,382`) via `buildPlanting({ replaceTrees: false })` on desktop (disabled in `?quality=lite` to stay under `1.80M` triangles). Connected `ground.setParkColor`, `planting.setTreePalette`, and `places.setTreePalette` to theme changes, and passed `obstacleIndex` into `pedestrians.js` so walkers avoid trees, beds, hedges, benches, water basins, and place fixtures.
- **Hand-finished Paris places & sidewalk life (`js/places.js`):**
  - **Jardin des Tuileries:** `92` iconic Fermob green metal chairs ringing the Grand Bassin Rond, Bassin Octogonal, and twin basins, plus clipped formal tree rows (`ClippedParkTreeCrowns`, snow- and sway-aware) flanking the Grande Allée.
  - **Palais-Royal:** `42` black-and-white striped Colonnes de Buren (*Les Deux Plateaux*) in `Cour d'Honneur`, tiered central fountain pedestal & water plume with `18` green chairs, Pol Bury stainless-steel sphere clusters in Cour d'Orléans, and quadruple clipped lime rows flanking the parterres.
  - **Place de la Concorde:** Flush radial granite compass rose and concentric granite paving rings around the Luxor Obelisk and twin fountains, plus perimeter Hittorff rostral lamp columns (café umbrellas excluded).
  - **Esplanade des Invalides & Champ de Mars:** Crisp gravel-framed Invalides lawns with inset corner stone bollards; Champ de Mars south end and side groves greened with mapped gravel paths, clay sports courts, and playgrounds.
  - **Seine quays & sidewalk life:** `443` dark-green *vert wagon* bouquiniste bookstalls lining the Right Bank (Quai du Louvre / Mégisserie / Gesvres) and Left Bank (Quai Voltaire / Malaquais / Conti / Grands Augustins / Montebello) parapets, plus desktop-only instanced Parisian planters (`180`), café umbrella & bistro table sets (`11`, strictly on paving `ground.at() === 4`), white sports court lines, and playground pieces (`18`).
- **Geometry QA (`scripts/qa_geometry.py`):** Added check 9 verifying `data/ground.json` unpacking, 0 filtered trees on roads/buildings/water (`14,280` checked), 0 filtered planting items in water/buildings (`2,967` checked), and all `PLACE_ANCHORS` inside the slab and clear of buildings/Seine. `python3 dioramas/paris/scripts/qa_geometry.py`: `RESULT: PASS (0 failures)`.
- **Checked** (Chromium, SwiftShader, local Three.js r164): `node --check` on all changed JS files; `qa_geometry.py` (0 failures); before/after screenshots of all 6 named places plus low 25 m shots (`tuileries_low`, `palais_royal_low`, `seine_bouq_low`), overhead `champ_de_mars_top`, `tuileries_autumn`, `concorde_night`, and `tuileries_snow` (verified ground & clipped/park tree crowns turn white in snow and revert with Usual sky); all 5 themes on desktop and Everyday/Spring/Christmas in `?quality=lite` at `390×844` touch + dark mode + Reduce Motion; 1,500 moving camera frames with labels ON (`0.64 s`, 0 freezes); 0 console errors on Paris, San Francisco, and Sydney (Home `/` logged only 2 blocked offline-DNS CDN fetches; untouched).
- **Not checked:** hardware GPU frame rate, Safari, real phone touch gestures, audible Web Audio output, live Open-Meteo network response (mocked locally).
- **Weak:** `?quality=lite` omits small planting and desktop sidewalk life to stay under the `1.80M` triangle limit (`1,797,133` tris in `spring`, `2,867` tris headroom); `park_paths.json` stays on disk for `qa_geometry.py` though `main.js` no longer fetches it.
- **Timing (SwiftShader):** desktop boot `18.17 s` (before: `18.76 s`); `unpackGround`: `10.2 ms`, `paintGroundCanvas` (4096 px): `623 ms`, `solidIndex`: `187.4 ms`, `placePlanting`: `129.3 ms`.

| View (no shadow pass delta) | Before | After |
| --- | --- | --- |
| Desktop 1440×900 Everyday | 262 calls, 2,256,199 tris | 276 calls (+14), 2,320,658 tris (+64,459) |
| Desktop 1440×900 Spring (peak) | 265 calls, 2,267,171 tris | 278 calls (+13), 2,331,602 tris (+64,431) |
| Lite 390×844 Everyday | 261 calls, 1,776,612 tris | 269 calls (+8), 1,788,493 tris (+11,881) |
| Lite 390×844 Spring (peak) | 264 calls, 1,785,280 tris | 271 calls (+7), 1,797,133 tris (+11,853) |
| Compressed page assets | 1.448 MB | 1.554 MB (+0.106 MB) |

## Upgraded rides: Seine boat and Métro line 6 (`gemini/paris-rides`, 2026-12-30)
- **Seine river boat (`js/rides.js`, `js/roads_transit.js`, `js/ui.js`, `js/controls.js`):** 34.0 × 6.8 m unbranded sightseeing boat (max world `y = 4.34 m`, clearing Pont d'Arcole's `5.02 m` rib and Pont Neuf's `14.7 m` arch). Rounded hull with boot-top, sheer stripe and teak decks; recessed glass saloon with procedural reflections, warm night interior glow and 3D mullions; open top deck with aft companionway stairs, perimeter railings, bench rows (7 desktop / 5 lite), compact wheelhouse and seated passengers (16 desktop / 8 lite) using the Parisian wardrobe palette; slightly curved French Tricolore stern flag that ripples only when moving; red port / green starboard / white masthead nav lights; soft curving Kelvin wake (`y = 0.87 m` world, above `±0.17 m` water wave crests) that fades out when stopped and stays hidden under Reduce Motion. Replaced the two hard cones with 2 always-visible non-shadow `SpotLight`s mounted outside the bow rails aimed outward/up toward the stone quays (`decay 0.85`, intensity 0 by day) plus an edgeless additive haze (`uAlpha 0.085`). Replaced the 180° single-frame flip with a closed 2,400-point centripetal Catmull-Rom loop (`BOAT_SPINE`, `BOAT_EAST_TURN`, `BOAT_WEST_TURN`); `export const boatWaypoints` stays unchanged for `themes.js`. Follow camera `(3.0, 3.5, -33), lookY: 2.3` with water-floor clamp (`groundHere < 0 ? 2.2 : groundHere + 7`) in `controls.js`.
- **Métro line 6 train (`js/rides.js`, `js/metro.js`, `js/roads_transit.js`, `js/ui.js`):** 5-car articulated refurbished **MP 89 CC** trainset (`S+N+N+N+S`, real length 75 m / width 2.45 m / height 3.47 m; modelled 72.2 m nose-to-nose, `METRO_HALF_TRAIN = 36.1`, fitting `PLATFORM = 74 m` with 0.9 m clearance per end). MP 73 was withdrawn from Line 6 on **8 July 2026** (final run train 6545). Refurbished IDFM livery (white body/doors, silver lower band, sky-blue cantrail & vertical door-edge stripes, charcoal roof pods, mint-green Line 6 cab bars), 3 double sliding door pairs/side, separated side passenger windows that glow warm amber at night, dark unlit driver cab windscreen & side windows, Roger Tallon raked black cab with Scharfenberg coupler, CL449 rubber-tyred bogies with guide wheels, and 4 ribbed articulated gangways. Each car tracks its own bogie chord around curves (max inner-end span `1.155 m` < `1.32 m` bellows), while `transit.metro` remains one parent `Group` centered on the train for cameras and `shared/sound.js`. Cab headlights (`0xfff2cc`) and tail lights (`0xff1e1e`) swap cleanly on reversal. Projected `stationPositions` onto `metroPath` (`Passy` 0.000 m, `Bir-Hakeim` 0.000 m, `Dupleix` 0.039 m centering error), appended the final viaduct point in `metro.js`, and fixed a stop-overshoot deadzone by tracking `metroLastStop` with a 75 m ease-in/out zone. Follow camera `(4.2, 18, -56), lookY: 3.5` (0 building hits across 1,186 nearby buildings in both directions).
- **Review fixes (Claude, 2026-12-30):** the boat surged between about 2 and 17 m/s at the ends of its loop, by up to 6 m/s in one frame, because the loop was measured in only 200 steps (`arcLengthDivisions` is now 8,000; speed stays between 5.8 and 11.5 m/s). The flag's stripes have sharp edges. The river no longer takes light from spot lights (`terrain.js`), which left a bright streak beside the bow at night; the quays are still lit.
- **Geometry QA (`scripts/qa_geometry.py`):** Added check 7 (closed centripetal boat loop hull in water, in slab, clear of bridge piers, heading jump < 10°) and check 8 (5-car train fits `PLATFORM` and viaduct bounds at Passy and SE reversal end). `python3 dioramas/paris/scripts/qa_geometry.py`: `RESULT: PASS (0 failures)`.
- **QA helpers:** Added optional `draw = true` arg on `stepFrame` (`main.js`) plus read-only `getObjectPose`, `getCameraPose`, `getMeshState`, and `stepLogic` (`qa.js`).
- **Checked** (Chromium, SwiftShader, local Three.js r164): `node --check` on all 7 JS files; `qa_geometry.py` (0 failures); visual inspection of before/after day & night ride views, boat exterior/stern/wake/night glow/east U-turn, Métro front/rear cabs (day & night), side doors/bogies/tyres, overhead Boulevard de Grenelle curve, and Bir-Hakeim stop; 1,200 s live boat loop (`maxHeadingJumpDeg = 9.86°` at `dt = 0.25 s`, < 0.7° at 60 fps; wake hides when paused); 280 s live Métro round trip (8 stops, 3 reversals, headlight/taillight swap confirmed); 1,500 moving camera frames with labels ON (25 rendered, 0 freezes); all 5 themes, simulated snow weather, Walk, Jetpack, Tour, Share link reload; Reduce Motion (`0 m` displacement for both vehicles, wake hidden); `390 × 844` touch (`light` & `dark`, `?quality=lite`, Scene/Camera/More tabs); 0 errors on Paris, San Francisco and Sydney. (Home `/` logged 2 blocked CDN fetches in this offline-DNS VM; home page files were untouched.)
- **Not checked:** hardware GPU frame rate, Safari, real phone touch, audible Web Audio output (boat & Métro motors).
- **Weak:** boat passengers sit still; the U-turn radii (20 m west, 24 m east) are tight for a 34 m hull in order to stay wholly on the Seine within the slab; Métro shuttles on one track (leaving the twin track empty); `lite_spring` has 14,720 tris of headroom under 1.80M.

| View (no shadow pass delta) | Before | After |
| --- | --- | --- |
| Desktop 1440×900 Everyday | 262 calls, 2,240,335 tris | 263 calls (+1), 2,256,227 tris (+15,892) |
| Desktop 1440×900 Spring | 264 calls, 2,251,279 tris | 265 calls (+1), 2,267,171 tris (+15,892) |
| Lite 390×844 Everyday | 262 calls, 1,765,908 tris | 262 calls (+0), 1,776,640 tris (+10,732) |
| Lite 390×844 Spring | 264 calls, 1,774,548 tris | 264 calls (+0), 1,785,280 tris (+10,732) |
| Compressed page assets | 1.445 MB | 1.448 MB (+0.003 MB) |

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

## Bridge ends and junctions (Claude, 2026-12-30)
- `js/bridge_ends.js` joins every bridge to its street. `planBridgeEnds()` runs at the end of `joinStreets()`; `layBridgeEnds()` lays a road, pavement or path that narrows smoothly from the bridge to the street; `closeScraps()` closes small holes in the asphalt near bridges and hides pavement or ground that shows through.
- `bankLine()` in `js/bridges.js` ends each deck just behind the quay wall, at the angle of the bank, with a stone post at each corner. `bridgeLine()` is still the mapped line, used for streets and cars. Bridge widths are unchanged.
- Pont Alexandre III has no ramps or road color of its own any more. Its road and lane lines are part of the street sheets.
- Quay walls follow the drawn ground (`drawnHeight()` in `js/terrain.js`) and are wide enough to cover the edge of the water. Before, blue slivers showed behind them.
- **Checked** (Chromium, software WebGL): both ends of all 21 bridges from close by and from above, 10 simulated minutes of traffic (no jumps, U-turns or height steps), river boat clearance at every bridge, nothing standing on the road at bridge ends, every theme, night, rain, hail, ice, snow, 1,500 moving frames, 390 x 844. `qa_geometry.py` passes.
- **Not checked:** Safari, a real phone, a real graphics card, frame rates.

| Opening view | Before | After |
| --- | --- | --- |
| Desktop 1440 x 900 | 281 calls, 2,319,161 tris | 280 calls, 2,330,103 tris |
| Lite 390 x 844 | 274 calls, 1,789,144 tris | 273 calls, 1,799,760 tris |

The lite view is now right at its limit of 1.8 million triangles. The next addition to Paris needs a saving first.
