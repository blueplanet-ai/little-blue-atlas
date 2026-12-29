#!/usr/bin/env python3
"""
Fetch and bake open map data for the Sydney Harbour 3D Diorama (3.1 x 3.4 km):
  1. OpenStreetMap (ODbL 1.0) water (Sydney Harbour / Port Jackson relations,
     Fort Denison & islands, inland ponds), roads, bridges, tunnels excluded,
     raised Cahill Expressway & Harbour Bridge, heavy rail & George St light rail,
     timber & concrete piers/wharves, parks/gardens with holes, and street/park trees.
  2. Geoscience Australia 5 m LiDAR bare-earth DEM (CC BY 4.0) via WCS 1.0.0 GeoTIFF
     (10 m grid, harbour bed carved to -2.0 m strictly from OSM water polygons),
     with Mapzen Terrarium minimum-filtered fallback if GA is unreachable.
  3. OpenStreetMap buildings and building:part volumes (skipping parent outlines
     where building:part exists), height fallback by building type, and verified
     top-30 skyline height audit against published Sydney architectural heights.

Uses only the Python standard library. Raw downloads are cached in data/.cache_v1/.
"""
import gzip
import json
import math
import re
import ssl
import statistics
import struct
import sys
import time
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

# Sydney Harbour bounding box (~3.05 km E-W x ~3.40 km N-S)
BBOX = {
    "south": -33.8745,
    "north": -33.8440,
    "west": 151.1960,
    "east": 151.2290,
}
CENTER_LAT = (BBOX["south"] + BBOX["north"]) / 2.0  # -33.85925
CENTER_LON = (BBOX["west"] + BBOX["east"]) / 2.0    # 151.2125

M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * math.cos(math.radians(CENTER_LAT))  # ~92437.9

WIDTH_M = (BBOX["east"] - BBOX["west"]) * M_PER_DEG_LON   # ~3050.5 m
DEPTH_M = (BBOX["north"] - BBOX["south"]) * M_PER_DEG_LAT  # ~3395.3 m
HALF_W = WIDTH_M / 2.0
HALF_D = DEPTH_M / 2.0

OUT_DIR = Path(__file__).resolve().parent.parent / "data"
CACHE_DIR = OUT_DIR / ".cache_v1"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "LittleBlueAtlas-Sydney/1.0 (open-data 3D city diorama)"}

# Verified published heights (Wikipedia / CTBUH) for the tallest Sydney CBD & Barangaroo towers
# Format: (name, lat, lon, architectural_height_m)
VERIFIED_TOWERS = [
    ("Sydney Tower", -33.87049, 151.20895, 309.0),
    ("Crown Sydney", -33.86235, 151.20105, 271.0),
    ("Salesforce Tower", -33.86238, 151.20866, 265.8),
    ("One Sydney Harbour T1", -33.86277, 151.20176, 247.0),
    ("Chifley Tower", -33.86574, 151.21168, 244.0),
    ("Citigroup Centre", -33.87266, 151.20758, 243.0),
    ("Deutsche Bank Place", -33.86679, 151.21168, 240.0),
    ("55 Pitt Street", -33.86279, 151.20880, 238.0),
    ("One Sydney Harbour T2", -33.86311, 151.20190, 230.0),
    ("25 Martin Place (MLC)", -33.86871, 151.20931, 228.0),
    ("Governor Phillip Tower", -33.86402, 151.21128, 227.0),
    ("Aurora Place", -33.86482, 151.21190, 219.0),
    ("International Tower 1", -33.86386, 151.20217, 217.0),
    ("Quay Quarter Tower", -33.86293, 151.21149, 216.0),
    ("One Circular Quay", -33.86178, 151.20854, 198.0),
    ("ANZ Tower", -33.87233, 151.20846, 195.0),
    ("259 George Street", -33.86401, 151.20648, 193.0),
    ("Grosvenor Place", -33.86276, 151.20711, 180.0),
    ("International Tower 2", -33.86444, 151.20216, 178.0),
    ("1 Elizabeth", -33.86659, 151.21032, 174.0),
    ("Capita Centre", -33.86673, 151.20968, 173.0),
    ("Australia Square Tower", -33.86488, 151.20781, 170.0),
    ("International Tower 3", -33.86511, 151.20217, 168.0),
    ("Chifley South", -33.86607, 151.21165, 168.0),
    ("Harbourside Residences", -33.87159, 151.19891, 167.0),
    ("1 O'Connell Street", -33.86458, 151.20990, 166.0),
    ("Westpac Place", -33.86614, 151.20390, 166.0),
    ("201 Elizabeth Street", -33.87363, 151.20952, 165.0),
    ("Gateway Plaza", -33.86201, 151.20972, 164.0),
    ("The Cove", -33.86254, 151.20640, 158.0),
    ("Parkline Place", -33.87290, 151.20869, 155.0),
    ("EY Centre (200 George)", -33.86256, 151.20790, 155.0),
    ("Angel Place", -33.86684, 151.20829, 152.0),
    ("85 Castlereagh Street", -33.87006, 151.20906, 151.0),
]

# Reference points for GA LiDAR bare-earth elevation verification
ELEV_CHECK_POINTS = [
    ("Circular Quay", -33.8618, 151.2108, "~2-4 m (sea-level ferry precinct)"),
    ("Opera House (Bennelong Pt)", -33.8568, 151.2153, "~3-5 m (low waterfront point)"),
    ("Martin Place", -33.8678, 151.2093, "~18-20 m (CBD ridge saddle)"),
    ("Observatory Hill", -33.8595, 151.2046, "~40-44 m (highest CBD headland)"),
    ("Milsons Point", -33.8468, 151.2116, "~30-35 m (north shore ridge)"),
]

# Parks/gardens whose internal footpaths are saved in park_paths.json
GARDENS = {
    "botanic-garden": (-33.8695, 151.2125, -33.8580, 151.2245),
    "the-domain": (-33.8745, 151.2125, -33.8660, 151.2240),
    "hyde-park": (-33.8745, 151.2095, -33.8685, 151.2145),
    "barangaroo-reserve": (-33.8615, 151.1990, -33.8540, 151.2035),
    "bradfield-park": (-33.8505, 151.2085, -33.8440, 151.2140),
    "observatory-hill": (-33.8615, 151.2025, -33.8575, 151.2070),
}


def latlon_to_xz(lat: float, lon: float):
    x = (lon - CENTER_LON) * M_PER_DEG_LON
    z = -(lat - CENTER_LAT) * M_PER_DEG_LAT
    return round(x, 1), round(z, 1)


def xz_to_latlon(x: float, z: float):
    lat = CENTER_LAT - z / M_PER_DEG_LAT
    lon = CENTER_LON + x / M_PER_DEG_LON
    return lat, lon


def deg2tile_float(lat: float, lon: float, zoom: int):
    lat_rad = math.radians(lat)
    n = 2.0 ** zoom
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return x, y


def fetch_bytes(url: str, data: bytes = None, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, data=data, headers=HEADERS)
    ca_file = Path("/etc/ssl/cert.pem")
    ctx = ssl.create_default_context(cafile=str(ca_file)) if ca_file.exists() else None
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read()


# ---------------------------------------------------------------------------
# Pure-Python geometry helpers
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


def ring_bbox(ring):
    xs = [p[0] for p in ring]
    zs = [p[1] for p in ring]
    return min(xs), max(xs), min(zs), max(zs)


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
    """Liang-Barsky segment clipping against rectangle."""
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
    return (ax + t0 * dx, az + t0 * dz, ax + t1 * dx, az + t1 * dz)


def clip_polyline_rect(pts, min_x, max_x, min_z, max_z):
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


