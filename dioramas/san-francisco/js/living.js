import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY_BRIDGE, latLonToXZ } from './config.js';

/** Small moving extras: gulls over the waterfront, Telegraph Hill's parrots, a whale in the bay, traffic on the Bay Bridge, and soft halos round night lights. */

export const FLOCKS = [
  { lat: 37.8102, lon: -122.4108, radius: 62, height: 34, count: 14 }, // Pier 39 and K-Dock
  { lat: 37.8093, lon: -122.4163, radius: 58, height: 32, count: 10 }, // Fisherman's Wharf
  { lat: 37.8078, lon: -122.4236, radius: 66, height: 36, count: 9 }, // Aquatic Park
  { lat: 37.7962, lon: -122.3922, radius: 64, height: 40, count: 11 }, // Ferry Building
];

// The green, red-headed parrots that live wild on Telegraph Hill
export const PARROTS = [{ lat: 37.8021, lon: -122.4049, radius: 74, height: 96, count: 16 }];
const GULL_COLORS = { body: [0.97, 0.97, 0.95], wing: [0.62, 0.67, 0.72], tip: [0.16, 0.17, 0.2], beak: [0.95, 0.68, 0.2] };
const PARROT_COLORS = { body: [0.16, 0.62, 0.16], wing: [0.2, 0.68, 0.2], tip: [0.1, 0.42, 0.3], beak: [0.93, 0.82, 0.66], head: [0.85, 0.1, 0.08] };

function createBirdGeometries({ body: main, wing: grey, tip: dark, beak: beakColor, head = main }) {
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
    body: mergeGeometries([tint(body, (x, z) => (z > 0.45 ? head : main)), tint(beak, () => beakColor)]),
    left: wing(1),
    right: wing(-1),
  };
}

/** Flocks gliding in loose circles, with a few wing beats now and then. They settle for the night. */
export function createGulls() {
  return createFlocks('Seagulls', FLOCKS, GULL_COLORS);
}
export function createParrots() {
  return createFlocks('Parrots', PARROTS, PARROT_COLORS, { quick: 2.1, size: 0.72 });
}

function createFlocks(name, flocks, colors, { quick = 1, size = 1 } = {}) {
  const group = new THREE.Group();
  group.name = name;
  const birds = flocks.flatMap((flock, f) => {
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
  const geo = createBirdGeometries(colors);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const [bodies, lefts, rights] = [geo.body, geo.left, geo.right].map((g) => {
    const inst = new THREE.InstancedMesh(g, mat, birds.length);
    inst.frustumCulled = false; // the flocks are spread over the whole waterfront
    group.add(inst);
    return inst;
  });

  const bird = new THREE.Object3D();
  bird.rotation.order = 'YXZ';
  bird.scale.setScalar(size);
  const wingRoll = new THREE.Matrix4();
  const wingMatrix = new THREE.Matrix4();

  function update(t, nightFactor) {
    group.visible = nightFactor < 0.7;
    if (!group.visible) return;
    birds.forEach((b, i) => {
      const a = b.phase + t * b.turn * quick;
      const dir = Math.sign(b.turn);
      bird.position.set(b.cx + Math.sin(a) * b.radius, b.height + Math.sin(t * 0.31 + b.phase) * 5, b.cz + Math.cos(a) * b.radius);
      bird.rotation.set(-Math.cos(t * 0.31 + b.phase) * 0.12, a + (dir * Math.PI) / 2, -dir * 0.3); // lean into the turn
      bird.updateMatrix();
      bodies.setMatrixAt(i, bird.matrix);
      const beating = THREE.MathUtils.smoothstep(Math.sin(t * 0.42 + b.phase * 1.3), 0.1, 0.5);
      const flap = 0.12 + beating * Math.sin(t * 8.5 * quick + b.phase) * 0.55;
      lefts.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(flap)));
      rights.setMatrixAt(i, wingMatrix.multiplyMatrices(bird.matrix, wingRoll.makeRotationZ(-flap)));
    });
    for (const inst of [bodies, lefts, rights]) inst.instanceMatrix.needsUpdate = true;
  }
  update(0, 0);
  return { group, update };
}

