import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { isLite } from './device.js';

/**
 * Animated Sydney pedestrians strolling along pavements, parks and waterfront quays.
 * Obstacles (kiosks, flower beds, statues, landmarks) can be added via addObstacle().
 */
const OBSTACLES = [];
export function addPedestrianObstacle(x, z, r) {
  OBSTACLES.push({ x, z, r });
}

function isBlocked(x, z) {
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    if (Math.hypot(x - o.x, z - o.z) < o.r) return true;
  }
  return false;
}

export function buildPedestrians(roadsData, getElevation, _parksData, _roadIndex, _pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'SydneyPedestrians';

  const hw = WORLD_WIDTH * 0.5 - 10;
  const hd = WORLD_DEPTH * 0.5 - 10;
  const walks = [];

  for (const r of roadsData?.roads || []) {
    if (r.b || !r.p || r.p.length < 2) continue;
    if (r.t !== 2 && r.t !== 4) continue;
    const halfW = getRoadWidth(r) * 0.5 + (r.t === 4 ? 0 : 1.0);
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i];
      const [x2, z2] = r.p[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 16 || len > 180) continue;
      if (Math.abs(x1) > hw || Math.abs(z1) > hd) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const side = (i % 2 === 0 ? 1 : -1) * (r.t === 4 ? 0.3 : 1);
      const ax = x1 + nx * halfW * side;
      const az = z1 + nz * halfW * side;
      const bx = x2 + nx * halfW * side;
      const bz = z2 + nz * halfW * side;
      if (getElevation(ax, az) < 1.8 || getElevation(bx, bz) < 1.8) continue;
      if (isBlocked(ax, az) || isBlocked(bx, bz)) continue;
      walks.push({ ax, az, bx, bz, len });
    }
  }

  const maxPeds = isLite ? 160 : 280;
  const count = Math.min(maxPeds, walks.length);
  const bodyGeo = new THREE.CylinderGeometry(0.28, 0.34, 1.55, 5);
  bodyGeo.translate(0, 0.78, 0);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const inst = new THREE.InstancedMesh(bodyGeo, bodyMat, Math.max(1, count));
  inst.name = 'SydneyWalkers';

  const palette = [0x355c7d, 0xc06c84, 0xf67280, 0xe8d5b7, 0x3b6e5c, 0x2c363f, 0xd8a35d, 0xf2f2f2];
  const state = [];
  const tmpCol = new THREE.Color();
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const w = walks[(i * 7) % walks.length];
    const t = ((i * 0.37) % 1);
    const dir = i % 2 === 0 ? 1 : -1;
    const speed = 1.1 + (i % 4) * 0.22;
    state.push({ w, t, dir, speed });
    tmpCol.setHex(palette[i % palette.length]);
    inst.setColorAt(i, tmpCol);
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

  function place(idx) {
    const s = state[idx];
    const x = s.w.ax + (s.w.bx - s.w.ax) * s.t;
    const z = s.w.az + (s.w.bz - s.w.az) * s.t;
    const y = Math.max(2.4, getElevation(x, z)) + 0.22;
    dummy.position.set(x, y, z);
    dummy.scale.set(1, 0.92 + (idx % 3) * 0.08, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  }

  // Place all walkers immediately so Reduce Motion shows populated foreshore & streets
  for (let i = 0; i < count; i++) place(i);
  inst.instanceMatrix.needsUpdate = true;
  if (count > 0) group.add(inst);

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function updatePedestrians(dt, playing = true, dayFactor = 1.0) {
    inst.visible = dayFactor > 0.08 || count > 0;
    if (!playing || isCalm() || count === 0) return;
    for (let i = 0; i < count; i++) {
      const s = state[i];
      s.t += (s.speed * dt * s.dir) / s.w.len;
      if (s.t > 1) { s.t = 1; s.dir = -1; }
      else if (s.t < 0) { s.t = 0; s.dir = 1; }
      place(i);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  return { group, updatePedestrians };
}
