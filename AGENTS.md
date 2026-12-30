# Rules for AI developers

Little Blue Atlas is a static site of 3D city dioramas: plain ES modules and three.js 0.164.1, no build step. Several AI tools work on it. Usually one builds and another reviews and fixes. These rules apply to all of them.

**`main` is the public site.** Whatever reaches `main` is live within minutes. Only the owner decides when that happens.

## Workflow

1. Run `git status`. If there are uncommitted changes, stop and ask the owner.
2. `git switch main`, `git pull --ff-only`, then create a new branch, such as `gemini/sydney`. Don't build on an old branch: it lacks later fixes.
3. Commit after each finished step, with a message that says what changed.
4. Push your branch and open a pull request. If you can't open one, push the branch and give the owner the link GitHub prints.
5. **Stop there.** Never merge, never push to `main`, never turn on auto-merge, even if everything passes.
6. If `main` moves while you work, merge `main` into your branch. Never undo a change that you did not make to settle a conflict.

## Scope

- Change only what the task names. When you add or change one city, leave the other cities, `globe.js`, `styles.css` and the home page `index.html` alone.
- No new libraries, frameworks or build tools.
- Use only open-licence data, and textures and models you make yourself. Credit each data source in the city's help panel, its `README.md` and the root `README.md`.
- Keep the site footer, `LICENSE.md` and the licence wording as they are.
- Every page links the same three icon files: `atlas-icon.ico`, `atlas-icon.svg` and `atlas-touch-icon.png`. Copy the links from the Paris page on `main`. The older `favicon.*` and `apple-touch-icon.png` files are gone, so a page that links them shows no icon. If the picture ever changes, give the files new names, because Safari keeps showing its saved copy.
- Look up every name, date, height and position shown on screen. If you can't confirm one, leave it out.
- Parts that were removed on purpose stay out. San Francisco has no Sea Lion Center.

## How a city fits together

A Python script in `scripts/` downloads map data once and saves small files in `data/`. `js/main.js` loads them and builds terrain, buildings, landmarks, streets, transit, people and environment in turn. Coordinates are metres from the centre of the area: x is east, z is **south**, y is up. Read the city's `README.md`, and `HANDOFF.md` where there is one, before changing it.

**Live weather is part of every city.** It changes the sky, light, ground and water, not only the label on the button. To add it to a new city:

- Copy `js/weather.js` and `js/weather_menu.js` from Paris unchanged. They are the same files in every city, so a fix goes into all of them. The menu's HTML, CSS and icons are the same too, and `ui.js` gives it the city's name, place, time zone and units.
- Copy the parts of `environment.js`, `main.js`, `terrain.js` (`updateWater`) and `ui.js` that Paris's `HANDOFF.md` lists under "Live weather you can see".
- Write the city's own `SOAKS` list in `environment.js`: the names of its street, pavement, roof and lawn meshes. A surface that is not listed stays dry in the rain; snow and ice still settle on it where it faces up. Give every mesh of tree crowns a name that ends in `TreeCrowns`, so trees turn white and sway. Name the stand under the model `PlinthCap`, `EarthStrataSkirt` and `StudioFloor`, so it stays clean, and keep the water at 0.65 m.
- Weather that is not real must always say "Simulated", also on phones and in share links.
- Pick every weather in the menu, by day and at night, from the opening view and from low in the streets. Also check that everything goes back to normal with "Usual sky".

**Every season has its own view and its own sound.** San Francisco and Paris are the pattern.

- **View:** give each theme in `APPEARANCES` a `view`, the spot where most of its decoration is seen, and call `controller.showView(view)` when its button is pressed. Everyday has none: it goes back to the opening view and its normal hour. People who are walking, flying or riding stay where they are. Check every view at 390 × 844 too, and set `width` if the main thing doesn't fit.
- **Sound:** don't write a sound file for a city. `dioramas/shared/sound.js` makes all sounds, for every city. Write only `js/sounds.js`, a short list of what is heard, where and in which season, and pass it on in `main.js` as Paris does. The top of `shared/sound.js` explains the list, and `shared/README.md` how to add a sound.
- **What a city needs:** one or two background sounds that belong to the place, a sound for each ride, and one signature sound for each season, heard from that season's view. Anything more is optional. A sound belongs to something people can see. Leave out a sound that has no place in the model.
- `environment.js` gives the cues in `getSoundCues()`: hour, weather, lightning, the fireworks being drawn and what a theme adds. Fireworks need an `age` on each burst: a recording of a real show plays while the ages change, and is silent when Reduce Motion holds them still. Don't play a single boom for each burst, which sounds fake.
- A change to `shared/sound.js` reaches every city. Listen to, or test, all of them.

