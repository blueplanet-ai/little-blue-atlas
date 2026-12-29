import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isLite } from './device.js';

/**
 * South Beach Harbor, between Pier 40 and Oracle Park: floating docks with moored sailboats behind a breakwater.
 * The lines are the ones mapped in OpenStreetMap, in model metres [x, z]. The short finger docks are spaced evenly.
 */
const DOCKS = [
  { p: [[1928, 1445], [1683, 1463]], berths: true },
  { p: [[1927, 1498], [1687, 1516]], berths: true },
  { p: [[1931, 1547], [1690, 1565]], berths: true },
  { p: [[1930, 1591], [1693, 1608]], berths: true },
  { p: [[1934, 1632], [1696, 1649]], berths: true },
  { p: [[1931, 1672], [1700, 1689]], berths: true },
  { p: [[1900, 1711], [1702, 1725]], berths: true },
  { p: [[1867, 1400], [1728, 1411], [1695, 1413]] }, // South Guest Dock
  { p: [[1702, 1725], [1690, 1565], [1683, 1463], [1679, 1407]] }, // the walkway that joins them
];
const FISHING_PIER = [[1882, 1742], [1704, 1753]];
const BREAKWATER = [[1897, 1773], [1975, 1683], [1981, 1670], [1981, 1662], [1956, 1343]];
const WATER_Y = 0.65;

/** A bar from a to b: `w` wide, from height y0 to y1. */
function bar([ax, az], [bx, bz], w, y0, y1, wTop = w) {
  const len = Math.hypot(bx - ax, bz - az);
  const geo = new THREE.BoxGeometry(w, y1 - y0, len);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setX(i, Math.sign(pos.getX(i)) * wTop * 0.5);
  geo.computeVertexNormals();
  return geo.rotateY(Math.atan2(bx - ax, bz - az)).translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
}

export function buildSouthBeachHarbor() {
  const group = new THREE.Group();
  group.name = 'SouthBeachHarbor';
  const planks = [];
  const boats = [];
  for (const { p, berths } of DOCKS) {
    for (let i = 1; i < p.length; i++) planks.push(bar(p[i - 1], p[i], 2.6, 0.2, 1.15));
    if (!berths) continue;
    const [[ax, az], [bx, bz]] = p;
    const len = Math.hypot(bx - ax, bz - az);
    const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
    for (let d = 5, n = 0; d < len - 12; d += 11, n++) {
      for (const s of [1, -1]) {
        const at = (along, out) => [ax + ux * along - uz * out * s, az + uz * along + ux * out * s];
        planks.push(bar(at(d, 1), at(d, 13), 1, 0.3, 1.05));
        // One berth in six is empty
        const r = Math.sin(n * 12.9 + s * 4.1 + az) * 43758.5;
        const f = r - Math.floor(r);
        if (f > 0.83) continue;
        const [x, z] = at(d + 5.4, 8.2);
        boats.push({ x, z, turn: Math.atan2(uz * s, -ux * s) + Math.PI / 2, size: 0.8 + f * 0.35 });
      }
    }
  }
  const dockMesh = new THREE.Mesh(mergeGeometries(planks), new THREE.MeshStandardMaterial({ color: 0xb59f80, roughness: 0.92 }));
  dockMesh.receiveShadow = true;

  const stone = BREAKWATER.slice(1).map((b, i) => bar(BREAKWATER[i], b, 9, -2.2, 2.3, 4));
  stone.push(bar(...FISHING_PIER, 5, 1.7, 2.4));
  const wall = new THREE.Mesh(mergeGeometries(stone), new THREE.MeshStandardMaterial({ color: 0xa39d90, roughness: 0.95 }));
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(dockMesh, wall);

  // Boats: hull and mast share one mesh each, so the harbor costs four draw calls
  const hull = new THREE.CylinderGeometry(1.5, 0.7, 1.4, isLite ? 6 : 8).scale(1, 1, 3.2).translate(0, 0.65, 0);
  const rig = mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.11, 12.5, 4).translate(0, 7.4, 0.8),
    new THREE.CylinderGeometry(0.16, 0.16, 4.4, 5).rotateX(Math.PI / 2).translate(0, 2.7, -1.5),
    new THREE.BoxGeometry(1.5, 0.7, 2.6).translate(0, 1.6, 0.6),
  ]);
  const hulls = new THREE.InstancedMesh(hull, new THREE.MeshStandardMaterial({ roughness: 0.5 }), boats.length);
  const rigs = new THREE.InstancedMesh(rig, new THREE.MeshStandardMaterial({ color: 0xe4e7e8, roughness: 0.6 }), boats.length);
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  boats.forEach(({ x, z, turn, size }, i) => {
    pose.position.set(x, WATER_Y, z);
    pose.rotation.y = turn;
    pose.scale.setScalar(size);
    pose.updateMatrix();
    hulls.setMatrixAt(i, pose.matrix);
    rigs.setMatrixAt(i, pose.matrix);
    hulls.setColorAt(i, tint.setHex([0xf7f7f3, 0xf7f7f3, 0x2d4f73, 0xf1ece0, 0x9c3b34, 0xf7f7f3][i % 6]));
  });
  hulls.castShadow = true;
  group.add(hulls, rigs);
  return group;
}
