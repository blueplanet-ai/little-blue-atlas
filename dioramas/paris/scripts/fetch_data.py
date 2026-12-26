#!/usr/bin/env python3
"""
Fetch and bake open map data for the Paris 3D Diorama (5.1 x 3.0 km):
  1. OpenStreetMap (ODbL 1.0) water (Seine & islands), roads, bridges, quays,
     pedestrian streets, raised Metro tracks, parks/gardens and street trees
  2. AWS Mapzen / USGS SRTM Terrarium elevation tiles (10 m grid, river-offset)
  3. IGN BD TOPO V3 buildings with gutter heights and inner courtyards
     (Licence Ouverte 2.0)

Uses only the Python standard library. Raw downloads are cached in data/.cache_v1/.
"""
import gzip
import json
import math
import sys
import ssl
import statistics
import struct
import time
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

# Paris bounding box (~5.09 km E-W x ~3.01 km N-S)
BBOX = {
    "south": 48.8490,
    "north": 48.8760,
    "west": 2.2840,
    "east": 2.3535,
}
CENTER_LAT = (BBOX["south"] + BBOX["north"]) / 2.0  # 48.8625
CENTER_LON = (BBOX["west"] + BBOX["east"]) / 2.0    # 2.31875

M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))

WIDTH_M = (BBOX["east"] - BBOX["west"]) * M_PER_DEG_LON
DEPTH_M = (BBOX["north"] - BBOX["south"]) * M_PER_DEG_LAT
HALF_W = WIDTH_M / 2.0
HALF_D = DEPTH_M / 2.0

OUT_DIR = Path(__file__).resolve().parent.parent / "data"
CACHE_DIR = OUT_DIR / ".cache_v1"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "LittleBlueAtlas-Paris/1.0 (open-data 3D city diorama)"}

IGN_WFS_URL = "https://data.geopf.fr/wfs"
IGN_LAYER = "BDTOPO_V3:batiment"
IGN_PAGE_SIZE = 5000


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


def fetch_bytes(url: str, data: bytes = None, timeout: int = 90) -> bytes:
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


# ---------------------------------------------------------------------------
# Geometry helpers (pure Python)
# ---------------------------------------------------------------------------

def poly_area(pts) -> float:
    if len(pts) < 3:
        return 0.0
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % n]
        a += x1 * z2 - x2 * z1
    return abs(a) * 0.5


def point_in_ring(x: float, z: float, ring) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, zi = ring[i]
        xj, zj = ring[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _dp_simplify(pts, eps2):
    if len(pts) <= 2:
        return pts
    ax, az = pts[0]
    bx, bz = pts[-1]
    dx, dz = bx - ax, bz - az
    len2 = dx * dx + dz * dz
    max_d2 = -1.0
    max_i = 0
    for i in range(1, len(pts) - 1):
        px, pz = pts[i]
        if len2 < 1e-9:
            d2 = (px - ax) ** 2 + (pz - az) ** 2
        else:
            t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / len2))
            qx, qz = ax + t * dx, az + t * dz
            d2 = (px - qx) ** 2 + (pz - qz) ** 2
        if d2 > max_d2:
            max_d2 = d2
            max_i = i
    if max_d2 > eps2:
        left = _dp_simplify(pts[:max_i + 1], eps2)
        right = _dp_simplify(pts[max_i:], eps2)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def simplify_ring(pts, min_dist=0.8, closed=True):
    if len(pts) <= 4:
        return [[round(p[0], 1), round(p[1], 1)] for p in pts]
    eps = min_dist * 0.65
    if closed:
        ring = list(pts)
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        simp = _dp_simplify(ring, eps * eps)
        if len(simp) > 3 and simp[0] == simp[-1]:
            simp = simp[:-1]
        if len(simp) >= 3:
            pts = simp
    else:
        pts = _dp_simplify(list(pts), eps * eps)
    out = [pts[0]]
    md2 = (min_dist * 0.6) ** 2
    for p in pts[1:]:
        dx = p[0] - out[-1][0]
        dz = p[1] - out[-1][1]
        if dx * dx + dz * dz >= md2:
            out.append(p)
    if closed and len(out) > 3:
        dx = out[0][0] - out[-1][0]
        dz = out[0][1] - out[-1][1]
        if dx * dx + dz * dz < md2:
            out.pop()
    elif not closed and len(pts) >= 2:
        last = pts[-1]
        if out[-1][0] != last[0] or out[-1][1] != last[1]:
            out.append(last)
    return [[round(p[0], 1), round(p[1], 1)] for p in out]


def clip_polygon_rect(pts, min_x, max_x, min_z, max_z):
    """Sutherland-Hodgman polygon clipping against an axis-aligned rectangle."""
    if len(pts) < 3:
        return []

    def clip_edge(poly, inside_fn, intersect_fn):
        if not poly:
            return []
        out = []
        prev = poly[-1]
        prev_in = inside_fn(prev)
        for cur in poly:
            cur_in = inside_fn(cur)
            if cur_in:
                if not prev_in:
                    out.append(intersect_fn(prev, cur))
                out.append(cur)
            elif prev_in:
                out.append(intersect_fn(prev, cur))
            prev = cur
            prev_in = cur_in
        return out

    def ix_x(a, b, bx):
        dx = b[0] - a[0]
        t = (bx - a[0]) / dx if abs(dx) > 1e-12 else 0.0
        return [bx, a[1] + t * (b[1] - a[1])]

    def ix_z(a, b, bz):
        dz = b[1] - a[1]
        t = (bz - a[1]) / dz if abs(dz) > 1e-12 else 0.0
        return [a[0] + t * (b[0] - a[0]), bz]

    poly = list(pts)
    poly = clip_edge(poly, lambda p: p[0] >= min_x, lambda a, b: ix_x(a, b, min_x))
    poly = clip_edge(poly, lambda p: p[0] <= max_x, lambda a, b: ix_x(a, b, max_x))
    poly = clip_edge(poly, lambda p: p[1] >= min_z, lambda a, b: ix_z(a, b, min_z))
    poly = clip_edge(poly, lambda p: p[1] <= max_z, lambda a, b: ix_z(a, b, max_z))
    return poly


