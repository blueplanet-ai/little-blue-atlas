import * as THREE from 'three';
import { BAY_BRIDGE, LANDMARKS, latLonToXZ } from './config.js';
import { fromEdge } from './slab.js';
import { isTouch } from './device.js';

/**
 * Finding things: click a building or a vehicle to see what it is, or search for a street, place or address.
 * What you pick is outlined in the model. Addresses, years and uses come from San Francisco's open data
 * (data/building_info.json, made by scripts/build_building_info.py) and load the first time they are needed.
 */

const ACCENT = 0xe0532f;
const USES = {
  'Commercial Retail': 'Shops', 'Commercial Office': 'Offices', 'Commercial Hotel': 'Hotel', Industrial: 'Industrial',
  'Multi-Family Residential': 'Homes', 'Single Family Residential': 'Homes', 'Miscellaneous/Mixed-Use': 'Mixed use', Government: 'Government',
};
// Where the map gives no height the download fills in one of these (scripts/fetch_sf_data.py), so they are not shown as fact
const GUESSED_HEIGHTS = new Set([13.5, 12.5, 26, 8.5]);
const MAX_RESULTS = 8;

const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const inside = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const within = (x, z, b) => inside(x, z, b.p) && !(b.i || []).some((yard) => inside(x, z, yard));

