#!/usr/bin/env python3
"""
Fetch and bake real OpenStreetMap + AWS Mapzen/SRTM Terrarium elevation data
for the Northeast San Francisco 3D Diorama.
"""
import io
import json
import math
import ssl
import struct
import time
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

# San Francisco bounding box (~4.45 km E-W x ~5.07 km N-S). Keep it the same as MAP in js/config.js
# Covers SF City Hall / Civic Center (south margin past Davies Symphony Hall), full Pier 39 & Pier 45, Ghirardelli Square & Aquatic Park
BBOX = {
    "south": 37.7754,
    "north": 37.820968,
    "west": -122.4270,
    "east": -122.376375,
}
# x = 0, z = 0 of the model. It is not the middle of the map: the map later grew north and east, and this must never move
CENTER_LAT = 37.7941
CENTER_LON = -122.40675

M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))

WIDTH_M = (BBOX["east"] - BBOX["west"]) * M_PER_DEG_LON
DEPTH_M = (BBOX["north"] - BBOX["south"]) * M_PER_DEG_LAT

OUT_DIR = Path(__file__).resolve().parent.parent / "data"
CACHE_DIR = OUT_DIR / ".cache_v4"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "SF-3D-Diorama-Builder/1.2 (local educational diorama)"}



def pack_ring(ring, unit: float = 0.1):
    """Delta-pack a ring of [x, z] points as flat integer steps of `unit` metres."""
    if not ring:
        return []
    scale = round(1.0 / unit)
    out = []
    lx = lz = 0
    for x, z in ring:
        rx = round(x * scale)
        rz = round(z * scale)
        out.append(rx - lx)
        out.append(rz - lz)
        lx, lz = rx, rz
    return out


def unpack_ring(ring, unit: float = 0.1):
    """Unpack a delta-encoded ring (or pass through already-unpacked [[x, z], ...] rings)."""
    if not ring:
        return []
    if isinstance(ring[0], list):
        return ring
    digits = max(0, round(-math.log10(unit)))
    out = []
    x = z = 0
    for i in range(0, len(ring), 2):
        x += ring[i]
        z += ring[i + 1]
        out.append([round(x * unit, digits), round(z * unit, digits)])
    return out


def load_buildings(path: Path = None) -> dict:
    """Read osm_buildings.json and unpack its delta-encoded rings."""
    data = json.loads((path or (OUT_DIR / "osm_buildings.json")).read_text(encoding="utf-8"))
    unit = data.get("unit")
    if unit:
        for b in data["buildings"]:
            b["p"] = unpack_ring(b.get("p") or [], unit)
            if "i" in b:
                b["i"] = [unpack_ring(h, unit) for h in b["i"]]
    return data


def save_buildings(buildings: list, path: Path = None, unit: float = 0.1):
    """Write osm_buildings.json with delta-encoded rings, keeping exact building order."""
    packed = []
    for b in buildings:
        nb = dict(b)
        nb["p"] = pack_ring(b.get("p") or [], unit)
        if "i" in b:
            nb["i"] = [pack_ring(h, unit) for h in b["i"]]
        packed.append(nb)
    target = path or (OUT_DIR / "osm_buildings.json")
    target.write_text(
        json.dumps({"count": len(packed), "unit": unit, "buildings": packed}, separators=(",", ":")),
        encoding="utf-8",
    )
    return target


def latlon_to_xz(lat: float, lon: float):
    x = (lon - CENTER_LON) * M_PER_DEG_LON
    z = -(lat - CENTER_LAT) * M_PER_DEG_LAT
    return round(x, 1), round(z, 1)


def deg2tile_float(lat: float, lon: float, zoom: int):
    lat_rad = math.radians(lat)
    n = 2.0 ** zoom
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return x, y


def fetch_bytes(url: str, data: bytes = None, timeout: int = 75) -> bytes:
    req = urllib.request.Request(url, data=data, headers=HEADERS)
    ca_file = Path("/etc/ssl/cert.pem")
    ctx = ssl.create_default_context(cafile=str(ca_file)) if ca_file.exists() else None
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read()