def assemble_rings(segments, tol=2.0):
    """Join open/closed polylines (XZ metres) from OSM multipolygon members into closed rings."""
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

    # Bounded loop guard
    max_chains = len(open_segs) + 4
    chains_done = 0
    while open_segs and chains_done < max_chains:
        chains_done += 1
        chain = open_segs.pop(0)
        progressed = True
        guard = 0
        max_guard = len(open_segs) + 2
        while progressed and guard < max_guard:
            guard += 1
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


def extract_element_polygons(el, tol=2.0):
    """Extract list of (outer_ring_xz, [inner_rings_xz]) from an OSM way or relation."""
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
        outers = assemble_rings(outer_segs, tol=tol)
        inners = assemble_rings(inner_segs, tol=tol)
        if not outers:
            return []
        outers_sorted = sorted(outers, key=poly_area)
        grouped = [[o, []] for o in outers_sorted]
        for inn in inners:
            if len(inn) < 3:
                continue
            # Check bbox & point-in-ring for inner assignment
            ixs = [p[0] for p in inn]
            izs = [p[1] for p in inn]
            test_x = sum(ixs) / len(ixs)
            test_z = sum(izs) / len(izs)
            assigned = False
            for pair in grouped:
                if point_in_ring(inn[0][0], inn[0][1], pair[0]) or point_in_ring(test_x, test_z, pair[0]):
                    pair[1].append(inn)
                    assigned = True
                    break
            if not assigned:
                grouped[-1][1].append(inn)
        return [(o, ins) for o, ins in grouped]
    return []


# ---------------------------------------------------------------------------
# Overpass API helper
# ---------------------------------------------------------------------------

def query_overpass(ql: str, cache_name: str = None) -> dict:
    if cache_name:
        cp = CACHE_DIR / f"{cache_name}.json"
        if cp.exists() and cp.stat().st_size > 10:
            return json.loads(cp.read_text(encoding="utf-8"))

    endpoints = [
        "https://overpass.private.coffee/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.openstreetmap.fr/api/interpreter",
        "https://overpass-api.de/api/interpreter",
    ]
    payload = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    last_err = None
    for attempt in range(5):
        for ep in endpoints:
            try:
                raw = fetch_bytes(ep, data=payload, timeout=150)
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
                time.sleep(4.0 * (attempt + 1))
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


# ---------------------------------------------------------------------------
# Pure-Python GeoTIFF (Float32) & PNG decoders
# ---------------------------------------------------------------------------

def decode_geotiff_float32(raw: bytes):
    """Pure-Python decoder for uncompressed/deflate 32-bit float GeoTIFF (tiled or striped)."""
    if raw[:2] == b"II":
        endian = "<"
    elif raw[:2] == b"MM":
        endian = ">"
    else:
        raise ValueError(f"Not a TIFF header: {raw[:8]!r}")
    magic, ifd_off = struct.unpack(endian + "HI", raw[2:8])
    if magic != 42:
        raise ValueError(f"Unsupported TIFF magic {magic}")
    n_entries = struct.unpack(endian + "H", raw[ifd_off:ifd_off + 2])[0]
    tags = {}
    for i in range(n_entries):
        p = ifd_off + 2 + i * 12
        tag, typ, cnt, val = struct.unpack(endian + "HHII", raw[p:p + 12])
        tags[tag] = (typ, cnt, val)

    def read_u_arr(entry):
        typ, cnt, val = entry
        if cnt == 1:
            return [val]
        if typ == 4:
            return list(struct.unpack(endian + f"{cnt}I", raw[val:val + 4 * cnt]))
        if typ == 3:
            return list(struct.unpack(endian + f"{cnt}H", raw[val:val + 2 * cnt]))
        raise ValueError(f"Unsupported TIFF array type {typ}")

    w = tags[256][2]
    h = tags[257][2]
    bps = tags[258][2]
    comp = tags[259][2]
    if bps != 32:
        raise ValueError(f"Expected 32-bit float TIFF, got bps={bps}")
    if comp not in (1, 8):
        raise ValueError(f"Unsupported TIFF compression={comp}")

    if 324 in tags:  # tiled TIFF
        tw = tags[322][2]
        th = tags[323][2]
        offs = read_u_arr(tags[324])
        bcs = read_u_arr(tags[325])
        grid = [0.0] * (w * h)
        tx_cnt = (w + tw - 1) // tw
        for ti, (o, c) in enumerate(zip(offs, bcs)):
            chunk = raw[o:o + c]
            if comp == 8:
                chunk = zlib.decompress(chunk)
            vals = struct.unpack(endian + f"{len(chunk) // 4}f", chunk)
            tx = ti % tx_cnt
            ty = ti // tx_cnt
            for r in range(th):
                gy = ty * th + r
                if gy >= h:
                    break
                row_off = gy * w
                src_off = r * tw
                copy_n = min(tw, w - tx * tw)
                grid[row_off + tx * tw:row_off + tx * tw + copy_n] = vals[src_off:src_off + copy_n]
        return w, h, grid
    elif 273 in tags:  # striped TIFF
        offs = read_u_arr(tags[273])
        bcs = read_u_arr(tags[279])
        chunks = []
        for o, c in zip(offs, bcs):
            ch = raw[o:o + c]
            if comp == 8:
                ch = zlib.decompress(ch)
            chunks.append(ch)
        buf = b"".join(chunks)
        return w, h, list(struct.unpack(endian + f"{len(buf) // 4}f", buf))
    raise ValueError("TIFF has neither TileOffsets nor StripOffsets")