export function initExplore({
  camera, scene, renderer, controller, transit, terrain, buildings, landmarks, buildingsData, roadsData, parksData, getElevation,
  goToLandmark, beforeOpen, onLayout, startRide, endRide, say,
}) {
  const card = document.getElementById('place-card');
  const cardTitle = document.getElementById('place-title');
  const cardText = document.getElementById('place-text');
  const cardFacts = document.getElementById('place-facts');
  const cardSource = document.getElementById('place-source');
  const btnRide = document.getElementById('btn-place-ride');
  const panel = document.getElementById('search-panel');
  const input = document.getElementById('search-input');
  const list = document.getElementById('search-results');
  const btnSearch = document.getElementById('btn-search');

  const list3D = buildingsData.buildings;
  const spots = LANDMARKS.map((lm, i) => ({ ...latLonToXZ(lm.lat, lm.lon), lm, i, reach: lm.id === 'pier-39' ? 190 : lm.id === 'oracle-park' ? 150 : 60 }));

  const [deckA, deckB] = [BAY_BRIDGE.west, BAY_BRIDGE.east].map(([lat, lon]) => latLonToXZ(lat, lon));
  /** From a point to a landmark; the bridge is long, so it is measured to its deck. */
  function gapTo(s, p) {
    if (s.lm.id !== 'bay-bridge') return Math.hypot(s.x - p.x, s.z - p.z);
    const [dx, dz] = [deckB.x - deckA.x, deckB.z - deckA.z];
    const t = THREE.MathUtils.clamp(((p.x - deckA.x) * dx + (p.z - deckA.z) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(deckA.x + dx * t - p.x, deckA.z + dz * t - p.z);
  }

  let info = null;
  let infoAsked = null;
  function loadInfo() {
    infoAsked ||= fetch('./data/building_info.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { info = data; })
      .catch(() => { infoAsked = null; }); // the card still has a name and height; try again next time
    return infoAsked;
  }

  // ---- What is selected, drawn in the model ----

  const marker = new THREE.Group();
  marker.name = 'Selection';
  scene.add(marker);
  const lineMat = new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, toneMapped: false, fog: false });
  const shellMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const streetMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false });

  function clearMarker() {
    for (const child of [...marker.children]) {
      child.geometry.dispose();
      marker.remove(child);
    }
  }

  const heightsOf = (index) => {
    const built = buildings.extents.get(index);
    if (built) return built;
    const ring = list3D[index].p;
    const ground = Math.min(...ring.map(([x, z]) => getElevation(x, z)));
    return { bottom: ground, top: ground + list3D[index].h };
  };

  function outline(index) {
    clearMarker();
    const { p, i: yards = [] } = list3D[index];
    const { bottom, top } = heightsOf(index);
    const lines = [];
    const walls = [];
    for (const ring of [p, ...yards]) {
      ring.forEach(([x1, z1], i) => {
        const [x2, z2] = ring[(i + 1) % ring.length];
        const y0 = Math.max(bottom, 0.5);
        lines.push(x1, top, z1, x2, top, z2, x1, y0, z1, x2, y0, z2, x1, y0, z1, x1, top, z1);
        walls.push(x1, y0, z1, x2, y0, z2, x2, top, z2, x1, y0, z1, x2, top, z2, x1, top, z1);
      });
    }
    const flat = (ring) => ring.map(([x, z]) => new THREE.Vector2(x, z));
    const corners = [p, ...yards].flat();
    for (const tri of THREE.ShapeUtils.triangulateShape(flat(p), yards.map(flat))) for (const k of tri) walls.push(corners[k][0], top + 0.1, corners[k][1]);
    const add = (Kind, mat, points) => {
      const mesh = new Kind(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), mat);
      mesh.renderOrder = 20;
      marker.add(mesh);
    };
    add(THREE.Mesh, shellMat, walls);
    add(THREE.LineSegments, lineMat, lines);
  }

  /** Paints a street, or the edge of a park or pier. */
  function trace(lines, width) {
    clearMarker();
    const points = [];
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const [x1, z1] = line[i - 1];
        const [x2, z2] = line[i];
        const l = Math.hypot(x2 - x1, z2 - z1);
        if (l < 0.1) continue;
        const nx = (-(z2 - z1) / l) * (width / 2);
        const nz = ((x2 - x1) / l) * (width / 2);
        const steps = Math.max(1, Math.ceil(l / 12));
        for (let s = 0; s < steps; s++) {
          const [ax, az, bx, bz] = [s / steps, (s + 1) / steps].flatMap((t) => [x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
          const ay = Math.max(2.4, getElevation(ax, az)) + 1.4;
          const by = Math.max(2.4, getElevation(bx, bz)) + 1.4;
          points.push(ax + nx, ay, az + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx + nx, by, bz + nz, ax - nx, ay, az - nz, bx - nx, by, bz - nz);
        }
      }
    }
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), streetMat);
    mesh.renderOrder = 20;
    marker.add(mesh);
  }

  // ---- The card ----

  let shown = null; // what the card is about, so slow data cannot fill in the wrong card

  function closeCard() {
    shown = null;
    card.classList.add('hidden');
    clearMarker();
    onLayout();
  }

  function openCard({ title, text = '', facts = [], source = '', ride = null }) {
    beforeOpen();
    closeSearch();
    cardTitle.textContent = title;
    cardText.textContent = text;
    cardText.classList.toggle('hidden', !text);
    cardFacts.replaceChildren(...facts.flatMap(([name, value]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      return [dt, dd];
    }));
    cardFacts.classList.toggle('hidden', !facts.length);
    cardSource.textContent = source;
    cardSource.classList.toggle('hidden', !source);
    btnRide.classList.toggle('hidden', !ride);
    btnRide.onclick = ride ? () => { closeCard(); ride(); } : null;
    card.classList.remove('hidden');
    onLayout();
  }

  const hostLandmark = (index) => {
    const name = list3D[index].n;
    return name ? LANDMARKS.find((lm) => plain(lm.name) === plain(name)) : null;
  };

  function showBuilding(index) {
    const token = {};
    shown = token;
    outline(index);
    const b = list3D[index];
    const fill = () => {
      const lm = hostLandmark(index);
      if (lm) {
        openCard({ title: lm.name, text: lm.desc });
      } else {
        const [number = 0, street = -1, year = 0, use = -1] = info?.b[index] || [];
        const address = street >= 0 ? `${number} ${info.s[street]}` : '';
        const facts = [];
        if (b.n && address) facts.push(['Address', address]);
        if (year) facts.push(['Built', String(year)]);
        if (!GUESSED_HEIGHTS.has(b.h)) facts.push(['Height', `About ${Math.round(b.h)} m`]);
        if (USES[info?.u[use]]) facts.push(['Use', USES[info.u[use]]]);
        openCard({
          title: b.n || address || 'Building',
          facts,
          text: facts.length ? '' : 'The map has no more details about this building.',
          source: year || address ? 'Year, address and use are from city records and can be off.' : '',
        });
      }
      shown = token;
    };
    fill();
    if (!info) loadInfo().then(() => { if (shown === token && info) fill(); });
  }

  function showLandmark(spot) {
    clearMarker();
    openCard({ title: spot.lm.name, text: spot.lm.desc });
    shown = {};
  }

  function showVehicle(v) {
    clearMarker();
    openCard({ title: v.label, text: v.note, ride: () => { riding = v; startRide(v); } });
    shown = {};
  }

  // ---- Clicking the model ----

  const CELL = 40;
  const grid = new Map();
  list3D.forEach((b, i) => {
    if (!b.p || b.p.length < 3) return;
    const xs = b.p.map((p) => p[0]);
    const zs = b.p.map((p) => p[1]);
    for (let gx = Math.floor(Math.min(...xs) / CELL); gx <= Math.floor(Math.max(...xs) / CELL); gx++) {
      for (let gz = Math.floor(Math.min(...zs) / CELL); gz <= Math.floor(Math.max(...zs) / CELL); gz++) {
        const key = `${gx},${gz}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(i);
      }
    }
  });

  /** The building at a point on its wall or roof. Where outlines overlap, the lowest one that reaches the point. */
  function buildingAt(point, direction, builtOnly) {
    for (const push of [0.4, 1.2, -0.6, 2.5]) {
      const x = point.x + direction.x * push;
      const z = point.z + direction.z * push;
      const found = (grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || [])
        .filter((i) => (!builtOnly || buildings.extents.has(i)) && within(x, z, list3D[i]))
        .sort((a, b) => heightsOf(a).top - heightsOf(b).top);
      if (found.length) return found.find((i) => heightsOf(i).top > point.y - 2.5) ?? found.at(-1);
    }
    return -1;
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const spot = new THREE.Vector3();
  const targets = [terrain, buildings.group, landmarks.group];

  function pick(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(targets, true).find((h) => h.object.visible);
    const wall = hit ? hit.distance : Infinity;

    // Vehicles are small, so near is enough
    let best = null;
    let bestPx = isTouch ? 26 : 16;
    for (const v of transit.vehicles) {
      if (!v.isOut()) continue;
      spot.copy(v.object.position);
      spot.y += v.middle;
      const d = spot.distanceTo(camera.position);
      if (d > 1400 || d > wall + 12) continue;
      spot.project(camera);
      if (spot.z > 1) continue;
      const px = Math.hypot(((spot.x - ndc.x) * rect.width) / 2, ((spot.y - ndc.y) * rect.height) / 2);
      if (px < bestPx) { bestPx = px; best = v; }
    }
    if (best) return showVehicle(best);
    if (!hit || hit.object === terrain) return closeCard();

    let onLandmark = false;
    for (let o = hit.object; o; o = o.parent) if (o === landmarks.group) onLandmark = true;
    const index = buildingAt(hit.point, raycaster.ray.direction, !onLandmark);
    if (!onLandmark) return index >= 0 ? showBuilding(index) : closeCard();
    const near = spots
      .map((s) => ({ s, d: gapTo(s, hit.point) }))
      .filter(({ s, d }) => d < s.reach)
      .sort((a, b) => a.d - b.d)[0];
    if (index >= 0 && list3D[index].n && near?.s.lm.id !== 'pier-39') return showBuilding(index);
    if (near) return showLandmark(near.s);
    return index >= 0 ? showBuilding(index) : closeCard();
  }

  // A click is a press that does not move. Drags turn the model and leave the card alone
  let press = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    closeSearch();
    press = press || !e.isPrimary || e.button !== 0 ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
  });
  renderer.domElement.addEventListener('pointercancel', () => { press = null; });
  window.addEventListener('pointerup', (e) => {
    const p = press;
    press = null;
    if (!p || p.id !== e.pointerId || e.target !== renderer.domElement) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6 || performance.now() - p.at > 500) return;
    if (controller.getMode() !== 'follow') pick(e.clientX, e.clientY);
  });

  // ---- Riding along with a vehicle ----

  let riding = null;
  const last = new THREE.Vector3();
  let lastSet = false;
  function update() {
    if (!riding) return;
    if (controller.getMode() !== 'follow') {
      riding.keep?.(false);
      riding = null;
      lastSet = false;
      return;
    }
    // Streets end at the edge of the model, and the vehicle comes back in somewhere else
    if (!riding.isOut() || (lastSet && last.distanceTo(riding.object.position) > 40)) {
      endRide();
      say('End of the line');
      return;
    }
    riding.keep?.(true);
    last.copy(riding.object.position);
    lastSet = true;
  }

  // ---- Search ----

  /** Flies to a spot, coming from wherever the camera already is. */
  function goTo(x, z, height, distance) {
    if (['walk', 'jetpack'].includes(controller.getMode())) return controller.teleportFP(x, z);
    const ground = Math.max(1, getElevation(x, z));
    const target = new THREE.Vector3(x, ground + height * 0.5, z);
    const away = camera.position.clone().sub(controller.orbit.target).setY(0);
    if (away.lengthSq() < 1) away.set(0, 0, 1);
    away.setLength(distance * 0.72);
    controller.flyTo(target, target.clone().add(away).setY(target.y + distance * 0.7), 1.2);
  }

  // Buildings that overhang the edge of the model are not built, so search leaves them out
  const offEdge = (index) =>
    !buildings.extents.has(index) && list3D[index].p.some(([x, z]) => fromEdge(x, z) < 2.5);

  const goToBuilding = (index) => {
    const ring = list3D[index].p;
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const h = list3D[index].h;
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const z = (Math.min(...zs) + Math.max(...zs)) / 2;
    goTo(x, z, h, Math.max(210, h * 2.4, (Math.max(...xs) - Math.min(...xs)) * 2.2));
    showBuilding(index);
  };

  const goToLines = (lines, width, title) => {
    const all = lines.flat();
    const xs = all.map((p) => p[0]);
    const zs = all.map((p) => p[1]);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    goTo((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, 0, Math.max(320, span * 1.25));
    openCard({ title });
    trace(lines, width);
    shown = {};
  };

  let places = null;
  function buildPlaces() {
    places = [];
    const seen = new Set();
    const add = (label, kind, go) => {
      const key = plain(label);
      if (!key || seen.has(key)) return;
      seen.add(key);
      places.push({ label, kind, key, go });
    };
    LANDMARKS.forEach((lm, i) => add(lm.name, 'Landmark', () => {
      closeCard();
      goToLandmark(i);
      showLandmark(spots[i]);
    }));
    list3D.forEach((b, i) => { if (b.n && b.p?.length > 2 && !offEdge(i)) add(b.n, 'Building', () => goToBuilding(i)); });
    const named = new Map();
    for (const r of roadsData.roads) {
      if (!r.n || r.p.length < 2) continue;
      if (!named.has(r.n)) named.set(r.n, []);
      named.get(r.n).push(r.p);
    }
    for (const [name, lines] of named) add(name, 'Street', () => goToLines(lines, 7, name));
    const closed = (ring) => [...ring, ring[0]];
    for (const p of parksData.parks) if (p.n && p.p.length > 2) add(p.n, 'Park', () => goToLines([closed(p.p)], 4, p.n));
    for (const p of roadsData.piers) if (p.n && p.p.length > 2) add(p.n, 'Pier', () => goToLines([closed(p.p)], 3, p.n));
  }

  const ORDER = { Landmark: 0, Street: 1, Park: 2, Building: 3, Pier: 4 };
  function addressesFor(words) {
    const m = /^(\d+) (.{2,})$/.exec(words);
    if (!m || !info) return [];
    const wanted = Number(m[1]);
    const streets = new Set(info.s.flatMap((name, i) => (plain(name).startsWith(m[2]) ? [i] : [])));
    return Object.entries(info.b)
      .filter(([index, v]) => v[0] && streets.has(v[1]) && !offEdge(index))
      .map(([index, v]) => ({ index: Number(index), v, off: Math.abs(v[0] - wanted) }))
      .filter((a) => a.off <= 60)
      .sort((a, b) => a.off - b.off || a.index - b.index)
      .slice(0, 5)
      .map(({ index, v }) => ({ label: `${v[0]} ${info.s[v[1]]}`, kind: list3D[index].n || 'Address', go: () => goToBuilding(index) }));
  }

  let results = [];
  function runSearch() {
    const words = plain(input.value);
    results = [];
    if (words) {
      const ranked = places
        .map((p) => ({ p, rank: p.key.startsWith(words) ? 0 : ` ${p.key}`.includes(` ${words}`) ? 1 : words.length > 2 && p.key.includes(words) ? 2 : 3 }))
        .filter((r) => r.rank < 3)
        .sort((a, b) => a.rank - b.rank || ORDER[a.p.kind] - ORDER[b.p.kind] || a.p.key.length - b.p.key.length);
      results = [...addressesFor(words), ...ranked.map((r) => r.p)].slice(0, MAX_RESULTS);
    }
    list.replaceChildren(...results.map((r) => {
      const item = document.createElement('button');
      item.className = 'tour-item';
      const name = document.createElement('span');
      name.textContent = r.label;
      const kind = document.createElement('span');
      kind.className = 'tour-item-meta';
      kind.textContent = r.kind;
      item.append(name, kind);
      item.addEventListener('click', () => choose(r));
      return item;
    }));
    if (words && !results.length) {
      const none = document.createElement('p');
      none.className = 'search-none';
      none.textContent = 'Nothing here with that name';
      list.append(none);
    }
  }

  function choose(result) {
    input.blur();
    closeSearch();
    if (controller.getMode() === 'follow') endRide();
    result.go();
  }

  function openSearch() {
    if (!places) buildPlaces();
    beforeOpen();
    closeCard();
    loadInfo().then(() => { if (input.value) runSearch(); });
    panel.classList.remove('hidden');
    btnSearch.setAttribute('aria-expanded', 'true');
    input.focus();
    input.select();
    onLayout();
  }
  function closeSearch() {
    if (panel.classList.contains('hidden')) return;
    panel.classList.add('hidden');
    btnSearch.setAttribute('aria-expanded', 'false');
    onLayout();
  }

  btnSearch.addEventListener('click', () => (panel.classList.contains('hidden') ? openSearch() : closeSearch()));
  input.addEventListener('input', runSearch);
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSearch();
      btnSearch.focus();
    } else if (e.key === 'Enter' && e.target === input && results.length) {
      e.preventDefault();
      choose(results[0]);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const stops = [input, ...list.querySelectorAll('button')];
      const next = stops.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      stops[Math.min(Math.max(next, 0), stops.length - 1)].focus();
    }
    e.stopPropagation(); // typing never moves the camera
  });
  document.getElementById('btn-place-close').addEventListener('click', closeCard);

  return { update, openSearch, close() { closeCard(); closeSearch(); }, elements: [card, panel] };
}
