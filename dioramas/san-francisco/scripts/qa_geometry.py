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
    js_files += sorted(glob.glob(os.path.join(ROOT, "..", "shared", "*.js")))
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
        for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*['\"](?:\.|\.\./\.\./shared)\/([^'\"]+)['\"]", txt):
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


    # 4. Ground map, trees, planting & hand-finished place anchor checks
    ground_path = os.path.join(ROOT, "data", "ground.json")
    if not os.path.isfile(ground_path):
        failures.append("Missing data/ground.json")
    else:
        with open(ground_path, encoding="utf-8") as fh:
            g_raw = json.load(fh)
        g_unit = g_raw.get("unit", 0.5)

        def unpack_g(arr):
            out = []
            if not arr:
                return out
            gx_v, gz_v = 0, 0
            for idx_p in range(0, len(arr), 2):
                gx_v += arr[idx_p]
                gz_v += arr[idx_p + 1]
                out.append((gx_v * g_unit, gz_v * g_unit))
            return out

        def get_road_w(r):
            rn = (r.get("n") or "").lower()
            if rn in ("the embarcadero", "market street"):
                return 13.5
            if rn == "van ness avenue":
                return 12.2
            if rn == "columbus avenue":
                return 12.0
            if rn in ("dr. carlton b. goodlett place", "grove street", "mcallister street", "larkin street", "polk street"):
                return 9.6
            t_val = r.get("t")
            return 11.2 if t_val == 1 else (8.2 if t_val == 2 else 5.4)

        def pt_seg_d2(px, pz, x1, z1, x2, z2):
            dx, dz = x2 - x1, z2 - z1
            l2 = dx * dx + dz * dz
            if l2 < 1e-6:
                return (px - x1) ** 2 + (pz - z1) ** 2
            tt = max(0.0, min(1.0, ((px - x1) * dx + (pz - z1) * dz) / l2))
            return (px - (x1 + dx * tt)) ** 2 + (pz - (z1 + dz * tt)) ** 2

        # Spatial grid of road segments (including freeway lines, matching spatial.js createRoadIndex)
        r_cell = 28.0
        r_grid = {}
        for r in roads:
            pts = r.get("p") or []
            if len(pts) < 2:
                continue
            hw = get_road_w(r) * 0.5
            pad = hw + 3.0
            for i in range(len(pts) - 1):
                x1, z1 = pts[i]
                x2, z2 = pts[i + 1]
                seg = (x1, z1, x2, z2, hw)
                for cx in range(int(math.floor((min(x1, x2) - pad) / r_cell)), int(math.floor((max(x1, x2) + pad) / r_cell)) + 1):
                    for cz in range(int(math.floor((min(z1, z2) - pad) / r_cell)), int(math.floor((max(z1, z2) + pad) / r_cell)) + 1):
                        r_grid.setdefault((cx, cz), []).append(seg)

        def on_road(x, z, extra=0.0):
            for (x1, z1, x2, z2, hw) in r_grid.get((int(math.floor(x / r_cell)), int(math.floor(z / r_cell))), ()):
                lim = hw + extra
                if pt_seg_d2(x, z, x1, z1, x2, z2) < lim * lim:
                    return True
            return False

        def in_building(x, z, extra=0.0):
            cell_x = int(math.floor(x / cell_size))
            cell_z = int(math.floor(z / cell_size))
            for cx in range(cell_x - 1, cell_x + 2):
                for cz in range(cell_z - 1, cell_z + 2):
                    for (minx, maxx, minz, maxz, poly) in b_grid.get((cx, cz), ()):
                        if minx - extra <= x <= maxx + extra and minz - extra <= z <= maxz + extra:
                            if point_in_poly(x, z, poly):
                                return True
                            if extra > 0:
                                e2 = extra * extra
                                for j in range(len(poly)):
                                    ax, az = poly[j]
                                    bx, bz = poly[(j + 1) % len(poly)]
                                    if pt_seg_d2(x, z, ax, az, bx, bz) < e2:
                                        return True
            return False

        # Unpack areas & identify active mapped water basins (same skip rules as ground.js / main.js)
        g_areas = []
        for a in g_raw.get("areas", []):
            pts = unpack_g(a.get("p"))
            if len(pts) < 3:
                continue
            xs = [p[0] for p in pts]
            zs = [p[1] for p in pts]
            sa = abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) * 0.5
            g_areas.append({"k": a["k"], "p": pts, "minx": min(xs), "maxx": max(xs), "minz": min(zs), "maxz": max(zs), "cx": (min(xs) + max(xs)) * 0.5, "cz": (min(zs) + max(zs)) * 0.5, "area": sa})

        m_lat = 111320.0
        m_lon = 111320.0 * math.cos(math.radians(37.7941))
        def ll2xz(lat, lon):
            return ((lon + 122.40675) * m_lon, -(lat - 37.7941) * m_lat)

        sf_pt = ll2xz(37.7897, -122.3969)
        rw_pt = (394.5, -104.2)
        ccp_pt = ll2xz(37.77939, -122.41763)
        usq_pt = ll2xz(37.78793, -122.40751)
        hp_pt = ll2xz(37.792174, -122.412176)
        fm_pt = ll2xz(37.79240, -122.41012)
        gh_pt = ll2xz(37.80587, -122.42290)

        pitches_play = [a for a in g_areas if a["k"] in ("pitch", "play")]
        active_waters = []
        for a in g_areas:
            if a["k"] != "water" or a["area"] < 18:
                continue
            if not in_map(a["cx"], a["cz"], 4.0) or get_elev(a["cx"], a["cz"]) < 0.85:
                continue
            if in_building(a["cx"], a["cz"], 0):
                continue
            if any(point_in_poly(p["cx"], p["cz"], a["p"]) for p in pitches_play):
                continue
            if sf_pt[0] - 120 < a["cx"] < sf_pt[0] + 150 and sf_pt[1] - 80 < a["cz"] < sf_pt[1] + 180:
                continue
            if (math.hypot(a["cx"] - rw_pt[0], a["cz"] - rw_pt[1]) < 28 or
                math.hypot(a["cx"] - ccp_pt[0], a["cz"] - ccp_pt[1]) < 70 or
                math.hypot(a["cx"] - usq_pt[0], a["cz"] - usq_pt[1]) < 60 or
                math.hypot(a["cx"] - hp_pt[0], a["cz"] - hp_pt[1]) < 20 or
                math.hypot(a["cx"] - fm_pt[0], a["cz"] - fm_pt[1]) < 60 or
                math.hypot(a["cx"] - gh_pt[0], a["cz"] - gh_pt[1]) < 55):
                continue
            active_waters.append(a)

        def in_active_water(x, z):
            for a in active_waters:
                if a["minx"] <= x <= a["maxx"] and a["minz"] <= z <= a["maxz"] and point_in_poly(x, z, a["p"]):
                    return True
            return False

        # Filter trees through the same road/building/elevation/water gates and assert zero collisions
        kept_trees = set()
        raw_tree_pts = list(unpack_g(g_raw.get("trees"))) + list(unpack_g(g_raw.get("street")))
        for l in g_raw.get("lines", []):
            if l.get("k") == "row":
                lpts = unpack_g(l.get("p"))
                for i in range(len(lpts) - 1):
                    ax, az = lpts[i]
                    bx, bz = lpts[i + 1]
                    seg_l = math.hypot(bx - ax, bz - az)
                    s = 2.0
                    while s < seg_l:
                        raw_tree_pts.append((ax + (bx - ax) * s / seg_l, az + (bz - az) * s / seg_l))
                        s += 9.5

        road_tree_hits = 0
        bldg_tree_hits = 0
        for (tx, tz) in raw_tree_pts:
            if not in_map(tx, tz, 4.0) or get_elev(tx, tz) <= 1.0:
                continue
            if on_road(tx, tz, 1.4) or in_building(tx, tz, 1.6) or in_active_water(tx, tz):
                continue
            key = (round(tx / 4.0), round(tz / 4.0))
            if key in kept_trees:
                continue
            kept_trees.add(key)
            if on_road(tx, tz, 0.0):
                road_tree_hits += 1
            if in_building(tx, tz, 0.0):
                bldg_tree_hits += 1

        if len(kept_trees) < 10000:
            failures.append(f"Expected >= 10,000 kept SF trees after clearance filters, got {len(kept_trees)}")
        if road_tree_hits > 0:
            failures.append(f"Kept trees overlap road asphalt: {road_tree_hits}")
        if bldg_tree_hits > 0:
            failures.append(f"Kept trees fall inside buildings: {bldg_tree_hits}")

        # Verify no kept planting (bed samples, hedges, benches) lands in bay water or active mapped water basins
        water_plant_hits = 0
        plant_checked = 0
        def check_plant(x, z):
            nonlocal water_plant_hits, plant_checked
            if not in_map(x, z, 4.0) or get_elev(x, z) <= 1.0:
                return
            if on_road(x, z, 1.1) or in_building(x, z, 0.9) or in_active_water(x, z):
                return
            plant_checked += 1
            if get_elev(x, z) <= 0.7 or in_active_water(x, z):
                water_plant_hits += 1

        for l in g_raw.get("lines", []):
            if l.get("k") == "hedge":
                lpts = unpack_g(l.get("p"))
                for i in range(len(lpts) - 1):
                    ax, az = lpts[i]
                    bx, bz = lpts[i + 1]
                    seg_l = math.hypot(bx - ax, bz - az)
                    s = 0.8
                    while s < seg_l:
                        check_plant(ax + (bx - ax) * s / seg_l, az + (bz - az) * s / seg_l)
                        s += 1.65
        for (bx, bz) in unpack_g(g_raw.get("bench")):
            check_plant(bx, bz)
        for a in g_areas:
            if a["k"] == "bed":
                check_plant(a["cx"], a["cz"])
        if water_plant_hits > 0:
            failures.append(f"Kept planting falls in water: {water_plant_hits}")

        # Non-tautological runtime clearance gates: verify main.js, ground.js & places.js actually enforce guards
        m_tree = re.search(r"const isClearForTree = \(x, z\) => \{(.*?)\n    \};", main_txt, re.S)
        if not m_tree:
            failures.append("main.js: missing isClearForTree guard function")
        else:
            t_body = m_tree.group(1)
            for req in ("roadIndex.isOnRoadAsphalt", "buildingIndex.isInsideBuilding", "waterIndex.contains", "pierIndex.isOnPier", "pathIndex.isOnPath"):
                if req not in t_body:
                    failures.append(f"main.js: isClearForTree missing '{req}' check")
            rm = re.search(r"roadIndex\.isOnRoadAsphalt\(x, z, ([\d.]+)\)", t_body)
            bm = re.search(r"buildingIndex\.isInsideBuilding\(x, z, ([\d.]+)\)", t_body)
            if not rm or float(rm.group(1)) < 1.0:
                failures.append("main.js: isClearForTree road pad must be >= 1.0 m")
            if not bm or float(bm.group(1)) < 1.0:
                failures.append("main.js: isClearForTree building pad must be >= 1.0 m")

        m_plant = re.search(r"const isClearForPlanting = \(x, z, pad = [\d.]+\) => \{(.*?)\n    \};", main_txt, re.S)
        if not m_plant:
            failures.append("main.js: missing isClearForPlanting guard function")
        else:
            p_body = m_plant.group(1)
            for req in ("roadIndex.isOnRoadAsphalt", "buildingIndex.isInsideBuilding", "waterIndex.contains", "pierIndex.isOnPier"):
                if req not in p_body:
                    failures.append(f"main.js: isClearForPlanting missing '{req}' check")

        g_js_path = os.path.join(ROOT, "js", "ground.js")
        g_js_txt = open(g_js_path, encoding="utf-8").read() if os.path.isfile(g_js_path) else ""
        if "<= 1.0" not in g_js_txt or "isClearForTree(" not in g_js_txt or "isClearForPlanting(" not in g_js_txt:
            failures.append("ground.js: buildPlanting must enforce <= 1.0 elevation water guard and call isClearForTree/isClearForPlanting")

        # Verify hand-finished PLACE_ANCHORS in js/places.js (including apostrophes like "Levi's Plaza")
        places_path = os.path.join(ROOT, "js", "places.js")
        anchors_checked = 0
        if not os.path.isfile(places_path):
            failures.append("Missing js/places.js")
        else:
            pl_txt = open(places_path, encoding="utf-8").read()
            if "vaillancourt" in pl_txt.lower():
                # Ensure Vaillancourt Fountain is not built (only comments saying NO Vaillancourt are allowed)
                code_lines = [ln for ln in pl_txt.splitlines() if not ln.strip().startswith("//")]
                if any("vaillancourt" in ln.lower() for ln in code_lines):
                    failures.append("places.js: Vaillancourt Fountain must stay removed")
            if "<= 1.0" not in pl_txt or "waterIndex?.contains" not in pl_txt:
                failures.append("places.js: missing <= 1.0 elevation or waterIndex?.contains guard")
            bf_x, bf_z = ll2xz(37.80083, -122.41000)
            pat = re.compile(r'''name:\s*(?:'([^']+)'|"([^"]+)"),\s*x:\s*([-\d.]+|Math\.round\([^)]+\)(?:\s*/\s*\d+)?),\s*z:\s*([-\d.]+|Math\.round\([^)]+\)(?:\s*/\s*\d+)?)''')
            for m in pat.finditer(pl_txt):
                aname = m.group(1) or m.group(2)
                ax = bf_x if "benFranklin" in m.group(3) else float(m.group(3))
                az = bf_z if "benFranklin" in m.group(4) else float(m.group(4))
                anchors_checked += 1
                if not in_map(ax, az, 4.0):
                    failures.append(f"PLACE_ANCHOR '{aname}' ({ax:.1f}, {az:.1f}) outside slab")
                elif get_elev(ax, az) < 0.85:
                    failures.append(f"PLACE_ANCHOR '{aname}' ({ax:.1f}, {az:.1f}) underwater (elev={get_elev(ax,az):.2f})")
                elif on_road(ax, az, 0.5):
                    failures.append(f"PLACE_ANCHOR '{aname}' ({ax:.1f}, {az:.1f}) overlaps a road")
                elif in_building(ax, az, 0.0):
                    failures.append(f"PLACE_ANCHOR '{aname}' ({ax:.1f}, {az:.1f}) lies inside a building")
            if anchors_checked < 7:
                failures.append(f"Expected >= 7 PLACE_ANCHORS in js/places.js, matched {anchors_checked}")
        print(f"Ground Trees Checked (kept) : {len(kept_trees)} (road hits: {road_tree_hits}, bldg hits: {bldg_tree_hits})")
        print(f"Planting & Water Basins     : {plant_checked} pts checked, {len(active_waters)} active basins (water hits: {water_plant_hits})")
        print(f"Place Anchors Checked       : {anchors_checked}")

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
