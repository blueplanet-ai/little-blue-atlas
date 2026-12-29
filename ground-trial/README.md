# Brief: livelier parks, sidewalks and squares in San Francisco and Paris

Large parts of both models are one flat colour: beige land beside streets and between buildings, and one flat striped green for every park. Fill them with real ground, planting and details. Claude made a working trial; the pictures and code are in this folder. You build the finished version.

Read `AGENTS.md` first and follow it, then each city's `HANDOFF.md`. This brief works on a Mac and in a remote container. Push after every numbered step. In a new conversation, first read the commit list and `HANDOFF.md`, because an earlier session may have done some steps.

- **Two pull requests, one per city.** San Francisco first, on `gemini/san-francisco-ground` from the latest `main`. Stop and wait for review. Start Paris, on `gemini/paris-ground`, only after San Francisco is merged.
- Don't merge. Don't touch Sydney or the home page.
- **This folder is only on the branch `claude/project-thread-4iza6g`.** Copy what you need out of it. Never bring the folder itself into your pull request.

All positions are model metres: x is east, z is south.

## What is in this folder

| File | What it is |
| --- | --- |
| `ground-san-francisco.json`, `ground-paris.json` | Ready map data: areas, paths, hedges, trees and benches, from OpenStreetMap. San Francisco also has 19,940 street trees from the city's own list. |
| `build_ground.py` | Makes these files. Move it to each city's `scripts/`, so that the data can be made again. You don't need to run it. |
| `trial.js` | The trial. It ran inside the finished page, so it is a sketch to learn from, not code to paste in. |
| `san-francisco.jpg`, `paris.jpg` | Today on the left, the trial on the right. |

In the data, `unit` is 0.5 metres. A list of points is flat: the first pair is a position, and each later pair is the step from the one before. `un()` in `trial.js` unpacks it. Area kinds (`k`) are `park`, `plaza`, `grass`, `bed` (shrubs, woods, flower beds), `play`, `pitch` and `water`. `s` is the mapped surface, when there is one. Line kinds are `footway`, `path`, `pedestrian`, `steps`, `hedge` and `row` (a row of trees).

## Step 1. Ground map

Put this in one new file, `js/ground.js`, that is the same in every city, as `weather.js` is. Each city passes its own colours and rules.

- Paint one canvas when the page opens (4096 px on desktop, 2048 px in lite) that says what each spot is: slabs, brick, gravel, grass, planting or sports court. The ground shader reads it and draws the pattern. The trial packs the kinds into the red, green and blue channels.
- Use it on both `TerrainMesh` and `OSMParkLawns`. Keep these names, so that rain and snow still work. Give each material its own `customProgramCacheKey`, and patch the shader before `createWetGround()` runs.
- Paint large areas first and small ones last, then paths. Paint the strip beside each street as slabs.
- A park with many mapped lawns inside it is gravel between them, as in the Tuileries. Otherwise it is grass. The trial's limit is 12% of the park's area.
- Grass must follow each theme's `parkColor`. The trial ignores it.
- Fade every fine line and speckle to its average before it gets thinner than a pixel. Otherwise the ground shimmers when the camera moves. The slab lines in the trial are too strong at middle distance.
- Land inside blocks that the map says nothing about should be quiet paving, or garden green on San Francisco's hills. Don't invent paths or squares there.
- Mapped water that has no basin yet needs one. Check first what is already there.
- Parks that reach the model's edge are skipped today, Fort Mason among them. Cut them at the edge instead.
- Embarcadero Plaza is red brick. The map data has no surface for it, so set it by name. Check other named squares against photos.

## Step 2. Trees and planting