// Open water, away from the piers and the ferries' way in
const WHALE_SPOTS = [[37.8119, -122.4142], [37.8068, -122.3962], [37.8122, -122.4019]];
const WHALE_EVERY = 38; // seconds
const WHALE_TIME = 9;

function createMistTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Now and then a humpback whale comes up for air: its back rolls through the surface, and the tail goes last. */
export function createWhale() {
  const group = new THREE.Group();
  group.name = 'Whale';
  const R = 15; // the back follows a circle this wide, most of it under water
  const parts = [];
  const RINGS = 26;
  const SIDES = 10;
  const spine = new THREE.BufferGeometry();
  const points = [];
  const faces = [];
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const a = (t - 0.5) * 1.15;
    const thick = 1.9 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.86)), 0.7) * (1 - t * 0.35);
    for (let k = 0; k < SIDES; k++) {
      const b = (k / SIDES) * Math.PI * 2;
      const r = R + Math.cos(b) * thick * 0.85;
      points.push(Math.sin(b) * thick, Math.cos(a) * r, -Math.sin(a) * r);
      if (i < RINGS) {
        const [p, q] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES)];
        faces.push(p, p + SIDES, q, q, p + SIDES, q + SIDES);
      }
    }
  }
  spine.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  spine.setIndex(faces);
  spine.computeVertexNormals();
  parts.push(spine);
  const place = (geo, a, r) => geo.deleteAttribute('uv').rotateX(-a).translate(0, Math.cos(a) * r, -Math.sin(a) * r);
  parts.push(place(new THREE.ConeGeometry(0.4, 0.7, 5).scale(0.35, 1, 1.5), 0.27, R + 1.15));
  for (const side of [-1, 1]) {
    // One half of the tail
    const fluke = new THREE.ConeGeometry(1.0, 3.6, 4).scale(1, 1, 0.16).rotateX(Math.PI / 2).rotateY(side * 1.15).translate(side * 1.6, 0, -0.9);
    parts.push(place(fluke, 0.6, R + 1.1));
  }
  const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x2b3640, roughness: 0.38, side: THREE.DoubleSide }));
  const spout = new THREE.Group();
  const mist = createMistTexture();
  const puffs = [0, 1, 2].map((k) => {
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: mist, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    puff.position.set(k * 0.2, 1.4 + k * 1.7, 0);
    puff.scale.setScalar(2.4 + k * 1.1);
    spout.add(puff);
    return puff;
  });
  group.add(body, spout);
  group.visible = false;

  function update(t, dayFactor) {
    const into = t % WHALE_EVERY;
    group.visible = t > 0 && into < WHALE_TIME && dayFactor > 0.3;
    if (!group.visible) return;
    const turn = Math.floor(t / WHALE_EVERY);
    const [lat, lon] = WHALE_SPOTS[turn % WHALE_SPOTS.length];
    const { x, z } = latLonToXZ(lat, lon);
    const u = into / WHALE_TIME;
    group.position.set(x, 0.65, z);
    group.rotation.y = turn * 2.1;
    body.position.y = -R - 0.4;
    body.rotation.x = THREE.MathUtils.lerp(-1.15, 1.15, u);
    const puff = THREE.MathUtils.clamp((u - 0.28) / 0.2, 0, 1);
    spout.position.set(0, 0.6, 3);
    spout.scale.setScalar(0.4 + puff * 0.9);
    for (const p of puffs) p.material.opacity = Math.sin(puff * Math.PI) * 0.85;
  }
  return { group, update };
}

/**
 * Cars on Interstate 80: over the Bay Bridge and along the raised freeway to the slab edge.
 * Westbound (into the city) uses the bridge's upper deck, eastbound the lower one.
 */
