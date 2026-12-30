import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { latLonToXZ } from './config.js';

/**
 * Dynamic harbour wildlife for Sydney Harbour:
 * - Silver gulls circling Circular Quay, Opera House, Barangaroo, and Milsons Point
 * Every entity is positioned immediately on creation and freezes under prefers-reduced-motion.
 */

const isCalm = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export const GULL_FLOCKS = [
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