def clip_segment_rect(ax, az, bx, bz, min_x, max_x, min_z, max_z):
    """Liang-Barsky segment clipping against rectangle; returns clipped (x0,z0,x1,z1) or None."""
    dx = bx - ax
    dz = bz - az
    t0, t1 = 0.0, 1.0
    for p, q in (
        (-dx, ax - min_x),
        (dx, max_x - ax),
        (-dz, az - min_z),
        (dz, max_z - az),
    ):
        if abs(p) < 1e-12:
            if q < 0:
                return None
        else:
            r = q / p
            if p < 0:
                if r > t1:
                    return None
                if r > t0:
                    t0 = r
            else:
                if r < t0:
                    return None
                if r < t1:
                    t1 = r
    return (
        ax + t0 * dx,
        az + t0 * dz,
        ax + t1 * dx,
        az + t1 * dz,
    )


def clip_polyline_rect(pts, min_x, max_x, min_z, max_z):
    """Clips a polyline into one or more sub-polylines strictly inside the rectangle."""
    if len(pts) < 2:
        return []
    chains = []
    cur = []
    for i in range(len(pts) - 1):
        ax, az = pts[i]
        bx, bz = pts[i + 1]
        seg = clip_segment_rect(ax, az, bx, bz, min_x, max_x, min_z, max_z)
        if seg is None:
            if len(cur) >= 2:
                chains.append(cur)
            cur = []
            continue
        x0, z0, x1, z1 = seg
        if not cur:
            cur = [[x0, z0], [x1, z1]]
        else:
            lx, lz = cur[-1]
            if (lx - x0) ** 2 + (lz - z0) ** 2 < 0.25:
                cur.append([x1, z1])
            else:
                if len(cur) >= 2:
                    chains.append(cur)
                cur = [[x0, z0], [x1, z1]]
    if len(cur) >= 2:
        chains.append(cur)
    return chains


def assemble_rings(segments, tol=1.0):
    """
    Join open/closed polylines (in metre XZ coords) from OSM multipolygon relation
    members into closed rings, reversing segments as needed.
    """
    closed_rings = []
    open_segs = []
    tol2 = tol * tol

    def dist2(a, b):
        return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

    for seg in segments:
        if len(seg) < 2:
            continue
        if len(seg) >= 4 and dist2(seg[0], seg[-1]) <= tol2:
            closed_rings.append(seg[:-1])
        else:
            open_segs.append(list(seg))

    while open_segs:
        chain = open_segs.pop(0)
        progressed = True
        while progressed:
            progressed = False
            if len(chain) >= 4 and dist2(chain[0], chain[-1]) <= tol2:
                break
            best_idx = -1
            best_mode = None
            best_d2 = tol2
            for idx, seg in enumerate(open_segs):
                d_ee = dist2(chain[-1], seg[0])
                if d_ee <= best_d2:
                    best_d2, best_idx, best_mode = d_ee, idx, "end_fwd"
                d_er = dist2(chain[-1], seg[-1])
                if d_er <= best_d2:
                    best_d2, best_idx, best_mode = d_er, idx, "end_rev"
                d_se = dist2(chain[0], seg[-1])
                if d_se <= best_d2:
                    best_d2, best_idx, best_mode = d_se, idx, "start_fwd"
                d_sr = dist2(chain[0], seg[0])
                if d_sr <= best_d2:
                    best_d2, best_idx, best_mode = d_sr, idx, "start_rev"
            if best_idx >= 0:
                seg = open_segs.pop(best_idx)
                if best_mode == "end_fwd":
                    chain.extend(seg[1:])
                elif best_mode == "end_rev":
                    chain.extend(list(reversed(seg))[1:])
                elif best_mode == "start_fwd":
                    chain = seg[:-1] + chain
                elif best_mode == "start_rev":
                    chain = list(reversed(seg))[:-1] + chain
                progressed = True
        if len(chain) >= 3:
            if dist2(chain[0], chain[-1]) <= tol2:
                chain = chain[:-1]
            if len(chain) >= 3:
                closed_rings.append(chain)

    return closed_rings


# ---------------------------------------------------------------------------
# Overpass API helper
# ---------------------------------------------------------------------------