export function createBridgeTraffic(kit, mats, routes) {
  const west = latLonToXZ(...BAY_BRIDGE.west);
  const east = latLonToXZ(...BAY_BRIDGE.east);
  const span = Math.hypot(east.x - west.x, east.z - west.z);
  const ux = (east.x - west.x) / span;
  const uz = (east.z - west.z) / span;
  const group = new THREE.Group();
  group.name = 'BayBridgeTraffic';

  // One line per deck, from the bridge's east end to the freeway's end, with the middle of three lanes at each point
  const lines = [[routes.up, BAY_BRIDGE.upperDeckY + 1, 1], [routes.low, BAY_BRIDGE.lowerDeckY + 1, -1]].map(([route, top, dir]) => {
    const pts = [];
    for (let d = span; d > 0; d -= 20) pts.push({ x: west.x + ux * d, y: top, z: west.z + uz * d, rx: uz, rz: -ux, lanes: 5 });
    // The mapped freeway starts with a short sidestep at the bridge, so cars steer to it over the first stretch instead
    pts.push(...route.filter((r) => Math.hypot(r.x - west.x, r.z - west.z) > 25));
    const rows = [];
    let length = 0;
    pts.forEach((p, i) => {
      if (i) length += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
      // Three lanes of cars, kept on the painted lanes as the road goes from five lanes to four and three
      rows.push({ x: p.x, y: p.y, z: p.z, rx: p.rx, rz: p.rz, mid: p.lanes === 4 ? 1.75 : 0, at: length });
    });
    const eased = rows.map((_, i) => {
      const near = rows.slice(Math.max(0, i - 3), i + 4);
      return near.reduce((sum, r) => sum + r.mid, 0) / near.length;
    });
    rows.forEach((r, i) => { r.mid = eased[i]; });
    return { rows, length, dir };
  });

  const colors = [0xf4f5f6, 0x2f3b47, 0xb8bec4, 0xa8322c, 0x2c5f8a, 0xf2bc2e, 0x7d8790];
  const cars = [];
  for (const line of lines) {
    for (let lane = 0; lane < 3; lane++) {
      const perLane = Math.round(line.length / 84);
      for (let k = 0; k < perLane; k++) {
        const n = cars.length;
        cars.push({
          line,
          side: (lane - 1) * 3.5,
          at: ((k + ((lane * 37 + k * 23) % 60) / 100) / perLane) * line.length,
          speed: 17 + ((lane * 3) % 5) * 1.3, // one speed per lane, so nobody drives through anybody
          tall: n % 6 === 4 ? 1.7 : 1.15,
          long: n % 6 === 4 ? 1.55 : 1.15,
          rank: ((n * 61) % 97) / 97, // the busier the hour, the more of them are out
          show: 1,
        });
      }
    }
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
  // The cars never leave the two lines, so one fixed sphere is enough for culling
  const bounds = new THREE.Box3()
    .setFromPoints(lines.flatMap((l) => l.rows.map((r) => new THREE.Vector3(r.x, r.y, r.z))))
    .getBoundingSphere(new THREE.Sphere());
  bounds.radius += 20;
  parts.forEach((inst) => { inst.boundingSphere = bounds; });

  const pose = new THREE.Object3D();
  pose.rotation.order = 'YXZ';
  function update(dt, demand = 1) {
    cars.forEach((c, i) => {
      const { rows, length, dir } = c.line;
      c.at = (((c.at + dir * c.speed * dt) % length) + length) % length;
      let lo = 0;
      let hi = rows.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (rows[m].at <= c.at) lo = m;
        else hi = m;
      }
      const a = rows[lo];
      const b = rows[hi];
      const f = (c.at - a.at) / (b.at - a.at || 1);
      const rx = a.rx + (b.rx - a.rx) * f;
      const rz = a.rz + (b.rz - a.rz) * f;
      const side = c.side + a.mid + (b.mid - a.mid) * f;
      c.show = THREE.MathUtils.clamp(c.show + (c.rank < demand ? 1 : -1) * (dt || 1) * 1.2, 0, 1);
      const grow = c.show * THREE.MathUtils.smoothstep(c.at, 4, 24) * THREE.MathUtils.smoothstep(length - c.at, 4, 24);
      pose.position.set(a.x + (b.x - a.x) * f + rx * side, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f + rz * side);
      pose.rotation.y = Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir);
      pose.rotation.x = -Math.atan2((b.y - a.y) * dir, Math.hypot(b.x - a.x, b.z - a.z));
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
