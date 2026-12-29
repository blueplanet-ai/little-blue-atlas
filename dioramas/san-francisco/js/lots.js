import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';
import { clipToSlab } from './spatial.js';
import { isLite } from './device.js';

/**
 * Paved parking lots, the Kirkland bus yard, a road-works yard and squares along the waterfront (data/lots.json).
 * The outlines are real. How many cars and buses stand in them is made up.
 */

const CELL = 12; // paving follows the ground in pieces of this size
const LIFT = 0.28; // above the ground, below the streets and sidewalks
const PIER_TOP = 2.4;
const STALL = 2.75;
const STALL_DEPTH = 5.2;
const AISLE = 6.6;

const seeded = (n) => {
  const s = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return s - Math.floor(s);
};

function inside(x, z, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

function createPavingTexture(base, joints) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(20,26,34,0.06)';
    ctx.fillRect(seeded(i) * size, seeded(i + 0.5) * size, 3, 3);
  }
  if (joints) {
    ctx.strokeStyle = 'rgba(70,66,58,0.32)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const at = (i * size) / 4;
      ctx.beginPath();
      ctx.moveTo(at, 0);
      ctx.lineTo(at, size);
      ctx.moveTo(0, at);
      ctx.lineTo(size, at);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** One low-poly vehicle: body, darker windows, roof. Colour comes from the instance, windows from the vertex colours. */
function createVehicle(boxes) {
  const pos = [];
  const col = [];
  for (const [w, h, d, y, zOff, shade] of boxes) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, zOff).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      const side = Math.abs(g.attributes.normal.getY(i)) < 0.5;
      const s = shade && side ? shade : 1;
      col.push(s, s, s);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildLots(lotsData, getElevation, { roadIndex, buildingIndex, pierIndex }) {
  const group = new THREE.Group();
  group.name = 'WaterfrontLots';
  const maxX = WORLD_WIDTH / 2 - 0.5;
  const maxZ = WORLD_DEPTH / 2 - 0.5;

  const surfaceY = (x, z) => {
    const ground = getElevation(x, z);
    return pierIndex.isOnPier(x, z) ? Math.max(ground + LIFT, PIER_TOP + 0.1) : ground + LIFT;
  };
  const isDry = (x, z) => getElevation(x, z) > 0.7 || pierIndex.isOnPier(x, z);

  const paving = { asphalt: [], stone: [] };
  const lines = [];
  const cars = [];
  const buses = [];

  function pave(list, pts) {
    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    for (let x = Math.floor(Math.min(...xs) / CELL) * CELL; x < Math.max(...xs); x += CELL) {
      for (let z = Math.floor(Math.min(...zs) / CELL) * CELL; z < Math.max(...zs); z += CELL) {
        const cx = x + CELL / 2;
        const cz = z + CELL / 2;
        const piece = clipToSlab(pts.map(([px, pz]) => [px - cx, pz - cz]), CELL / 2, CELL / 2);
        if (piece.length < 3) continue;
        const tris = THREE.ShapeUtils.triangulateShape(piece.map(([px, pz]) => new THREE.Vector2(px, -pz)), []);
        for (const tri of tris) {
          const [a, b, c] = tri.map((i) => [piece[i][0] + cx, piece[i][1] + cz]);
          const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
          if (!isDry(...mid)) continue;
          const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) >= 0;
          for (const [px, pz] of up ? [a, b, c] : [a, c, b]) list.push(px, surfaceY(px, pz), pz);
        }
      }
    }
  }

  /** Rows of stalls along the lot's longest side, each pair of rows sharing an aisle. */
  function layOut(pts, seed, { width, depth, aisle, fill, into, paint }) {
    let best = 0;
    let ux = 1;
    let uz = 0;
    pts.forEach(([ax, az], i) => {
      const [bx, bz] = pts[(i + 1) % pts.length];
      const l = Math.hypot(bx - ax, bz - az);
      if (l > best) [best, ux, uz] = [l, (bx - ax) / l, (bz - az) / l];
    });
    const along = pts.map(([x, z]) => x * ux + z * uz);
    const across = pts.map(([x, z]) => -x * uz + z * ux);
    const at = (s, t) => [s * ux - t * uz, s * uz + t * ux];
    const fits = ([x, z]) =>
      Math.abs(x) < maxX - 1 && Math.abs(z) < maxZ - 1 && inside(x, z, pts) && isDry(x, z) &&
      !roadIndex.isOnRoadAsphalt(x, z, 3) && !buildingIndex.isInsideBuilding(x, z, 0.8);

    const module = 2 * depth + aisle;
    const s1 = Math.max(...along) - 1;
    const t1 = Math.max(...across) - 1;
    let n = seed * 1000;
    for (let t0 = Math.min(...across) + 1; t0 < t1; t0 += module) {
      for (const [row, face] of [[t0, 0], [t0 + depth + aisle, Math.PI]]) {
        for (let s = Math.min(...along) + 1; s + width < s1; s += width) {
          n++;
          const corners = [at(s, row), at(s + width, row), at(s + width, row + depth), at(s, row + depth)];
          if (!corners.every(fits)) continue;
          if (paint) {
            for (const e of [s, s + width]) {
              const [a, b, c, d] = [at(e - 0.07, row), at(e + 0.07, row), at(e + 0.07, row + depth), at(e - 0.07, row + depth)];
              for (const [x, z] of [a, d, c, a, c, b]) lines.push(x, surfaceY(x, z) + 0.05, z);
            }
          }
          if (seeded(n) > fill) continue;
          const [x, z] = at(s + width / 2, row + depth / 2);
          into.push({ x, y: surfaceY(x, z) + 0.02, z, turn: Math.atan2(-uz, ux) + face + (seeded(n + 0.3) > 0.8 ? Math.PI : 0), n });
        }
      }
    }
  }

  (lotsData?.lots || []).forEach((lot, i) => {
    const pts = clipToSlab(lot.p, maxX, maxZ);
    if (pts.length < 3) return;
    pave(lot.k === 'plaza' ? paving.stone : paving.asphalt, pts);
    if (lot.k === 'parking') {
      layOut(pts, i + 1, { width: STALL, depth: STALL_DEPTH, aisle: AISLE, fill: isLite ? 0.22 : 0.42, into: cars, paint: true });
    } else if (lot.k === 'yard') {
      layOut(pts, i + 1, { width: 3.4, depth: 6, aisle: 12, fill: 0.3, into: cars, paint: false });
    } else if (lot.k === 'buses') {
      layOut(pts, i + 1, { width: 3.9, depth: 13.2, aisle: 9, fill: 0.72, into: buses, paint: false });
    }
  });

  const addSurface = (list, material, name) => {
    if (!list.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    const uv = [];
    for (let i = 0; i < list.length; i += 3) uv.push(list[i] / 12, list[i + 2] / 12);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.name = name;
    group.add(mesh);
  };
  const surface = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  addSurface(paving.asphalt, surface(createPavingTexture('#7b838d', false)), 'LotAsphalt');
  addSurface(paving.stone, surface(createPavingTexture('#cfc7b8', true)), 'LotPlazas');
  addSurface(lines, new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'LotStalls');

  const addVehicles = (list, geometry, colors, name) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), list.length);
    const matrix = new THREE.Object3D();
    const color = new THREE.Color();
    list.forEach((v, i) => {
      matrix.position.set(v.x, v.y, v.z);
      matrix.rotation.set(0, v.turn, 0);
      matrix.updateMatrix();
      mesh.setMatrixAt(i, matrix.matrix);
      mesh.setColorAt(i, color.set(colors[Math.floor(seeded(v.n + 0.7) * colors.length)]));
    });
    mesh.castShadow = true;
    mesh.name = name;
    group.add(mesh);
  };
  const car = createVehicle([[1.85, 0.75, 4.4, 0.25, 0, 0], [1.6, 0.55, 2.3, 1.0, -0.15, 0.3]]);
  addVehicles(cars, car, [0xf4f5f6, 0xd9dde1, 0x9aa3ab, 0x4a525c, 0x2c323a, 0xb03a34, 0x2f5f8f, 0x8c9a86], 'ParkedCars');
  const bus = createVehicle([[2.6, 1.0, 12, 0.35, 0, 0], [2.56, 0.95, 11.9, 1.35, 0, 0.3], [2.6, 0.6, 12, 2.3, 0, 0]]);
  addVehicles(buses, bus, [0xe4e5e6, 0xdadcde, 0xe4e5e6, 0xeceded, 0xc9514a], 'ParkedBuses');

  return { group, cars: cars.length, buses: buses.length };
}
