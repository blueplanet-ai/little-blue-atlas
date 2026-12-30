#!/usr/bin/env python3
"""
Builds data/freeway.json: Interstate 80 and its ramps as raised roads with a deck height at every point.

  python3 scripts/build_freeway.py map1.xml map2.xml ...

The inputs are OpenStreetMap map files (api.openstreetmap.org/api/0.6/map?bbox=...) that together cover
37.7754..37.7870 N, 122.4095..122.3885 W. OpenStreetMap says which roads are freeway and how they connect,
but not how high they are, so the heights are worked out here: the decks leave the Bay Bridge at its two
deck heights, ramps meet the street where they end, everything crossing a street clears it, and in between
the road settles towards a normal viaduct height without steep grades.
"""
import collections
import json
import math
import os
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
# The land part of the map. The sea strips north and east of it hold no freeway but the bridge
S, N, W, E = 37.7754, 37.8128, -122.4270, -122.3865
LAT0, LON0 = (S + N) / 2, (W + E) / 2
M_LAT = 111320.0
M_LON = M_LAT * math.cos(math.radians(LAT0))
MAX_X, MAX_Z = (E - W) * M_LON / 2, (N - S) * M_LAT / 2

WEST_ANCHOR = (1440.9, 848.26)  # BAY_BRIDGE.west in js/config.js
UPPER_TOP, LOWER_TOP = 59.0, 49.5  # road surface of the two bridge decks
STREET_LIFT = 0.53
CLEARANCE = 7.4  # deck surface above a street it crosses: 5.5 m of air, plus the deck
MAX_GRADE = 0.05
STEP = 10.0
STREETS = {
    "primary", "secondary", "tertiary", "residential", "unclassified", "trunk",
    "primary_link", "secondary_link", "tertiary_link", "living_street",
}
# The bus-only ramp into the Transit Center: not a public road, and the model has nothing for it to meet
SKIP_WAYS = {"110361656", "417400771", "619027325"}


def load_terrain():
    with open(os.path.join(DATA, "terrain.json"), encoding="utf-8") as fh:
        t = json.load(fh)
    gx, gz, h = t["grid_x"], t["grid_z"], t["heights"]

    def ground(x, z):
        u = max(0.0, min(gx - 1.0001, (x - t["min_x"]) / t["width_m"] * (gx - 1)))
        v = max(0.0, min(gz - 1.0001, (z - t["min_z"]) / t["depth_m"] * (gz - 1)))
        i, j = int(u), int(v)
        f, g = u - i, v - j
        top = h[j * gx + i] * (1 - f) + h[j * gx + i + 1] * f
        low = h[(j + 1) * gx + i] * (1 - f) + h[(j + 1) * gx + i + 1] * f
        return max(0.85, top * (1 - g) + low * g)

    return ground


def read_osm(paths):
    nodes, ways = {}, {}
    for path in paths:
        root = ET.parse(path).getroot()
        for n in root.iter("node"):
            nodes[n.get("id")] = ((float(n.get("lon")) - LON0) * M_LON, -(float(n.get("lat")) - LAT0) * M_LAT)
        for w in root.iter("way"):
            tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
            if "highway" in tags:
                ways[w.get("id")] = (tags, [r.get("ref") for r in w.iter("nd")])
    return nodes, ways


def inside(p):
    return abs(p[0]) <= MAX_X and abs(p[1]) <= MAX_Z


def crosses(a, b, c, d):
    def side(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0


def point_in_poly(x, z, poly):
    hit = False
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def _unpack_ring(ring, unit):
    if not ring or isinstance(ring[0], list):
        return ring
    out, x, z = [], 0, 0
    for i in range(0, len(ring), 2):
        x += ring[i]
        z += ring[i + 1]
        out.append([round(x * unit, 1), round(z * unit, 1)])
    return out


def _pack_ring(ring, unit):
    if not ring:
        return []
    scale = round(1.0 / unit)
    out, lx, lz = [], 0, 0
    for x, z in ring:
        rx, rz = round(x * scale), round(z * scale)
        out.extend((rx - lx, rz - lz))
        lx, lz = rx, rz
    return out


def clear_decks(ways, ground):
    """Buildings with no height in OpenStreetMap get 13.5 m, which can poke through a deck. Lower or drop those."""
    path = os.path.join(DATA, "osm_buildings.json")
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    unit = data.get("unit")
    if unit:
        for b in data["buildings"]:
            b["p"] = _unpack_ring(b.get("p") or [], unit)
            if "i" in b:
                b["i"] = [_unpack_ring(h, unit) for h in b["i"]]
    room = {}
    for w in ways:
        half = (w["lanes"] * 3.5 + (1.8 if w["ramp"] else 2.4)) / 2
        for (ax, ay, az), (bx, by, bz) in zip(w["p"], w["p"][1:]):
            run = math.hypot(bx - ax, bz - az) or 1.0
            for f in (0.0, 0.33, 0.66):
                for s in (-1, -0.5, 0, 0.5, 1):
                    x = ax + (bx - ax) * f - (bz - az) / run * half * s
                    z = az + (bz - az) * f + (bx - ax) / run * half * s
                    for i, b in enumerate(data["buildings"]):
                        p = b["p"]
                        if p and abs(p[0][0] - x) < 150 and abs(p[0][1] - z) < 150 and point_in_poly(x, z, p):
                            room[i] = min(room.get(i, 1e9), ay + (by - ay) * f - 1.7)
    for i, deck in sorted(room.items()):
        b = data["buildings"][i]
        base = max([ground(*q) for q in b["p"]])
        if base + b["h"] + 0.65 < deck:
            continue
        height = round(deck - base - 1.5, 1)
        area = abs(sum(a[0] * c[1] - c[0] * a[1] for a, c in zip(b["p"], b["p"][1:] + b["p"][:1]))) / 2
        if b["h"] != 13.5:
            print("CHECK: building", i, b.get("n"), b["h"], "m reaches the deck")
        elif area < 200:
            print("dropped strip under the road", i, round(area), "m2")
            b["p"] = []  # an empty outline is skipped everywhere and keeps the later numbers the same
        else:
            print("lowered", i, "to", height)
            b["h"] = height
    if unit:
        for b in data["buildings"]:
            b["p"] = _pack_ring(b.get("p") or [], unit)
            if "i" in b:
                b["i"] = [_pack_ring(h, unit) for h in b["i"]]
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, separators=(",", ":"))


