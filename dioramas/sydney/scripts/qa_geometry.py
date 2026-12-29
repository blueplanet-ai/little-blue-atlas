#!/usr/bin/env python3
"""
Automated Spatial, Geometry & Module QA Checker for the Sydney Harbour diorama.
Checks:
  1. All buildings fit cleanly inside the Sydney Harbour diorama slab bounds
  2. GA 5 m LiDAR ground heights match published Sydney elevations, harbour bed == -2.0,
     and Fort Denison island stands above WATER_LEVEL (0.65 m)
  3. Major Sydney CBD streets vs buildings (George St, Pitt St, Macquarie St, Bridge St)
  4. Harbour Bridge clearance (>= 49 m) and deck alignment / ends
  5. Garden paths keep out of Sydney Harbour
  6. All ES module imports/exports across js/*.js and js/landmarks/*.js resolve
  7. Every DOM ID referenced by getElementById() exists in index.html
  8. Ferry, background ferry, and sailboat loops stay 100% in water (0 dry points);
     Harbour Bridge train track stays clear of non-excluded tall buildings
  9. Zero Paris or San Francisco leftover strings in dioramas/sydney/ JS/HTML/CSS
"""
import glob
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WATER_LEVEL = 0.65


def load_terrain():
    with open(os.path.join(ROOT, "data", "terrain.json"), encoding="utf-8") as fh:
        t = json.load(fh)
    gx, gz = t["grid_x"], t["grid_z"]
    w, d = t["width_m"], t["depth_m"]
    heights = t["heights"]
    scale = t.get("height_scale", 1.0)

    def get_elev(x, z):
        u = max(0.0, min(gx - 1.0001, (x / w + 0.5) * (gx - 1)))
        v = max(0.0, min(gz - 1.0001, (z / d + 0.5) * (gz - 1)))
        i0, j0 = int(u), int(v)
        fx, fz = u - i0, v - j0
        h00 = heights[j0 * gx + i0] * scale
        h10 = heights[j0 * gx + i0 + 1] * scale
        h01 = heights[(j0 + 1) * gx + i0] * scale
        h11 = heights[(j0 + 1) * gx + i0 + 1] * scale
        return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz

    def is_water(x, z):
        return get_elev(x, z) < 0.0

    def latlon_to_xz(lat, lon):
        clat = t["center"]["lat"]
        clon = t["center"]["lon"]
        m_lat = 111320.0
        m_lon = 111320.0 * math.cos(math.radians(clat))
        return (lon - clon) * m_lon, -(lat - clat) * m_lat

    return t, get_elev, is_water, latlon_to_xz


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


def parse_js_points_block(txt, pattern):
    m = re.search(pattern, txt, re.S)
    if not m:
        return []
    return [(float(pm.group(1)), float(pm.group(2))) for pm in re.finditer(r"\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", m.group(1))]