def query_overpass(ql: str, cache_name: str = None) -> dict:
    if cache_name:
        cp = CACHE_DIR / f"{cache_name}.json"
        if cp.exists() and cp.stat().st_size > 10:
            return json.loads(cp.read_text(encoding="utf-8"))

    endpoints = [
        "https://overpass.openstreetmap.fr/api/interpreter",
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
    ]
    payload = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    last_err = None
    for attempt in range(3):
        for ep in endpoints:
            try:
                raw = fetch_bytes(ep, data=payload, timeout=90)
                text = raw.decode("utf-8").strip()
                if not text.startswith("{"):
                    raise ValueError(f"Non-JSON response: {text[:120]}")
                parsed = json.loads(text)
                if cache_name:
                    (CACHE_DIR / f"{cache_name}.json").write_text(text, encoding="utf-8")
                return parsed
            except Exception as e:
                last_err = e
                print(f"    {ep} (try {attempt + 1}) failed: {e}")
                time.sleep(2.0 * (attempt + 1))
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def extract_element_polygons(el):
    """
    Extract list of (outer_ring_xz, [inner_rings_xz]) from an OSM way or relation
    fetched with `out geom;`.
    """
    etype = el.get("type")
    if etype == "way":
        geom = el.get("geometry", [])
        if len(geom) < 4:
            return []
        pts = [list(latlon_to_xz(p["lat"], p["lon"])) for p in geom]
        if pts[0] == pts[-1]:
            pts = pts[:-1]
        if len(pts) < 3:
            return []
        return [(pts, [])]

    if etype == "relation":
        outer_segs = []
        inner_segs = []
        for m in el.get("members", []):
            geom = m.get("geometry")
            if not geom or len(geom) < 2:
                continue
            pts = [list(latlon_to_xz(p["lat"], p["lon"])) for p in geom]
            role = m.get("role", "outer")
            if role == "inner":
                inner_segs.append(pts)
            else:
                outer_segs.append(pts)
        outers = assemble_rings(outer_segs, tol=1.5)
        inners = assemble_rings(inner_segs, tol=1.5)
        if not outers:
            return []
        # Assign each inner ring to the smallest outer ring that contains its first vertex
        outers_sorted = sorted(outers, key=poly_area)
        grouped = [[o, []] for o in outers_sorted]
        for inn in inners:
            if len(inn) < 3:
                continue
            test_pt = inn[0]
            assigned = False
            for pair in grouped:
                if point_in_ring(test_pt[0], test_pt[1], pair[0]):
                    pair[1].append(inn)
                    assigned = True
                    break
            if not assigned:
                grouped[-1][1].append(inn)
        return [(o, ins) for o, ins in grouped]
    return []


# ---------------------------------------------------------------------------
# 1. OSM Water (Seine + Islands + Ornamental Basins)
# ---------------------------------------------------------------------------