def main(paths):
    ground = load_terrain()
    pos, ways = read_osm(paths)
    freeway = {
        k: v for k, v in ways.items()
        if v[0]["highway"] in ("motorway", "motorway_link") and k not in SKIP_WAYS
    }
    street_nodes = {r for t, refs in ways.values() if t["highway"] in STREETS for r in refs}
    streets = [
        (pos[a], pos[b]) for t, refs in ways.values() if t["highway"] in STREETS and t.get("tunnel") != "yes"
        for a, b in zip(refs, refs[1:]) if a in pos and b in pos
    ]

    # Split every way into short steps, cut at the slab edge and at the Bay Bridge
    points, out = [], []  # points: [x, z, key]
    index = {}

    def point(key, x, z):
        if key not in index:
            index[key] = len(points)
            points.append((x, z, key))
        return index[key]

    for wid, (tags, refs) in sorted(freeway.items(), key=lambda q: int(q[0])):
        line = []
        refs = [r for r in refs if r in pos]
        for a, b in zip(refs, refs[1:]):
            pa, pb = pos[a], pos[b]
            # Beyond the anchorage the bridge itself carries the road
            ends = []
            for p, q, ref in ((pa, pb, a), (pb, pa, b)):
                if p[0] > WEST_ANCHOR[0] - 0.05:
                    ends.append((WEST_ANCHOR, "bridge-" + ("up" if tags.get("layer") == "2" else "low")))
                else:
                    ends.append((p, ref))
            (pa, ka), (pb, kb) = ends
            if ka == kb:
                continue
            if not inside(pa) and not inside(pb):
                continue
            if not inside(pa) or not inside(pb):
                t = 1.0
                for ax, lim in ((0, MAX_X), (1, MAX_Z)):
                    for s in (-1, 1):
                        da, db = s * pa[ax] - lim, s * pb[ax] - lim
                        if (da > 0) != (db > 0):
                            t = da / (da - db)
                cut = (pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t)
                if inside(pa):
                    pb, kb = cut, f"cut-{a}-{b}"
                else:
                    pa, ka = cut, f"cut-{a}-{b}"
            n = max(1, math.ceil(math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / STEP))
            for i in range(n + 1):
                f = i / n
                key = ka if i == 0 else kb if i == n else f"{ka}/{kb}/{i}"
                idx = point(key, pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f)
                if not line or line[-1] != idx:
                    line.append(idx)
        if len(line) > 1:
            out.append({
                "line": line, "link": tags["highway"] != "motorway", "lanes": int(tags.get("lanes", 1)),
                "bridge": tags.get("bridge") == "yes",
            })

    count = len(points)
    near = [[] for _ in range(count)]
    raised, main_line = [False] * count, [False] * count
    for w in out:
        for a, b in zip(w["line"], w["line"][1:]):
            d = max(0.5, math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]))
            near[a].append((b, d))
            near[b].append((a, d))
        for i in w["line"]:
            raised[i] = raised[i] or w["bridge"]
            main_line[i] = main_line[i] or not w["link"]

    g = [ground(x, z) for x, z, _ in points]
    fixed, floor = {}, [gi + STREET_LIFT for gi in g]
    for i, (x, z, key) in enumerate(points):
        if key == "bridge-up":
            fixed[i] = UPPER_TOP
        elif key == "bridge-low":
            fixed[i] = LOWER_TOP
        elif key in street_nodes or (len(near[i]) == 1 and not main_line[i] and not key.startswith("cut")):
            fixed[i] = g[i] + STREET_LIFT
    under = set()
    for w in out:
        for a, b in zip(w["line"], w["line"][1:]):
            if a in fixed or b in fixed:
                continue
            pa, pb = points[a], points[b]
            for c, d in streets:
                if crosses(pa, pb, c, d):
                    under.update((a, b))
    for i in under:
        floor[i] = g[i] + CLEARANCE

    # Come down from the bridge no faster than a freeway would
    for start in [i for i in fixed if points[i][2].startswith("bridge-")]:
        dist, queue = {start: 0.0}, collections.deque([start])
        while queue:
            i = queue.popleft()
            for j, d in near[i]:
                if main_line[j] and dist[i] + d < dist.get(j, 1e9) - 1e-6:
                    dist[j] = dist[i] + d
                    queue.append(j)
        for i, d in dist.items():
            if i not in fixed:
                floor[i] = max(floor[i], fixed[start] - MAX_GRADE * d)

    target = [g[i] + (10.0 if main_line[i] else 8.0) if raised[i] or main_line[i] else g[i] + 1.0 for i in range(count)]
    y = [fixed.get(i, max(floor[i], target[i])) for i in range(count)]
    beside = {}  # ramp point -> main-road point it runs alongside, so both decks meet at one height

    def settle():
        for _ in range(12000):
            change = 0.0
            for i in range(count):
                if i in fixed:
                    continue
                pull = (1.0 / 160.0 if main_line[i] else 1.0 / 260.0) ** 2 * sum(d for _, d in near[i]) / 2
                total = weight = 0.0
                for j, d in near[i]:
                    k = (6.0 if main_line[i] and main_line[j] else 1.0) / d
                    total += k * y[j]
                    weight += k
                pull *= 6.0 if main_line[i] else 1.0
                if i in beside:
                    total += 2.0 * y[beside[i]]
                    weight += 2.0
                new = max(floor[i], (total + pull * target[i]) / (weight + pull))
                change = max(change, abs(new - y[i]))
                y[i] = new
            if change < 0.0005:
                break

    settle()
    lanes = [0] * count
    for w in out:
        for i in w["line"]:
            lanes[i] = max(lanes[i], w["lanes"])
    for i in range(count):
        if main_line[i] or i in fixed:
            continue
        reach = lambda j: (lanes[i] + lanes[j]) * 1.75 + 1.0
        close = [
            (math.dist(points[i][:2], points[j][:2]), j) for j in range(count)
            if main_line[j] and abs(y[i] - y[j]) < 4.0
        ]
        d, j = min(close, default=(1e9, None))
        if j is not None and d < reach(j):
            beside[i] = j
    settle()

    steep = []
    for w in out:
        for a, b in zip(w["line"], w["line"][1:]):
            run = math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1])
            if run > 3:
                steep.append((round(abs(y[a] - y[b]) / run * 100, 1), "ramp" if w["link"] else "main", [round(q) for q in points[a][:2]]))
    steep.sort(key=lambda q: -q[0])
    print("steepest main", [q for q in steep if q[1] == "main"][:4])
    print("steepest ramp", [q for q in steep if q[1] == "ramp"][:8])

    low = [(round(y[i] - g[i], 1), [round(q) for q in points[i][:2]]) for i in under if y[i] - g[i] < CLEARANCE - 0.1]
    print("street crossings", len(under), "too low", low)

    result = {
        "source": "OpenStreetMap contributors, ODbL. Heights are estimated; see scripts/build_freeway.py",
        "ways": [
            {
                "ramp": w["link"], "lanes": w["lanes"],
                "p": [[round(points[i][0], 1), round(y[i], 2), round(points[i][1], 1)] for i in w["line"]],
            }
            for w in out
        ],
    }
    path = os.path.join(DATA, "freeway.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(result, fh, separators=(",", ":"))
    print(f"{len(out)} ways, {count} points, {os.path.getsize(path)} bytes")

    clear_decks(result["ways"], ground)

    # The flat copies of the same roads in osm_roads.json are no longer drawn. Mark them so indexes stay the same
    with open(os.path.join(DATA, "osm_roads.json"), encoding="utf-8") as fh:
        roads = json.load(fh)
    edges = set()
    for tags, refs in (v for v in ways.values() if v[0]["highway"] in ("motorway", "motorway_link")):
        pts = [tuple(round(c, 1) for c in pos[r]) for r in refs if r in pos]
        edges.update(frozenset(e) for e in zip(pts, pts[1:]))
    marked = 0
    for r in roads["roads"]:
        pts = [tuple(p) for p in r["p"]]
        segs = [frozenset(e) for e in zip(pts, pts[1:])]
        if segs and sum(s in edges for s in segs) >= 0.5 * len(segs):
            r["f"] = 1
            marked += 1
    left = [r["n"] for r in roads["roads"] if not r.get("f") and ("80" in r["n"] or "Eisenhower" in r["n"])]
    with open(os.path.join(DATA, "osm_roads.json"), "w", encoding="utf-8") as fh:
        json.dump(roads, fh, separators=(",", ":"))
    print(f"{marked} flat freeway roads marked, left over: {left}")


if __name__ == "__main__":
    main(sys.argv[1:])
