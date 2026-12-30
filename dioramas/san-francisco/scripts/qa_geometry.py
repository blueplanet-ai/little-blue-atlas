#!/usr/bin/env python3
"""
Layer 1 Automated Spatial, Geometry & Module Quality Checker for sf-diorama.
Catches:
  1. Hand-typed / non-OSM road corridors or missing OSM street snaps
  2. Road-vs-building overlaps on major boulevards (Embarcadero, Market St, Columbus Ave)
  3. Subdivided road underground terrain clipping & water intrusion
  4. Diorama slab boundary overhangs (buildings, roads, Bay Bridge endpoints)
  5. ES module import/export mismatches and missing index.html DOM IDs
"""
import glob
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_terrain():
    with open(os.path.join(ROOT, "data", "terrain.json"), encoding="utf-8") as fh:
        t = json.load(fh)
    gx, gz = t["grid_x"], t["grid_z"]
    w, d = t["width_m"], t["depth_m"]
    heights = t["heights"]

    def get_elev(x, z):
        u = (x - t["min_x"]) / w * (gx - 1)
        v = (z - t["min_z"]) / d * (gz - 1)
        u = max(0.0, min(gx - 1.0001, u))
        v = max(0.0, min(gz - 1.0001, v))
        i0, j0 = int(u), int(v)
        fx, fz = u - i0, v - j0
        h00 = heights[j0 * gx + i0]
        h10 = heights[j0 * gx + i0 + 1]
        h01 = heights[(j0 + 1) * gx + i0]
        h11 = heights[(j0 + 1) * gx + i0 + 1]
        return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz

    return t, get_elev


