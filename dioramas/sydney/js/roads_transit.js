import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { buildStreets, ROAD_LEVEL } from './streets.js';
import { buildBridgesAndPiers } from './bridges.js';
import { buildRailTracks } from './rail.js';
import { isLite } from './device.js';

/**
 * Sydney streets, wharves, bridges, heavy rail, wire-free light rail, and LEFT-HAND road traffic.
 * Harbour Ferry ride, Harbour Bridge Train ride, sailboats & cruise ship are attached in Phase 4.
 *
 * Coordinate convention: +x = east, +z = south, +y = up.
 * Left-hand lateral vector for travel tangent (hx, hz) is UP x forward = (+hz/hl, -hx/hl).
 */
export function buildRoadsAndTransit(roadsData, getElevation, roadIndex, isWater, getLandElevation = getElevation, gardens = null) {
  const group = new THREE.Group();
  group.name = 'SydneyRoadsAndTransit';

  const hw = WORLD_WIDTH / 2 - 4;
  const hd = WORLD_DEPTH / 2 - 4;
  const inBounds = (x, z) => Math.abs(x) <= hw && Math.abs(z) <= hd;
  const streetHeight = (x, z, lift = ROAD_LEVEL) => Math.max(2.45, getLandElevation(x, z)) + lift;

  // 1. Continuous street sheets (pavements, cobbles, asphalt, markings, garden paths)
  const streets = buildStreets({
    roads: roadsData.roads || [],
    gardens,
    heightAt: streetHeight,
    inBounds,
    isWater,
    skip: (r) => Boolean(r.b),
  });
  for (const m of streets.meshes()) group.add(m);

  // 2. Piers, wharves & non-landmark road bridges
  const bridges = buildBridgesAndPiers(roadsData, getLandElevation, isWater);
  group.add(bridges.group);

  // 3. Surface heavy rail & wire-free George Street light rail
  const rail = buildRailTracks(roadsData, getLandElevation, isWater);
  group.add(rail.group);

  // 4. LEFT-HAND street traffic (InstancedMesh cars)
  const trafficLanes = [];
  for (const r of roadsData.roads || []) {
    if (r.b || r.t > 2 || !r.p || r.p.length < 2) continue;
    let totalLen = 0;
    const pts = [];
    for (let i = 0; i < r.p.length; i++) {
      const [x, z] = r.p[i];
      if (!inBounds(x, z) || isWater(x, z)) continue;
      if (pts.length) totalLen += Math.hypot(x - pts[pts.length - 1][0], z - pts[pts.length - 1][1]);
      pts.push([x, z]);
    }
    if (pts.length >= 2 && totalLen > 45) {
      trafficLanes.push({ pts, len: totalLen, halfW: getRoadWidth(r) * 0.5, ow: Boolean(r.ow) });
    }
  }

  const maxCars = isLite ? 110 : 210;
  const carCount = Math.min(maxCars, trafficLanes.length * 2);
  const carGeo = new THREE.BoxGeometry(1.75, 1.35, 3.8);
  const carMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.25 });
  const carInst = new THREE.InstancedMesh(carGeo, carMat, Math.max(1, carCount));
  carInst.name = 'SydneyStreetTraffic';
  const carColors = [0xf2f4f7, 0xd8dce0, 0x2c3642, 0xb83834, 0x2e5b88, 0x8a929a, 0x456b52, 0xcab892];
  const carStates = [];
  const tmpColor = new THREE.Color();
  const dummy = new THREE.Object3D();

  for (let i = 0; i < carCount; i++) {
    const lane = trafficLanes[i % Math.max(1, trafficLanes.length)];
    const dir = lane.ow ? 1 : (i % 2 === 0 ? 1 : -1);
    const speed = 7.5 + (i % 5) * 1.6;
    carStates.push({
      lane,
      dist: ((i * 37.3) % lane.len),
      dir,
      speed,
    });
    tmpColor.setHex(carColors[i % carColors.length]);
    carInst.setColorAt(i, tmpColor);
  }
  if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;

  function placeCar(idx) {
    const st = carStates[idx];
    const pts = st.lane.pts;
    let rem = Math.max(0, Math.min(st.lane.len - 0.01, st.dist));
    let x = pts[0][0], z = pts[0][1], hx = 1, hz = 0;
    for (let j = 0; j < pts.length - 1; j++) {
      const dx = pts[j + 1][0] - pts[j][0];
      const dz = pts[j + 1][1] - pts[j][1];
      const sl = Math.hypot(dx, dz) || 1;
      if (rem <= sl || j === pts.length - 2) {
        const f = Math.min(1, rem / sl);
        x = pts[j][0] + dx * f;
        z = pts[j][1] + dz * f;
        hx = (dx / sl) * st.dir;
        hz = (dz / sl) * st.dir;
        break;
      }
      rem -= sl;
    }
    // LEFT-HAND offset: UP x forward = (0,1,0) x (hx,0,hz) = (+hz, 0, -hx)
    const laneOff = st.lane.ow ? 0 : Math.min(2.6, st.lane.halfW * 0.45);
    const cx = x + hz * laneOff;
    const cz = z - hx * laneOff;
    const cy = streetHeight(cx, cz, ROAD_LEVEL) + 0.68;
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, Math.atan2(hx, hz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    carInst.setMatrixAt(idx, dummy.matrix);
  }

  for (let i = 0; i < carCount; i++) placeCar(i);
  carInst.instanceMatrix.needsUpdate = true;
  if (carCount > 0) group.add(carInst);

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const _boatPos = new THREE.Vector3(120, 4, -220);
  const _trainPos = new THREE.Vector3(-155, 56, -650);
  const boat = new THREE.Object3D();
  boat.name = 'SydneyHarbourFerryAnchor';
  boat.position.copy(_boatPos);
  const metro = new THREE.Object3D();
  metro.name = 'SydneyBridgeTrainAnchor';
  metro.position.copy(_trainPos);
  group.add(boat, metro);

  function updateTransit(dt, playing = true, _nightFactor = 0) {
    if (!playing || isCalm()) return;
    if (carCount > 0) {
      for (let i = 0; i < carCount; i++) {
        const st = carStates[i];
        st.dist += st.speed * st.dir * dt;
        if (st.dist > st.lane.len) st.dist -= st.lane.len;
        if (st.dist < 0) st.dist += st.lane.len;
        placeCar(i);
      }
      carInst.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    boat,
    metro,
    updateTransit,
    isNearMetro: () => false,
    getBoatView: () => ({ position: _boatPos.clone(), target: new THREE.Vector3(250, 12, -260) }),
    getMetroView: () => ({ position: _trainPos.clone(), target: new THREE.Vector3(-155, 56, -550) }),
    getBoatState: () => ({ active: false, horn: 0, speed: 0, pos: _boatPos }),
    getTrainState: () => ({ active: false, speed: 0, pos: _trainPos }),
    getBridgeTrafficInfo: () => null,
  };
}
