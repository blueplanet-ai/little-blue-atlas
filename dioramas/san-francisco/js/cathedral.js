import * as THREE from 'three';

/**
 * The roof of the Cathedral of Saint Mary of the Assumption: a square that rises and folds into a cross,
 * from its OpenStreetMap outline and mapped heights (60 m roof, 77.7 m cross). The low building around it comes from the map data.
 */
const CORNERS = [[-1675.5, 1072.0], [-1613.5, 1062.1], [-1603.5, 1124.3], [-1665.5, 1134.2]];
const ARM = 21; // from the middle to the end of each arm of the cross
const HALF = 1.6; // half the width of an arm
const [FOOT, ROOF, CROSS] = [17, 60, 77.7];

export function createSaintMarys(getElevation) {
  const cx = CORNERS.reduce((s, p) => s + p[0], 0) / 4;
  const cz = CORNERS.reduce((s, p) => s + p[1], 0) / 4;
  const ground = getElevation(cx, cz);
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // The same ring of points at the foot (a square) and at the top (a cross)
  const foot = [];
  const top = [];
  const STEPS = 6;
  for (let i = 0; i < 4; i++) {
    const corner = CORNERS[i];
    const next = CORNERS[(i + 1) % 4];
    const prev = CORNERS[(i + 3) % 4];
    const len = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
    const u = [(next[0] - corner[0]) / len, (next[1] - corner[1]) / len];
    const v = [(prev[0] - corner[0]) / len, (prev[1] - corner[1]) / len];
    const inner = [cx - (u[0] + v[0]) * HALF, cz - (u[1] + v[1]) * HALF];
    const armIn = [cx - v[0] * ARM - u[0] * HALF, cz - v[1] * ARM - u[1] * HALF];
    const armOut = [armIn[0] + u[0] * 2 * HALF, armIn[1] + u[1] * 2 * HALF];
    const nextInner = [cx + (u[0] - v[0]) * HALF, cz + (u[1] - v[1]) * HALF];
    const middle = mix(corner, next, 0.5);
    for (let s = 0; s < STEPS; s++) {
      foot.push(mix(corner, middle, s / STEPS));
      top.push(mix(inner, armIn, s / STEPS));
    }
    for (let s = 0; s < STEPS; s++) {
      foot.push(mix(middle, next, s / STEPS));
      top.push(mix(armOut, nextInner, s / STEPS));
    }
  }

  const pos = [];
  const LEVELS = 8;
  const at = (i, l) => {
    const [x, z] = mix(foot[i], top[i], l / LEVELS);
    return [x, ground + FOOT + ((ROOF - FOOT) * l) / LEVELS, z];
  };
  for (let i = 0; i < foot.length; i++) {
    const j = (i + 1) % foot.length;
    for (let l = 0; l < LEVELS; l++) pos.push(...at(i, l), ...at(j, l), ...at(j, l + 1), ...at(i, l), ...at(j, l + 1), ...at(i, l + 1));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const stone = new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.7, side: THREE.DoubleSide });
  const shell = new THREE.Mesh(geo, stone);
  shell.castShadow = shell.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'SaintMarysCathedral';
  group.add(shell);
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a457, roughness: 0.4, metalness: 0.5 });
  const turn = -Math.atan2(CORNERS[1][1] - CORNERS[0][1], CORNERS[1][0] - CORNERS[0][0]);
  for (const [w, h, y] of [[0.7, CROSS - ROOF + 1, (CROSS + ROOF) / 2 - 0.5], [7, 0.7, CROSS - 5]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.7), gold);
    bar.position.set(cx, ground + y, cz);
    bar.rotation.y = turn;
    group.add(bar);
  }
  return group;
}
