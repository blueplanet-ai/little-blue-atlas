#!/usr/bin/env python3
"""
What the building card shows beyond name and height: address, year built and use, from San Francisco's open data.

- Land Use (parcel outlines, CC0): https://data.sf.gov/d/c5ge-t6pj
- Assessor Historical Secured Property Tax Rolls (PDDL): https://data.sf.gov/d/wv5m-vpq2

The largest building on a parcel takes the parcel's details. Smaller ones on the same parcel get none, because the
records do not say which building they mean. Run again after fetch_sf_data.py: python3 scripts/build_building_info.py
Writes data/building_info.json: s = streets, u = uses, b = {building index: [number, street, year, use]}, 0 or -1 if unknown.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from fetch_sf_data import BBOX, OUT_DIR, latlon_to_xz  # noqa: E402

ROLL_YEAR = "2025"
CACHE = Path("/tmp/little-blue-atlas-city-records")
SUFFIX = {
    "ST": "Street", "AV": "Avenue", "BL": "Boulevard", "PL": "Place", "CT": "Court", "LN": "Lane", "AL": "Alley",
    "DR": "Drive", "TR": "Terrace", "WY": "Way", "SQ": "Square", "PZ": "Plaza", "RD": "Road", "HY": "Highway",
}


def download(dataset, select, where):
    path = CACHE / f"{dataset}.json"
    if path.exists():
        return json.loads(path.read_text())
    rows = []
    while True:
        query = urllib.parse.urlencode({"$select": select, "$where": where, "$order": ":id", "$limit": 10000, "$offset": len(rows)})
        with urllib.request.urlopen(f"https://data.sf.gov/resource/{dataset}.json?{query}", timeout=120) as res:
            page = json.load(res)
        rows += page
        print(f"  {dataset}: {len(rows)} rows", flush=True)
        if len(page) < 10000:
            break
    path.write_text(json.dumps(rows))
    return rows


def inside(x, z, ring):
    hit = False
    j = len(ring) - 1
    for i in range(len(ring)):
        (xi, zi), (xj, zj) = ring[i], ring[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            hit = not hit
        j = i
    return hit


def area(ring):
    return abs(sum(ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1] for i in range(len(ring)))) / 2


def centre(ring):
    """Centre of mass, so an L-shaped building is still found in the middle of its bulk."""
    a = cx = cz = 0
    for i in range(len(ring)):
        (x0, z0), (x1, z1) = ring[i - 1], ring[i]
        cross = x0 * z1 - x1 * z0
        a += cross
        cx += (x0 + x1) * cross
        cz += (z0 + z1) * cross
    return (cx / (3 * a), cz / (3 * a)) if abs(a) > 1 else ring[0]


def address(text):
    """'0000 0415 MISSION           ST0000' → ('415', 'Mission Street'). The first number is the end of a range."""
    m = re.match(r"^(\d{4})[A-Z]? (\d{4})([A-Z]?)\s*(.+?)\s+([A-Z]{2})\S*$", text.strip())
    if not m or not int(m.group(2)):
        return None
    name = re.sub(r"^0(\d)", r"\1", m.group(4))
    name = re.sub(r"[A-Za-z]+", lambda w: w.group(0).lower() if name[0].isdigit() and len(w.group(0)) == 2 else w.group(0).capitalize(), name)
    suffix = SUFFIX.get(m.group(5))
    return (str(int(m.group(2))), f"{name} {suffix}") if suffix else None


def main():
    CACHE.mkdir(exist_ok=True)
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    box = f"within_box(the_geom, {n}, {w}, {s}, {e})"
    rolls = download("wv5m-vpq2", "property_location,use_definition,year_property_built,the_geom", f"closed_roll_year='{ROLL_YEAR}' AND {box}")
    lots = download("c5ge-t6pj", "the_geom", f"intersects(the_geom, 'POLYGON(({w} {s},{e} {s},{e} {n},{w} {n},{w} {s}))')")

    cell = 40
    parcels, grid = [], {}
    for lot in lots:
        for poly in (lot.get("the_geom") or {}).get("coordinates", []):
            ring = [latlon_to_xz(lat, lon) for lon, lat in poly[0]]
            xs, zs = [p[0] for p in ring], [p[1] for p in ring]
            parcels.append({"ring": ring, "years": Counter(), "places": Counter(), "uses": Counter(), "best": None})
            for gx in range(int(min(xs) // cell), int(max(xs) // cell) + 1):
                for gz in range(int(min(zs) // cell), int(max(zs) // cell) + 1):
                    grid.setdefault((gx, gz), []).append(parcels[-1])

    def parcel_at(x, z):
        return next((p for p in grid.get((int(x // cell), int(z // cell)), []) if inside(x, z, p["ring"])), None)

    for row in rolls:
        if not row.get("the_geom"):
            continue
        lon, lat = row["the_geom"]["coordinates"]
        parcel = parcel_at(*latlon_to_xz(lat, lon))
        if not parcel:
            continue
        year = int(float(row.get("year_property_built") or 0))
        # The rolls use 1900 where the year is not known
        if 1840 < year <= int(ROLL_YEAR) + 1 and year != 1900:
            parcel["years"][year] += 1
        place = address(row.get("property_location", ""))
        if place:
            parcel["places"][place] += 1
        if row.get("use_definition"):
            parcel["uses"][row["use_definition"]] += 1

    buildings = json.loads((OUT_DIR / "osm_buildings.json").read_text())["buildings"]
    for i, b in enumerate(buildings):
        if len(b.get("p") or []) < 3:
            continue
        parcel = parcel_at(*centre(b["p"]))
        size = area(b["p"])
        if parcel and (not parcel["best"] or size > parcel["best"][1]):
            parcel["best"] = (i, size)

    streets, uses, out = [], [], {}

    def number_in(items, value):
        if value not in items:
            items.append(value)
        return items.index(value)

    for p in parcels:
        if not p["best"] or not (p["years"] or p["places"] or p["uses"]):
            continue
        number, street = p["places"].most_common(1)[0][0] if p["places"] else ("", None)
        out[p["best"][0]] = [
            int(number or 0),
            number_in(streets, street) if street else -1,
            p["years"].most_common(1)[0][0] if p["years"] else 0,
            number_in(uses, p["uses"].most_common(1)[0][0]) if p["uses"] else -1,
        ]

    path = OUT_DIR / "building_info.json"
    path.write_text(json.dumps({"s": streets, "u": uses, "b": dict(sorted(out.items()))}, separators=(",", ":")))
    print(f"{len(parcels)} parcels, {len(out)} of {len(buildings)} buildings matched, {sum(1 for v in out.values() if v[1] >= 0)} addresses, "
          f"{sum(1 for v in out.values() if v[2])} years, {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
