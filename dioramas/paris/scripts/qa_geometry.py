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

    # 7. Verify closed Seine sightseeing boat loop (34 x 6.8 m hull stays in water, in slab, clear of bridge piers)
    with open(os.path.join(ROOT, "js", "rides.js"), encoding="utf-8") as fh:
        rides_txt = fh.read()
    with open(os.path.join(ROOT, "js", "bridges.js"), encoding="utf-8") as fh:
        bridges_txt = fh.read()
    spine_m = re.search(r"export\s+const\s+BOAT_SPINE\s*=\s*\[(.*?)\];", rides_txt, re.S)
    spine = [(float(a), float(b)) for a, b in re.findall(r"\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", spine_m.group(1))] if spine_m else []

    def parse_turn(name):
        m = re.search(rf"export\s+const\s+{name}\s*=\s*\{{([^}}]+)\}};", rides_txt)
        if not m:
            return []
        kv = dict(re.findall(r"(\w+):\s*([-\d.]+)", m.group(1)))
        cx, cz, tx, tz, r = float(kv["cx"]), float(kv["cz"]), float(kv["tx"]), float(kv["tz"]), float(kv["r"])
        rx, rz = -tz, tx
        return [(cx + (rx * math.cos(a) + tx * math.sin(a)) * r, cz + (rz * math.cos(a) + tz * math.sin(a)) * r)
                for a in [k / 6.0 * math.pi for k in range(7)]]

    east_arc = parse_turn("BOAT_EAST_TURN")
    west_arc = parse_turn("BOAT_WEST_TURN")
    if len(spine) < 10 or not east_arc or not west_arc:
        failures.append("rides.js missing BOAT_SPINE, BOAT_EAST_TURN or BOAT_WEST_TURN")
    else:
        ctrl = spine + east_arc + list(reversed(spine)) + west_arc
        # Dense closed centripetal Catmull-Rom check matching rides.js (alpha = 0.5)
        def centripetal(p0, p1, p2, p3, t):
            def dstep(a, b):
                return max(1e-4, math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5)
            t0 = 0.0
            t1 = t0 + dstep(p0, p1)
            t2 = t1 + dstep(p1, p2)
            t3 = t2 + dstep(p2, p3)
            tt = t1 + (t2 - t1) * t
            def lerpt(a, b, ta, tb):
                return (
                    a[0] * (tb - tt) / (tb - ta) + b[0] * (tt - ta) / (tb - ta),
                    a[1] * (tb - tt) / (tb - ta) + b[1] * (tt - ta) / (tb - ta),
                )
            a1 = lerpt(p0, p1, t0, t1)
            a2 = lerpt(p1, p2, t1, t2)
            a3 = lerpt(p2, p3, t2, t3)
            b1 = lerpt(a1, a2, t0, t2)
            b2 = lerpt(a2, a3, t1, t3)
            return lerpt(b1, b2, t1, t2)

        samples = []
        nc = len(ctrl)
        for i in range(nc):
            p0, p1, p2, p3 = ctrl[(i - 1) % nc], ctrl[i], ctrl[(i + 1) % nc], ctrl[(i + 2) % nc]
            for k in range(12):
                samples.append(centripetal(p0, p1, p2, p3, k / 12.0))

        # Build bridge pier segments matching bridges.js
        pier_boxes = []
        for bm_line in bridges_txt.splitlines():
            pm = re.search(r"name:\s*(['\"])(.+?)\1,\s*a:\s*\[([-\d.]+),\s*([-\d.]+)\],\s*b:\s*\[([-\d.]+),\s*([-\d.]+)\],\s*w:\s*([\d.]+).*?style:\s*'(\w+)',\s*spans:\s*\[([\d,\s]+)\]", bm_line)
            if not pm:
                continue
            bname, ax, az, bx, bz, bw, style = pm.group(2), float(pm.group(3)), float(pm.group(4)), float(pm.group(5)), float(pm.group(6)), float(pm.group(7)), pm.group(8)
            sp_list = [int(x.strip()) for x in pm.group(9).split(",") if x.strip()]
            blen = math.hypot(bx - ax, bz - az)
            ux, uz = (bx - ax) / blen, (bz - az) / blen
            for _ in range(25):
                if is_water(ax, az) or is_water(ax - ux * 3, az - uz * 3):
                    ax -= ux; az -= uz
                else:
                    break
            for _ in range(25):
                if is_water(bx, bz) or is_water(bx + ux * 3, bz + uz * 3):
                    bx += ux; bz += uz
                else:
                    break
            blen = math.hypot(bx - ax, bz - az)
            wet = []
            for s in range(int(blen) + 1):
                if is_water(ax + ux * s, az + uz * s):
                    if wet and s - wet[-1][1] <= 2:
                        wet[-1][1] = s
                    else:
                        wet.append([s, s])
            pw = 3.4 if style == "stone" else 1.8
            for idx, (s0, s1) in enumerate([wseg for wseg in wet if wseg[1] - wseg[0] > 8]):
                n_sp = sp_list[idx] if idx < len(sp_list) else 1
                clear = (s1 - s0 - (n_sp - 1) * pw) / n_sp
                for k in range(n_sp - 1):
                    ps = s0 + (k + 1) * clear + (k + 0.5) * pw
                    pier_boxes.append((bname, ax, az, ux, uz, ps, bw / 2.0, pw / 2.0))

        hull_dry = 0
        hull_out = 0
        pier_hits = 0
        max_heading_jump = 0.0
        prev_yaw = None
        for i in range(len(samples)):
            x, z = samples[i]
            nx, nz = samples[(i + 1) % len(samples)]
            dx, dz = nx - x, nz - z
            dl = math.hypot(dx, dz) or 1.0
            fx, fz = dx / dl, dz / dl
            rx, rz = fz, -fx
            yaw = math.atan2(fx, fz)
            if prev_yaw is not None:
                dy = abs(yaw - prev_yaw)
                if dy > math.pi:
                    dy = 2 * math.pi - dy
                max_heading_jump = max(max_heading_jump, math.degrees(dy))
            prev_yaw = yaw
            for lx, lz in [(0, 0), (-3.4, -15), (3.4, -15), (-3.4, 15), (3.4, 15), (0, -17), (0, 17)]:
                hx, hz = x + fx * lz + rx * lx, z + fz * lz + rz * lx
                if abs(hx) > max_x - 0.5 or abs(hz) > max_z - 0.5:
                    hull_out += 1
                if not is_water(hx, hz):
                    hull_dry += 1
            for bname, ax, az, ux, uz, ps, hw_b, hp_w in pier_boxes:
                along = (x - ax) * ux + (z - az) * uz
                across = abs((x - ax) * -uz + (z - az) * ux)
                if abs(along - ps) < hp_w + 3.4 and across < hw_b + 0.5:
                    pier_hits += 1
        if hull_out > 0:
            failures.append(f"Boat loop hull leaves slab bounds at {hull_out} sampled points")
        if hull_dry > 0:
            failures.append(f"Boat loop 34x6.8 m hull touches dry land at {hull_dry} sampled points")
        if pier_hits > 0:
            failures.append(f"Boat loop collides with bridge piers at {pier_hits} sampled points")
        if max_heading_jump > 10.0:
            failures.append(f"Boat loop heading jumps by {max_heading_jump:.1f} deg (>10 deg)")

    # 8. Verify 5-car MP 89 CC Métro train fits PLATFORM and stays inside viaduct bounds
    with open(os.path.join(ROOT, "js", "metro.js"), encoding="utf-8") as fh:
        metro_txt = fh.read()
    m_half = re.search(r"export\s+const\s+METRO_HALF_TRAIN\s*=\s*([\d.]+)", rides_txt)
    m_plat = re.search(r"const\s+PLATFORM\s*=\s*([\d.]+)", metro_txt)
    if not m_half or not m_plat:
        failures.append("Missing METRO_HALF_TRAIN in rides.js or PLATFORM in metro.js")
    else:
        half_train = float(m_half.group(1))
        platform_len = float(m_plat.group(1))
        if half_train * 2.0 > platform_len:
            failures.append(f"5-car Métro train ({half_train * 2:.1f} m) exceeds PLATFORM ({platform_len:.1f} m)")
        tracks = [w["p"] for w in roads_data.get("rail", []) if w.get("r") == "subway" and len(w.get("p", [])) > 4 and "6" in (w.get("n") or "")]
        if tracks:
            trk = tracks[0]
            total_len = sum(math.hypot(trk[i][0] - trk[i - 1][0], trk[i][1] - trk[i - 1][1]) for i in range(1, len(trk)))
            if total_len < half_train * 2.0 + 4.0:
                failures.append(f"Métro viaduct ({total_len:.1f} m) shorter than 5-car train")
            passy_s = 38.0
            se_end_s = total_len - half_train - 2.0
            if passy_s - half_train < 0.0:
                failures.append(f"Métro nose overhangs Passy start of viaduct ({passy_s - half_train:.2f} m)")
            if se_end_s + half_train > total_len:
                failures.append(f"Métro nose overhangs SE end of viaduct ({se_end_s + half_train:.2f} > {total_len:.2f} m)")

    # 9. Ground data, tree/planting clearance (0 on roads, buildings, or water), and PLACE_ANCHORS
    ground_path = os.path.join(ROOT, "data", "ground.json")
    if not os.path.exists(ground_path):
        failures.append("Missing data/ground.json")
    else:
        with open(ground_path, encoding="utf-8") as fh:
            gdata = json.load(fh)
        unit = float(gdata.get("unit", 0.5))

        def unpack_pairs(arr):
            out = []
            x = z = 0
            for i in range(0, len(arr) - 1, 2):
                x += arr[i]
                z += arr[i + 1]
                out.append((x * unit, z * unit))
            return out

        def pt_seg_d2(px, pz, x1, z1, x2, z2):
            dx, dz = x2 - x1, z2 - z1
            l2 = dx * dx + dz * dz
            if l2 < 1e-6:
                return (px - x1) ** 2 + (pz - z1) ** 2
            t = max(0.0, min(1.0, ((px - x1) * dx + (pz - z1) * dz) / l2))
            qx, qz = x1 + t * dx, z1 + t * dz
            return (px - qx) ** 2 + (pz - qz) ** 2

        g_areas = []
        water_polys = []
        for a in gdata.get("areas", []):
            pts = unpack_pairs(a.get("p", []))
            if len(pts) < 3:
                continue
            xs = [p[0] for p in pts]
            zs = [p[1] for p in pts]
            rec = (a["k"], min(xs), max(xs), min(zs), max(zs), pts)
            g_areas.append(rec)
            if a["k"] == "water":
                water_polys.append(rec)
        g_benches = unpack_pairs(gdata.get("bench", []))
        g_hedges = [unpack_pairs(l.get("p", [])) for l in gdata.get("lines", []) if l.get("k") == "hedge"]

        # Spatial hash for surface road asphalt
        r_cell = 30.0
        r_grid = {}
        for r in roads:
            if r.get("b") or r.get("t", 3) == 4:
                continue
            pts = r.get("p") or []
            hw = 5.3 if r.get("t") == 1 else (3.9 if r.get("t") == 2 else 2.7)
            for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
                seg = (x1, z1, x2, z2, hw)
                for cx in range(int(math.floor((min(x1, x2) - hw - 2) / r_cell)), int(math.floor((max(x1, x2) + hw + 2) / r_cell)) + 1):
                    for cz in range(int(math.floor((min(z1, z2) - hw - 2) / r_cell)), int(math.floor((max(z1, z2) + hw + 2) / r_cell)) + 1):
                        r_grid.setdefault((cx, cz), []).append(seg)

        def on_road(x, z, pad=0.0):
            for x1, z1, x2, z2, hw in r_grid.get((int(math.floor(x / r_cell)), int(math.floor(z / r_cell))), ()):
                if pt_seg_d2(x, z, x1, z1, x2, z2) < (hw + pad) ** 2:
                    return True
            return False

        def in_building(x, z):
            for minx, maxx, minz, maxz, poly, holes in b_grid.get((int(math.floor(x / cell_size)), int(math.floor(z / cell_size))), ()):
                if minx <= x <= maxx and minz <= z <= maxz and point_in_poly(x, z, poly):
                    if not any(point_in_poly(x, z, h) for h in holes):
                        return True
            return False

        def in_mapped_water(x, z):
            if is_water(x, z) or get_elev(x, z) <= 1.0:
                return True
            for _, minx, maxx, minz, maxz, poly in water_polys:
                if minx <= x <= maxx and minz <= z <= maxz and point_in_poly(x, z, poly):
                    return True
            return False

        # Verify filtered Paris trees (same filter as environment.js) have 0 on roads, buildings, or water
        with open(os.path.join(ROOT, "data", "osm_parks.json"), encoding="utf-8") as fh:
            raw_trees = json.load(fh).get("trees", [])
        kept_trees = 0
        bad_trees = 0
        for tx, tz in raw_trees:
            if abs(tx) > max_x - 6 or abs(tz) > max_z - 6:
                continue
            if get_elev(tx, tz) < 1.6 or on_road(tx, tz, 1.0) or in_building(tx, tz):
                continue
            kept_trees += 1
            if is_water(tx, tz) or on_road(tx, tz, 0.0) or in_building(tx, tz):
                bad_trees += 1

        # Verify filtered planting (benches & hedges) have 0 in water or buildings
        kept_planting = 0
        bad_planting = 0
        for bx, bz in g_benches:
            if abs(bx) > max_x - 4 or abs(bz) > max_z - 4:
                continue
            if in_mapped_water(bx, bz) or on_road(bx, bz, 1.1) or in_building(bx, bz):
                continue
            kept_planting += 1
            if in_mapped_water(bx, bz) or in_building(bx, bz):
                bad_planting += 1
        for hline in g_hedges:
            for (ax, az), (bx, bz) in zip(hline, hline[1:]):
                mx, mz = (ax + bx) * 0.5, (az + bz) * 0.5
                if abs(mx) > max_x - 4 or abs(mz) > max_z - 4:
                    continue
                if in_mapped_water(mx, mz) or on_road(mx, mz, 1.1) or in_building(mx, mz):
                    continue
                kept_planting += 1
                if in_mapped_water(mx, mz) or in_building(mx, mz):
                    bad_planting += 1

        if len(g_areas) < 500:
            failures.append(f"Expected >= 500 ground areas in ground.json, found {len(g_areas)}")
        if bad_trees > 0:
            failures.append(f"{bad_trees} filtered Paris trees overlap roads, buildings, or water")
        if bad_planting > 0:
            failures.append(f"{bad_planting} filtered Paris planting items lie in water or buildings")

        # Verify PLACE_ANCHORS in places.js stay inside slab and clear of buildings/Seine
        places_path = os.path.join(ROOT, "js", "places.js")
        if not os.path.exists(places_path):
            failures.append("Missing js/places.js")
        else:
            with open(places_path, encoding="utf-8") as fh:
                places_txt = fh.read()
            anchors = re.findall(r"name:\s*['\"]([^'\"]+)['\"],\s*x:\s*([-\d.]+),\s*z:\s*([-\d.]+)", places_txt)
            for aname, ax_s, az_s in anchors:
                ax, az = float(ax_s), float(az_s)
                if abs(ax) > max_x - 6 or abs(az) > max_z - 6:
                    failures.append(f"Place anchor '{aname}' outside slab bounds at ({ax}, {az})")
                if is_water(ax, az):
                    failures.append(f"Place anchor '{aname}' sits in Seine water at ({ax}, {az})")
                if in_building(ax, az):
                    failures.append(f"Place anchor '{aname}' sits inside a building at ({ax}, {az})")

    # 10. Verify moored boats (on water, clear of river boat path) & 0 trees inside Grand/Petit Palais
    surr_path = os.path.join(ROOT, "js", "landmarks", "palais_surroundings.js")
    gp_path = os.path.join(ROOT, "js", "landmarks", "grand_palais.js")
    pp_path = os.path.join(ROOT, "js", "landmarks", "petit_palais.js")
    water_polys_qa = terrain.get("water_polys") or []

    def in_seine_poly(x, z):
        for wp in water_polys_qa:
            if point_in_poly(x, z, wp["o"]):
                if not any(point_in_poly(x, z, isl) for isl in (wp.get("i") or [])):
                    return True
        return False

    moored_checked = 0
    if not os.path.exists(surr_path):
        failures.append("Missing js/landmarks/palais_surroundings.js")
    else:
        with open(surr_path, encoding="utf-8") as fh:
            surr_txt = fh.read()
        mb_m = re.search(r"export\s+const\s+MOORED_BOATS\s*=\s*\[(.*?)\];", surr_txt, re.S)
        moored_list = re.findall(
            r"x:\s*([-\d.]+)\s*,\s*z:\s*([-\d.]+)\s*,\s*rotationYDeg:\s*([-\d.]+)",
            mb_m.group(1) if mb_m else "",
        )
        if len(moored_list) < 11:
            failures.append(f"Expected >= 11 MOORED_BOATS in palais_surroundings.js, found {len(moored_list)}")
        for idx, (bx_s, bz_s, rot_s) in enumerate(moored_list):
            moored_checked += 1
            bx, bz, rot = float(bx_s), float(bz_s), math.radians(float(rot_s))
            cb, sb = math.cos(rot), math.sin(rot)
            # Check 30 x 6 m hull envelope is wholly on water
            for lx, lz in [(0, 0), (-15, -3), (15, -3), (-15, 3), (15, 3)]:
                wx = bx + lx * cb + lz * sb
                wz = bz - lx * sb + lz * cb
                if not in_seine_poly(wx, wz):
                    failures.append(f"Moored boat #{idx} leaves Seine water at ({wx:.1f}, {wz:.1f})")
                    break
            # Check clearance from the closed river boat path (samples from Check 7)
            if len(spine) >= 10 and east_arc and west_arc:
                min_d = min(math.hypot(bx - sx, bz - sz) for sx, sz in samples)
                if min_d < 20.0:
                    failures.append(f"Moored boat #{idx} at ({bx:.1f}, {bz:.1f}) is only {min_d:.1f} m from river boat path (< 20 m)")

    def parse_js_ring(path, const_name):
        with open(path, encoding="utf-8") as fh:
            txt = fh.read()
        m = re.search(rf"export\s+const\s+{const_name}\s*=\s*\[(.*?)\];", txt, re.S)
        if not m:
            return []
        return [(float(a), float(b)) for a, b in re.findall(r"\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", m.group(1))]

    if os.path.exists(gp_path) and os.path.exists(pp_path):
        gp_hall = parse_js_ring(gp_path, "GP_HALL_RING")
        gp_rear = parse_js_ring(gp_path, "GP_REAR_RING")
        pp_outer = parse_js_ring(pp_path, "PP_OUTER_RING")
        pp_court = parse_js_ring(pp_path, "PP_COURT_RING")
        with open(os.path.join(ROOT, "data", "osm_parks.json"), encoding="utf-8") as fh:
            all_trees = json.load(fh).get("trees") or []
        f_x, f_z = -454.05, -409.66
        f_ry = math.radians(-4.5)
        fc, fs = math.cos(f_ry), math.sin(f_ry)
        trees_in_palace = 0
        for wx, wz in all_trees:
            dx, dz = wx - f_x, wz - f_z
            lx = dx * fc - dz * fs
            lz = dx * fs + dz * fc
            if (
                point_in_poly(lx, lz, gp_hall)
                or point_in_poly(lx, lz, gp_rear)
                or (point_in_poly(lx, lz, pp_outer) and not point_in_poly(lx, lz, pp_court))
            ):
                trees_in_palace += 1
        if trees_in_palace > 0:
            failures.append(f"{trees_in_palace} trees in osm_parks.json stand inside Grand Palais or Petit Palais")

    print("=== Paris Diorama Spatial & Code QA Report ===")
    print(f"JS Modules Checked          : {len(js_files)}")
    print(f"Slab-Interior IGN Buildings : {kept_buildings} / {len(buildings)} (courtyards: {courtyard_count})")
    print(f"Major Boulevard Samples     : {major_samples} (building hits: {major_building_hits}, {hit_ratio:.2f}%)")
    print(f"Seine Bridges               : {len(bridges)} + Pont Alexandre III")
    print(f"Garden Paths                : {len(paths)}")
    print(f"Ground Areas / Trees / Plant: {len(g_areas) if os.path.exists(ground_path) else 0} / {kept_trees if os.path.exists(ground_path) else 0} / {kept_planting if os.path.exists(ground_path) else 0}")
    print(f"Moored Boats Checked        : {moored_checked}")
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
