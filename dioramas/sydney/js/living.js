import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { latLonToXZ } from './config.js';
import {
  BRIDGE_CENTER,
  BRIDGE_DECK_Y,
} from './landmarks/harbour_bridge.js';
import { getHarbourBridgeTrafficPaths } from './bridges.js';

/**
 * Dynamic harbour wildlife & bridge traffic for Sydney Harbour:
 * - Silver gulls circling Circular Quay, Opera House, Barangaroo, and Milsons Point
 * - 8-lane LEFT-HAND traffic crossing the Sydney Harbour Bridge & approach slopes
 * Every entity is positioned immediately on creation and freezes under prefers-reduced-motion.
 */

const isCalm = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const GULL_FLOCKS = [
  { lat: -33.8612, lon: 151.2112, radius: 66, height: 34, count: 14 }, // Circular Quay / Sydney Cove
  { lat: -33.8565, lon: 151.2158, radius: 74, height: 42, count: 12 }, // Sydney Opera House / Bennelong Point
  { lat: -33.8582, lon: 151.2010, radius: 64, height: 38, count: 10 }, // Barangaroo Reserve
  { lat: -33.8482, lon: 151.2102, radius: 62, height: 36, count: 10 }, // Milsons Point / Luna Park
];

function createSilverGullGeometries() {
  const white = [0.97, 0.97, 0.96];
  const pearlGrey = [0.68, 0.72, 0.76];
  const blackTip = [0.14, 0.15, 0.18];
  const billRed = [0.88, 0.24, 0.18]; // Australian silver gull red-orange bill
  const tint = (geo, colorAt) => {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) colors.set(colorAt(pos.getX(i), pos.getZ(i)), i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };
  const body = mergeGeometries([
    new THREE.SphereGeometry(0.28, 7, 5).scale(0.9, 0.78, 2.85),
    new THREE.ConeGeometry(0.28, 0.75, 4).rotateX(-Math.PI / 2).scale(1.25, 0.24, 1).translate(0, 0, -1.05),
  ]);
  const beak = new THREE.ConeGeometry(0.09, 0.34, 5).rotateX(Math.PI / 2).translate(0, 0, 0.95);
  const wing = (side) => {
    const p = [[0, 0, 0.38], [0, 0, -0.38], [1.15, 0.15, 0.45], [1.15, 0.15, -0.28], [2.35, 0.02, -0.22]];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap(([x, y, z]) => [x * side, y, z]), 3));
    geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    geo.computeVertexNormals();
    return tint(geo, (x) => (Math.abs(x) > 1.85 ? blackTip : pearlGrey));
  };
  return {
    body: mergeGeometries([tint(body, () => white), tint(beak, () => billRed)]),
    left: wing(1),
    right: wing(-1),
  };
}

export function createGulls() {
  const group = new THREE.Group();
  group.name = 'SydneySilverGulls';
  const birds = GULL_FLOCKS.flatMap((flock, f) => {
    const { x, z } = latLonToXZ(flock.lat, flock.lon);
    return Array.from({ length: flock.count }, (_, k) => ({
      cx: x + Math.sin(k * 2.4) * 18,
      cz: z + Math.cos(k * 2.4) * 18,
      radius: flock.radius * (0.45 + ((k * 37) % 60) / 100),
      height: flock.height + ((k * 29) % 24) - 8,
      turn: (k % 4 === 0 ? -1 : 1) * (0.13 + ((k * 13) % 7) * 0.012),
      phase: f * 1.7 + k * 2.399,
    }));
  });
  const geo = createSilverGullGeometries();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  const [bodies, lefts, rights] = [geo.body, geo.left, geo.right].map((g) => {
    const inst = new THREE.InstancedMesh(g, mat, birds.length);
    inst.frustumCulled = false;
    group.add(inst);
    return inst;
  });

  const bird = new THREE.Object3D();
  bird.rotation.order = 'YXZ';
  const wingRoll = new THREE.Matrix4();
  const wingMatrix = new THREE.Matrix4();

  function pose(t) {
    birds.forEach((b, i) => {
      const a = b.phase + t * b.turn;
      const dir = Math.sign(b.turn);
      bird.position.set(
        b.cx + Math.sin(a) * b.radius,
        b.height + Math.sin(t * 0.31 + b.phase) * 5,
        b.cz + Math.cos(a) * b.radius
      );
      bird.rotation.set(-Math.cos(t * 0.31 + b.phase) * 0.12, a + (dir * Math.PI) / 2, -dir * 0.28);
      bird.updateMatrix();
      bodies.setMatrixAt(i, bird.matrix);
      const beating = THREE.MathUtils.smoothstep(Math.sin(t * 0.42 + b.phase * 1.3), 0.1, 0.5);
      const flap = 0.12 + beating * Math.sin(t * 8.5 + b.phase) * 0.55;
      lefts.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(flap)));
      rights.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(-flap)));
    });
    for (const inst of [bodies, lefts, rights]) inst.instanceMatrix.needsUpdate = true;
  }

  let clock = 0;
  pose(0);

  function update(dt, nightFactor, playing = true) {
    group.visible = nightFactor < 0.72;
    if (!group.visible || !playing || isCalm()) return;
    clock += dt;
    pose(clock);
  }
  return { group, update };
}

