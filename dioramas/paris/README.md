# Paris in 3D

An interactive 3D diorama of central Paris (`5.1 × 3.0 km`, from Trocadéro and the Eiffel Tower to Notre-Dame de Paris) built with plain ES modules and Three.js 0.164.1 — no build step, no frameworks, and zero downloaded models or textures.

## Highlights

- **20,010 real Parisian buildings** from IGN BD TOPO® V3 with `hauteur` wall heights, 2,257 open inner courtyards, 3D zinc mansard roofs, dormers, chimneys, and 5 procedural limestone facade styles that light up at night.
- **11 modelled landmarks:** Eiffel Tower (open wrought-iron lattice with 4-sided decks, per-bulb strobe *scintillement*, rotating summit beacon, and Tricolore Bastille Day lighting), Trocadéro (Palais de Chaillot with Art Deco bronzes & animated theme-lit Warsaw Fountains), Arc de Triomphe (sculpted high-reliefs, coffered vault, Eternal Flame, and hanging Bastille Day flag), Grand Palais & Petit Palais (ribbed glass vault with Christmas *Grand Palais des Glaces* light show, Récipon quadrigas, arched *Porte Dorée* & peristyle garden), Pont Alexandre III (sculpted winged Pegasi, gilded escutcheons, and 5-globe Art Nouveau candelabras), Les Invalides (fluted gold-on-charcoal Baroque dome & mansard Cour d'Honneur), Place de la Concorde (hieroglyph-incised Luxor Obelisk & animated twin fountains), Musée d'Orsay (7 semicircular riverfront arches, glazed train shed & glowing golden clocks), Palais Garnier (7-arch Place de l'Opéra facade, rose-marble loggia, ribbed copper dome & gilded Apollo), the Louvre (Perrault's East Colonnade, I. M. Pei's glass pyramid, and triple-vaulted Arc du Carrousel), and Notre-Dame de Paris (Sacristy, pierced transept gables, louvered bell towers, and Viollet-le-Duc spire Apostles) — lit at night with directional architectural floodlighting and soft additive light halos.
- **Two rides:** a Seine river boat (with twin evening bow floodlights) passing beneath illuminated bridges and Métro line 6 on its elevated steel viaduct from Passy across the Pont de Bir-Hakeim to Dupleix.
- **Themes:** Everyday, Spring blossom, Bastille Day (Champs-Élysées flags, hanging Arc Tricolore, a jet flypast by day, Tricolore Eiffel Tower, multi-stage fireworks & glowing drone swarm by night), Golden autumn and Christmas (a market with a big wheel), each with a short note, plus live Paris weather (°C and km/h), day/night lighting with Seine quay reflections, Walk, Jetpack, Guided Tour, Web Audio ambience, and shareable views.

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
