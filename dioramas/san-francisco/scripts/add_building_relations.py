#!/usr/bin/env python3
"""
Adds the buildings that OpenStreetMap draws as relations to data/osm_buildings.json without downloading the rest again,
so the heights that build_freeway.py corrected stay as they are. Running it again replaces what it added before.

  python3 scripts/add_building_relations.py tile1.osm tile2.osm ...

The inputs are map files (api.openstreetmap.org/api/0.6/map?bbox=...) that together cover the area.
"""
import json
import sys
import xml.etree.ElementTree as ET

from fetch_sf_data import OUT_DIR, relation_buildings


def read_osm(paths):
    nodes, ways, relations = {}, {}, {}
    for path in paths:
        for el in ET.parse(path).getroot():
            if el.tag == "node":
                nodes[el.get("id")] = (float(el.get("lat")), float(el.get("lon")))
            elif el.tag == "way":
                ways[el.get("id")] = [nd.get("ref") for nd in el.findall("nd")]
            elif el.tag == "relation":
                tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
                if "building" in tags:
                    relations[el.get("id")] = (tags, [(m.get("ref"), m.get("role")) for m in el.findall("member") if m.get("type") == "way"])
    return {i: [nodes[n] for n in refs if n in nodes] for i, refs in ways.items()}, relations


def main(paths):
    ways, relations = read_osm(paths)
    parts = {int(i): line[:-1] for i, line in ways.items() if len(line) > 3 and line[0] == line[-1]}
    path = OUT_DIR / "osm_buildings.json"
    data = json.loads(path.read_text())
    kept = [b for b in data["buildings"] if not b.get("r")]
    added = []
    for rel_id in sorted(relations, key=int):
        tags, members = relations[rel_id]
        outer = [ways[i] for i, role in members if i in ways and role in ("outer", "outline", "")]
        inner = [ways[i] for i, role in members if i in ways and role == "inner"]
        added += relation_buildings(int(rel_id), tags, outer, inner, parts)
    data["buildings"] = kept + added
    data["count"] = len(data["buildings"])
    path.write_text(json.dumps(data, separators=(",", ":")))
    print(f"kept {len(kept)}, added {len(added)} from {len(relations)} relations")


if __name__ == "__main__":
    main(sys.argv[1:])
