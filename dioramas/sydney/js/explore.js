import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, LANDMARKS, DISTRICT_LABELS, latLonToXZ } from './config.js';
import { bridgeLocalToWorld, BRIDGE_MAIN_HALF_LEN } from './landmarks/harbour_bridge.js';
import { isTouch } from './device.js';

/**
 * Finding things in Sydney Harbour: click a building, landmark or vehicle to see what it is,
 * or search for a landmark, district, street, building, park or wharf.
 * Uses only verified OpenStreetMap names/heights and Landmark notes from config.js.
 */

const ACCENT = 0xe0532f;
const MAX_RESULTS = 8;

const fromEdge = (x, z) => Math.min(WORLD_WIDTH * 0.5 - Math.abs(x), WORLD_DEPTH * 0.5 - Math.abs(z));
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

  const list3D = buildingsData?.buildings || [];
  const spots = LANDMARKS.map((lm, i) => ({
    ...latLonToXZ(lm.lat, lm.lon),
    lm,
    i,
    reach: lm.id === 'circular-quay' ? 140 : lm.id === 'botanic-garden' ? 150 : lm.id === 'opera-house' ? 110 : lm.id === 'luna-park' ? 90 : 65,
  }));

  const brA = bridgeLocalToWorld(0, 0, -BRIDGE_MAIN_HALF_LEN);
  const brB = bridgeLocalToWorld(0, 0, BRIDGE_MAIN_HALF_LEN);
  function gapTo(s, p) {
    if (s.lm.id !== 'harbour-bridge') return Math.hypot(s.x - p.x, s.z - p.z);
    const dx = brB.x - brA.x;
    const dz = brB.z - brA.z;
    const t = THREE.MathUtils.clamp(((p.x - brA.x) * dx + (p.z - brA.z) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(brA.x + dx * t - p.x, brA.z + dz * t - p.z);
  }

  // ---- Selection highlight drawn in the model ----
  const marker = new THREE.Group();
  marker.name = 'Selection';
  scene.add(marker);
  const lineMat = new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, toneMapped: false, fog: false });
  const shellMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const streetMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.62, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false });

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
    return { bottom: ground, top: ground + (Number(list3D[index].h) || 10) };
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
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(flat(p), yards.map(flat)); } catch { tris = []; }
    for (const tri of tris) for (const k of tri) walls.push(corners[k][0], top + 0.15, corners[k][1]);
    const add = (Kind, mat, points) => {
      const mesh = new Kind(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), mat);
      mesh.renderOrder = 20;
      marker.add(mesh);
    };
    add(THREE.Mesh, shellMat, walls);
    add(THREE.LineSegments, lineMat, lines);
  }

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

  // ---- Info card ----
  function closeCard() {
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
    outline(index);
    const b = list3D[index];
    const lm = hostLandmark(index);
    if (lm) {
      openCard({ title: lm.name, text: lm.desc });
      return;
    }
    const facts = [];
    if (Number.isFinite(b.h) && b.h > 0) facts.push(['Height', `About ${Math.round(b.h)} m`]);
    openCard({
      title: b.n || 'Building',
      facts,
      text: facts.length ? '' : 'The map has no further details about this building.',
      source: 'Footprints and names from OpenStreetMap.',
    });
  }

  function showLandmark(spot) {
    clearMarker();
    openCard({ title: spot.lm.name, text: spot.lm.desc });
  }

  function showDistrict(d) {
    clearMarker();
    openCard({ title: d.name, text: 'Neighbourhood or harbour landmark in Sydney Harbour.' });
  }

  function showVehicle(v) {
    clearMarker();
    openCard({ title: v.label, text: v.note, ride: () => { riding = v; startRide(v); } });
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
  const spotVec = new THREE.Vector3();
  const targets = [terrain, buildings.group, landmarks.group];

  function pick(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(targets, true).find((h) => h.object.visible);
    const wall = hit ? hit.distance : Infinity;

    let best = null;
    let bestPx = isTouch ? 26 : 16;
    for (const v of transit.vehicles || []) {
      if (v.isOut && !v.isOut()) continue;
      spotVec.copy(v.object.position);
      spotVec.y += v.middle || 3;
      const d = spotVec.distanceTo(camera.position);
      if (d > 1600 || d > wall + 14) continue;
      spotVec.project(camera);
      if (spotVec.z > 1) continue;
      const px = Math.hypot(((spotVec.x - ndc.x) * rect.width) / 2, ((spotVec.y - ndc.y) * rect.height) / 2);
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
    if (index >= 0 && list3D[index].n && near?.s.lm.id !== 'harbour-bridge') return showBuilding(index);
    if (near) return showLandmark(near.s);
    return index >= 0 ? showBuilding(index) : closeCard();
  }

  // Strictly ignore drags (> 6 px or > 500 ms) so turning and sliding never open a card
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

  // ---- Vehicle riding cleanup ----
  let riding = null;
  function update() {
    if (!riding) return;
    if (controller.getMode() !== 'follow') {
      riding = null;
      return;
    }
    if (riding.isOut && !riding.isOut()) {
      endRide();
      say('End of the line');
    }
  }

  // ---- Search ----
  function goTo(x, z, height, distance) {
    if (['walk', 'jetpack'].includes(controller.getMode())) return controller.teleportFP(x, z);
    const ground = Math.max(1, getElevation(x, z));
    const target = new THREE.Vector3(x, ground + height * 0.5, z);
    const away = camera.position.clone().sub(controller.orbit.target).setY(0);
    if (away.lengthSq() < 1) away.set(0.6, 0, -0.8);
    away.setLength(distance * 0.72);
    controller.flyTo(target, target.clone().add(away).setY(target.y + distance * 0.7), 1.2);
  }

  const offEdge = (index) =>
    !buildings.extents.has(index) && list3D[index].p.some(([x, z]) => fromEdge(x, z) < 2.5);

  const goToBuilding = (index) => {
    const ring = list3D[index].p;
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const h = Number(list3D[index].h) || 16;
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
    add('Crown Sydney', 'Building', () => { // part of the Barangaroo landmark
      closeCard();
      const i = LANDMARKS.findIndex((lm) => lm.id === 'barangaroo');
      goToLandmark(i);
      showLandmark(spots[i]);
    });
    DISTRICT_LABELS.forEach((d) => add(d.name, 'Place', () => {
      const pt = latLonToXZ(d.lat, d.lon);
      goTo(pt.x, pt.z, d.labelHeight || 20, 380);
      showDistrict(d);
    }));
    list3D.forEach((b, i) => { if (b.n && b.p?.length > 2 && !offEdge(i)) add(b.n, 'Building', () => goToBuilding(i)); });
    const named = new Map();
    for (const r of roadsData?.roads || []) {
      if (!r.n || !r.p || r.p.length < 2) continue;
      if (!named.has(r.n)) named.set(r.n, []);
      named.get(r.n).push(r.p);
    }
    for (const [name, lines] of named) add(name, 'Street', () => goToLines(lines, 7, name));
    const closed = (ring) => [...ring, ring[0]];
    for (const p of parksData?.parks || []) if (p.n && p.p?.length > 2) add(p.n, 'Park', () => goToLines([closed(p.p)], 4, p.n));
    for (const p of roadsData?.piers || []) if (p.n && p.p?.length > 2) add(p.n, 'Wharf', () => goToLines([closed(p.p)], 3, p.n));
  }

  const ORDER = { Landmark: 0, Place: 1, Street: 2, Park: 3, Building: 4, Wharf: 5 };
  let results = [];
  function runSearch() {
    const words = plain(input.value);
    results = [];
    if (words) {
      const ranked = places
        .map((p) => ({ p, rank: p.key.startsWith(words) ? 0 : ` ${p.key}`.includes(` ${words}`) ? 1 : words.length > 2 && p.key.includes(words) ? 2 : 3 }))
        .filter((r) => r.rank < 3)
        .sort((a, b) => a.rank - b.rank || ORDER[a.p.kind] - ORDER[b.p.kind] || a.p.key.length - b.p.key.length);
      results = ranked.map((r) => r.p).slice(0, MAX_RESULTS);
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
    e.stopPropagation();
  });
  document.getElementById('btn-place-close').addEventListener('click', closeCard);

  return { update, openSearch, close() { closeCard(); closeSearch(); }, elements: [card, panel] };
}
