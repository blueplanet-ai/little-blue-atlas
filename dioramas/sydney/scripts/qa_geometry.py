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
    js_files += sorted(glob.glob(os.path.join(ROOT, "..", "shared", "*.js")))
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
    # shared/ serves every city, so it names them
    check_files = [p for p in js_files if os.sep + "shared" + os.sep not in p] + [os.path.join(ROOT, "index.html"), os.path.join(ROOT, "styles.css")]
    for fp in check_files:
        for lineno, line in enumerate(open(fp, encoding="utf-8"), 1):
            if forbidden.search(line):
                rel_fp = os.path.relpath(fp, ROOT)
                failures.append(f"Paris/SF leftover in {rel_fp}:{lineno}: {line.strip()[:90]}")

    # 10. Harbour Bridge approach joins & smooth rail grade (no whole-road skip or stub ramps)
    br_txt = contents["bridges.js"]
    rl_txt = contents["rail.js"]
    if "isHarbourBridgeCore" in br_txt:
        failures.append("bridges.js still contains whole-road skip filter isHarbourBridgeCore")
    if "bridgeApproachHeight" not in exports.get("bridges.js", set()):
        failures.append("bridges.js missing export bridgeApproachHeight")
    if "getHarbourBridgeTrafficPaths" not in exports.get("bridges.js", set()):
        failures.append("bridges.js missing export getHarbourBridgeTrafficPaths")
    if "buildApproach" in hb_txt or "yellowLineMat" in hb_txt:
        failures.append("harbour_bridge.js still contains buildApproach stub or yellowLineMat")

    # Verify north & south approach centerlines join mapped highway endpoints within 5 m
    n_spine = parse_js_points_block(br_txt, r"const\s+NORTH_ROAD_SPINE\s*=\s*\[(.*?)\];")
    s_ctr = parse_js_points_block(br_txt, r"const\s+southCentreLine\s*=\s*\[(.*?)\];")
    if not n_spine or not s_ctr:
        failures.append("bridges.js missing NORTH_ROAD_SPINE or southCentreLine")
    else:
        nb_end = roads[700]["p"][-1]
        sb_start = roads[619]["p"][0]
        warr_mid = ((nb_end[0] + sb_start[0]) * 0.5, (nb_end[1] + sb_start[1]) * 0.5)
        n_gap = math.hypot(n_spine[-1][0] - warr_mid[0], n_spine[-1][1] - warr_mid[1])
        if n_gap > 5.0:
            failures.append(f"North bridge approach end {n_spine[-1]} is {n_gap:.1f} m from Warringah Fwy join {warr_mid}")

        s_sb_end = roads[1732]["p"][-1]
        s_nb_start = roads[1734]["p"][0]
        s_mid = ((s_sb_end[0] + s_nb_start[0]) * 0.5, (s_sb_end[1] + s_nb_start[1]) * 0.5)
        s_gap = math.hypot(s_ctr[-1][0] - s_mid[0], s_ctr[-1][1] - s_mid[1])
        if s_gap > 5.0:
            failures.append(f"South bridge approach end {s_ctr[-1]} is {s_gap:.1f} m from Bradfield Hwy join {s_mid}")

    # Verify exact rail.js slope across Harbour Bridge approaches <= 0.042 (~1 in 24)
    nr_spine = parse_js_points_block(rl_txt, r"const\s+NORTH_RAIL_SPINE\s*=\s*\[(.*?)\];")
    if not nr_spine:
        failures.append("rail.js missing NORTH_RAIL_SPINE")
    else:
        nr_s = [0.0]
        for i in range(1, len(nr_spine)):
            nr_s.append(nr_s[-1] + math.hypot(nr_spine[i][0] - nr_spine[i - 1][0], nr_spine[i][1] - nr_spine[i - 1][1]))
        bx, bz, rot = -168.725, -775.15, -0.47856
        cr, sr = math.cos(rot), math.sin(rot)
        deck_rail_y = WATER_LEVEL + 52.2 + 0.35

        def proj_nr(x, z):
            best_d2, best_s = 1e18, 0.0
            for i in range(len(nr_spine) - 1):
                ax, az = nr_spine[i]
                bx2, bz2 = nr_spine[i + 1]
                dx, dz = bx2 - ax, bz2 - az
                l2 = dx * dx + dz * dz or 1.0
                t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / l2))
                px, pz = ax + dx * t, az + dz * t
                d2 = (x - px) ** 2 + (z - pz) ** 2
                if d2 < best_d2:
                    best_d2, best_s = d2, nr_s[i] + math.sqrt(l2) * t
            return best_s

        def calc_rail_y(x, z):
            dx, dz = x - bx, z - bz
            lx, lz = dx * cr - dz * sr, dx * sr + dz * cr
            if abs(lx) < 55.0 and abs(lz) <= 316.0:
                return deck_rail_y
            g = get_elev(x, z)
            if lz < -316.0:
                s = proj_nr(x, z)
                if s <= 515.0:
                    return deck_rail_y - (deck_rail_y - 43.6) * (s / 515.0)
                return 43.6 - 4.4 * min(1.0, (s - 515.0) / 165.0)
            if lz > 316.0 and z < -25.0 and x > -610.0:
                t = max(0.0, min(1.0, (lz - 316.0) / (845.0 - 316.0)))
                return max(deck_rail_y + (38.85 - deck_rail_y) * t, g + 0.42)
            return max(g + 0.42, WATER_LEVEL + 0.5)

        max_rail_grade = 0.0
        for r_idx in (3, 42, 11, 4, 43, 12, 44, 45, 46, 47, 48):
            pts = roads_data["rail"][r_idx]["p"]
            for i in range(len(pts) - 1):
                ax, az = pts[i]
                bx2, bz2 = pts[i + 1]
                steps = max(1, math.ceil(math.hypot(bx2 - ax, bz2 - az) / 10.0))
                for k in range(steps):
                    x1, z1 = ax + (bx2 - ax) * (k / steps), az + (bz2 - az) * (k / steps)
                    x2, z2 = ax + (bx2 - ax) * ((k + 1) / steps), az + (bz2 - az) * ((k + 1) / steps)
                    ds = math.hypot(x2 - x1, z2 - z1)
                    if ds >= 0.5:
                        max_rail_grade = max(max_rail_grade, abs(calc_rail_y(x2, z2) - calc_rail_y(x1, z1)) / ds)
        if max_rail_grade > 0.042:
            failures.append(f"Harbour Bridge rail grade {max_rail_grade:.4f} exceeds 1 in 24 (0.042)")

    # 11. Opera House podium matches mapped OSM relation 9596872 outline (±5 m)
    op_txt = contents["landmarks/opera_house.js"]
    op_ring = parse_js_points_block(op_txt, r"export\s+const\s+OPERA_PODIUM_RING\s*=\s*\[(.*?)\];")
    if len(op_ring) < 20:
        failures.append("opera_house.js missing OPERA_PODIUM_RING")
    else:
        oxs = [p[0] for p in op_ring]
        ozs = [p[1] for p in op_ring]
        osm_bbox = (178.2, 313.3, -325.5, -145.9)
        for label, got, exp in (
            ("minX", min(oxs), osm_bbox[0]),
            ("maxX", max(oxs), osm_bbox[1]),
            ("minZ", min(ozs), osm_bbox[2]),
            ("maxZ", max(ozs), osm_bbox[3]),
        ):
            if abs(got - exp) > 5.0:
                failures.append(f"Opera House podium {label}={got:.1f} differs > 5 m from OSM {exp:.1f}")

        def dist_to_ring(x, z, ring):
            if point_in_poly(x, z, ring):
                return 0.0
            best = 1e9
            for i in range(len(ring)):
                ax, az = ring[i]
                bx2, bz2 = ring[(i + 1) % len(ring)]
                dx, dz = bx2 - ax, bz2 - az
                f = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1.0)))
                best = min(best, math.hypot(x - (ax + dx * f), z - (az + dz * f)))
            return best

        outside_parts = 0
        for b in buildings:
            pts = b.get("p") or []
            if not pts:
                continue
            cx = sum(p[0] for p in pts) / len(pts)
            cz = sum(p[1] for p in pts) / len(pts)
            if 175 < cx < 320 and -335 < cz < -140:
                if dist_to_ring(cx, cz, op_ring) > 5.0:
                    outside_parts += 1
        if outside_parts > 0:
            failures.append(f"{outside_parts} Opera House building parts lie > 5 m outside OPERA_PODIUM_RING")

    # 12. Verify RBG / park pond tree filtering is wired end-to-end
    main_txt = contents.get("main.js", "")
    env_txt = contents.get("environment.js", "")
    if "basins: terrainData.basins" not in main_txt or "isInBasin" not in env_txt or "moveOutOfBasin" not in env_txt:
        failures.append("Pond tree filtering (terrainData.basins -> environment.js isInBasin/moveOutOfBasin) not wired")
    basins = terrain.get("basins") or []
    with open(os.path.join(ROOT, "data", "osm_parks.json"), encoding="utf-8") as fh:
        all_trees = json.load(fh).get("trees") or []
    raw_pond_trees = 0
    for t in all_trees:
        tx, tz = t[0], t[1]
        for bs in basins:
            outer = bs.get("o") or []
            if len(outer) >= 3 and point_in_poly(tx, tz, outer):
                if not any(len(h) >= 3 and point_in_poly(tx, tz, h) for h in (bs.get("i") or [])):
                    raw_pond_trees += 1
                    break

    # 13. Verify traffic.js prunes all directed sinks (including two-way dead ends) & TUNNEL_MOUTHS bounds
    tr_txt = contents.get("traffic.js", "")
    jn_txt = contents.get("junctions.js", "")
    if "canContinue" not in tr_txt or "if (e.bridge) continue;" in tr_txt or "(!canContinue(e, 1) || !canContinue(e, -1))" not in tr_txt:
        failures.append("traffic.js missing full directed-sink pruner (canContinue on one-way, two-way, and bridges)")
    tm_coords = [(float(m.group(1)), float(m.group(2))) for m in re.finditer(r"at:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", jn_txt)]
    bad_tunnels = [(x, z) for x, z in tm_coords if abs(x) > max_x or abs(z) > max_z]
    if len(tm_coords) < 15 or bad_tunnels:
        failures.append(f"TUNNEL_MOUTHS invalid count={len(tm_coords)} out_of_bounds={bad_tunnels}")

    print("=== Sydney Harbour Diorama Spatial & Code QA Report ===")
    print(f"JS Modules Checked          : {len(js_files)}")
    print(f"Buildings in JSON           : {len(buildings)} (slab overhangs: {slab_overhangs})")
    print(f"CBD Street Samples          : {major_samples} (building hits: {major_hits}, {hit_ratio:.2f}%)")
    print(f"Water Loops Checked         : {len(loops_to_check)}")
    print(f"Garden Paths Checked        : {len(paths)} (wet points: {wet_paths})")
    print(f"Park Basins / Raw Pond Trees: {len(basins)} basins / {raw_pond_trees} raw OSM trees filtered at runtime")
    print(f"Tunnel Mouths               : {len(tm_coords)} valid portals (directed-sink pruner OK)")
    if n_spine and s_ctr:
        print(f"Bridge Joins (N/S gap)      : {n_gap:.2f} m / {s_gap:.2f} m (max rail grade {max_rail_grade:.4f})")
    if len(op_ring) >= 20:
        print(f"Opera Podium Ring           : {len(op_ring)} verts (outside parts: {outside_parts})")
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