def fetch_osm_water():
    print("[1/4] Fetching OpenStreetMap water (Seine & islands, ways + relations)...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    ql = f"""
    [out:json][timeout:60];
    (
      way["natural"="water"]({s},{w},{n},{e});
      relation["natural"="water"]({s},{w},{n},{e});
      way["waterway"="riverbank"]({s},{w},{n},{e});
      relation["waterway"="riverbank"]({s},{w},{n},{e});
    );
    out geom;
    """
    data = query_overpass(ql, cache_name="osm_water")

    seine_polys = []
    basin_polys = []
    quay_walls = []

    margin = 1.0
    min_x, max_x = -HALF_W, HALF_W
    min_z, max_z = -HALF_D, HALF_D

    for el in data.get("elements", []):
        tags = el.get("tags", {})
        name = (tags.get("name") or "").lower()
        water_tag = (tags.get("water") or "").lower()
        is_river = (
            water_tag in ("river", "canal")
            or tags.get("waterway") == "riverbank"
            or "seine" in name
            or "canal" in name
        )

        polys = extract_element_polygons(el)
        for outer, inners in polys:
            clipped_outer = clip_polygon_rect(outer, min_x, max_x, min_z, max_z)
            if len(clipped_outer) < 3:
                continue
            area = poly_area(clipped_outer)
            if area < 40.0:
                continue

            clipped_inners = []
            for inn in inners:
                ci = clip_polygon_rect(inn, min_x, max_x, min_z, max_z)
                if len(ci) >= 3 and poly_area(ci) >= 50.0:
                    clipped_inners.append(simplify_ring(ci, 1.5, closed=True))

            simp_outer = simplify_ring(clipped_outer, 1.5, closed=True)
            if len(simp_outer) < 3:
                continue

            if is_river or area >= 25000.0:
                seine_polys.append({"o": simp_outer, "i": clipped_inners, "n": tags.get("name", "")})
                # Extract real bank segments strictly inside slab (excluding clipped bbox walls)
                ring_list = [outer + [outer[0]]] + [inn + [inn[0]] for inn in inners]
                for ring in ring_list:
                    chains = clip_polyline_rect(
                        ring,
                        min_x + margin, max_x - margin,
                        min_z + margin, max_z - margin,
                    )
                    for ch in chains:
                        sc = simplify_ring(ch, 1.8, closed=False)
                        if len(sc) >= 2:
                            quay_walls.append(sc)
            else:
                basin_polys.append({"o": simp_outer, "i": clipped_inners, "n": tags.get("name", "")})

    print(
        f"  Water: {len(seine_polys)} river polygon(s) "
        f"({sum(len(p['i']) for p in seine_polys)} island inner ring(s)), "
        f"{len(basin_polys)} ornamental basin(s), {len(quay_walls)} quay wall chain(s)"
    )
    return seine_polys, basin_polys, quay_walls


def is_in_seine(x: float, z: float, seine_polys) -> bool:
    for wp in seine_polys:
        if point_in_ring(x, z, wp["o"]):
            in_island = False
            for inn in wp["i"]:
                if point_in_ring(x, z, inn):
                    in_island = True
                    break
            if not in_island:
                return True
    return False


# ---------------------------------------------------------------------------
# 2. Terrarium Elevation (10 m grid, river-offset, OSM river carving)
# ---------------------------------------------------------------------------

def fetch_terrain(seine_polys, basin_polys, quay_walls, zoom: int = 14):
    out_path = OUT_DIR / "terrain.json"
    grid_x = int(round(WIDTH_M / 10.0)) + 1   # ~510 (~10 m spacing)
    grid_z = int(round(DEPTH_M / 10.0)) + 1   # ~301 (~10 m spacing)
    print(f"[2/4] Fetching Terrarium elevation tiles (z={zoom}, grid {grid_x}x{grid_z})...")

    tx_min_f, ty_min_f = deg2tile_float(BBOX["north"], BBOX["west"], zoom)
    tx_max_f, ty_max_f = deg2tile_float(BBOX["south"], BBOX["east"], zoom)
    tx0, tx1 = int(math.floor(tx_min_f)), int(math.floor(tx_max_f))
    ty0, ty1 = int(math.floor(ty_min_f)), int(math.floor(ty_max_f))

    tiles = {}
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            cache_file = CACHE_DIR / f"terrarium_{zoom}_{tx}_{ty}.png"
            if cache_file.exists() and cache_file.stat().st_size > 100:
                raw = cache_file.read_bytes()
            else:
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
                raw = fetch_bytes(url, timeout=30)
                cache_file.write_bytes(raw)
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

    # Precompute bounding boxes for Seine polygons to speed up cell-in-water tests
    seine_with_bb = []
    for wp in seine_polys:
        xs = [p[0] for p in wp["o"]]
        zs = [p[1] for p in wp["o"]]
        inns = []
        for inn in wp["i"]:
            ixs = [p[0] for p in inn]
            izs = [p[1] for p in inn]
            inns.append((min(ixs), max(ixs), min(izs), max(izs), inn))
        seine_with_bb.append((min(xs), max(xs), min(zs), max(zs), wp["o"], inns))

    def cell_in_seine(x: float, z: float) -> bool:
        for bx0, bx1, bz0, bz1, outer, inns in seine_with_bb:
            if x < bx0 or x > bx1 or z < bz0 or z > bz1:
                continue
            if point_in_ring(x, z, outer):
                for ix0, ix1, iz0, iz1, inn in inns:
                    if ix0 <= x <= ix1 and iz0 <= z <= iz1 and point_in_ring(x, z, inn):
                        return False
                return True
        return False

    raw_grid = [0.0] * (grid_x * grid_z)
    water_mask = [False] * (grid_x * grid_z)
    river_raw_samples = []

    for iz in range(grid_z):
        v = iz / (grid_z - 1)
        lat = BBOX["north"] - v * (BBOX["north"] - BBOX["south"])
        z_m = v * DEPTH_M - HALF_D
        row = iz * grid_x
        for ix in range(grid_x):
            u = ix / (grid_x - 1)
            lon = BBOX["west"] + u * (BBOX["east"] - BBOX["west"])
            x_m = u * WIDTH_M - HALF_W
            e_raw = sample_elev(lat, lon)
            raw_grid[row + ix] = e_raw
            if cell_in_seine(x_m, z_m):
                water_mask[row + ix] = True
                river_raw_samples.append(e_raw)

    # River surface offset: use median raw Terrarium elevation along the Seine (~28 m)
    # Subtracting it puts river level at 0 while lowest quays sit clearly above y=0.65
    if river_raw_samples:
        elev_offset = round(statistics.median(river_raw_samples), 1)
    else:
        elev_offset = 28.0

    # Build final heights in integer decimetres (height_scale = 0.1)
    heights_dm = []
    min_h, max_h = 9999.0, -9999.0
    water_cells = 0
    for i in range(grid_x * grid_z):
        if water_mask[i]:
            h = -2.0
            water_cells += 1
        else:
            h = raw_grid[i] - elev_offset
            # Ensure even the lowest Paris quays stay clearly above waterY (0.65 m)
            if h < 2.2:
                h = 2.2
        dm = int(round(h * 10.0))
        heights_dm.append(dm)
        hm = dm * 0.1
        if hm < min_h:
            min_h = hm
        if hm > max_h:
            max_h = hm

    terrain_obj = {
        "bbox": BBOX,
        "center": {"lat": CENTER_LAT, "lon": CENTER_LON},
        "width_m": round(WIDTH_M, 1),
        "depth_m": round(DEPTH_M, 1),
        "grid_x": grid_x,
        "grid_z": grid_z,
        "elev_offset": elev_offset,
        "height_scale": 0.1,
        "min_elev": round(min_h, 1),
        "max_elev": round(max_h, 1),
        "heights": heights_dm,
        "quay_walls": quay_walls,
        "water_polys": [{"o": p["o"], "i": p["i"]} for p in seine_polys],
        "basins": [{"o": p["o"], "n": p["n"]} for p in basin_polys],
    }
    raw_json = json.dumps(terrain_obj, separators=(",", ":"))
    out_path.write_text(raw_json, encoding="utf-8")
    gz_kb = len(gzip.compress(raw_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {out_path.name}: {grid_x}x{grid_z} ({water_cells} water cells), "
        f"offset={elev_offset}m, elev {min_h:.1f}m..{max_h:.1f}m "
        f"({out_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)"
    )
    return terrain_obj


# ---------------------------------------------------------------------------
# 3. IGN BD TOPO V3 Buildings (Licence Ouverte 2.0)
# ---------------------------------------------------------------------------

def fetch_ign_buildings(seine_polys):
    out_path = OUT_DIR / "buildings.json"
    print(f"[3/4] Fetching IGN BD TOPO V3 buildings ({IGN_LAYER})...")

    bbox_crs84 = f"{BBOX['west']},{BBOX['south']},{BBOX['east']},{BBOX['north']},urn:ogc:def:crs:OGC:1.3:CRS84"
    all_features = []
    seen_ids = set()
    reported_total = None
    start_index = 0

    while True:
        cache_file = CACHE_DIR / f"ign_bldg_{start_index}.json"
        if cache_file.exists() and cache_file.stat().st_size > 50:
            page = json.loads(cache_file.read_text(encoding="utf-8"))
        else:
            params = urllib.parse.urlencode({
                "SERVICE": "WFS",
                "VERSION": "2.0.0",
                "REQUEST": "GetFeature",
                "TYPENAMES": IGN_LAYER,
                "OUTPUTFORMAT": "application/json",
                "SRSNAME": "EPSG:4326",
                "BBOX": bbox_crs84,
                "COUNT": str(IGN_PAGE_SIZE),
                "STARTINDEX": str(start_index),
                "SORTBY": "cleabs",
            })
            url = f"{IGN_WFS_URL}?{params}"
            raw = fetch_bytes(url, timeout=90)
            text = raw.decode("utf-8")
            page = json.loads(text)
            cache_file.write_text(text, encoding="utf-8")
            time.sleep(0.4)

        if reported_total is None:
            reported_total = page.get("numberMatched") or page.get("totalFeatures")

        feats = page.get("features", [])
        for f in feats:
            fid = f.get("properties", {}).get("cleabs") or f.get("id")
            if fid in seen_ids:
                continue
            seen_ids.add(fid)
            all_features.append(f)

        print(f"  Page start={start_index}: +{len(feats)} (fetched {len(all_features)} / {reported_total})")
        if len(feats) < IGN_PAGE_SIZE:
            break
        start_index += IGN_PAGE_SIZE

    if reported_total is not None and len(all_features) != int(reported_total):
        print(f"  WARNING: fetched {len(all_features)} vs service total {reported_total}")
    else:
        print(f"  Confirmed exact feature total match: {len(all_features)} / {reported_total}")

    # Convert polygons, keep courtyards (inner rings), clip/filter to slab
    max_bx = HALF_W - 2.5
    max_bz = HALF_D - 2.5
    parsed = []
    stats_h = {"hauteur": 0, "floors": 0, "nearby": 0}
    courtyard_count = 0

    for feat in all_features:
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        coords = geom.get("coordinates") or []
        if gtype == "Polygon":
            poly_list = [coords]
        elif gtype == "MultiPolygon":
            poly_list = coords
        else:
            continue

        # Height: hauteur (gutter) -> floors * 3.2 -> None (filled by nearby median below)
        h_val = None
        raw_h = props.get("hauteur")
        raw_fl = props.get("nombre_d_etages")
        if isinstance(raw_h, (int, float)) and raw_h >= 2.0:
            h_val = round(min(220.0, float(raw_h)), 1)
            h_src = "hauteur"
        elif isinstance(raw_fl, (int, float)) and raw_fl >= 1:
            h_val = round(min(180.0, float(raw_fl) * 3.2), 1)
            h_src = "floors"
        else:
            h_src = "nearby"

        usage = (props.get("usage_1") or "").lower()
        nature = (props.get("nature") or "").lower()
        light = bool(props.get("construction_legere"))
        if light or "annexe" in usage:
            cat = 3
        elif "religieux" in usage or "chapelle" in nature or "eglise" in nature or "église" in nature or "monument" in nature or "château" in nature:
            cat = 2
        elif "commercial" in usage or "industriel" in usage:
            cat = 1
        else:
            cat = 0

        for poly in poly_list:
            if not poly or len(poly[0]) < 4:
                continue
            outer = [list(latlon_to_xz(pt[1], pt[0])) for pt in poly[0][:-1]]
            outer = simplify_ring(outer, min_dist=0.9, closed=True)
            if len(outer) < 3:
                continue

            xs = [p[0] for p in outer]
            zs = [p[1] for p in outer]
            minx, maxx, minz, maxz = min(xs), max(xs), min(zs), max(zs)
            # Keep buildings strictly inside the diorama slab
            if minx < -max_bx or maxx > max_bx or minz < -max_bz or maxz > max_bz:
                continue
            area = poly_area(outer)
            if area < 5.0:
                continue

            cx = sum(xs) / len(xs)
            cz = sum(zs) / len(zs)
            # Skip floating barges/boats mapped inside the Seine
            if is_in_seine(cx, cz, seine_polys):
                continue

            inners = []
            for hole in poly[1:]:
                if len(hole) < 4:
                    continue
                hr = [list(latlon_to_xz(pt[1], pt[0])) for pt in hole[:-1]]
                hr = simplify_ring(hr, min_dist=0.9, closed=True)
                if len(hr) >= 3 and poly_area(hr) >= 4.0:
                    inners.append(hr)
                    courtyard_count += 1

            parsed.append({
                "p": outer,
                "i": inners,
                "h": h_val,
                "h_src": h_src,
                "c": cat,
                "cx": cx,
                "cz": cz,
            })

    # Fill missing heights from median of nearby buildings (100 m cells, fallback 250 m / global)
    known_grid = {}
    all_known = []
    cell_sz = 100.0
    for rec in parsed:
        if rec["h"] is not None:
            all_known.append(rec["h"])
            key = (int(math.floor(rec["cx"] / cell_sz)), int(math.floor(rec["cz"] / cell_sz)))
            known_grid.setdefault(key, []).append(rec["h"])
    global_med = round(statistics.median(all_known), 1) if all_known else 17.5

    buildings_out = []
    for rec in parsed:
        h = rec["h"]
        src = rec["h_src"]
        if h is None:
            gx = int(math.floor(rec["cx"] / cell_sz))
            gz = int(math.floor(rec["cz"] / cell_sz))
            nbrs = []
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    nbrs.extend(known_grid.get((gx + dx, gz + dz), ()))
            if len(nbrs) < 3:
                for dx in (-2, -1, 0, 1, 2):
                    for dz in (-2, -1, 0, 1, 2):
                        nbrs.extend(known_grid.get((gx + dx, gz + dz), ()))
            h = round(statistics.median(nbrs), 1) if nbrs else global_med
            if rec["c"] == 3:
                h = min(h, 4.5)
        stats_h[src] += 1
        item = {"p": rec["p"], "h": h, "c": rec["c"]}
        if rec["i"]:
            item["i"] = rec["i"]
        buildings_out.append(item)

    payload = {
        "source": "IGN BD TOPO V3 (Licence Ouverte 2.0)",
        "count": len(buildings_out),
        "buildings": buildings_out,
    }
    raw_json = json.dumps(payload, separators=(",", ":"))
    out_path.write_text(raw_json, encoding="utf-8")
    gz_kb = len(gzip.compress(raw_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {out_path.name}: {len(buildings_out)} buildings, {courtyard_count} courtyard inner rings "
        f"(heights: {stats_h['hauteur']} hauteur, {stats_h['floors']} floors, {stats_h['nearby']} nearby median; "
        f"{out_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)"
    )
    return buildings_out


# ---------------------------------------------------------------------------
# 4. OSM Roads, Bridges, Pedestrian Streets, Quays, Raised Metro, Parks & Trees
# ---------------------------------------------------------------------------

def is_underground(tags: dict) -> bool:
    tun = (tags.get("tunnel") or "").lower()
    if tun and tun not in ("no", "false"):
        return True
    loc = (tags.get("location") or "").lower()
    if loc in ("underground", "underwater"):
        return True
    cov = (tags.get("covered") or "").lower()
    if cov == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary"):
        return True
    layer_str = str(tags.get("layer", "0")).split(";")[0].strip()
    try:
        layer = int(float(layer_str))
    except ValueError:
        layer = 0
    bridge = (tags.get("bridge") or "").lower()
    is_bridge = bool(bridge and bridge not in ("no", "false"))
    if layer < 0 and not is_bridge:
        return True
    return False


def parse_layer(tags: dict) -> int:
    layer_str = str(tags.get("layer", "0")).split(";")[0].strip()
    try:
        return int(float(layer_str))
    except ValueError:
        return 0


def fetch_osm_roads_rail_parks_trees():
    print("[4/4] Fetching OpenStreetMap roads, bridges, quays, rail, parks & trees...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]

    # 4A. Roads, pedestrian streets, quays, footbridges, raised rail
    ql_roads = f"""
    [out:json][timeout:80];
    (
      way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian"]({s},{w},{n},{e});
      way["highway"~"footway|cycleway|path"]["bridge"]({s},{w},{n},{e});
      way["man_made"="quay"]({s},{w},{n},{e});
      way["railway"~"subway|rail|light_rail|tram"]({s},{w},{n},{e});
    );
    out tags geom;
    """
    rdata = query_overpass(ql_roads, cache_name="osm_roads_rail")

    roads = []
    rail = []
    bridge_count = 0
    tunnel_skipped = 0

    min_x, max_x = -HALF_W + 1.0, HALF_W - 1.0
    min_z, max_z = -HALF_D + 1.0, HALF_D - 1.0

    for el in rdata.get("elements", []):
        geom = el.get("geometry", [])
        if len(geom) < 2:
            continue
        tags = el.get("tags", {})
        if is_underground(tags):
            tunnel_skipped += 1
            continue

        pts = [list(latlon_to_xz(pt["lat"], pt["lon"])) for pt in geom]
        chains = clip_polyline_rect(pts, min_x, max_x, min_z, max_z)
        if not chains:
            continue

        bridge_tag = (tags.get("bridge") or "").lower()
        is_bridge = bool(bridge_tag and bridge_tag not in ("no", "false"))
        layer = parse_layer(tags)
        name = tags.get("name", "")

        if "railway" in tags and "highway" not in tags:
            rtype = tags["railway"]
            # Keep raised / surface rail; skip underground metro
            if rtype == "subway" and not is_bridge and layer <= 0 and tags.get("embankment") != "yes":
                continue
            for ch in chains:
                sc = simplify_ring(ch, 2.0, closed=False)
                if len(sc) < 2:
                    continue
                rec = {"p": sc, "r": rtype}
                if name:
                    rec["n"] = name
                if is_bridge:
                    rec["b"] = 1
                if layer:
                    rec["l"] = layer
                rail.append(rec)
            continue

        hw = tags.get("highway", "")
        is_quay = tags.get("man_made") == "quay"
        if hw in ("motorway", "trunk", "primary"):
            tier = 1
        elif hw in ("secondary", "tertiary"):
            tier = 2
        elif hw in ("residential", "unclassified", "living_street"):
            tier = 3
        else:
            # pedestrian, footbridge, quay
            tier = 4

        for ch in chains:
            sc = simplify_ring(ch, 2.2, closed=False)
            if len(sc) < 2:
                continue
            rec = {"p": sc, "t": tier}
            if name:
                rec["n"] = name
            if is_bridge:
                rec["b"] = 1
                bridge_count += 1
            if layer:
                rec["l"] = layer
            if is_quay:
                rec["q"] = 1
            roads.append(rec)

    roads_path = OUT_DIR / "osm_roads.json"
    roads_json = json.dumps({"roads": roads, "rail": rail, "piers": []}, separators=(",", ":"))
    roads_path.write_text(roads_json, encoding="utf-8")
    roads_gz = len(gzip.compress(roads_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {roads_path.name}: {len(roads)} roads ({bridge_count} bridge segments, "
        f"{tunnel_skipped} underground skipped), {len(rail)} raised rail segments "
        f"({roads_path.stat().st_size // 1024} KB raw, {roads_gz} KB gz)"
    )

    # 4B. Parks & Gardens (ways + relations!)
    ql_parks = f"""
    [out:json][timeout:60];
    (
      way["leisure"~"park|garden"]({s},{w},{n},{e});
      relation["leisure"~"park|garden"]({s},{w},{n},{e});
      way["landuse"~"grass|recreation_ground|meadow|village_green"]({s},{w},{n},{e});
      relation["landuse"~"grass|recreation_ground|meadow|village_green"]({s},{w},{n},{e});
    );
    out geom;
    """
    pdata = query_overpass(ql_parks, cache_name="osm_parks")
    parks = []
    for el in pdata.get("elements", []):
        tags = el.get("tags", {})
        if tags.get("access") == "private":
            continue
        polys = extract_element_polygons(el)
        for outer, inners in polys:
            co = clip_polygon_rect(outer, min_x, max_x, min_z, max_z)
            if len(co) < 3 or poly_area(co) < 60.0:
                continue
            so = simplify_ring(co, 2.0, closed=True)
            if len(so) < 3:
                continue
            rec = {"p": so}
            if tags.get("name"):
                rec["n"] = tags["name"]
            clipped_inners = []
            for inn in inners:
                ci = clip_polygon_rect(inn, min_x, max_x, min_z, max_z)
                if len(ci) >= 3 and poly_area(ci) >= 40.0:
                    clipped_inners.append(simplify_ring(ci, 2.0, closed=True))
            if clipped_inners:
                rec["i"] = clipped_inners
            parks.append(rec)

    # 4C. Trees (natural=tree & natural=tree_row), thinned on a 12 m spatial grid
    ql_trees = f"""
    [out:json][timeout:60];
    (
      node["natural"="tree"]({s},{w},{n},{e});
      way["natural"="tree_row"]({s},{w},{n},{e});
    );
    out geom;
    """
    tdata = query_overpass(ql_trees, cache_name="osm_trees")
    tree_cells = set()
    trees = []
    grid_step = 11.0

    def try_add_tree(x, z):
        if x < min_x + 3.0 or x > max_x - 3.0 or z < min_z + 3.0 or z > max_z - 3.0:
            return
        key = (int(math.floor(x / grid_step)), int(math.floor(z / grid_step)))
        if key in tree_cells:
            return
        tree_cells.add(key)
        trees.append([int(round(x)), int(round(z))])

    for el in tdata.get("elements", []):
        if el.get("type") == "node":
            x, z = latlon_to_xz(el["lat"], el["lon"])
            try_add_tree(x, z)
        elif el.get("type") == "way":
            geom = el.get("geometry", [])
            for i in range(len(geom) - 1):
                ax, az = latlon_to_xz(geom[i]["lat"], geom[i]["lon"])
                bx, bz = latlon_to_xz(geom[i + 1]["lat"], geom[i + 1]["lon"])
                d = math.hypot(bx - ax, bz - az)
                steps = max(1, int(d / 12.0))
                for k in range(steps + 1):
                    t = k / steps
                    try_add_tree(ax + (bx - ax) * t, az + (bz - az) * t)

    parks_path = OUT_DIR / "osm_parks.json"
    parks_json = json.dumps({"parks": parks, "trees": trees}, separators=(",", ":"))
    parks_path.write_text(parks_json, encoding="utf-8")
    parks_gz = len(gzip.compress(parks_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {parks_path.name}: {len(parks)} parks/gardens, {len(trees)} trees "
        f"({parks_path.stat().st_size // 1024} KB raw, {parks_gz} KB gz)"
    )


# Gardens whose paths are drawn, as south, west, north, east
GARDENS = {
    "champ-de-mars": (48.8510, 2.2900, 48.8590, 2.3045),
    "trocadero": (48.8590, 2.2860, 48.8630, 2.2930),
    "tuileries-west": (48.8605, 2.3205, 48.8668, 2.3270),
    "tuileries-east": (48.8605, 2.3270, 48.8650, 2.3335),
    "champs-elysees": (48.8640, 2.3095, 48.8705, 2.3215),
    "invalides": (48.8545, 2.3095, 48.8635, 2.3155),
    "cite": (48.8515, 2.3380, 48.8580, 2.3530),
}


def fetch_park_paths() -> None:
    """Save the gravel paths inside the main gardens. Reads osm_parks.json and changes no other file."""
    print("Fetching OpenStreetMap garden paths...")
    parks = json.loads((OUT_DIR / "osm_parks.json").read_text(encoding="utf-8"))["parks"]
    boxes = [(min(p[0] for p in k["p"]), max(p[0] for p in k["p"]),
              min(p[1] for p in k["p"]), max(p[1] for p in k["p"]), k["p"]) for k in parks]

    def in_garden(x, z):
        return any(x0 <= x <= x1 and z0 <= z <= z1 and point_in_ring(x, z, ring) for x0, x1, z0, z1, ring in boxes)

    ways = {}
    for name, (s, w, n, e) in GARDENS.items():
        ql = (f'[out:json][timeout:40];(way["highway"~"^(footway|path|pedestrian)$"]({s},{w},{n},{e}););out tags geom;')
        for el in query_overpass(ql, cache_name=f"paths_{name}").get("elements", []):
            ways[el["id"]] = el

    paths, areas = [], []
    for el in ways.values():
        tags = el.get("tags", {})
        if tags.get("footway") in ("sidewalk", "crossing", "traffic_island") or tags.get("bridge", "no") != "no":
            continue
        if is_underground(tags) or tags.get("indoor") == "yes" or tags.get("access") == "private":
            continue
        pts = [latlon_to_xz(g["lat"], g["lon"]) for g in el.get("geometry", [])]
        if len(pts) < 2:
            continue
        if tags.get("area") == "yes":
            cx, cz = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            if len(pts) > 3 and in_garden(cx, cz) and poly_area(pts) >= 60.0:
                areas.append(simplify_ring(pts, 1.5, closed=True))
            continue
        # Keep the stretches that run through a garden
        width = 7.0 if tags["highway"] == "pedestrian" else 3.4
        run = []
        for a, b in zip(pts, pts[1:]):
            if in_garden((a[0] + b[0]) / 2, (a[1] + b[1]) / 2):
                run = run or [a]
                run.append(b)
            elif run:
                paths.append({"p": simplify_ring(run, 1.0, closed=False), "w": width})
                run = []
        if run:
            paths.append({"p": simplify_ring(run, 1.0, closed=False), "w": width})

    # The long straight alleys are the broad ones
    paths = [p for p in paths if len(p["p"]) > 1]
    for path in paths:
        (ax, az), (bx, bz) = path["p"][0], path["p"][-1]
        length = sum(math.dist(a, b) for a, b in zip(path["p"], path["p"][1:]))
        if length > 150.0 and math.hypot(bx - ax, bz - az) > length * 0.98:
            path["w"] = 8.0

    out = OUT_DIR / "park_paths.json"
    out.write_text(json.dumps({"paths": paths, "areas": areas}, separators=(",", ":")), encoding="utf-8")
    print(f"  Saved {out.name}: {len(paths)} paths, {len(areas)} squares ({out.stat().st_size // 1024} KB)")


def tidy_buildings() -> None:
    """Fix two things the raw records get wrong at diorama scale.

    - Kiosks, stair heads and shelters have no height of their own and borrow the neighbours', which
      turns them into slender towers. Free-standing footprints under 60 m2 become one storey.
      Anything above 30 m keeps its height, since that is a real column or tower.
    - The raised Metro stations sit on the viaduct, so as ordinary blocks they stand in the train's way.
    """
    path = OUT_DIR / "buildings.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    rail = json.loads((OUT_DIR / "osm_roads.json").read_text(encoding="utf-8"))["rail"]

    track = []
    for way in rail:
        if way.get("r") != "subway":
            continue
        for (ax, az), (bx, bz) in zip(way["p"], way["p"][1:]):
            steps = max(1, int(math.hypot(bx - ax, bz - az) / 2.0))
            nx, nz = az - bz, bx - ax
            size = math.hypot(nx, nz) or 1.0
            for k in range(steps + 1):
                x, z = ax + (bx - ax) * k / steps, az + (bz - az) * k / steps
                for side in (-3.0, 0.0, 3.0):  # the deck is 5.6 m wide
                    track.append((x + nx / size * side, z + nz / size * side))

    # Points every metre along each outline, to find footprints that touch a neighbour
    outline = {}
    for idx, b in enumerate(data["buildings"]):
        ring = b["p"]
        for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
            steps = max(1, int(math.hypot(bx - ax, bz - az)))
            for k in range(steps):
                key = (math.floor(ax + (bx - ax) * k / steps), math.floor(az + (bz - az) * k / steps))
                outline.setdefault(key, set()).add(idx)

    def stands_alone(idx, ring):
        for x, z in ring:
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    if outline.get((math.floor(x) + dx, math.floor(z) + dz), set()) - {idx}:
                        return False
        return True

    kept, lowered, removed = [], 0, 0
    for idx, b in enumerate(data["buildings"]):
        ring = b["p"]
        xs, zs = [p[0] for p in ring], [p[1] for p in ring]
        near = [t for t in track if min(xs) <= t[0] <= max(xs) and min(zs) <= t[1] <= max(zs)]
        if any(point_in_ring(x, z, ring) for x, z in near):
            removed += 1
            continue
        if 6.0 < b["h"] <= 30.0 and abs(poly_area(ring)) < 60.0 and stands_alone(idx, ring):
            b["h"] = 3.2
            lowered += 1
        kept.append(b)
    data["buildings"], data["count"] = kept, len(kept)
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"  Tidied {path.name}: {lowered} kiosks lowered, {removed} blocks on the Metro viaduct removed")


if __name__ == "__main__":
    if sys.argv[1:] == ["paths"]:  # only the garden paths, leaving every other data file as it is
        fetch_park_paths()
        sys.exit(0)
    print(f"Paris diorama area: {WIDTH_M:.1f} m E-W x {DEPTH_M:.1f} m N-S")
    seine_polys, basin_polys, quay_walls = fetch_osm_water()
    fetch_terrain(seine_polys, basin_polys, quay_walls)
    fetch_ign_buildings(seine_polys)
    fetch_osm_roads_rail_parks_trees()
    fetch_park_paths()
    tidy_buildings()
    total_raw = sum(p.stat().st_size for p in OUT_DIR.glob("*.json"))
    total_gz = sum(len(gzip.compress(p.read_bytes())) for p in OUT_DIR.glob("*.json"))
    print(f"Total data/: {total_raw // 1024} KB raw, {total_gz // 1024} KB gzipped")