def decode_png_rgb(raw: bytes):
    """Pure-Python 8-bit RGB/RGBA PNG decoder (for Terrarium fallback)."""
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
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", cdata)
            if bit_depth != 8 or interlace != 0:
                raise ValueError(f"Unsupported PNG: depth={bit_depth}, interlace={interlace}")
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
    bpp = 3 if color_type == 2 else 4 if color_type == 6 else 0
    if not bpp:
        raise ValueError(f"Unsupported PNG color_type={color_type}")
    stride = width * bpp
    decomp = zlib.decompress(b"".join(idat_chunks))
    out = bytearray(height * stride)
    src = 0

    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        return a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)

    for y in range(height):
        ft = decomp[src]
        src += 1
        rs = y * stride
        ps = (y - 1) * stride
        if ft == 0:
            out[rs:rs + stride] = decomp[src:src + stride]
        elif ft == 1:
            for i in range(stride):
                left = out[rs + i - bpp] if i >= bpp else 0
                out[rs + i] = (decomp[src + i] + left) & 0xFF
        elif ft == 2:
            for i in range(stride):
                up = out[ps + i] if y > 0 else 0
                out[rs + i] = (decomp[src + i] + up) & 0xFF
        elif ft == 3:
            for i in range(stride):
                left = out[rs + i - bpp] if i >= bpp else 0
                up = out[ps + i] if y > 0 else 0
                out[rs + i] = (decomp[src + i] + ((left + up) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                left = out[rs + i - bpp] if i >= bpp else 0
                up = out[ps + i] if y > 0 else 0
                ul = out[ps + i - bpp] if (y > 0 and i >= bpp) else 0
                out[rs + i] = (decomp[src + i] + paeth(left, up, ul)) & 0xFF
        else:
            raise ValueError(f"Unsupported PNG filter {ft}")
        src += stride
    return width, height, bpp, out


# ---------------------------------------------------------------------------
# 1. OSM Water (Sydney Harbour / Port Jackson relations + Fort Denison + basins)
# ---------------------------------------------------------------------------

def fetch_osm_water():
    print("[1/5] Fetching OpenStreetMap water (Sydney Harbour, Port Jackson, islands & ponds)...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    # First fetch the large harbour relations + any water ways/relations inside bbox
    ql = f"""
    [out:json][timeout:120];
    (
      relation["natural"="water"]({s},{w},{n},{e});
      way["natural"="water"]({s},{w},{n},{e});
      way["waterway"="riverbank"]({s},{w},{n},{e});
    );
    out geom;
    """
    data = query_overpass(ql, cache_name="osm_water")

    # Separate large harbour water bodies from small inland ponds/fountains
    harbour_polys = []
    basin_polys = []
    quay_walls = []
    margin = 1.0
    min_x, max_x = -HALF_W, HALF_W
    min_z, max_z = -HALF_D, HALF_D

    # Track whether Fort Denison island is captured as an inner ring
    fd_x, fd_z = latlon_to_xz(-33.8549, 151.2255)
    fd_found = False

    seen_rel = set()
    for el in data.get("elements", []):
        eid = (el.get("type"), el.get("id"))
        if eid in seen_rel:
            continue
        seen_rel.add(eid)
        tags = el.get("tags", {})
        name = tags.get("name") or ""
        lname = name.lower()
        water_tag = (tags.get("water") or "").lower()
        is_harbour_rel = (
            "sydney harbour" in lname
            or "port jackson" in lname
            or "darling harbour" in lname
            or "cockle bay" in lname
            or "farm cove" in lname
            or "sydney cove" in lname
            or "wooloomooloo" in lname
            or "walsh bay" in lname
            or water_tag in ("bay", "harbour", "sea", "strait", "cove", "lagoon")
        )

        # Ignore tiny unclosed decorative features
        polys = extract_element_polygons(el, tol=3.0)
        for outer, inners in polys:
            clipped_outer = clip_polygon_rect(outer, min_x, max_x, min_z, max_z)
            if len(clipped_outer) < 3:
                continue
            area = poly_area(clipped_outer)
            if area < 35.0:
                continue

            clipped_inners = []
            for inn in inners:
                ci = clip_polygon_rect(inn, min_x, max_x, min_z, max_z)
                if len(ci) >= 3 and poly_area(ci) >= 40.0:
                    sc_inn = simplify_ring(ci, 1.5, closed=True)
                    if len(sc_inn) >= 3:
                        clipped_inners.append(sc_inn)
                        if point_in_ring(fd_x, fd_z, sc_inn):
                            fd_found = True

            simp_outer = simplify_ring(clipped_outer, 1.5, closed=True)
            if len(simp_outer) < 3:
                continue

            if is_harbour_rel and area >= 5000.0 or area >= 20000.0:
                raw_ring_list = [outer + [outer[0]]] + [inn + [inn[0]] for inn in inners]
                harbour_polys.append({"o": simp_outer, "i": clipped_inners, "n": name, "_area": area, "_raw_rings": raw_ring_list})
            else:
                basin_polys.append({"o": simp_outer, "i": clipped_inners, "n": name})

    # Deduplicate heavily overlapping harbour relations (e.g., "Sydney Harbour" and "Port Jackson")
    def bbox_overlap_frac(b1, b2):
        ix0 = max(b1[0], b2[0])
        ix1 = min(b1[1], b2[1])
        iz0 = max(b1[2], b2[2])
        iz1 = min(b1[3], b2[3])
        if ix1 <= ix0 or iz1 <= iz0:
            return 0.0
        inter = (ix1 - ix0) * (iz1 - iz0)
        a1 = max(1e-6, (b1[1] - b1[0]) * (b1[3] - b1[2]))
        a2 = max(1e-6, (b2[1] - b2[0]) * (b2[3] - b2[2]))
        return inter / min(a1, a2)

    harbour_polys.sort(key=lambda hp: hp["_area"], reverse=True)
    dedup_harbour = []
    for hp in harbour_polys:
        bb = ring_bbox(hp["o"])
        dup_of = None
        for kept in dedup_harbour:
            kbb = ring_bbox(kept["o"])
            area_ratio = min(hp["_area"], kept["_area"]) / max(hp["_area"], kept["_area"], 1e-6)
            if bbox_overlap_frac(bb, kbb) > 0.90 and area_ratio >= 0.85:
                dup_of = kept
                break
        if dup_of is not None:
            # Merge any non-duplicate inner rings (islands)
            for inn in hp["i"]:
                icx = sum(p[0] for p in inn) / len(inn)
                icz = sum(p[1] for p in inn) / len(inn)
                ibb = ring_bbox(inn)
                if not any(
                    bbox_overlap_frac(ibb, ring_bbox(kinn)) > 0.6 or point_in_ring(icx, icz, kinn)
                    for kinn in dup_of["i"]
                ):
                    dup_of["i"].append(inn)
                    dup_of["_raw_rings"].append(inn + [inn[0]])
        else:
            dedup_harbour.append(hp)
    harbour_polys = dedup_harbour

    # Build quay_walls once from the deduplicated harbour polygons
    quay_walls = []
    for hp in harbour_polys:
        for ring in hp.pop("_raw_rings", []):
            chains = clip_polyline_rect(ring, min_x + margin, max_x - margin, min_z + margin, max_z - margin)
            for ch in chains:
                sc = simplify_ring(ch, 1.8, closed=False)
                if len(sc) >= 2:
                    quay_walls.append(sc)
        hp.pop("_area", None)

    # If Fort Denison island wasn't in the harbour relation inner rings, query Pinchgut Island directly
    if not fd_found:
        print("  Fort Denison island not found in water inner rings; querying Pinchgut Island directly...")
        ql_fd = f"""
        [out:json][timeout:40];
        (
          way["place"="island"]({s},{w},{n},{e});
          relation["place"="island"]({s},{w},{n},{e});
          way["name"~"Fort Denison|Pinchgut"]({s},{w},{n},{e});
          relation["name"~"Fort Denison|Pinchgut"]({s},{w},{n},{e});
        );
        out geom;
        """
        fd_data = query_overpass(ql_fd, cache_name="osm_islands")
        for el in fd_data.get("elements", []):
            tags = el.get("tags", {})
            if tags.get("place") == "island" or tags.get("natural") == "coastline" or "denison" in (tags.get("name") or "").lower():
                if tags.get("building") or tags.get("historic") == "castle":
                    continue
                for outer, _ in extract_element_polygons(el, tol=2.0):
                    if 200.0 < poly_area(outer) < 50000.0:
                        so = simplify_ring(outer, 1.2, closed=True)
                        # Attach to the containing harbour polygon
                        cx = sum(p[0] for p in so) / len(so)
                        cz = sum(p[1] for p in so) / len(so)
                        for hp in harbour_polys:
                            if point_in_ring(cx, cz, hp["o"]):
                                hp["i"].append(so)
                                quay_walls.append(so + [so[0]])
                                fd_found = True
                                print(f"    Added island ring '{tags.get('name', 'unnamed')}' ({poly_area(so):.0f} m²)")
                                break

    print(
        f"  Water: {len(harbour_polys)} harbour polygon(s) "
        f"({sum(len(p['i']) for p in harbour_polys)} island inner ring(s), Fort Denison={fd_found}), "
        f"{len(basin_polys)} inland pond/basin(s), {len(quay_walls)} seawall chain(s)"
    )
    for idx, hp in enumerate(harbour_polys):
        print(f"    [{idx}] {hp['n'] or '(unnamed)'}: area={poly_area(hp['o']):.0f} m², islands={len(hp['i'])}")
    return harbour_polys, basin_polys, quay_walls


def make_water_tester(water_polys):
    indexed = []
    for wp in water_polys:
        bx0, bx1, bz0, bz1 = ring_bbox(wp["o"])
        inns = []
        for inn in wp["i"]:
            ix0, ix1, iz0, iz1 = ring_bbox(inn)
            inns.append((ix0, ix1, iz0, iz1, inn))
        indexed.append((bx0, bx1, bz0, bz1, wp["o"], inns))

    def is_water(x: float, z: float) -> bool:
        for bx0, bx1, bz0, bz1, outer, inns in indexed:
            if x < bx0 or x > bx1 or z < bz0 or z > bz1:
                continue
            if point_in_ring(x, z, outer):
                on_island = False
                for ix0, ix1, iz0, iz1, inn in inns:
                    if ix0 <= x <= ix1 and iz0 <= z <= iz1 and point_in_ring(x, z, inn):
                        on_island = True
                        break
                if not on_island:
                    return True
        return False

    return is_water


# ---------------------------------------------------------------------------
# 2. Elevation: Geoscience Australia 5 m LiDAR DEM (CC BY 4.0)
# ---------------------------------------------------------------------------

def fetch_ga_lidar(grid_x: int, grid_z: int):
    cache_file = CACHE_DIR / "ga_lidar_5m.tif"
    if cache_file.exists() and cache_file.stat().st_size > 10000:
        raw = cache_file.read_bytes()
    else:
        url = (
            "https://services.ga.gov.au/gis/services/DEM_LiDAR_5m_2025/MapServer/WCSServer"
            "?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=1&CRS=EPSG:4283"
            f"&BBOX={BBOX['west']},{BBOX['south']},{BBOX['east']},{BBOX['north']}"
            f"&WIDTH={grid_x}&HEIGHT={grid_z}&FORMAT=GeoTIFF"
        )
        raw = fetch_bytes(url, timeout=60)
        cache_file.write_bytes(raw)
    tw, th, vals = decode_geotiff_float32(raw)
    if tw != grid_x or th != grid_z or len(vals) != grid_x * grid_z:
        raise ValueError(f"Unexpected GA GeoTIFF dims {tw}x{th} (expected {grid_x}x{grid_z})")
    valid = sum(1 for v in vals if -50.0 < v < 250.0)
    if valid < len(vals) * 0.90:
        raise ValueError(f"Too few valid LiDAR samples: {valid}/{len(vals)}")
    return vals, "Geoscience Australia DEM derived from LiDAR 5m Grid (CC BY 4.0)"


def fetch_terrarium_fallback(grid_x: int, grid_z: int, zoom: int = 14):
    """Fallback if GA LiDAR fails: Terrarium tiles with wide-window minimum filter + smoothing."""
    tx_min_f, ty_min_f = deg2tile_float(BBOX["north"], BBOX["west"], zoom)
    tx_max_f, ty_max_f = deg2tile_float(BBOX["south"], BBOX["east"], zoom)
    tx0, tx1 = int(math.floor(tx_min_f)), int(math.floor(tx_max_f))
    ty0, ty1 = int(math.floor(ty_min_f)), int(math.floor(ty_max_f))
    tiles = {}
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            cf = CACHE_DIR / f"terrarium_{zoom}_{tx}_{ty}.png"
            if cf.exists() and cf.stat().st_size > 100:
                raw = cf.read_bytes()
            else:
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
                raw = fetch_bytes(url, timeout=30)
                cf.write_bytes(raw)
            tiles[(tx, ty)] = decode_png_rgb(raw)

    def sample(lat, lon):
        fx, fy = deg2tile_float(lat, lon, zoom)
        tx, ty = int(math.floor(fx)), int(math.floor(fy))
        w, h, bpp, buf = tiles[(tx, ty)]
        px = min(w - 1, max(0, int((fx - tx) * w)))
        py = min(h - 1, max(0, int((fy - ty) * h)))
        idx = (py * w + px) * bpp
        r, g, b = buf[idx], buf[idx + 1], buf[idx + 2]
        return (r * 256.0 + g + b / 256.0) - 32768.0

    raw_g = [0.0] * (grid_x * grid_z)
    for iz in range(grid_z):
        lat = BBOX["north"] - (iz / (grid_z - 1)) * (BBOX["north"] - BBOX["south"])
        for ix in range(grid_x):
            lon = BBOX["west"] + (ix / (grid_x - 1)) * (BBOX["east"] - BBOX["west"])
            raw_g[iz * grid_x + ix] = sample(lat, lon)

    # Wide-window minimum filter (radius 7 = ~150 m window) to strip CBD towers, then smooth
    rad = 7
    filt = [0.0] * len(raw_g)
    for iz in range(grid_z):
        for ix in range(grid_x):
            mn = 9999.0
            for dz in range(-rad, rad + 1):
                jz = min(grid_z - 1, max(0, iz + dz))
                row = jz * grid_x
                for dx in range(-rad, rad + 1):
                    jx = min(grid_x - 1, max(0, ix + dx))
                    v = raw_g[row + jx]
                    if v < mn:
                        mn = v
            filt[iz * grid_x + ix] = mn
    for _ in range(4):
        tmp = filt[:]
        for iz in range(1, grid_z - 1):
            for ix in range(1, grid_x - 1):
                i = iz * grid_x + ix
                filt[i] = (tmp[i] * 4 + tmp[i - 1] + tmp[i + 1] + tmp[i - grid_x] + tmp[i + grid_x]) / 8.0
    return filt, "Mapzen Terrarium tiles (minimum-filtered fallback)"


def fetch_terrain(harbour_polys, basin_polys, quay_walls):
    out_path = OUT_DIR / "terrain.json"
    grid_x = int(round(WIDTH_M / 10.0)) + 1   # 306
    grid_z = int(round(DEPTH_M / 10.0)) + 1   # 341
    print(f"[2/5] Fetching bare-earth elevation ({grid_x}x{grid_z}, ~10 m spacing)...")

    try:
        raw_grid, source_label = fetch_ga_lidar(grid_x, grid_z)
    except Exception as e:
        print(f"  WARNING: GA 5m LiDAR failed ({e}); falling back to minimum-filtered Terrarium.")
        raw_grid, source_label = fetch_terrarium_fallback(grid_x, grid_z)

    print(f"  Elevation source: {source_label}")

    is_water = make_water_tester(harbour_polys)

    # Compare raw bare-earth elevations against published heights
    print("  Bare-earth elevation check vs published sources:")
    for name, lat, lon, note in ELEV_CHECK_POINTS:
        col = int(round((lon - BBOX["west"]) / (BBOX["east"] - BBOX["west"]) * (grid_x - 1)))
        row = int(round((BBOX["north"] - lat) / (BBOX["north"] - BBOX["south"]) * (grid_z - 1)))
        val = raw_grid[row * grid_x + col]
        print(f"    {name:28s}: {val:5.2f} m   (expected {note})")

    # Build final heights in integer decimetres (elev_offset = 0.0: Sydney Harbour is at sea level)
    # Cut harbour bed strictly from OSM water shapes (-2.0 m), keeping land/wharves >= 2.0 m (> waterY 0.65)
    heights_dm = []
    min_h, max_h = 9999.0, -9999.0
    water_cells = 0
    for iz in range(grid_z):
        v = iz / (grid_z - 1)
        z_m = v * DEPTH_M - HALF_D
        row = iz * grid_x
        for ix in range(grid_x):
            u = ix / (grid_x - 1)
            x_m = u * WIDTH_M - HALF_W
            if is_water(x_m, z_m):
                h = -2.0
                water_cells += 1
            else:
                raw_v = raw_grid[row + ix]
                if not (-50.0 < raw_v < 250.0):
                    raw_v = 2.0
                h = max(2.0, raw_v)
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
        "elev_offset": 0.0,
        "height_scale": 0.1,
        "source": source_label,
        "min_elev": round(min_h, 1),
        "max_elev": round(max_h, 1),
        "heights": heights_dm,
        "quay_walls": quay_walls,
        "water_polys": [{"o": p["o"], "i": p["i"]} for p in harbour_polys],
        "basins": [{"o": p["o"], "n": p["n"]} for p in basin_polys],
    }
    raw_json = json.dumps(terrain_obj, separators=(",", ":"))
    out_path.write_text(raw_json, encoding="utf-8")
    gz_kb = len(gzip.compress(raw_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {out_path.name}: {grid_x}x{grid_z} ({water_cells} harbour cells), "
        f"elev {min_h:.1f}m..{max_h:.1f}m ({out_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)"
    )
    return terrain_obj


# ---------------------------------------------------------------------------
# 3. OSM Roads, Bridges, Piers/Wharves, Rail, Parks & Trees
# ---------------------------------------------------------------------------

def is_underground(tags: dict) -> bool:
    tun = (tags.get("tunnel") or "").lower()
    if tun and tun not in ("no", "false"):
        return True
    loc = (tags.get("location") or "").lower()
    if loc in ("underground", "underwater"):
        return True
    layer = parse_layer(tags)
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


def fetch_osm_roads_rail_piers():
    print("[3/5] Fetching OpenStreetMap roads, bridges, rail, light rail & piers/wharves...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    min_x, max_x = -HALF_W + 1.0, HALF_W - 1.0
    min_z, max_z = -HALF_D + 1.0, HALF_D - 1.0

    # 3A. Roads & bridges (exclude tunnels)
    ql_roads = f"""
    [out:json][timeout:90];
    (
      way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|pedestrian)$"]({s},{w},{n},{e});
      way["highway"~"^(footway|cycleway|path)$"]["bridge"]({s},{w},{n},{e});
    );
    out tags geom;
    """
    rdata = query_overpass(ql_roads, cache_name="osm_roads")

    roads = []
    bridge_count = 0
    tunnel_skipped = 0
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
        hw = tags.get("highway", "")
        if hw in ("motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link"):
            tier = 1
        elif hw in ("secondary", "secondary_link", "tertiary", "tertiary_link"):
            tier = 2
        elif hw in ("residential", "unclassified", "living_street"):
            tier = 3
        else:
            tier = 4
        oneway = (tags.get("oneway") or "").lower() in ("yes", "1", "true")
        lanes_raw = tags.get("lanes")
        try:
            lanes = int(str(lanes_raw).split(";")[0]) if lanes_raw else 0
        except ValueError:
            lanes = 0

        for ch in chains:
            sc = simplify_ring(ch, 2.0, closed=False)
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
            if oneway:
                rec["ow"] = 1
            if lanes > 0:
                rec["ln"] = lanes
            roads.append(rec)

    # 3B. Heavy rail (Harbour Bridge + Circular Quay viaduct) & George St light rail
    ql_rail = f"""
    [out:json][timeout:60];
    (
      way["railway"~"^(rail|light_rail|tram|subway)$"]({s},{w},{n},{e});
    );
    out tags geom;
    """
    rail_data = query_overpass(ql_rail, cache_name="osm_rail")
    rail = []
    rail_tunnel_skipped = 0
    for el in rail_data.get("elements", []):
        geom = el.get("geometry", [])
        if len(geom) < 2:
            continue
        tags = el.get("tags", {})
        if is_underground(tags):
            rail_tunnel_skipped += 1
            continue
        rtype = tags.get("railway", "")
        bridge_tag = (tags.get("bridge") or "").lower()
        is_bridge = bool(bridge_tag and bridge_tag not in ("no", "false"))
        layer = parse_layer(tags)
        if rtype == "subway" and not is_bridge and layer <= 0:
            rail_tunnel_skipped += 1
            continue
        # Skip freight/yard/service spurs that don't carry passenger trains
        if tags.get("usage") in ("industrial", "military") or tags.get("service") in ("yard", "spur"):
            continue
        pts = [list(latlon_to_xz(pt["lat"], pt["lon"])) for pt in geom]
        chains = clip_polyline_rect(pts, min_x, max_x, min_z, max_z)
        name = tags.get("name", "")
        for ch in chains:
            sc = simplify_ring(ch, 1.8, closed=False)
            if len(sc) < 2:
                continue
            rec = {"p": sc, "r": rtype}
            if name:
                rec["n"] = name
            if is_bridge:
                rec["b"] = 1
            if layer:
                rec["l"] = layer
            if (tags.get("oneway") or "").lower() in ("yes", "1"):
                rec["ow"] = 1
            rail.append(rec)

    # 3C. Piers & wharves (Walsh Bay timber finger wharves, Circular Quay, OPT, Barangaroo, Milsons Pt)
    ql_piers = f"""
    [out:json][timeout:60];
    (
      way["man_made"~"^(pier|wharf|jetty)$"]({s},{w},{n},{e});
      relation["man_made"~"^(pier|wharf|jetty)$"]({s},{w},{n},{e});
    );
    out geom;
    """
    piers_data = query_overpass(ql_piers, cache_name="osm_piers")
    piers = []
    for el in piers_data.get("elements", []):
        tags = el.get("tags", {})
        name = tags.get("name", "")
        if tags.get("area") == "no":
            continue
        for outer, _ in extract_element_polygons(el, tol=2.0):
            co = clip_polygon_rect(outer, min_x, max_x, min_z, max_z)
            if len(co) < 3 or poly_area(co) < 25.0:
                continue
            so = simplify_ring(co, 1.2, closed=True)
            if len(so) < 3:
                continue
            cx = sum(p[0] for p in so) / len(so)
            cz = sum(p[1] for p in so) / len(so)
            lat, lon = xz_to_latlon(cx, cz)
            # Walsh Bay finger wharves (approx -33.857..-33.853, 151.202..151.207) are heritage timber
            is_timber = (
                "walsh bay" in name.lower()
                or "finger wharf" in name.lower()
                or "pier 2" in name.lower()
                or "pier 4" in name.lower()
                or "pier 6" in name.lower()
                or "pier 8" in name.lower()
                or "wharf 2" in name.lower()
                or "wharf 4" in name.lower()
                or "wharf 6" in name.lower()
                or "wharf 8" in name.lower()
                or (-33.8575 <= lat <= -33.8525 and 151.2010 <= lon <= 151.2082)
            )
            rec = {"p": so, "k": "timber" if is_timber else "concrete"}
            if name:
                rec["n"] = name
            piers.append(rec)

    roads_path = OUT_DIR / "osm_roads.json"
    payload = {"roads": roads, "rail": rail, "piers": piers}
    roads_json = json.dumps(payload, separators=(",", ":"))
    roads_path.write_text(roads_json, encoding="utf-8")
    gz_kb = len(gzip.compress(roads_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {roads_path.name}: {len(roads)} roads ({bridge_count} bridge segs, {tunnel_skipped} tunnels skipped), "
        f"{len(rail)} rail segs ({rail_tunnel_skipped} underground skipped), {len(piers)} piers "
        f"({roads_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)"
    )
    return payload


def fetch_osm_parks_trees():
    print("[4/5] Fetching OpenStreetMap parks, gardens, trees & garden paths...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    min_x, max_x = -HALF_W + 1.0, HALF_W - 1.0
    min_z, max_z = -HALF_D + 1.0, HALF_D - 1.0

    ql_parks = f"""
    [out:json][timeout:60];
    (
      way["leisure"~"^(park|garden)$"]({s},{w},{n},{e});
      relation["leisure"~"^(park|garden)$"]({s},{w},{n},{e});
      way["landuse"~"^(grass|recreation_ground|meadow|village_green)$"]({s},{w},{n},{e});
      relation["landuse"~"^(grass|recreation_ground|meadow|village_green)$"]({s},{w},{n},{e});
    );
    out geom;
    """
    pdata = query_overpass(ql_parks, cache_name="osm_parks")
    parks = []
    for el in pdata.get("elements", []):
        tags = el.get("tags", {})
        if tags.get("access") == "private":
            continue
        for outer, inners in extract_element_polygons(el, tol=2.0):
            co = clip_polygon_rect(outer, min_x, max_x, min_z, max_z)
            if len(co) < 3 or poly_area(co) < 55.0:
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
                    si = simplify_ring(ci, 2.0, closed=True)
                    if len(si) >= 3:
                        clipped_inners.append(si)
            if clipped_inners:
                rec["i"] = clipped_inners
            parks.append(rec)

    ql_trees = f"""
    [out:json][timeout:60];
    (
      node["natural"="tree"]({s},{w},{n},{e});
      way["natural"="tree_row"]({s},{w},{n},{e});
    );
    out tags geom;
    """
    tdata = query_overpass(ql_trees, cache_name="osm_trees")
    tree_cells = set()
    trees = []
    grid_step = 10.5

    def infer_species(tags):
        # 0 = fig (wide dark glossy), 1 = eucalypt/gum (silvery olive), 2 = palm
        txt = " ".join(str(tags.get(k, "")).lower() for k in ("species", "genus", "taxon", "leaf_type"))
        if any(k in txt for k in ("palm", "phoenix", "livistona", "washingtonia", "archontophoenix", "areca", "syagrus")):
            return 2
        if any(k in txt for k in ("ficus", "fig", "moreton", "banyan", "port jackson")):
            return 0
        if any(k in txt for k in ("eucalypt", "angophora", "corymbia", "gum", "melaleuca", "casuarina")):
            return 1
        return -1

    def try_add_tree(x, z, sp=-1):
        if x < min_x + 3.0 or x > max_x - 3.0 or z < min_z + 3.0 or z > max_z - 3.0:
            return
        key = (int(math.floor(x / grid_step)), int(math.floor(z / grid_step)))
        if key in tree_cells:
            return
        tree_cells.add(key)
        item = [int(round(x)), int(round(z))]
        if sp >= 0:
            item.append(sp)
        trees.append(item)

    for el in tdata.get("elements", []):
        tags = el.get("tags", {})
        sp = infer_species(tags)
        if el.get("type") == "node":
            x, z = latlon_to_xz(el["lat"], el["lon"])
            try_add_tree(x, z, sp)
        elif el.get("type") == "way":
            geom = el.get("geometry", [])
            for i in range(len(geom) - 1):
                ax, az = latlon_to_xz(geom[i]["lat"], geom[i]["lon"])
                bx, bz = latlon_to_xz(geom[i + 1]["lat"], geom[i + 1]["lon"])
                d = math.hypot(bx - ax, bz - az)
                steps = max(1, int(d / 11.5))
                for k in range(steps + 1):
                    t = k / steps
                    try_add_tree(ax + (bx - ax) * t, az + (bz - az) * t, sp)

    parks_path = OUT_DIR / "osm_parks.json"
    parks_json = json.dumps({"parks": parks, "trees": trees}, separators=(",", ":"))
    parks_path.write_text(parks_json, encoding="utf-8")
    gz_kb = len(gzip.compress(parks_json.encode("utf-8"))) // 1024
    print(f"  Saved {parks_path.name}: {len(parks)} parks/gardens, {len(trees)} trees ({parks_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)")

    # Garden footpaths
    boxes = [(ring_bbox(k["p"]), k["p"]) for k in parks]

    def in_garden(x, z):
        return any(bx0 <= x <= bx1 and bz0 <= z <= bz1 and point_in_ring(x, z, ring) for (bx0, bx1, bz0, bz1), ring in boxes)

    ways = {}
    for name, (gs, gw, gn, ge) in GARDENS.items():
        ql = f'[out:json][timeout:45];(way["highway"~"^(footway|path|pedestrian)$"]({gs},{gw},{gn},{ge}););out tags geom;'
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
        width = 6.2 if tags["highway"] == "pedestrian" else 3.2
        run = []
        for a, b in zip(pts, pts[1:]):
            if in_garden((a[0] + b[0]) / 2, (a[1] + b[1]) / 2):
                run = run or [a]
                run.append(b)
            elif run:
                sc = simplify_ring(run, 1.2, closed=False)
                if len(sc) > 1:
                    paths.append({"p": sc, "w": width})
                run = []
        if run:
            sc = simplify_ring(run, 1.2, closed=False)
            if len(sc) > 1:
                paths.append({"p": sc, "w": width})

    paths_out = OUT_DIR / "park_paths.json"
    paths_out.write_text(json.dumps({"paths": paths, "areas": areas}, separators=(",", ":")), encoding="utf-8")
    print(f"  Saved {paths_out.name}: {len(paths)} garden paths, {len(areas)} plazas ({paths_out.stat().st_size // 1024} KB)")


# ---------------------------------------------------------------------------
# 4. OSM Buildings & building:part volumes + top-30 Sydney skyline audit
# ---------------------------------------------------------------------------

def parse_height_m(val) -> float | None:
    if val is None:
        return None
    s = str(val).strip().lower()
    if not s:
        return None
    m = re.match(r"^([+-]?\d+(?:\.\d+)?)\s*(m|metres|meters|ft|'|feet)?$", s)
    if not m:
        return None
    num = float(m.group(1))
    unit = m.group(2) or "m"
    if unit in ("ft", "'", "feet"):
        num *= 0.3048
    return num if num > 0 else None


def parse_levels(val) -> float | None:
    if val is None:
        return None
    s = str(val).split(";")[0].strip()
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None


def classify_building(tags: dict, area: float, cx: float, cz: float, on_pier: bool) -> int:
    """
    0 = modern glass/steel CBD skyscraper
    1 = mid-rise commercial/concrete/institutional
    2 = heritage golden sandstone (The Rocks, civic, churches)
    3 = residential / Victorian terrace brick & red-tile roofs (Kirribilli, Millers Pt, Milsons Pt)
    4 = timber wharf sheds & low waterfront pavilions
    """
    lat, lon = xz_to_latlon(cx, cz)
    btype = (tags.get("building") or tags.get("building:part") or "").lower()
    mat = (tags.get("building:material") or tags.get("material") or "").lower()
    name = (tags.get("name") or "").lower()

    if on_pier or btype in ("shed", "warehouse", "kiosk", "roof", "shelter", "boathouse"):
        if area < 3500.0:
            return 4
    if "sandstone" in mat or btype in ("cathedral", "church", "chapel", "civic", "government", "townhall"):
        return 2
    if any(k in name for k in ("customs house", "town hall", "cathedral", "qvb", "queen victoria", "government house", "campbell", "store", "lands")):
        return 2
    # The Rocks & Macquarie St heritage zone
    if (-33.8608 <= lat <= -33.8565 and 151.2065 <= lon <= 151.2108) and ("tower" not in name):
        return 2
    # Residential / terraces (Kirribilli, Milsons Point, Millers Point, The Rocks cottages)
    is_res = btype in ("residential", "apartments", "house", "terrace", "semidetached_house", "detached", "dormitory")
    if is_res:
        if -33.8530 <= lat <= -33.8440 or (151.1995 <= lon <= 151.2075 and -33.8620 <= lat <= -33.8555):
            return 3
        return 3
    if btype in ("office", "commercial", "hotel", "skyscraper", "retail", "public", "university", "hospital", "school"):
        return 1
    if -33.8530 <= lat <= -33.8440 and btype in ("yes", ""):
        return 3
    return 1


def fetch_osm_buildings(harbour_polys, roads_payload):
    print("[5/5] Fetching OpenStreetMap buildings & building:part volumes (2x2 tiles)...")
    s, w, n, e = BBOX["south"], BBOX["west"], BBOX["north"], BBOX["east"]
    mid_lat = (s + n) * 0.5
    mid_lon = (w + e) * 0.5

    tiles = [
        ("sw", s, w, mid_lat, mid_lon),
        ("se", s, mid_lon, mid_lat, e),
        ("nw", mid_lat, w, n, mid_lon),
        ("ne", mid_lat, mid_lon, n, e),
    ]
    raw_elements = {}
    outline_ids = set()

    for tname, ts, tw, tn, te in tiles:
        ql = f"""
        [out:json][timeout:120];
        (
          way["building"]({ts},{tw},{tn},{te});
          relation["building"]({ts},{tw},{tn},{te});
          way["building:part"]({ts},{tw},{tn},{te});
          relation["building:part"]({ts},{tw},{tn},{te});
          relation["type"="building"]({ts},{tw},{tn},{te});
        );
        out geom;
        """
        td = query_overpass(ql, cache_name=f"osm_bldg_{tname}")
        for el in td.get("elements", []):
            key = (el.get("type"), el.get("id"))
            raw_elements[key] = el
            if el.get("type") == "relation" and el.get("tags", {}).get("type") == "building":
                for m in el.get("members", []):
                    if m.get("role") == "outline":
                        outline_ids.add((m.get("type"), m.get("ref")))
        print(f"  Tile {tname}: {len(td.get('elements', []))} elements (unique total {len(raw_elements)})")

    # Fetch building relations with full member geometry (cached tiles used `out tags geom;`)
    ql_rels = f"""
    [out:json][timeout:120];
    (
      relation["building"]({s},{w},{n},{e});
      relation["building:part"]({s},{w},{n},{e});
      relation["type"="building"]({s},{w},{n},{e});
    );
    out geom;
    """
    rd = query_overpass(ql_rels, cache_name="osm_bldg_rels")
    for el in rd.get("elements", []):
        key = (el.get("type"), el.get("id"))
        raw_elements[key] = el
        if el.get("type") == "relation" and el.get("tags", {}).get("type") == "building":
            for m in el.get("members", []):
                if m.get("role") == "outline":
                    outline_ids.add((m.get("type"), m.get("ref")))
    print(f"  Building relations: {len(rd.get('elements', []))} (unique total {len(raw_elements)})")

    is_water = make_water_tester(harbour_polys)
    pier_indexed = [(ring_bbox(p["p"]), p["p"]) for p in roads_payload.get("piers", [])]

    def is_on_pier(x, z):
        return any(bx0 <= x <= bx1 and bz0 <= z <= bz1 and point_in_ring(x, z, ring) for (bx0, bx1, bz0, bz1), ring in pier_indexed)

    max_bx = HALF_W - 2.5
    max_bz = HALF_D - 2.5

    # Split into parts and parent outlines
    parts_list = []
    outlines_list = []

    def process_element(el, is_part: bool):
        tags = el.get("tags", {})
        if tags.get("location") == "underground" or tags.get("layer") == "-1" or tags.get("building") in ("underground", "substation"):
            return []
        if is_part and tags.get("building:part") in ("no", ""):
            return []
        out_recs = []
        polys = extract_element_polygons(el, tol=1.5)
        for outer, inners in polys:
            if len(outer) < 3:
                continue
            outer = simplify_ring(outer, 0.85, closed=True)
            if len(outer) < 3:
                continue
            bx0, bx1, bz0, bz1 = ring_bbox(outer)
            if bx0 < -max_bx or bx1 > max_bx or bz0 < -max_bz or bz1 > max_bz:
                continue
            area = poly_area(outer)
            if area < 6.0:
                continue
            cx = sum(p[0] for p in outer) / len(outer)
            cz = sum(p[1] for p in outer) / len(outer)
            on_pier = is_on_pier(cx, cz)
            # Drop objects sitting in harbour water unless on a mapped pier/wharf or Fort Denison
            if is_water(cx, cz) and not on_pier:
                continue

            clean_inners = []
            for inn in inners:
                si = simplify_ring(inn, 0.85, closed=True)
                if len(si) >= 3 and poly_area(si) >= 4.0:
                    clean_inners.append(si)

            cat = classify_building(tags, area, cx, cz, on_pier)
            raw_h = parse_height_m(tags.get("height"))
            raw_mh = parse_height_m(tags.get("min_height"))
            raw_lv = parse_levels(tags.get("building:levels"))
            # Use believable height, otherwise levels * 3.6 (office/commercial) or * 3.1 (residential)
            h_val = None
            h_src = "nearby"
            if raw_h is not None and 2.5 <= raw_h <= 340.0:
                # Reject obvious tag errors where height << levels * 2.0 (e.g. 20+ storey tagged 40 m)
                if raw_lv is not None and raw_lv >= 15 and raw_h < raw_lv * 2.1:
                    h_val = raw_lv * (3.1 if cat == 3 else 3.6)
                    h_src = "levels_fix"
                else:
                    h_val = raw_h
                    h_src = "height"
            elif raw_lv is not None and raw_lv >= 1:
                h_val = min(310.0, raw_lv * (3.1 if cat == 3 else 3.6))
                h_src = "levels"

            mh_val = round(raw_mh, 1) if (raw_mh is not None and raw_mh > 0.5) else 0.0
            if mh_val > 0 and h_val is not None and mh_val >= h_val - 1.0:
                mh_val = 0.0

            roof_col = (tags.get("roof:colour") or "").lower()
            roof_mat = (tags.get("roof:material") or "").lower()
            red_roof = 1 if ("red" in roof_col or "terracotta" in roof_col or "tile" in roof_mat or "clay" in roof_mat) else 0

            out_recs.append({
                "eid": (el.get("type"), el.get("id")),
                "p": outer,
                "i": clean_inners,
                "h": h_val,
                "mh": mh_val,
                "h_src": h_src,
                "c": cat,
                "rr": red_roof,
                "cx": cx,
                "cz": cz,
                "area": area,
                "bb": (bx0, bx1, bz0, bz1),
                "name": tags.get("name", ""),
                "is_part": is_part,
                "is_res": cat == 3,
                "on_pier": on_pier,
                "levels": raw_lv,
            })
        return out_recs

    for key, el in raw_elements.items():
        tags = el.get("tags", {})
        if tags.get("type") == "building":
            continue
        if tags.get("building:part") and tags.get("building:part") != "no":
            parts_list.extend(process_element(el, True))
        elif tags.get("building") and tags.get("building") != "no":
            outlines_list.extend(process_element(el, False))

    # Index building:part centroids to detect parent outlines NOT linked by type=building relation
    part_cell = 40.0
    part_grid = {}
    for pt in parts_list:
        gk = (int(math.floor(pt["cx"] / part_cell)), int(math.floor(pt["cz"] / part_cell)))
        part_grid.setdefault(gk, []).append(pt)

    # Emit building:part pieces; skip parent outlines referenced by relation OR covered by >= 2 parts / significant part overlap
    kept = list(parts_list)
    skipped_parents = 0
    for ob in outlines_list:
        if ob["eid"] in outline_ids:
            skipped_parents += 1
            continue
        bx0, bx1, bz0, bz1 = ob["bb"]
        candidates = []
        for gx in range(int(math.floor(bx0 / part_cell)), int(math.floor(bx1 / part_cell)) + 1):
            for gz in range(int(math.floor(bz0 / part_cell)), int(math.floor(bz1 / part_cell)) + 1):
                candidates.extend(part_grid.get((gx, gz), ()))
        parts_inside = 0
        part_area_sum = 0.0
        for pt in candidates:
            if bx0 <= pt["cx"] <= bx1 and bz0 <= pt["cz"] <= bz1 and point_in_ring(pt["cx"], pt["cz"], ob["p"]):
                parts_inside += 1
                part_area_sum += pt["area"]
        if parts_inside >= 2 or (parts_inside >= 1 and part_area_sum >= ob["area"] * 0.45):
            skipped_parents += 1
            continue
        kept.append(ob)

    print(f"  Building parts: {len(parts_list)}, outlines: {len(outlines_list)}, skipped parent outlines: {skipped_parents}")

    # Fill missing heights from median of nearby buildings of the same kind (100 m -> 250 m -> category median)
    cell_sz = 100.0
    known_by_cat = {}
    all_by_cat = {}
    for rec in kept:
        if rec["h"] is not None:
            key = (rec["c"], int(math.floor(rec["cx"] / cell_sz)), int(math.floor(rec["cz"] / cell_sz)))
            known_by_cat.setdefault(key, []).append(rec["h"])
            all_by_cat.setdefault(rec["c"], []).append(rec["h"])

    cat_defaults = {0: 85.0, 1: 22.0, 2: 14.0, 3: 8.5, 4: 6.5}
    cat_medians = {c: (statistics.median(vs) if vs else cat_defaults[c]) for c, vs in all_by_cat.items()}
    for c, dval in cat_defaults.items():
        cat_medians.setdefault(c, dval)

    stats_h = {"height": 0, "levels": 0, "levels_fix": 0, "nearby": 0}
    for rec in kept:
        if rec["h"] is None:
            gx = int(math.floor(rec["cx"] / cell_sz))
            gz = int(math.floor(rec["cz"] / cell_sz))
            nbrs = []
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    nbrs.extend(known_by_cat.get((rec["c"], gx + dx, gz + dz), ()))
            if len(nbrs) < 3:
                for dx in (-2, -1, 0, 1, 2):
                    for dz in (-2, -1, 0, 1, 2):
                        nbrs.extend(known_by_cat.get((rec["c"], gx + dx, gz + dz), ()))
            h = round(statistics.median(nbrs) if nbrs else cat_medians[rec["c"]], 1)
            if rec["c"] == 4:
                h = min(h, 9.0)
            rec["h"] = max(3.0, h)
        else:
            rec["h"] = round(rec["h"], 1)
        stats_h[rec["h_src"]] = stats_h.get(rec["h_src"], 0) + 1

    # Audit and fix Top-30 Sydney skyline heights against published data
    print("  Top-30 Sydney skyline height audit:")
    fixes = 0
    for tname, tlat, tlon, pub_h in VERIFIED_TOWERS:
        tx, tz = latlon_to_xz(tlat, tlon)
        # Find parts/buildings within 35 m containing or close to the published coordinate
        matches = []
        for rec in kept:
            d = math.hypot(rec["cx"] - tx, rec["cz"] - tz)
            inside = point_in_ring(tx, tz, rec["p"])
            if inside or d < 32.0:
                if rec["area"] >= 100.0 or inside:
                    matches.append((0 if inside else 1, -rec["h"], d, rec))
        if not matches:
            print(f"    MISS {tname:25s}: pub={pub_h:5.1f}m (no OSM footprint within 32m)")
            continue
        # Adjust the tallest matching tower part (never inflate low podiums)
        matches.sort(key=lambda t: (t[1], t[0], t[2]))
        top_rec = matches[0][3]
        old_h = top_rec["h"]
        # Only override if difference is significant (> 10 m) or clearly wrong (e.g. Crown 40 m -> 271 m)
        if abs(old_h - pub_h) > 8.0:
            top_rec["h"] = round(pub_h, 1)
            top_rec["mh"] = 0.0 if top_rec["mh"] >= pub_h - 10 else top_rec["mh"]
            if top_rec["c"] in (1, 2, 4) and pub_h >= 120.0:
                top_rec["c"] = 0
            fixes += 1
            print(f"    FIX  {tname:25s}: {old_h:5.1f}m -> {pub_h:5.1f}m  (osm={top_rec['name'] or 'unnamed'!r})")
        else:
            print(f"    OK   {tname:25s}: {old_h:5.1f}m ~ {pub_h:5.1f}m")
    print(f"  Applied {fixes} skyline height corrections.")

    # Upgrade tall commercial buildings (>= 48 m) to style 0 (modern glass CBD tower)
    for rec in kept:
        if rec["h"] >= 48.0 and rec["c"] == 1:
            rec["c"] = 0

    # Tidy stand-alone tiny kiosks (< 60 m^2) that borrowed neighbour heights
    outline_idx = {}
    for idx, rec in enumerate(kept):
        ring = rec["p"]
        for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
            steps = max(1, int(math.hypot(bx - ax, bz - az) / 2.0))
            for k in range(steps):
                key = (math.floor(ax + (bx - ax) * k / steps), math.floor(az + (bz - az) * k / steps))
                outline_idx.setdefault(key, set()).add(idx)

    # Also drop non-station buildings sitting right on the Harbour Bridge steel deck corridor
    shb_a = latlon_to_xz(-33.85485, 151.20960)
    shb_b = latlon_to_xz(-33.84950, 151.21165)
    shb_dx, shb_dz = shb_b[0] - shb_a[0], shb_b[1] - shb_a[1]
    shb_len = math.hypot(shb_dx, shb_dz) or 1.0

    final_bldgs = []
    lowered_kiosks = 0
    for idx, rec in enumerate(kept):
        if rec["area"] < 55.0 and 6.5 < rec["h"] <= 28.0 and not rec["is_part"]:
            alone = True
            for px, pz in rec["p"]:
                for dx in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        if outline_idx.get((math.floor(px) + dx, math.floor(pz) + dz), set()) - {idx}:
                            alone = False
                            break
                    if not alone:
                        break
                if not alone:
                    break
            if alone:
                rec["h"] = 3.6
                lowered_kiosks += 1
        # Keep out of Harbour Bridge mid-span water crossing (already handled by is_water, guard edges)
        along = ((rec["cx"] - shb_a[0]) * shb_dx + (rec["cz"] - shb_a[1]) * shb_dz) / shb_len
        across = abs((rec["cx"] - shb_a[0]) * shb_dz - (rec["cz"] - shb_a[1]) * shb_dx) / shb_len
        if 40.0 < along < shb_len - 40.0 and across < 24.0:
            continue

        item = {"p": rec["p"], "h": rec["h"], "c": rec["c"]}
        if rec["i"]:
            item["i"] = rec["i"]
        if rec["mh"] > 0.5:
            item["mh"] = rec["mh"]
        if rec["rr"] and rec["c"] == 3:
            item["rr"] = 1
        if rec["name"] and rec["h"] >= 80.0:
            item["n"] = rec["name"]
        final_bldgs.append(item)

    payload = {
        "source": "OpenStreetMap contributors (ODbL 1.0), skyline audited against Wikipedia/CTBUH",
        "count": len(final_bldgs),
        "buildings": final_bldgs,
    }
    out_path = OUT_DIR / "buildings.json"
    raw_json = json.dumps(payload, separators=(",", ":"))
    out_path.write_text(raw_json, encoding="utf-8")
    gz_kb = len(gzip.compress(raw_json.encode("utf-8"))) // 1024
    print(
        f"  Saved {out_path.name}: {len(final_bldgs)} buildings/parts ({lowered_kiosks} kiosks lowered; "
        f"heights: {stats_h['height']} height, {stats_h['levels']} levels, "
        f"{stats_h['levels_fix']} fixed levels, {stats_h['nearby']} nearby median; "
        f"{out_path.stat().st_size // 1024} KB raw, {gz_kb} KB gz)"
    )
    return payload


if __name__ == "__main__":
    print(f"Sydney Harbour diorama area: {WIDTH_M:.1f} m E-W x {DEPTH_M:.1f} m N-S")
    harbour_polys, basin_polys, quay_walls = fetch_osm_water()
    fetch_terrain(harbour_polys, basin_polys, quay_walls)
    roads_payload = fetch_osm_roads_rail_piers()
    fetch_osm_parks_trees()
    fetch_osm_buildings(harbour_polys, roads_payload)
    total_raw = sum(p.stat().st_size for p in OUT_DIR.glob("*.json"))
    total_gz = sum(len(gzip.compress(p.read_bytes())) for p in OUT_DIR.glob("*.json"))
    print(f"Total data/: {total_raw // 1024} KB raw, {total_gz // 1024} KB gzipped")
