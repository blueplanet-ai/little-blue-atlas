import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY_BRIDGE, latLonToXZ } from './config.js';

/** Small moving extras: gulls over the waterfront, traffic on the Bay Bridge, and soft halos round night lights. */

const FLOCKS = [
  { lat: 37.8102, lon: -122.4108, radius: 62, height: 34, count: 14 }, // Pier 39 and K-Dock
  { lat: 37.8093, lon: -122.4163, radius: 58, height: 32, count: 10 }, // Fisherman's Wharf
  { lat: 37.8078, lon: -122.4236, radius: 66, height: 36, count: 9 }, // Aquatic Park
  { lat: 37.7962, lon: -122.3922, radius: 64, height: 40, count: 11 }, // Ferry Building
];

function createGullGeometries() {
  const white = [0.97, 0.97, 0.95];
  const grey = [0.62, 0.67, 0.72];
  const dark = [0.16, 0.17, 0.2];
  const tint = (geo, colorAt) => {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) colors.set(colorAt(pos.getX(i), pos.getZ(i)), i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };
  const body = mergeGeometries([
    new THREE.SphereGeometry(0.3, 7, 5).scale(0.9, 0.8, 2.9),
    new THREE.ConeGeometry(0.3, 0.8, 4).rotateX(-Math.PI / 2).scale(1.3, 0.25, 1).translate(0, 0, -1.1),
  ]);
  const beak = new THREE.ConeGeometry(0.1, 0.35, 5).rotateX(Math.PI / 2).translate(0, 0, 0.98);
  const wing = (side) => {
    // Root, a bend at the wrist, and a swept-back tip
    const p = [[0, 0, 0.42], [0, 0, -0.42], [1.25, 0.16, 0.5], [1.25, 0.16, -0.32], [2.5, 0.02, -0.25]];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap(([x, y, z]) => [x * side, y, z]), 3));
    geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    geo.computeVertexNormals();
    return tint(geo, (x) => (Math.abs(x) > 2 ? dark : grey));
  };
  return {
    body: mergeGeometries([tint(body, () => white), tint(beak, () => [0.95, 0.68, 0.2])]),
    left: wing(1),
    right: wing(-1),
  };
}

/** Flocks gliding in loose circles, with a few wing beats now and then. They settle for the night. */
export function createGulls() {
  const group = new THREE.Group();
  group.name = 'Seagulls';
  const birds = FLOCKS.flatMap((flock, f) => {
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
  const geo = createGullGeometries();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const [bodies, lefts, rights] = [geo.body, geo.left, geo.right].map((g) => {
    const inst = new THREE.InstancedMesh(g, mat, birds.length);
    inst.frustumCulled = false; // the flocks are spread over the whole waterfront
    group.add(inst);
    return inst;
  });

  const bird = new THREE.Object3D();
  bird.rotation.order = 'YXZ';
  const wingRoll = new THREE.Matrix4();
  const wingMatrix = new THREE.Matrix4();

  function update(t, nightFactor) {
    group.visible = nightFactor < 0.7;
    if (!group.visible) return;
    birds.forEach((b, i) => {
      const a = b.phase + t * b.turn;
      const dir = Math.sign(b.turn);
      bird.position.set(b.cx + Math.sin(a) * b.radius, b.height + Math.sin(t * 0.31 + b.phase) * 5, b.cz + Math.cos(a) * b.radius);
      bird.rotation.set(-Math.cos(t * 0.31 + b.phase) * 0.12, a + (dir * Math.PI) / 2, -dir * 0.3); // lean into the turn
      bird.updateMatrix();
      bodies.setMatrixAt(i, bird.matrix);
      const beating = THREE.MathUtils.smoothstep(Math.sin(t * 0.42 + b.phase * 1.3), 0.1, 0.5);
      const flap = 0.12 + beating * Math.sin(t * 8.5 + b.phase) * 0.55;
      lefts.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(flap)));
      rights.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(-flap)));
    });
    for (const inst of [bodies, lefts, rights]) inst.instanceMatrix.needsUpdate = true;
  }
  update(0, 0);
  return { group, update };
}