def decode_png_rgb(raw: bytes):
    """Pure-Python 8-bit RGB/RGBA PNG decoder supporting PNG filter types 0-4."""
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Not a PNG image")
    pos = 8
    width = height = bit_depth = color_type = 0
    idat_chunks = []
    while pos < len(raw):
        length = struct.unpack(">I", raw[pos:pos + 4])[0]
        ctype = raw[pos + 4:pos + 8]
        cdata = raw[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", cdata)
            if bit_depth != 8 or interlace != 0:
                raise ValueError(f"Unsupported PNG format: depth={bit_depth}, interlace={interlace}")
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
    if color_type == 2:
        bpp = 3
    elif color_type == 6:
        bpp = 4
    else:
        raise ValueError(f"Unsupported PNG color_type={color_type}")
    stride = width * bpp
    decompressed = zlib.decompress(b"".join(idat_chunks))
    out = bytearray(height * stride)
    src = 0

    def paeth(a: int, b: int, c: int) -> int:
        p = a + b - c
        pa = abs(p - a)
        pb = abs(p - b)
        pc = abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    for y in range(height):
        ft = decompressed[src]
        src += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        if ft == 0:
            out[row_start:row_start + stride] = decompressed[src:src + stride]
        elif ft == 1:
            for i in range(stride):
                left = out[row_start + i - bpp] if i >= bpp else 0
                out[row_start + i] = (decompressed[src + i] + left) & 0xFF
        elif ft == 2:
            for i in range(stride):
                up = out[prev_start + i] if y > 0 else 0
                out[row_start + i] = (decompressed[src + i] + up) & 0xFF
        elif ft == 3:
            for i in range(stride):
                left = out[row_start + i - bpp] if i >= bpp else 0
                up = out[prev_start + i] if y > 0 else 0
                out[row_start + i] = (decompressed[src + i] + ((left + up) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                left = out[row_start + i - bpp] if i >= bpp else 0
                up = out[prev_start + i] if y > 0 else 0
                ul = out[prev_start + i - bpp] if (y > 0 and i >= bpp) else 0
                out[row_start + i] = (decompressed[src + i] + paeth(left, up, ul)) & 0xFF
        else:
            raise ValueError(f"Unsupported PNG filter type {ft}")
        src += stride
    return width, height, bpp, out


def fetch_terrain(grid_x: int = 186, grid_z: int = 213, zoom: int = 14):
    out_path = OUT_DIR / "terrain.json"
    print(f"[1/3] Fetching Terrarium elevation tiles (z={zoom})...")
    tx_min_f, ty_min_f = deg2tile_float(BBOX["north"], BBOX["west"], zoom)
    tx_max_f, ty_max_f = deg2tile_float(BBOX["south"], BBOX["east"], zoom)
    tx0, tx1 = int(math.floor(tx_min_f)), int(math.floor(tx_max_f))
    ty0, ty1 = int(math.floor(ty_min_f)), int(math.floor(ty_max_f))

    tiles = {}
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
            raw = fetch_bytes(url, timeout=30)
            tiles[(tx, ty)] = decode_png_rgb(raw)

    def sample_elev(lat: float, lon: float) -> float:
        fx, fy = deg2tile_float(lat, lon, zoom)
        tx, ty = int(math.floor(fx)), int(math.floor(fy))
        w, h, bpp, buf = tiles[(tx, ty)]
        px = min(w - 1, max(0, int((fx - tx) * w)))
        py = min(h - 1, max(0, int((fy - ty) * h)))
        idx = (py * w + px) * bpp
        r, g, b = buf[idx], buf[idx + 1], buf[idx + 2]
        return (r * 256.0 + g + b / 256.0) - 32768.0

    heights = []
    min_h, max_h = 9999.0, -9999.0
    for iz in range(grid_z):
        v = iz / (grid_z - 1)
        lat = BBOX["north"] - v * (BBOX["north"] - BBOX["south"])
        for ix in range(grid_x):
            u = ix / (grid_x - 1)
            lon = BBOX["west"] + u * (BBOX["east"] - BBOX["west"])
            h = max(-2.0, sample_elev(lat, lon))
            # Out in the bay the readings are ships and the bridge. The only land there is the China Basin shore
            x, z = latlon_to_xz(lat, lon)
            if (x > 1781.4 or z < -2081.8) and not (z > 1180 and x < 1990):
                h = -2.0
            h_r = round(h, 2)
            heights.append(h_r)
            min_h = min(min_h, h_r)
            max_h = max(max_h, h_r)

    terrain_obj = {
        "bbox": BBOX,
        "center": {"lat": CENTER_LAT, "lon": CENTER_LON},
        "width_m": round(WIDTH_M, 1),
        "depth_m": round(DEPTH_M, 1),
        "min_x": latlon_to_xz(BBOX["north"], BBOX["west"])[0],
        "min_z": latlon_to_xz(BBOX["north"], BBOX["west"])[1],
        "grid_x": grid_x,
        "grid_z": grid_z,
        "min_elev": min_h,
        "max_elev": max_h,
        "heights": heights,
    }
    out_path.write_text(json.dumps(terrain_obj, separators=(",", ":")))
    print(f"  Saved {out_path.name}: {grid_x}x{grid_z}, elev {min_h}m .. {max_h}m ({out_path.stat().st_size // 1024} KB)")


def query_overpass(ql: str, cache_name: str = None) -> dict:
    if cache_name:
        cp = CACHE_DIR / f"{cache_name}.json"
        if cp.exists() and cp.stat().st_size > 10:
            return json.loads(cp.read_text())

    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.openstreetmap.fr/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
    ]
    payload = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    last_err = None
    for attempt in range(3):
        for ep in endpoints:
            try:
                raw = fetch_bytes(ep, data=payload, timeout=75)
                text = raw.decode("utf-8").strip()
                if not text.startswith("{"):
                    raise ValueError(f"Non-JSON response: {text[:100]}")
                parsed = json.loads(text)
                if cache_name:
                    (CACHE_DIR / f"{cache_name}.json").write_text(text)
                return parsed
            except Exception as e:
                last_err = e
                print(f"    {ep} (try {attempt + 1}) failed: {e}")
                time.sleep(2.5 * (attempt + 1))
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def parse_height(tags: dict) -> float:
    h_str = tags.get("height") or tags.get("building:height")
    if h_str:
        s = h_str.strip().lower()
        is_feet = ("'" in s) or ("ft" in s)
        cleaned = s.replace("ft", "").replace("'", "").replace("m", "").strip()
        try:
            val = float(cleaned.split()[0])
            if is_feet:
                val *= 0.3048
            if 2.5 <= val <= 400.0:
                return round(val, 1)
        except Exception:
            pass
    lvl_str = tags.get("building:levels")
    if lvl_str:
        try:
            lvls = float(lvl_str.split(";")[0].strip())
            if 1 <= lvls <= 85:
                return round(lvls * 3.6 + 1.5, 1)
        except Exception:
            pass
    btype = tags.get("building", "yes")
    if btype in ("commercial", "office", "hotel"):
        return 26.0
    if btype in ("apartments", "residential"):
        return 12.5
    if btype in ("house", "detached", "garage", "shed"):
        return 8.5
    return 13.5


def simplify_ring(pts, min_dist=1.0, closed=True):
    if len(pts) <= 4:
        return pts
    out = [pts[0]]
    for p in pts[1:]:
        dx = p[0] - out[-1][0]
        dz = p[1] - out[-1][1]
        if dx * dx + dz * dz >= min_dist * min_dist:
            out.append(p)
    if closed and len(out) > 2 and out[0] == out[-1]:
        out.pop()
    return out


def building_record(tags: dict, pts, height=None) -> dict:
    h = height or parse_height(tags)
    btype = tags.get("building", "yes")
    if h >= 45 or btype in ("office", "commercial", "hotel"):
        cat = 1
    elif btype in ("civic", "public", "church", "cathedral", "school", "university", "museum"):
        cat = 2
    elif btype in ("industrial", "warehouse"):
        cat = 3
    else:
        cat = 0
    rec = {"p": pts, "h": h, "c": cat}
    if "name" in tags and len(tags["name"]) < 48:
        rec["n"] = tags["name"]
    return rec


# Buildings drawn in OpenStreetMap as a relation: an outer wall with courtyards, or several blocks under one name.
# Asking for ways alone leaves them all out, which is how Oracle Park and the Palace Hotel once went missing.
SKIP_RELATIONS = {
    7330762,  # Oracle Park, built by hand in js/ballpark.js
    7261820,  # City Hall, built by hand in js/landmarks.js
    16217497,  # The Fairmont, built by hand in js/landmarks.js
    3828117,  # a raised walkway at Embarcadero Center, not a building
}
# One height for the whole outline is wrong where a tower stands on a low base.
# "h" is the height of the base. "parts" are building:part ways that rise above it, with their heights (map levels x 3.6 m + 1.5).
SPLIT_RELATIONS = {
    6483285: {"h": 23.1, "parts": {436648569: 137.0}},  # Marriott Marquis
    2280956: {"h": 23.1, "parts": {944986473: 50.0}},  # Hills Brothers
    12734194: {"h": 19.5, "parts": {1487160484: 55.5, 1487160485: 23.1, 1487160486: 23.1, 1487160487: 26.7}},  # Hills Plaza
    3493147: {"h": 12.3, "parts": {679150011: 15.9, 679150012: 23.1, 679150013: 26.7, 679150015: 75.0}, "n": "The Clocktower"},  # Ghirardelli Square has a "Clock Tower Building" too
    19306325: {"h": 25.0, "parts": {}},  # Court of Appeals: the map says both 42 m and 5 levels
}
MIN_COURTYARD_M2 = 12.0


def ring_area(pts) -> float:
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


def ring_contains(ring, x, z) -> bool:
    inside = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
    return inside


def join_rings(lines):
    """Joins the open lines of a relation into closed rings (closing point left out). Lines that never close are dropped."""
    segs = [list(map(tuple, line)) for line in lines if len(line) > 1]
    rings = []
    while segs:
        cur = segs.pop()
        while cur[0] != cur[-1]:
            for i, seg in enumerate(segs):
                if seg[0] == cur[-1] or seg[-1] == cur[-1]:
                    cur += (seg if seg[0] == cur[-1] else seg[::-1])[1:]
                    segs.pop(i)
                    break
            else:
                break
        if cur[0] == cur[-1] and len(cur) > 3:
            rings.append(cur[:-1])
    return rings


def relation_buildings(rel_id: int, tags: dict, outer_lines, inner_lines, part_rings) -> list:
    """Records for one building relation. Lines are lists of (lat, lon). part_rings maps a way id to its closed (lat, lon) ring."""
    if rel_id in SKIP_RELATIONS or tags.get("building", "no") in ("no", "roof"):
        return []
    if tags.get("location") == "underground" or str(tags.get("layer", "")).strip().startswith("-"):
        return []
    to_xz = lambda ring: simplify_ring([list(latlon_to_xz(lat, lon)) for lat, lon in ring], min_dist=1.0)
    outers = [to_xz(r) for r in join_rings(outer_lines)]
    inners = [to_xz(r) for r in join_rings(inner_lines)]
    split = SPLIT_RELATIONS.get(rel_id, {})
    if "n" in split:
        tags = {**tags, "name": split["n"]}
    out = []
    for ring in outers:
        if len(ring) < 3 or ring_area(ring) < 15:
            continue
        rec = building_record(tags, ring, split.get("h"))
        holes = [h for h in inners if len(h) > 2 and ring_area(h) >= MIN_COURTYARD_M2 and ring_contains(ring, *h[0])]
        if holes:
            rec["i"] = holes
        out.append(rec)
    for way_id, h in split.get("parts", {}).items():
        if way_id in part_rings:
            out.append(building_record(tags, to_xz(part_rings[way_id]), h))
    for rec in out:
        rec["r"] = 1  # marks what add_building_relations.py may replace
    return out


def fetch_building_relations() -> list:
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    part_ids = [str(i) for split in SPLIT_RELATIONS.values() for i in split["parts"]]
    data = query_overpass(
        f'[out:json][timeout:75];(relation["building"]({s},{w},{n},{e});way(id:{",".join(part_ids)}););out body geom;',
        cache_name="bldg_relations",
    )
    line = lambda geometry: [(g["lat"], g["lon"]) for g in geometry if g]
    parts = {el["id"]: line(el["geometry"])[:-1] for el in data["elements"] if el["type"] == "way"}
    out = []
    for el in data["elements"]:
        if el["type"] != "relation":
            continue
        members = [m for m in el["members"] if m["type"] == "way"]
        outer = [line(m["geometry"]) for m in members if m["role"] in ("outer", "outline", "")]
        inner = [line(m["geometry"]) for m in members if m["role"] == "inner"]
        out += relation_buildings(el["id"], el.get("tags", {}), outer, inner, parts)
    return out


def fetch_osm_buildings():
    out_path = OUT_DIR / "osm_buildings.json"
    print("[2/3] Fetching OpenStreetMap buildings in 3x3 tiles (cached)...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    cols, rows = 3, 3
    seen_ids = set()
    buildings = []

    for r in range(rows):
        qs = s + (n - s) * (r / rows)
        qn = s + (n - s) * ((r + 1) / rows)
        for c in range(cols):
            qw = w + (e - w) * (c / cols)
            qe = w + (e - w) * ((c + 1) / cols)
            label = f"bldg_r{r}_c{c}"
            print(f"  Tile {label}...")
            ql = f'[out:json][timeout:45];way["building"]({qs:.5f},{qw:.5f},{qn:.5f},{qe:.5f});out tags geom;'
            data = query_overpass(ql, cache_name=label)
            added = 0
            for el in data.get("elements", []):
                wid = el.get("id")
                if wid in seen_ids:
                    continue
                seen_ids.add(wid)
                geom = el.get("geometry", [])
                if len(geom) < 4:
                    continue
                pts = [list(latlon_to_xz(pt["lat"], pt["lon"])) for pt in geom[:-1]]
                pts = simplify_ring(pts, min_dist=1.0)
                if len(pts) < 3:
                    continue
                tags = el.get("tags", {})
                if tags.get("location") == "underground" or tags.get("building") == "no":
                    continue
                layer_val = str(tags.get("layer", "")).strip()
                if layer_val.startswith("-"):
                    continue
                if "union square/market street station" in (tags.get("name") or "").lower():
                    continue
                buildings.append(building_record(tags, pts))
                added += 1
            print(f"    +{added} buildings (total {len(buildings)})")
            if not (CACHE_DIR / f"{label}.json").exists():
                time.sleep(2.5)

    # Kept last, so that the colours of the others, which follow their place in the list, stay the same
    buildings += fetch_building_relations()

    save_buildings(buildings, out_path)
    print(f"  Saved {out_path.name}: {len(buildings)} buildings ({out_path.stat().st_size // 1024} KB)")


def fetch_osm_roads_and_parks():
    print("[3/3] Fetching OpenStreetMap roads, piers, cable cars, and parks...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    ql = f"""
    [out:json][timeout:50];
    (
      way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified"]({s},{w},{n},{e});
      way["railway"~"tram|light_rail"]({s},{w},{n},{e});
      way["man_made"="pier"]({s},{w},{n},{e});
      way["leisure"="park"]({s},{w},{n},{e});
      way["landuse"~"grass|recreation_ground"]({s},{w},{n},{e});
    );
    out tags geom;
    """
    data = query_overpass(ql, cache_name="roads_parks")

    roads, piers, parks, trams = [], [], [], []
    for el in data.get("elements", []):
        geom = el.get("geometry", [])
        if len(geom) < 2:
            continue
        pts = [list(latlon_to_xz(pt["lat"], pt["lon"])) for pt in geom]
        tags = el.get("tags", {})
        if tags.get("man_made") == "pier":
            if len(pts) >= 3:
                piers.append({"p": simplify_ring(pts, 1.5), "n": tags.get("name", "")})
        elif tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "recreation_ground"):
            if len(pts) >= 3:
                parks.append({"p": simplify_ring(pts, 2.0), "n": tags.get("name", "")})
        elif tags.get("railway") in ("tram", "light_rail"):
            trams.append({"p": simplify_ring(pts, 2.0, closed=False), "n": tags.get("name", "")})
        elif "highway" in tags:
            hw = tags["highway"]
            tier = 1 if hw in ("motorway", "trunk", "primary") else (2 if hw in ("secondary", "tertiary") else 3)
            roads.append({"p": simplify_ring(pts, 2.5, closed=False), "t": tier, "n": tags.get("name", "")})

    roads_path = OUT_DIR / "osm_roads.json"
    roads_path.write_text(json.dumps({"roads": roads, "piers": piers, "trams": trams}, separators=(",", ":")))
    # Park polygons now live in data/ground.json (built by scripts/build_ground.py)
    print(f"  Saved {roads_path.name}: {len(roads)} roads, {len(piers)} piers, {len(trams)} tram lines ({roads_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    fetch_terrain()
    fetch_osm_buildings()
    fetch_osm_roads_and_parks()
    print("Done! Real Northeast SF data baked into data/.")