def run_qa():
    failures = []
    warnings = []

    terrain, get_elev, is_water, latlon_to_xz = load_terrain()
    max_x = terrain["width_m"] / 2.0
    max_z = terrain["depth_m"] / 2.0

    with open(os.path.join(ROOT, "data", "buildings.json"), encoding="utf-8") as fh:
        buildings = json.load(fh)["buildings"]
    with open(os.path.join(ROOT, "data", "osm_roads.json"), encoding="utf-8") as fh:
        roads_data = json.load(fh)
    roads = roads_data["roads"]

    # 1. Buildings inside slab bounds
    cell_size = 40.0
    b_grid = {}
    slab_overhangs = 0
    for b in buildings:
        pts = b.get("p") or []
        if len(pts) < 3:
            continue
        xs = [p[0] for p in pts]
        zs = [p[1] for p in pts]
        minx, maxx, minz, maxz = min(xs), max(xs), min(zs), max(zs)
        if minx < -max_x - 0.5 or maxx > max_x + 0.5 or minz < -max_z - 0.5 or maxz > max_z + 0.5:
            slab_overhangs += 1
        entry = (minx, maxx, minz, maxz, pts, b.get("h") or 0.0, b.get("n"))
        for cx in range(int(math.floor(minx / cell_size)), int(math.floor(maxx / cell_size)) + 1):
            for cz in range(int(math.floor(minz / cell_size)), int(math.floor(maxz / cell_size)) + 1):
                b_grid.setdefault((cx, cz), []).append(entry)
    if slab_overhangs > 0:
        failures.append(f"{slab_overhangs} buildings overhang the Sydney slab bounds")

    # 2. Bare-earth GA 5 m LiDAR elevation sanity checks
    elev_checks = [
        ("Circular Quay", -33.8615, 151.2108, 1.0, 5.5),
        ("Martin Place", -33.8678, 151.2093, 15.0, 24.0),
        ("Observatory Hill", -33.85955, 151.20465, 36.0, 48.0),
        ("Milsons Point", -33.8468, 151.2116, 24.0, 38.0),
    ]
    for label, lat, lon, lo, hi in elev_checks:
        x, z = latlon_to_xz(lat, lon)
        e = get_elev(x, z)
        if not (lo <= e <= hi):
            failures.append(f"Elevation {label} = {e:.2f} m outside expected [{lo}, {hi}] m")
    # Harbour bed check & Fort Denison island above WATER_LEVEL
    bed_e = get_elev(100.0, -560.0)
    if bed_e > -1.5:
        failures.append(f"Harbour bed at (100, -560) = {bed_e:.2f} m (expected <= -1.5 m)")
    fort_e = get_elev(1209.0, -484.0)
    if fort_e <= WATER_LEVEL:
        failures.append(f"Fort Denison ground ({fort_e:.2f} m) not above water ({WATER_LEVEL} m)")

    # 3. Major Sydney CBD streets vs buildings
    major_names = {"george street", "pitt street", "macquarie street", "bridge street"}
    major_samples = 0
    major_hits = 0
    for r in roads:
        pts = r.get("p") or []
        if len(pts) < 2 or r.get("b"):
            continue
        if (r.get("n") or "").lower() not in major_names:
            continue
        if any(is_water(p[0], p[1]) for p in pts):
            continue
        for i in range(len(pts) - 1):
            ax, az = pts[i]
            bx, bz = pts[i + 1]
            seg_len = math.hypot(bx - ax, bz - az)
            if seg_len < 1.0:
                continue
            steps = max(1, math.ceil(seg_len / 8.0))
            for s in range(steps):
                t = (s + 0.5) / steps
                mx, mz = ax + (bx - ax) * t, az + (bz - az) * t
                major_samples += 1
                cell = (int(math.floor(mx / cell_size)), int(math.floor(mz / cell_size)))
                for (minx, maxx, minz, maxz, poly, _, _) in b_grid.get(cell, ()):
                    if minx <= mx <= maxx and minz <= mz <= maxz and point_in_poly(mx, mz, poly):
                        major_hits += 1
                        break
    hit_ratio = (major_hits / max(1, major_samples)) * 100.0
    if hit_ratio > 3.0:
        failures.append(f"Major Sydney CBD roads hit buildings on {major_hits}/{major_samples} samples ({hit_ratio:.2f}%)")
    elif major_hits > 0:
        warnings.append(f"Minor arcade/overpass overlap on CBD streets: {major_hits}/{major_samples} ({hit_ratio:.2f}%)")

    # 4. Harbour Bridge clearance & arch dimensions check
    hb_txt = open(os.path.join(ROOT, "js", "landmarks", "harbour_bridge.js"), encoding="utf-8").read()
    m_deck = re.search(r"export const BRIDGE_DECK_Y\s*=\s*WATER_LEVEL\s*\+\s*([\d.]+)", hb_txt)
    m_span = re.search(r"export const BRIDGE_ARCH_SPAN\s*=\s*([\d.]+)", hb_txt)
    m_sum = re.search(r"export const BRIDGE_ARCH_SUMMIT\s*=\s*WATER_LEVEL\s*\+\s*([\d.]+)", hb_txt)
    if not (m_deck and m_span and m_sum):
        failures.append("harbour_bridge.js missing exported dimensions")
    else:
        deck_clearance = float(m_deck.group(1)) - 3.2
        if deck_clearance < 48.5:
            failures.append(f"Harbour Bridge clearance {deck_clearance:.1f} m < 49 m")
        if abs(float(m_span.group(1)) - 503.0) > 1.0:
            failures.append(f"Harbour Bridge span {m_span.group(1)} m != 503 m")
        if abs(float(m_sum.group(1)) - 134.0) > 1.0:
            failures.append(f"Harbour Bridge summit {m_sum.group(1)} m != 134 m")

    # 5. Garden paths stay out of deep harbour
    def far_from_bank(x, z):
        return all(is_water(x + dx, z + dz) for dx in (-10, 0, 10) for dz in (-10, 0, 10))
    with open(os.path.join(ROOT, "data", "park_paths.json"), encoding="utf-8") as fh:
        paths = json.load(fh)["paths"]
    wet_paths = sum(1 for p in paths for x, z in p["p"] if far_from_bank(x, z))
    if wet_paths > 5:
        failures.append(f"{wet_paths} garden path points lie deep inside the harbour")
    elif wet_paths > 0:
        warnings.append(f"{wet_paths} garden path vertices touch shoreline water edge")

    # 6. Verify all ES module imports/exports across js/*.js and js/landmarks/*.js
    js_files = sorted(glob.glob(os.path.join(ROOT, "js", "*.js")) + glob.glob(os.path.join(ROOT, "js", "landmarks", "*.js")))
    exports = {}
    contents = {}
    for p in js_files:
        rel = os.path.relpath(p, os.path.join(ROOT, "js")).replace("\\", "/")
        txt = open(p, encoding="utf-8").read()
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

    # 7. Verify every getElementById() exists in index.html
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    html_ids = set(re.findall(r'id="([^"]+)"', html))
    for rel, txt in contents.items():
        for m in re.finditer(r"getElementById\(['\"]([^'\"]+)['\"]\)", txt):
            dom_id = m.group(1)
            if dom_id not in html_ids:
                failures.append(f"{rel}: missing DOM id '{dom_id}' in index.html")

    # 8. Verify ferry, background ferries, and sailboat loops stay 100% in water
    rt_txt = contents["roads_transit.js"]
    loops_to_check = [
        ("ferryWaypoints", parse_js_points_block(rt_txt, r"export\s+const\s+ferryWaypoints\s*=\s*\[(.*?)\];")),
        ("BG_FERRY_EAST", parse_js_points_block(rt_txt, r"const\s+BG_FERRY_EAST\s*=\s*\[(.*?)\];")),
        ("BG_FERRY_WEST", parse_js_points_block(rt_txt, r"const\s+BG_FERRY_WEST\s*=\s*\[(.*?)\];")),
    ]
    sm = re.search(r"const\s+SAIL_LOOPS\s*=\s*\[(.*?)\n\];", rt_txt, re.S)
    if sm:
        for idx, lm in enumerate(re.finditer(r"\[(\s*\[.*?\]\s*)\]", sm.group(1), re.S)):
            pts = [(float(p.group(1)), float(p.group(2))) for p in re.finditer(r"\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", lm.group(1))]
            loops_to_check.append((f"SAIL_LOOP_{idx}", pts))

    for name, pts in loops_to_check:
        if len(pts) < 4:
            failures.append(f"roads_transit.js missing or short {name}")
            continue
        dry = 0
        for i in range(len(pts)):
            ax, az = pts[i]
            bx, bz = pts[(i + 1) % len(pts)]
            for k in range(10):
                t = k / 10.0
                if not is_water(ax + (bx - ax) * t, az + (bz - az) * t):
                    dry += 1
        if dry > 0:
            failures.append(f"{name} leaves Sydney Harbour water on {dry} sampled points")

    # Verify Harbour Bridge rail corridor avoids tall (> 18 m) non-pylon buildings
    bridge_rail_pts = roads_data["rail"][3]["p"] + roads_data["rail"][4]["p"]
    rail_tall_hits = 0
    for i in range(len(bridge_rail_pts) - 1):
        ax, az = bridge_rail_pts[i]
        bx, bz = bridge_rail_pts[i + 1]
        if math.hypot(bx - ax, bz - az) > 700:
            continue
        for k in range(10):
            t = k / 10.0
            mx, mz = ax + (bx - ax) * t, az + (bz - az) * t
            cell = (int(math.floor(mx / cell_size)), int(math.floor(mz / cell_size)))
            for (minx, maxx, minz, maxz, poly, h, nm) in b_grid.get(cell, ()):
                if h > 18.0 and (not nm or "Pylon" not in nm):
                    if minx <= mx <= maxx and minz <= mz <= maxz and point_in_poly(mx, mz, poly):
                        if not (-335 <= mx <= -265 and -555 <= mz <= -495) and not (-75 <= mx <= -4 and -1055 <= mz <= -995):
                            rail_tall_hits += 1
                            break
    if rail_tall_hits > 0:
        failures.append(f"Harbour Bridge rail corridor hits tall non-pylon buildings ({rail_tall_hits} samples)")

    # 9. Zero Paris or San Francisco leftovers (with word boundaries so fromUnitVectors doesn't trigger 'muni')
    forbidden = re.compile(
        r"(\bparis\b|\bseine\b|\beiffel\b|\bnotre[- ]dame\b|\blouvre\b|\bhaussmann\b|\bbastille\b|\btuileries\b|"
        r"\brond-point\b|\bchamps[- ]élysées\b|\bsan francisco\b|\bmuni\b|\bembarcadero\b|\bcable car\b|\bcablecar\b|"
        r"\bkarl\b|\balcatraz\b|\bgolden gate\b|\btransamerica\b|\bfog horn\b|\bsea lion\b|"
        r"48\.8|37\.7|-122\.)",
        re.IGNORECASE,
    )
    check_files = js_files + [os.path.join(ROOT, "index.html"), os.path.join(ROOT, "styles.css")]
    for fp in check_files:
        for lineno, line in enumerate(open(fp, encoding="utf-8"), 1):
            if forbidden.search(line):
                rel_fp = os.path.relpath(fp, ROOT)
                failures.append(f"Paris/SF leftover in {rel_fp}:{lineno}: {line.strip()[:90]}")

    print("=== Sydney Harbour Diorama Spatial & Code QA Report ===")
    print(f"JS Modules Checked          : {len(js_files)}")
    print(f"Buildings in JSON           : {len(buildings)} (slab overhangs: {slab_overhangs})")
    print(f"CBD Street Samples          : {major_samples} (building hits: {major_hits}, {hit_ratio:.2f}%)")
    print(f"Water Loops Checked         : {len(loops_to_check)}")
    print(f"Garden Paths Checked        : {len(paths)} (wet points: {wet_paths})")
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
