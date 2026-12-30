# Little Blue Atlas

Real cities and landscapes, rebuilt as 3D dioramas you can explore in your browser. Sister site to [Blueprint Museum](https://blueplanet-ai.github.io/blueprint-museum/).

**[Open the live site](https://blueplanet-ai.github.io/little-blue-atlas/)**

[![A globe with models of San Francisco, Paris and Sydney standing on it, each on a red pin](images/share-home.jpg)](https://blueplanet-ai.github.io/little-blue-atlas/)

## Dioramas

- [Sydney](dioramas/sydney/): Sydney Harbour, the Opera House and Harbour Bridge, 3.1 × 3.4 km
- [Paris](dioramas/paris/): central Paris and the Seine, 5.1 × 3.0 km
- [San Francisco](dioramas/san-francisco/): downtown and the bay, 4.5 × 5.1 km

## Run it locally

There is no build step. From this folder:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

## What is where

| Path | What it does |
|---|---|
| `index.html`, `styles.css` | The home page |
| `dioramas.js` | The list of cities: names, positions, texts and pictures. Most edits happen here |
| `globe.js` | Draws the globe, the pins and the collection from that list |
| `dioramas/<city>/` | One complete 3D city: its page, `js/` that builds the model, and `data/` with the saved map data |
| `dioramas/<city>/scripts/` | Python scripts that download the map data and check the model |
| `images/` | Pictures for the home page and link previews |

[AGENTS.md](AGENTS.md) explains how a city fits together, the faults to avoid and the checks to run before a pull request.

## Add a diorama

1. Put it in its own folder under `dioramas/`.
2. Add its pictures under `images/`: one cover and a few close-ups as WebP, and the slab at 8 am, 1 pm, 6 pm and 8 pm on a transparent background (1616 × 804, with the front corner at the bottom).
3. Add an entry to the top of the list in `dioramas.js`. The first entry opens the page, and each one gets a pin on the globe. Add its plain link to `#entries` in `index.html` too.

## Data

- Bare-earth elevation for Sydney from [Geoscience Australia](https://www.ga.gov.au/) DEM derived from LiDAR 5m Grid (`DEM_LiDAR_5m_2025`), under CC BY 4.0
- Building footprints and heights for Paris from [IGN BD TOPO® V3](https://geoservices.ign.fr/bdtopo), under the Licence Ouverte 2.0
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the ODbL 1.0
- Building years, addresses and uses in San Francisco from [DataSF](https://datasf.org/opendata/) (Assessor secured property tax rolls, PDDL; land use, CC0)
- Street trees in San Francisco from the San Francisco Street Tree Inventory ([data.sf.gov](https://data.sf.gov/), public domain)
- Fireworks, lion dance, firecrackers, the bell of Notre-Dame, the Paris café and the blackbird: recordings by Sadiquecat, ivolipa, Lenguaverde, Mxsmanic, giant steps and Kimskell ([Freesound](https://freesound.org)), CC0. Each file is listed in [dioramas/shared](dioramas/shared/README.md)
- Elevation for Paris and San Francisco from Mapzen and USGS SRTM
- Live weather from [Open-Meteo](https://open-meteo.com/)
- Coastlines from [Natural Earth](https://www.naturalearthdata.com/), public domain

## License

© 2026 Chuhee Lee.

- **Code**, including the code that builds the models: [PolyForm Noncommercial 1.0.0](LICENSE.md). Use, learn from and adapt it, but not commercially.
- **Models, renders and text:** [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Reuse them with credit, but not commercially.
- **Third-party material** is not covered by either license. The map, building, elevation and coastline data listed above, including the copies in each diorama's `data/` folder and `land-110m.json`, keep their own terms, as do the libraries and fonts the pages load.
