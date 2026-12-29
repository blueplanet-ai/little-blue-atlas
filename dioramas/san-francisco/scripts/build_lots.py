#!/usr/bin/env python3
"""
Builds data/lots.json: the open lots, yards and squares along the waterfront that js/lots.js paves.

  python3 scripts/build_lots.py tile1.osm tile2.osm ...

The inputs are map files (api.openstreetmap.org/api/0.6/map?bbox=...). Outlines may run past the edge of the model;
js/lots.js cuts them there.
"""
import json
import sys
import xml.etree.ElementTree as ET

from fetch_sf_data import OUT_DIR, latlon_to_xz, simplify_ring

# OpenStreetMap way ids by kind. A lot that lies under a building or inside a structure is left out.
LOTS = {
    "parking": [
        1287222480, 831444005,  # Piers 30-32
        475076824, 475154470,  # beside the ballpark and South Beach Harbor
        27956168, 32862751, 1287232117,  # Bryant, Harrison and Spear streets
        129176902, 112775865, 1202321084,
        25478371, 25603430, 1092462988, 30060471,  # Green, Battery and Kearny streets
        28319255, 33807766, 93422632, 521385579, 1237038516,  # Fisherman's Wharf
        1350026460,
    ],
    "buses": [93420050],  # Kirkland bus yard
    "yard": [105026967],  # Caltrans yard under the bridge
    "plaza": [1287222481, 26786711, 874505518, 374516727],  # Pier 30 promenade, Willie Mays Plaza, Seals Plaza
}


def main(paths):
    nodes, ways = {}, {}
    wanted = {str(i) for ids in LOTS.values() for i in ids}
    for path in paths:
        for el in ET.parse(path).getroot():
            if el.tag == "node":
                nodes[el.get("id")] = (float(el.get("lat")), float(el.get("lon")))
            elif el.tag == "way" and el.get("id") in wanted:
                ways[el.get("id")] = [nd.get("ref") for nd in el.findall("nd")]
    lots = []
    for kind, ids in LOTS.items():
        for i in ids:
            if str(i) not in ways:
                print("CHECK: way", i, "is not in the map files")
                continue
            ring = [list(latlon_to_xz(*nodes[n])) for n in ways[str(i)][:-1]]
            lots.append({"k": kind, "p": simplify_ring(ring, 1.0)})
    (OUT_DIR / "lots.json").write_text(json.dumps({"lots": lots}, separators=(",", ":")))
    print(f"{len(lots)} lots")


if __name__ == "__main__":
    main(sys.argv[1:])