**Ground, mapped trees and planting.** Run `scripts/build_ground.py` to build `data/ground.json` (delta-encoded areas, paths, hedges, tree rows, benches, and city tree points in `unit` 0.5 m steps) and copy `js/ground.js` unchanged (it is the same file in every city, like `weather.js` and `people.js`). Patch both `TerrainMesh` and `OSMParkLawns` before `createWetGround()` runs, keeping distinct `customProgramCacheKey` values so `weather.js` layers rain, snow, hail and ice cleanly on top of the ground shader (`#include <map_fragment>` before `#include <color_fragment>`). Connect `ground.setParkColor(themeObj.parkColor)` and `planting.setTreePalette(themeObj.treePalette)` in `environment.js`, keep tree crown mesh names ending in `TreeCrowns`, pass `obstacleIndex` from `createObstacleIndex()` into `pedestrians.js` so walkers avoid trees, beds, hedges, benches, water basins and fixtures, and add tree/planting clearance checks (0 on roads/buildings/water) to `scripts/qa_geometry.py`. Hand-built landmarks are not in the building data, so pass them to `createSolidIndex()` and ask it in `isClearForTree` and `isClearForPlanting`; `qa_geometry.py` can't see this fault. Café tables stand only on paving (`ground.at()`).

## Faults that have happened here. Don't repeat them.

**Freezes**
- The label-spacing loop in `ui.js` once never ended and froze the page while the camera moved. Keep the `+ 1` in `cur.sy = hit.sy + gap + 1` and the `maxNudge` limit. Any `while` or repeating `for` needs a limit it must reach.

**Things in the wrong place**
- New parts ignored what was already on the map: a bridge tower stood on a street, a breakwater cut through docks and boats, a train ran through houses. Check every new part against the roads, buildings, piers and water in `data/`.
- Parts floated: an arch stood 8 m up and stairs hung 1.4 m above the deck. Take the height from the ground or deck at that spot, and look at the base from a low camera.
- Bridges stopped short of the road, or their parapets stood in it. Look at both ends of every bridge.
- A tunnel's roof was turned across its walls. Check the direction of anything long.
- New objects were put on top of mapped ones, and the originals lost their details. Look for what is already there first.
- Lights followed a line beside the avenue instead of the avenue. Use the mapped line.
- Roads broke at junctions and curves. Look at them from straight above.
- People walked through a kiosk, flower beds and a statue. Add new objects to what walkers avoid.
- Walk mode treated large boxes around the wharves as solid ground, so people walked on water. Use the outline of the deck that is drawn.
- A filter skipped a whole road because one point matched the bridge box. Clip segments to the box instead of dropping the whole polyline.
- Landmarks hovered by up to 12 m, because the elevation data has a hill where a big building stands. Level the ground under each landmark first (`LANDMARK_GROUND` in Paris's `terrain.js`), and compare the bottom of its walls with the ground along the whole outline.
- A landmark stood off its mapped outline. Place and extrude landmarks directly from the mapped ring and part coordinates.

**Look**
- Arched openings were drawn as plain rectangles.
- Many small lights merged into a white glare at a distance, and night lighting washed out a flag's colours. Look at night views from near and far.
- A city in the southern hemisphere sat hidden below the bottom edge of the home page globe because the camera pitch was fixed for the north.

**Phones, dark mode and Reduce Motion**
- With Reduce Motion on, 22 boats sat in a pile at the centre because only the animation placed them. Give everything its position when it is created. Things must also hold still when Reduce Motion is on.
- Text was unreadable in dark mode. Check light and dark.
- Keep the phone menu tabs (Scene, Camera, More) and `keepAboveGround()` in `controls.js`.

**Reports**
- A build was reported as "verified" with a freeze, a train going through houses and broken roads in it. Say what you ran and saw, and list what you did not check.

## Checks before every pull request

Serve the repository root with `python3 -m http.server 8080` and test in a real browser window. Run every check for the city you changed, and open the home page and the other cities once to see that they still load.

1. `node --check` on every JavaScript file you changed, and `python3 dioramas/<city>/scripts/qa_geometry.py` with 0 failures. Don't remove or loosen a check to make it pass.
2. No errors in the browser console.
3. Move the camera for at least 1,500 frames with labels on. The page must keep responding.
4. Ride every ride for a full loop, from its own camera and from outside. Nothing goes through a building, a bridge or land.
5. Look at every landmark by day and at night, from its button, from low at its base, and from above.
6. Look at the main junctions, curves and bridge ends from straight above.
7. Open every theme, walk mode, jetpack, the tour and a share link.
8. 1440 × 900, and 390 × 844 with touch. Light and dark mode. Reduce Motion on. `?quality=lite`.
9. Limits: opening view at most 900 draw calls and 2.5 million triangles, or 1.8 million with `?quality=lite`; at most 4 MB compressed for the page, without three.js and fonts.

## The pull request

Keep it short: what changed, what you checked and how, what you did not check, what is weak, and the draw calls, triangles and download size. Add two or three screenshots if you can. Update the city's `HANDOFF.md` with the same facts.