/**
 * 8-lane LEFT-HAND traffic on Sydney Harbour Bridge running continuously along the mapped
 * approach paths from the southern Bradfield/Cahill joins across the arch to Warringah Fwy & Cahill North.
 */
export function createBridgeTraffic(getLandElevation) {
  const group = new THREE.Group();
  group.name = 'SydneyHarbourBridgeTraffic';

  const rawPaths = getHarbourBridgeTrafficPaths(getLandElevation);
  const paths = rawPaths.map((rp) => {
    const pts = rp.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const lens = [0];
    for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return { ...rp, pts, lens, total: lens[lens.length - 1] || 1 };
  });

  const samplePath = (path, dist, outPos, outTan) => {
    const rem = Math.max(0, Math.min(path.total - 0.01, dist));
    const lens = path.lens;
    for (let i = 0; i < lens.length - 1; i++) {
      if (rem <= lens[i + 1] || i === lens.length - 2) {
        const seg = (lens[i + 1] - lens[i]) || 1;
        const f = Math.max(0, Math.min(1, (rem - lens[i]) / seg));
        outPos.lerpVectors(path.pts[i], path.pts[i + 1], f);
        outTan.subVectors(path.pts[i + 1], path.pts[i]).normalize();
        return;
      }
    }
  };

  const bodyColors = [0xf2f4f7, 0x2d3844, 0xb8bec4, 0xa8322c, 0x2a5f8c, 0xd8a846, 0x5c6873, 0x456b52];
  const cars = [];
  paths.forEach((path, laneIdx) => {
    const perLane = 14;
    const speed = 16.0 + ((laneIdx * 3) % 4) * 2.0;
    for (let k = 0; k < perLane; k++) {
      const n = cars.length;
      const d0 = ((k + ((laneIdx * 19 + k * 29) % 55) / 100) / perLane) * path.total;
      cars.push({
        path,
        dist: d0,
        speed,
        tall: n % 7 === 4 ? 1.55 : 1.0,
        long: n % 7 === 4 ? 1.48 : 1.0,
        color: bodyColors[(n * 5 + laneIdx) % bodyColors.length],
      });
    }
  });

  const bodyGeo = new THREE.BoxGeometry(1.75, 0.95, 3.9);
  bodyGeo.translate(0, 0.72, 0);
  const cabinGeo = new THREE.BoxGeometry(1.52, 0.68, 2.15);
  cabinGeo.translate(0, 1.42, -0.15);
  const headGeo = new THREE.BoxGeometry(1.38, 0.24, 0.14);
  headGeo.translate(0, 0.68, 1.98);
  const tailGeo = new THREE.BoxGeometry(1.38, 0.24, 0.14);
  tailGeo.translate(0, 0.72, -1.98);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.40, metalness: 0.25 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1f2a36, roughness: 0.25, metalness: 0.55 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });

  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, cars.length);
  const cabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, cars.length);
  const headInst = new THREE.InstancedMesh(headGeo, headMat, cars.length);
  const tailInst = new THREE.InstancedMesh(tailGeo, tailMat, cars.length);

  const tmpCol = new THREE.Color();
  cars.forEach((c, i) => bodyInst.setColorAt(i, tmpCol.setHex(c.color)));
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;

  const bounds = new THREE.Sphere(new THREE.Vector3(BRIDGE_CENTER.x, BRIDGE_DECK_Y, BRIDGE_CENTER.z), 1050);
  for (const inst of [bodyInst, cabinInst, headInst, tailInst]) {
    inst.boundingSphere = bounds;
    group.add(inst);
  }

  const pose = new THREE.Object3D();
  const pPos = new THREE.Vector3();
  const pTan = new THREE.Vector3();
  function placeAll() {
    cars.forEach((c, i) => {
      const fadeA = THREE.MathUtils.smoothstep(c.dist, 2, 24);
      const fadeB = THREE.MathUtils.smoothstep(c.path.total - c.dist, 2, 24);
      const grow = fadeA * fadeB;
      samplePath(c.path, c.dist, pPos, pTan);
      pose.position.copy(pPos);
      const yaw = Math.atan2(pTan.x, pTan.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(pTan.y, -0.5, 0.5));
      pose.rotation.set(pitch, yaw, 0, 'YXZ');
      pose.scale.set(grow, c.tall * grow, c.long * grow);
      pose.updateMatrix();
      bodyInst.setMatrixAt(i, pose.matrix);
      cabinInst.setMatrixAt(i, pose.matrix);
      headInst.setMatrixAt(i, pose.matrix);
      tailInst.setMatrixAt(i, pose.matrix);
    });
    for (const inst of [bodyInst, cabinInst, headInst, tailInst]) inst.instanceMatrix.needsUpdate = true;
  }

  placeAll();

  function update(dt, nightFactor, playing = true) {
    headInst.visible = nightFactor > 0.12;
    tailInst.visible = nightFactor > 0.12;
    if (!playing || isCalm()) return;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      c.dist = (c.dist + c.speed * dt) % c.path.total;
    }
    placeAll();
  }

  return { group, update, count: cars.length };
}
