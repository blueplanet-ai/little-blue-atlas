# Paris in 3D

An interactive 3D diorama of central Paris (`5.1 × 3.0 km`, from Trocadéro and the Eiffel Tower to Notre-Dame de Paris) built with plain ES modules and Three.js 0.164.1 — no build step, no frameworks, and zero downloaded models or textures.

## Highlights

- **20,010 real Parisian buildings** from IGN BD TOPO® V3 with `hauteur` wall heights, 2,257 open inner courtyards, 3D zinc mansard roofs, dormers, chimneys, and 5 procedural limestone facade styles that light up at night.
- **11 hero landmarks + district accents:** Eiffel Tower (open wrought-iron lattice with 4-sided decks, per-bulb strobe *scintillement*, rotating summit beacon, and Tricolore Bastille Day lighting), Trocadéro (Palais de Chaillot with Art Deco bronzes & animated theme-lit Warsaw Fountains), Arc de Triomphe (sculpted high-reliefs, coffered vault, Eternal Flame, and hanging Bastille Day flag), Grand Palais & Petit Palais (ribbed glass vault with Christmas *Grand Palais des Glaces* light show, Récipon quadrigas, arched *Porte Dorée* & peristyle garden), Pont Alexandre III (sculpted winged Pegasi, gilded escutcheons, and 5-globe Art Nouveau candelabras), Les Invalides (fluted gold-on-charcoal Baroque dome & mansard Cour d'Honneur), Place de la Concorde (hieroglyph-incised Luxor Obelisk & animated twin fountains), Musée d'Orsay (7 semicircular riverfront arches, glazed train shed & glowing golden clocks), Palais Garnier (7-arch Place de l'Opéra facade, rose-marble loggia, ribbed copper dome & gilded Apollo), the Louvre (Perrault's East Colonnade, I. M. Pei's glass pyramid, and triple-vaulted Arc du Carrousel), and Notre-Dame de Paris (Sacristy, pierced transept gables, louvered bell towers, and Viollet-le-Duc spire Apostles), plus **Colonne Vendôme** (44.3 m) and **Sainte-Chapelle** (75 m spire) — lit at night with directional architectural floodlighting and soft additive light halos.
- **Two rides:** a Seine river boat (with twin evening bow floodlights) passing beneath illuminated bridges and Métro line 6 on its elevated steel viaduct from Passy across the Pont de Bir-Hakeim to Dupleix.
- **Themes:** Everyday, Spring blossom (cherry orchards around Eiffel Tower, Notre-Dame, Tuileries & Trocadéro plus Tuileries tulip beds), Bastille Day (Champs-Élysées flags, hanging Arc Tricolore, a jet flypast by day, Tricolore Eiffel Tower, blue/red Concorde fountains, multi-stage fireworks & glowing drone swarm by night), Golden autumn (amber foliage, Seine river mist & glowing café terraces), and Christmas (full Champs-Élysées champagne-gold trees, Avenue Montaigne white/blue lights, giant Christmas trees at Notre-Dame Parvis, Place Vendôme & Hôtel de Ville, drifting blue-and-white snowflakes on Hôtel de Ville, Boulevard Haussmann & Concorde facade garlands, *Le Grand Palais des Glaces*, and the Tuileries market with light arches & chasing-bulb Grande Roue), plus live Paris weather (°C and km/h) with rain, storms, snow, fog and wet streets, day/night lighting with Seine quay reflections, Walk, Jetpack, Guided Tour, sound, and shareable views.
- **Season views and sound:** picking a theme flies to its best spot. Sound is off until turned on: the Seine, wind, streets and the great bell of Notre-Dame, the boat and the Métro, and one sound for each season (blackbirds, fireworks and jets, a café, Christmas bells). `js/sounds.js` lists them and `../shared/sound.js`, the same for every city, makes them. Recordings and their sources: [shared](../shared/README.md).

## Regenerating Map Data & QA

All static data in `data/` can be rebuilt using only the Python standard library:

```bash
python3 dioramas/paris/scripts/fetch_data.py
python3 dioramas/paris/scripts/qa_geometry.py
```

## Data Sources & Licences

- **Building footprints & heights:** [IGN BD TOPO® V3](https://geoservices.ign.fr/bdtopo) (`BDTOPO_V3:batiment`), Licence Ouverte 2.0.
- **Streets, bridges, parks, trees, rail & the Seine:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0 (via Overpass API).
- **Elevation:** Mapzen Terrarium tiles / USGS SRTM.
- **Live weather:** [Open-Meteo](https://open-meteo.com/).
- **3D rendering:** Three.js 0.164.1 (MIT).