- **San Francisco trees.** The 1,800 trees of today are guessed and cost 778,000 triangles. Replace them with the mapped and listed trees, about 14,700 after removing those on roads and in buildings. Draw detailed crowns near the camera and simple ones far away, as `people.js` does with people. Update which is which as the camera moves; the trial did it only once.
- Round, soft crowns in several sizes and greens. The trial's near trees are too angular and too heavy.
- Keep the 4 greens and the blossom colour of each theme's `treePalette`. Mesh names must end in `TreeCrowns`.
- **Keep trees off** palms, tram stops, terraces, piers, landmarks and roofs. In the trial, some stand on top of the Embarcadero palms and the terrace of the Ferry Building. Keep the clear zones in `isClearForTree`.
- **Paris** keeps its trees. Add only shrubs, flower beds, hedges and benches.
- Low shrubs and flowers along park edges and in planting beds, hedges along the mapped lines, benches at the mapped places, turned towards the path. The trial's shrubs look like small stones up close. Hide this small planting beyond about 900 m.
- Telegraph Hill's slopes get woods and shrubs, from the `bed` areas.
- Walkers must keep out of trees, beds, hedges and benches.

## Step 3. Places finished by hand

Look each place up in photos first. Build only what is really there, and don't copy photos into the project.

- **San Francisco:** Embarcadero Plaza (brick; leave out the concrete Vaillancourt Fountain, which was taken down in 2026, although older photos and maps show it), Sue Bierman Park (curved paths, playground), Washington Square, Yerba Buena Gardens, Levi's Plaza, Fort Mason's Great Meadow.
- **Paris:** Tuileries (green park chairs round the basins, clipped tree rows), Palais-Royal (clipped lime rows, fountain, striped columns), Champ de Mars (check the south end and the side groves against recent photos, because the map is thin there), Place de la Concorde (paving pattern, lamp columns), the Invalides lawns, the Seine quays (paving, trees, book stalls).
- Sidewalk life in both: planters, café umbrellas and tables at mapped squares, court lines on sports pitches, playground pieces. Use one instanced mesh for each kind.

## Limits

- **San Francisco download.** The page is at 4.00 MB, which is the limit. First store the points in `osm_buildings.json` as steps, as in the ground files but in units of 0.1 m. This saves about 0.26 MB and loses nothing. Unpack them straight after loading in `main.js`. Keep the buildings in the same order, because `building_info.json` depends on it. Update every script that reads or writes the file. Check that the unpacked numbers equal the old ones exactly.
- Leave out of `osm_parks.json` whatever the ground file replaces. Check first who else reads it.
- **San Francisco drawing.** The opening view has 1,054 draw calls and 2.98 million triangles today. The trial had 1,059 and 2.59 million. Finish at 2.5 million triangles or less, and with no more draw calls than today.
- **Paris drawing.** 262 draw calls and 2.24 million triangles today; the trial had 2.55 million. Finish under 2.5 million, and under 1.8 million in lite. Paris in lite is already at 1.77 million, so lite gets the ground map but almost no planting.
- Opening the page must not take noticeably longer. Measure the time to paint the canvas and place the trees, before and after.

## Check and report

Run every check in `AGENTS.md`. Also:

1. Look from straight above at every place named here, and from about 25 m up. No tree on a road, roof, palm, terrace or path; no bush in water.
2. Every theme, by day and at night. Grass and trees must change with the theme.
3. Rain, snow, hail and ice from the weather menu. The ground must get wet and white, and the tree crowns too. "Usual sky" must bring everything back.
4. Slide the camera slowly, near and far, and look for shimmer in slabs and gravel, and for flicker where lawn and ground meet.
5. Add to `qa_geometry.py`: no tree on a road or in a building, and no planting in water.

Add to `AGENTS.md` one short section on how a new city gets its ground, with the data script and `js/ground.js`. Update each city's `HANDOFF.md`, and credit the San Francisco Street Tree Inventory (data.sf.gov, public domain) in San Francisco's help panel and `README.md`, and in the root `README.md`.

In the pull request, show each named place before and after from the same camera. Say what you ran and saw, and what you did not check.