/** Cars on both decks of the Bay Bridge: westbound (into the city) on top, eastbound below. */
export function createBridgeTraffic(kit, mats) {
  const west = latLonToXZ(...BAY_BRIDGE.west);
  const east = latLonToXZ(...BAY_BRIDGE.east);
  const length = Math.hypot(east.x - west.x, east.z - west.z);
  const group = new THREE.Group();
  group.name = 'BayBridgeTraffic';
  group.position.set(west.x, 0, west.z);
  group.rotation.y = Math.atan2(east.x - west.x, east.z - west.z);

  const lanes = [-8.6, -4.3, 0, 4.3, 8.6];
  const colors = [0xf4f5f6, 0x2f3b47, 0xb8bec4, 0xa8322c, 0x2c5f8a, 0xf2bc2e, 0x7d8790];
  const cars = [];
  for (const [y, dir] of [[BAY_BRIDGE.upperDeckY + 1, -1], [BAY_BRIDGE.lowerDeckY + 1, 1]]) {
    lanes.forEach((x, lane) => {
      const perLane = Math.round(length / 72);
      for (let k = 0; k < perLane; k++) {
        const n = cars.length;
        cars.push({
          x, y, dir,
          z: ((k + ((lane * 37 + k * 23) % 60) / 100) / perLane) * length,
          speed: 17 + ((lane * 3) % 5) * 1.3, // one speed per lane, so nobody drives through anybody
          tall: n % 6 === 4 ? 1.7 : 1.15,
          long: n % 6 === 4 ? 1.55 : 1.15,
        });
      }
    });
  }
  const parts = [
    [kit.bodyGeo, mats.body], [kit.cabinGeo, mats.cabin], [kit.wheelGeo, mats.wheel],
    [kit.headlightGeo, mats.headlight], [kit.taillightGeo, mats.taillight],
  ].map(([geo, mat]) => {
    const inst = new THREE.InstancedMesh(geo, mat, cars.length);
    group.add(inst);
    return inst;
  });
  const tint = new THREE.Color();
  cars.forEach((_, i) => parts[0].setColorAt(i, tint.setHex(colors[(i * 5 + (i >> 3)) % colors.length])));
  // The cars never leave the span, so one fixed sphere is enough for culling
  const bounds = new THREE.Sphere(new THREE.Vector3(0, BAY_BRIDGE.upperDeckY, length / 2), length / 2 + 20);
  parts.forEach((inst) => { inst.boundingSphere = bounds; });

  const pose = new THREE.Object3D();
  function update(dt) {
    cars.forEach((c, i) => {
      c.z = (((c.z + c.dir * c.speed * dt) % length) + length) % length;
      const westFade = THREE.MathUtils.smoothstep(c.z, 33, 54);
      const eastFade = THREE.MathUtils.smoothstep(length - c.z, 4, 24);
      const grow = westFade * eastFade;
      pose.position.set(c.x, c.y, c.z);
      pose.rotation.y = c.dir > 0 ? 0 : Math.PI;
      pose.scale.set(1.15 * grow, c.tall * grow, c.long * grow);
      pose.updateMatrix();
      for (const inst of parts) inst.setMatrixAt(i, pose.matrix);
    });
    for (const inst of parts) inst.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { group, update };
}

/**
 * Soft glows round the main evening lights, drawn as one set of points.
 * Each spot is { position, radius, color, strength }, in world units.
 */
export function createNightHalos(spots) {
  const geo = new THREE.BufferGeometry();
  const color = new THREE.Color();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap((s) => s.position.toArray()), 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(spots.flatMap((s) => color.setHex(s.color).toArray()), 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(spots.flatMap((s) => [s.radius, s.strength]), 2));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 }, uHalfHeight: { value: 400 } },
    vertexShader: `
attribute vec3 aColor;
attribute vec2 aGlow;
uniform float uNight;
uniform float uHalfHeight;
varying vec3 vColor;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-view.z, 1.0);
  // Fades out close up, where the lamp itself is clear, and far away, where halos would pile up
  float near = smoothstep(aGlow.x * 1.5, aGlow.x * 5.0, dist);
  float far = 1.0 - smoothstep(1800.0, 4200.0, dist) * 0.7;
  vColor = aColor * aGlow.y * uNight * near * far;
  gl_PointSize = min(aGlow.x * 2.0 * projectionMatrix[1][1] * uHalfHeight / dist, 420.0);
  // Pull the glow towards the camera so the sign or roof behind it does not cut it in half
  view.xyz *= max(dist - aGlow.x * 0.6, 1.0) / dist;
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = pow(max(1.0 - d, 0.0), 2.4);
  gl_FragColor = vec4(vColor * glow, 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'NightHalos';
  points.frustumCulled = false;
  points.visible = false;
  points.raycast = () => {}; // never in the way of a click
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    mat.uniforms.uHalfHeight.value = renderer.getDrawingBufferSize(size).y / 2;
  };
  return {
    points,
    update(nightFactor) {
      points.visible = nightFactor > 0.02;
      mat.uniforms.uNight.value = nightFactor;
    },
  };
}