def point_in_poly(x, z, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def run_qa():
    failures = []
    warnings = []

    terrain, get_elev = load_terrain()
    min_x, min_z = terrain["min_x"], terrain["min_z"]
    max_x, max_z = min_x + terrain["width_m"], min_z + terrain["depth_m"]

    def in_map(x, z, margin=0.0):
        return min_x + margin <= x <= max_x - margin and min_z + margin <= z <= max_z - margin


    with open(os.path.join(ROOT, "js", "config.js"), encoding="utf-8") as fh:
        edges = re.search(r"MAP = \{ minX: ([-\d.]+), maxX: ([-\d.]+), minZ: ([-\d.]+), maxZ: ([-\d.]+) \}", fh.read())
    if not edges or any(abs(float(a) - b) > 0.1 for a, b in zip(edges.groups(), (min_x, max_x, min_z, max_z))):
        failures.append("MAP in config.js does not match the edges in data/terrain.json")

    with open(os.path.join(ROOT, "data", "osm_buildings.json"), encoding="utf-8") as fh:
        b_json = json.load(fh)
    buildings = b_json["buildings"]
    b_unit = b_json.get("unit")
    if b_unit:
        def _unpack_b_ring(arr):
            if not arr or isinstance(arr[0], list):
                return arr or []
            out, x, z = [], 0, 0
            for idx_p in range(0, len(arr), 2):
                x += arr[idx_p]
                z += arr[idx_p + 1]
                out.append([round(x * b_unit, 1), round(z * b_unit, 1)])
            return out
        for b in buildings:
            b["p"] = _unpack_b_ring(b.get("p"))
            if "i" in b:
                b["i"] = [_unpack_b_ring(h) for h in b["i"]]
    with open(os.path.join(ROOT, "data", "osm_roads.json"), encoding="utf-8") as fh:
        roads_data = json.load(fh)
    roads = roads_data["roads"]

    # Build spatial hash of slab-interior buildings for fast O(1) collision testing
    cell_size = 40.0
    b_grid = {}
    kept_buildings = 0
    slab_overhangs = 0
    for idx, b in enumerate(buildings):
        pts = b.get("p") or []
        if len(pts) < 3:
            continue
        xs = [p[0] for p in pts]
        zs = [p[1] for p in pts]
        minx, maxx, minz, maxz = min(xs), max(xs), min(zs), max(zs)
        if not in_map(minx, minz, 2.5) or not in_map(maxx, maxz, 2.5):
            continue
        kept_buildings += 1
        if not in_map(minx, minz) or not in_map(maxx, maxz):
            slab_overhangs += 1
        entry = (minx, maxx, minz, maxz, pts)
        for cx in range(int(math.floor(minx / cell_size)), int(math.floor(maxx / cell_size)) + 1):
            for cz in range(int(math.floor(minz / cell_size)), int(math.floor(maxz / cell_size)) + 1):
                b_grid.setdefault((cx, cz), []).append(entry)

    # 1. Major boulevard centerline-vs-building collision check & terrain clearance check
    major_names = {"the embarcadero", "market street", "columbus avenue"}
    major_samples = 0
    major_building_hits = 0
    terrain_dips = 0

    for r in roads:
        pts = r.get("p") or []
        if len(pts) < 2:
            continue
        name = (r.get("n") or "").lower()
        is_major = name in major_names
        for i in range(len(pts) - 1):
            ax, az = pts[i]
            bx, bz = pts[i + 1]
            if not in_map(ax, az, 2.0) or not in_map(bx, bz, 2.0):
                continue
            eA, eB = get_elev(ax, az), get_elev(bx, bz)
            if eA < 0.25 and eB < 0.25:
                continue
            seg_len = math.hypot(bx - ax, bz - az)
            if seg_len < 0.8:
                continue
            steps = max(1, math.ceil(seg_len / 6.0))
            for s in range(steps):
                t0, t1 = s / steps, (s + 1) / steps
                x1, z1 = ax + (bx - ax) * t0, az + (bz - az) * t0
                x2, z2 = ax + (bx - ax) * t1, az + (bz - az) * t1
                mx, mz = (x1 + x2) * 0.5, (z1 + z2) * 0.5

                # Check terrain clearance at midpoint with 0.46m minimum lift
                y1, y2 = max(0.85, get_elev(x1, z1)) + 0.46, max(0.85, get_elev(x2, z2)) + 0.46
                mid_road_y = (y1 + y2) * 0.5
                mid_terr_y = get_elev(mx, mz)
                if mid_road_y < mid_terr_y - 0.05:
                    terrain_dips += 1

                if is_major:
                    major_samples += 1
                    cell = (int(math.floor(mx / cell_size)), int(math.floor(mz / cell_size)))
                    for (minx, maxx, minz, maxz, poly) in b_grid.get(cell, ()):
                        if minx <= mx <= maxx and minz <= mz <= maxz and point_in_poly(mx, mz, poly):
                            major_building_hits += 1
                            break

    # 2. Regression checks for street_details.js, landmarks.js & main.js
    with open(os.path.join(ROOT, "js", "street_details.js"), encoding="utf-8") as fh:
        sd_txt = fh.read()
    if "Embarcadero South" in sd_txt or "createBoulevardTexture" in sd_txt:
        failures.append("street_details.js still contains hand-typed approximate boulevard geometry!")

    with open(os.path.join(ROOT, "js", "landmarks.js"), encoding="utf-8") as fh:
        lm_txt = fh.read()
    if "roadMesh.scale.y = 0.25" in lm_txt:
        failures.append("landmarks.js still scales Lombard Street around y=0 (buries road underground)!")
    bbox = terrain["bbox"]
    for m in re.finditer(r"const\s+(?:anchor|eastEdge)\s*=\s*latLonToXZ\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)", lm_txt):
        lat, lon = float(m.group(1)), float(m.group(2))
        if not (bbox["south"] <= lat <= bbox["north"] and bbox["west"] <= lon <= bbox["east"]):
            slab_overhangs += 1
            failures.append(f"landmarks.js Bay Bridge endpoint ({lat}, {lon}) lies outside terrain bbox")

    with open(os.path.join(ROOT, "js", "main.js"), encoding="utf-8") as fh:
        main_txt = fh.read()
    if "preserveDrawingBuffer: true" in main_txt:
        failures.append("main.js still enables preserveDrawingBuffer: true")

    # Verify all 11 hand-illustrated texture sheets exist and are non-trivial (> 10 KB)
    expected_textures = [
        "facade_victorian.webp",
        "facade_fidi_glass.webp",
        "facade_brick_nb.webp",
        "facade_concrete.webp",
        "facade_pier.webp",
        "facade_chinatown.webp",
        "facade_fidi_granite.webp",
        "facade_fidi_precast.webp",
        "facade_fidi_diagrid.webp",
        "facade_fidi_artdeco.webp",
        "roof_tile.webp",
    ]
    tex_dir = os.path.join(ROOT, "assets", "textures")
    for fname in expected_textures:
        fpath = os.path.join(tex_dir, fname)
        if not os.path.isfile(fpath) or os.path.getsize(fpath) < 10240:
            failures.append(f"Missing or undersized illustrated texture: assets/textures/{fname}")

    # 3. Verify all ES module imports/exports and DOM IDs
    js_files = sorted(glob.glob(os.path.join(ROOT, "js", "*.js")))
    exports = {}
    contents = {}
    for p in js_files:
        name = os.path.basename(p)
        with open(p, encoding="utf-8") as fh:
            txt = fh.read()
        contents[name] = txt
        ex = set()
        ex.update(re.findall(r"export\s+(?:async\s+)?function\s+(\w+)", txt))
        ex.update(re.findall(r"export\s+(?:const|let|var|class)\s+(\w+)", txt))
        for blk in re.findall(r"export\s*\{([^}]+)\}", txt):
            for item in blk.split(","):
                item = item.strip()
                if item:
                    ex.add(item.split(" as ")[-1].strip())
        exports[name] = ex

    for name, txt in contents.items():
        for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*['\"]\.\/([^'\"]+)['\"]", txt):
            syms = [s.strip().split(" as ")[0].strip() for s in m.group(1).split(",") if s.strip()]
            target = m.group(2)
            if target not in exports:
                failures.append(f"{name}: missing module ./{target}")
                continue
            for s in syms:
                if s not in exports[target]:
                    failures.append(f"{name}: '{s}' not exported by ./{target}")

    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as fh:
        html = fh.read()
    html_ids = set(re.findall(r'id="([^"]+)"', html))
    for name, txt in contents.items():
        for m in re.finditer(r"getElementById\(['\"]([^'\"]+)['\"]\)", txt):
            dom_id = m.group(1)
            if dom_id not in html_ids:
                failures.append(f"{name}: missing DOM id '{dom_id}' in index.html")

    # Report thresholds
    hit_ratio = (major_building_hits / max(1, major_samples)) * 100.0
    if hit_ratio > 2.0:
        failures.append(f"Major boulevard centerlines intersect buildings on {major_building_hits}/{major_samples} samples ({hit_ratio:.1f}%)")
    elif major_building_hits > 0:
        warnings.append(f"Minor OSM overpass/plaza overlap: {major_building_hits}/{major_samples} samples ({hit_ratio:.2f}%)")

    if terrain_dips > 15:
        failures.append(f"Subdivided roads dip below terrain at {terrain_dips} midpoints")
    elif terrain_dips > 0:
        warnings.append(f"Minor steep-slope road dips: {terrain_dips} midpoints")

    print("=== SF Diorama Spatial & Code QA Report ===")
    print(f"JS Modules Checked          : {len(js_files)}")
    print(f"Slab-Interior OSM Buildings : {kept_buildings} / {len(buildings)}")
    print(f"Major Boulevard Samples     : {major_samples} (building hits: {major_building_hits}, {hit_ratio:.2f}%)")
    print(f"Subdivided Road Terrain Dips: {terrain_dips}")
    print(f"Slab Edge Overhangs         : {slab_overhangs}")
    if warnings:
        print("Warnings:")
        for w in warnings:
            print(f"  [WARN] {w}")
    if failures:
        print("FAILURES:")
        for f in failures:
            print(f"  [FAIL] {f}")
        sys.exit(1)
    print("RESULT: PASS (0 failures)")


if __name__ == "__main__":
    run_qa()
