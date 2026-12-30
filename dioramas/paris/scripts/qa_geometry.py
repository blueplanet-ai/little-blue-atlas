#!/usr/bin/env python3
"""
Automated Spatial, Geometry & Module QA Checker for the Paris diorama.
Checks:
  1. Major Parisian avenues/boulevards crossing IGN buildings
  2. Every mapped river crossing has a bridge, and every bridge reaches both banks
  3. All buildings fit cleanly inside the Paris diorama slab & preserve courtyards
  4. All ES module imports/exports across js/*.js and js/landmarks/*.js resolve
  5. Every DOM ID referenced by getElementById() exists in index.html
  6. No San Francisco leftovers in dioramas/paris/ code or HTML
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
    scale = t.get("height_scale", 1.0)

    def get_elev(x, z):
        u = (x / w + 0.5) * (gx - 1)
        v = (z / d + 0.5) * (gz - 1)
        u = max(0.0, min(gx - 1.0001, u))
        v = max(0.0, min(gz - 1.0001, v))
        i0, j0 = int(u), int(v)
        fx, fz = u - i0, v - j0
        h00 = heights[j0 * gx + i0] * scale
        h10 = heights[j0 * gx + i0 + 1] * scale
        h01 = heights[(j0 + 1) * gx + i0] * scale
        h11 = heights[(j0 + 1) * gx + i0 + 1] * scale
        return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz

    def is_water(x, z):
        return get_elev(x, z) < 0.0

    return t, get_elev, is_water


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

    terrain, get_elev, is_water = load_terrain()
    max_x = terrain["width_m"] / 2.0
    max_z = terrain["depth_m"] / 2.0

    with open(os.path.join(ROOT, "data", "buildings.json"), encoding="utf-8") as fh:
        buildings = json.load(fh)["buildings"]
    with open(os.path.join(ROOT, "data", "osm_roads.json"), encoding="utf-8") as fh:
        roads_data = json.load(fh)
    roads = roads_data["roads"]

    # 1. Buildings inside slab + open courtyards + spatial hash
    cell_size = 40.0
    b_grid = {}
    kept_buildings = 0
    slab_overhangs = 0
    courtyard_count = 0
    for b in buildings:
        pts = b.get("p") or []
        if len(pts) < 3:
            continue
        courtyard_count += len(b.get("i") or [])
        xs = [p[0] for p in pts]
        zs = [p[1] for p in pts]
        minx, maxx, minz, maxz = min(xs), max(xs), min(zs), max(zs)
        if minx < -max_x - 0.5 or maxx > max_x + 0.5 or minz < -max_z - 0.5 or maxz > max_z + 0.5:
            slab_overhangs += 1
        if minx < -(max_x - 2.5) or maxx > (max_x - 2.5) or minz < -(max_z - 2.5) or maxz > (max_z - 2.5):
            continue
        kept_buildings += 1
        entry = (minx, maxx, minz, maxz, pts, b.get("i") or [])
        for cx in range(int(math.floor(minx / cell_size)), int(math.floor(maxx / cell_size)) + 1):
            for cz in range(int(math.floor(minz / cell_size)), int(math.floor(maxz / cell_size)) + 1):
                b_grid.setdefault((cx, cz), []).append(entry)

    if slab_overhangs > 0:
        failures.append(f"{slab_overhangs} buildings overhang the Paris diorama slab bounds")
    if courtyard_count < 1500:
        failures.append(f"Expected >= 1500 courtyard inner rings, found {courtyard_count}")

    # 2. Major Paris avenues vs buildings & Seine bridges above water
    major_names = {
        "avenue des champs-élysées",
        "rue de rivoli",
        "boulevard haussmann",
        "boulevard saint-germain",
        "avenue montaigne",
    }
    major_samples = 0
    major_building_hits = 0

    for r in roads:
        pts = r.get("p") or []
        if len(pts) < 2:
            continue
        name = (r.get("n") or "").lower()
        is_major = name in major_names
        is_bridge = bool(r.get("b"))
        crosses_water = any(is_water(p[0], p[1]) for p in pts)

        if is_bridge or crosses_water:
            continue

        if is_major:
            for i in range(len(pts) - 1):
                ax, az = pts[i]
                bx, bz = pts[i + 1]
                seg_len = math.hypot(bx - ax, bz - az)
                if seg_len < 1.0:
                    continue
                steps = max(1, math.ceil(seg_len / 8.0))
                for s in range(steps):
                    t = (s + 0.5) / steps
                    mx = ax + (bx - ax) * t
                    mz = az + (bz - az) * t
                    major_samples += 1
                    cell = (int(math.floor(mx / cell_size)), int(math.floor(mz / cell_size)))
                    for (minx, maxx, minz, maxz, poly, holes) in b_grid.get(cell, ()):
                        if minx <= mx <= maxx and minz <= mz <= maxz and point_in_poly(mx, mz, poly):
                            if not any(point_in_poly(mx, mz, h) for h in holes):
                                major_building_hits += 1
                                break

    hit_ratio = (major_building_hits / max(1, major_samples)) * 100.0
    if hit_ratio > 2.5:
        failures.append(
            f"Major Paris boulevards cross buildings on {major_building_hits}/{major_samples} samples ({hit_ratio:.2f}%)"
        )
    elif major_building_hits > 0:
        warnings.append(f"Minor arcade/overpass overlap: {major_building_hits}/{major_samples} ({hit_ratio:.2f}%)")

    # Every mapped river crossing has a bridge in bridges.js, and every bridge stands on both banks
    with open(os.path.join(ROOT, "js", "bridges.js"), encoding="utf-8") as fh:
        table = re.findall(
            r"name: (['\"])(.+?)\1, a: \[([-\d.]+), ([-\d.]+)\], b: \[([-\d.]+), ([-\d.]+)\], w: ([\d.]+)", fh.read())
    bridges = [(n, float(ax), float(az), float(bx), float(bz), float(w)) for _, n, ax, az, bx, bz, w in table]
    def far_from_bank(x, z):  # the height grid is 10 m wide, so the bank itself is only known to that
        return all(is_water(x + dx, z + dz) for dx in (-10, 0, 10) for dz in (-10, 0, 10))

    # Pont Alexandre III is a landmark with its own module
    alexandre = [(-395.0, -110.0, 90.0)]
    for name, ax, az, bx, bz, _ in bridges:
        if not any(is_water(ax + (bx - ax) * k / 20, az + (bz - az) * k / 20) for k in range(21)):
            failures.append(f"{name} does not cross water")
        for x, z in ((ax, az), (bx, bz)):
            if far_from_bank(x, z):
                failures.append(f"{name} ends in the river at ({x}, {z})")

    def is_bridged(x, z):
        if any(math.hypot(x - cx, z - cz) < r for cx, cz, r in alexandre):
            return True
        for _, ax, az, bx, bz, w in bridges:
            length = math.hypot(bx - ax, bz - az)
            along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length
            across = abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / length
            if -8.0 < along < length + 8.0 and across < w / 2 + 6.0:
                return True
        return False

    for r in roads:
        pts = r.get("p") or []
        if not r.get("b") or r["t"] == 4:
            continue
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            mx, mz = (ax + bx) / 2, (az + bz) / 2
            if is_water(mx, mz) and not is_bridged(mx, mz):
                failures.append(f"No bridge under {r.get('n', 'a road')} at ({mx:.0f}, {mz:.0f})")

    # Garden paths keep out of the river
    with open(os.path.join(ROOT, "data", "park_paths.json"), encoding="utf-8") as fh:
        paths = json.load(fh)["paths"]
    wet = sum(1 for path in paths for x, z in path["p"] if far_from_bank(x, z))
    if wet:
        failures.append(f"{wet} garden path points lie in the river")

    # 3. Verify all ES module imports/exports (both js/*.js and js/landmarks/*.js)
    js_files = sorted(glob.glob(os.path.join(ROOT, "js", "*.js")) + glob.glob(os.path.join(ROOT, "js", "landmarks", "*.js")))
    exports = {}
    contents = {}
    js_files += sorted(glob.glob(os.path.join(ROOT, "..", "shared", "*.js")))
    for p in js_files:
        rel = os.path.relpath(p, os.path.join(ROOT, "js")).replace("\\", "/")
        with open(p, encoding="utf-8") as fh:
            txt = fh.read()
        contents[rel] = txt
        ex = set()
        ex.update(re.findall(r"export\s+(?:async\s+)?function\s+(\w+)", txt))
        ex.update(re.findall(r"export\s+(?:const|let|var|class)\s+(\w+)", txt))
        for blk in re.findall(r"export\s*\{([^}]+)\}", txt):
            for item in blk.split(","):
                item = item.strip()
                if item:
                    ex.add(item.split(" as ")[-1].strip())
        exports[rel] = ex

    for rel, txt in contents.items():
        base_dir = os.path.dirname(rel)
        for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*['\"](\.[^'\"]+)['\"]", txt):
            syms = [s.strip().split(" as ")[0].strip() for s in m.group(1).split(",") if s.strip()]
            raw_target = m.group(2)
            resolved = os.path.normpath(os.path.join(base_dir, raw_target)).replace("\\", "/")
            if resolved not in exports:
                failures.append(f"{rel}: missing module {raw_target} (resolved: {resolved})")
                continue
            for s in syms:
                if s not in exports[resolved]:
                    failures.append(f"{rel}: '{s}' not exported by {raw_target}")

    # 4. Verify every getElementById() exists in index.html
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as fh:
        html = fh.read()
    html_ids = set(re.findall(r'id="([^"]+)"', html))
    for rel, txt in contents.items():
        for m in re.finditer(r"getElementById\(['\"]([^'\"]+)['\"]\)", txt):
            dom_id = m.group(1)
            if dom_id not in html_ids:
                failures.append(f"{rel}: missing DOM id '{dom_id}' in index.html")

    # 5. Verify Seine river boat route stays 100% in water
    with open(os.path.join(ROOT, "js", "roads_transit.js"), encoding="utf-8") as fh:
        rt_txt = fh.read()
    bm = re.search(r"const\s+boatWaypoints\s*=\s*\[(.*?)\];", rt_txt, re.S)
    boat_pts = []
    if bm:
        for pm in re.finditer(r"\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", bm.group(1)):
            boat_pts.append((float(pm.group(1)), float(pm.group(2))))
    boat_dry = 0
    for i in range(len(boat_pts) - 1):
        ax, az = boat_pts[i]
        bx, bz = boat_pts[i + 1]
        for k in range(5):
            t = k / 5.0
            if not is_water(ax + (bx - ax) * t, az + (bz - az) * t):
                boat_dry += 1
    if len(boat_pts) < 10:
        failures.append("roads_transit.js missing Seine boatWaypoints")
    elif boat_dry > 0:
        failures.append(f"Seine boat route leaves water at {boat_dry} sampled points")

    # 6. Verify zero San Francisco leftover strings in JS/HTML/CSS
    forbidden = re.compile(
        r"(san francisco|\bSF\b|\bmuni\b|embarcadero|cable car|\bkarl\b|37\.7|-122|los_angeles|golden gate|transamerica|alcatraz)",
        re.IGNORECASE,
    )
    check_files = js_files + [os.path.join(ROOT, "index.html"), os.path.join(ROOT, "styles.css")]
    for fp in check_files:
        with open(fp, encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                if forbidden.search(line):
                    rel_fp = os.path.relpath(fp, ROOT)
                    failures.append(f"San Francisco leftover in {rel_fp}:{lineno}: {line.strip()[:80]}")

    print("=== Paris Diorama Spatial & Code QA Report ===")
    print(f"JS Modules Checked          : {len(js_files)}")
    print(f"Slab-Interior IGN Buildings : {kept_buildings} / {len(buildings)} (courtyards: {courtyard_count})")
    print(f"Major Boulevard Samples     : {major_samples} (building hits: {major_building_hits}, {hit_ratio:.2f}%)")
    print(f"Seine Bridges               : {len(bridges)} + Pont Alexandre III")
    print(f"Garden Paths                : {len(paths)}")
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
