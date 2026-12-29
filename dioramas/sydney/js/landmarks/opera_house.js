import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { getGraniteTexture, getOperaTileTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

const SPHERE_RADIUS = 75.2; // Utzon's exact spherical solution: every shell cut from R = 75.2 m

// Exact world center and 57-vertex outer ring extracted from OSM relation 9596872 (Sydney Opera House)
export const OPERA_CENTER = { x: 245.7, z: -235.7 };
export const OPERA_PODIUM_RING = [
  [261.9, -145.9], [222.3, -155.2], [213.4, -157.3], [181.9, -164.7], [178.2, -165.6],
  [179.8, -172.1], [184.2, -190.6], [187.2, -202.5], [189.1, -210.3], [190.2, -215.5],
  [195.6, -238.2], [199.5, -254.4], [200.4, -258.1], [202.7, -267.8], [202.4, -269.2],
  [201.9, -271.6], [201.5, -273.9], [199.6, -283.5], [202.8, -295.2], [204.5, -301.8],
  [199.3, -302.9], [201.1, -310.8], [201.4, -311.9], [201.6, -313.0], [203.5, -321.4],
  [207.7, -322.8], [214.5, -324.1], [220.1, -325.1], [226.7, -325.5], [233.5, -325.3],
  [239.7, -324.7], [249.9, -322.3], [258.1, -319.4], [258.8, -315.6], [259.9, -308.9],
  [260.6, -300.4], [257.2, -299.9], [258.1, -292.8], [259.1, -286.0], [263.5, -284.7],
  [278.5, -304.3], [281.8, -303.9], [286.2, -303.7], [292.6, -302.3], [297.4, -300.4],
  [302.3, -298.1], [306.5, -295.5], [310.0, -293.2], [313.3, -289.4], [306.6, -260.9],
  [297.1, -247.7], [282.9, -188.6], [279.8, -177.1], [278.9, -173.4], [277.1, -166.1],
  [267.6, -168.3], [264.1, -153.6],
];

/**
 * Compute sphere center of radius R passing through 3D triangle (a, b, c)
 * with outward normal biased toward +X for the right cheek.
 */
function circumsphereCenter(a, b, c, R) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  const abXac = new THREE.Vector3().crossVectors(ab, ac);
  const denom = 2 * abXac.lengthSq();
  const t1 = new THREE.Vector3().crossVectors(abXac, ab).multiplyScalar(ac.lengthSq());
  const t2 = new THREE.Vector3().crossVectors(ac, abXac).multiplyScalar(ab.lengthSq());
  const offset = t1.add(t2).divideScalar(denom);
  const O = new THREE.Vector3().addVectors(a, offset);
  const r2 = offset.lengthSq();
  const d = Math.sqrt(Math.max(4.0, R * R - r2));
  const normal = abXac.normalize();
  if (normal.x < 0) normal.negate();
  return O.clone().addScaledVector(normal, -d);
}

/**
 * Build a single continuous Opera House vault from two mirrored spherical triangles
 * strictly on spheres of radius R = 75.2 m. Opens toward -Z (harbour north) with a strong
 * forward lean so adjacent sails nest and overlap instead of standing like isolated spikes.
 */
function buildSphericalShellVault({
  peakHeight = 52,
  halfWidth = 22,
  depth = 38,
  thickness = 0.95,
  uSegs = 16,
  vSegs = 12,
}) {
  const R = SPHERE_RADIUS;
  // Right-cheek 3 exact corners (forward-leaning ridge toward open mouth -Z):
  //   A: rear spine footing nested against neighboring shell (x = 0, y = 0, z = +depth*0.44)
  //   B: soaring overhanging crest above harbour mouth (x = 0, y = peakHeight, z = -depth*0.56)
  //   C: broad flared outer pedestal springpoint (x = halfWidth, y = 0, z = +depth*0.08)
  const A = new THREE.Vector3(0, 0, depth * 0.44);
  const B = new THREE.Vector3(0, peakHeight, -depth * 0.56);
  const C = new THREE.Vector3(halfWidth, 0, depth * 0.08);

  const CR = circumsphereCenter(A, B, C, R);
  const rYZ = Math.sqrt(Math.max(1.0, R * R - CR.x * CR.x));

  const angA = Math.atan2(A.y - CR.y, A.z - CR.z);
  const angB = Math.atan2(B.y - CR.y, B.z - CR.z);
  let dAng = angB - angA;
  if (dAng > Math.PI) dAng -= Math.PI * 2;
  if (dAng < -Math.PI) dAng += Math.PI * 2;

  const nC = C.clone().sub(CR).normalize();
  const pos = [];
  const uv = [];
  const indices = [];
  const mouthProfileRight = [];

  const sampleRightPoint = (u, v) => {
    const a = angA + dAng * u;
    const ridgePt = new THREE.Vector3(0, CR.y + rYZ * Math.sin(a), CR.z + rYZ * Math.cos(a));
    if (v <= 0.0001) return ridgePt;
    const nR = ridgePt.sub(CR).normalize();
    // Slight billowing belly along mid-sail while remaining strictly on the R = 75.2 m sphere
    const vCurve = Math.pow(v, 0.96);
    const blend = nR.clone().multiplyScalar(1 - vCurve).addScaledVector(nC, vCurve).normalize();
    const p = CR.clone().addScaledVector(blend, R);
    if (u < 0.02 || v > 0.99) p.y = Math.max(0, p.y);
    return p;
  };

  for (let j = 0; j <= vSegs; j++) {
    mouthProfileRight.push(sampleRightPoint(1, j / vSegs));
  }

  const buildCheek = (side, radialShift = 0, flipWinding = false) => {
    const baseIdx = pos.length / 3;
    const stride = vSegs + 1;
    for (let i = 0; i <= uSegs; i++) {
      const u = i / uSegs;
      for (let j = 0; j <= vSegs; j++) {
        const v = j / vSegs;
        const p = sampleRightPoint(u, v);
        if (radialShift !== 0) {
          const rad = p.clone().sub(CR).normalize();
          p.addScaledVector(rad, radialShift);
        }
        if (j === 0) p.x = 0; // crisp central ridge seam
        pos.push(side * p.x, Math.max(0, p.y), p.z);
        uv.push(u * 2.0, v * 2.0);
      }
    }
    for (let i = 0; i < uSegs; i++) {
      for (let j = 0; j < vSegs; j++) {
        const a = baseIdx + i * stride + j;
        const b = baseIdx + (i + 1) * stride + j;
        const c = baseIdx + (i + 1) * stride + (j + 1);
        const d = baseIdx + i * stride + (j + 1);
        if ((side > 0) !== flipWinding) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
      }
    }
  };

  buildCheek(1, 0, false);
  buildCheek(-1, 0, false);
  buildCheek(1, -thickness, true);
  buildCheek(-1, -thickness, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, mouthProfileRight };
}

/**
 * Recessed bronze-mullioned glowing glass wall dropped straight down from the shell's EXACT 3D mouth curve!
 */
function buildMouthGlassWall(mouthRight, glassMat, mullionMat) {
  const g = new THREE.Group();
  const zInset = 4.2;
  const pos = [];
  const uv = [];
  const idx = [];
  const ptsFull = [];
  for (let i = mouthRight.length - 1; i >= 0; i--) {
    const p = mouthRight[i];
    ptsFull.push([-p.x * 0.88, Math.max(0, p.y * 0.90), p.z + zInset]);
  }
  for (let i = 1; i < mouthRight.length; i++) {
    const p = mouthRight[i];
    ptsFull.push([p.x * 0.88, Math.max(0, p.y * 0.90), p.z + zInset]);
  }
  for (let i = 0; i < ptsFull.length; i++) {
    const [x, y, z] = ptsFull[i];
    const u = i / Math.max(1, ptsFull.length - 1);
    pos.push(x, 0, z, x, y, z);
    uv.push(u, 0, u, 1);
  }
  for (let i = 0; i < ptsFull.length - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, d = i * 2 + 2;
    idx.push(a, b, c, a, c, d);
  }
  const glassGeo = new THREE.BufferGeometry();
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  glassGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  glassGeo.setIndex(idx);
  glassGeo.computeVertexNormals();
  g.add(new THREE.Mesh(glassGeo, glassMat));

  const step = Math.max(1, Math.floor(ptsFull.length / 9));
  for (let i = 2; i < ptsFull.length - 2; i += step) {
    const [x, y, z] = ptsFull[i];
    if (y < 2.2) continue;
    const mul = new THREE.Mesh(new THREE.BoxGeometry(0.42, y - 0.6, 0.72), mullionMat);
    mul.position.set(x, (y - 0.6) * 0.5, z + 0.15);
    g.add(mul);
  }
  return g;
}

/**
 * Helper to extrude a world-space XZ ring relative to OPERA_CENTER from y0 to y1.
 * Note: rotateX(-PI/2) maps Shape (x, y) -> Mesh (x, -y).
 */
function extrudeLocalRing(ringWorld, y0, y1) {
  const shape = new THREE.Shape();
  shape.moveTo(ringWorld[0][0] - OPERA_CENTER.x, -(ringWorld[0][1] - OPERA_CENTER.z));
  for (let i = 1; i < ringWorld.length; i++) {
    shape.lineTo(ringWorld[i][0] - OPERA_CENTER.x, -(ringWorld[i][1] - OPERA_CENTER.z));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  return geo;
}

/**
 * Sydney Opera House on Bennelong Point / Dubbagullee (world-aligned to OSM relation 9596872).
 * 183 m long x 120 m wide stepped granite podium grounded to -2.5 m seabed,
 * overlapping forward-leaning R = 75.2 m spherical vaults fanning naturally at 22 degrees,
 * highest Concert Hall shell peaking at 67.0 m above sea level (13.0 m podium + 54.0 m vault).
 */
export function buildOperaHouse() {
  const group = new THREE.Group();
  group.name = 'SydneyOperaHouse';
  // World-aligned exactly on OPERA_CENTER so OPERA_PODIUM_RING matches OSM relation 9596872 with 0 m drift
  group.position.set(OPERA_CENTER.x, 0, OPERA_CENTER.z);
  group.rotation.y = 0;

  addPedestrianObstacle(OPERA_CENTER.x, OPERA_CENTER.z, 74);

  const graniteTex = getGraniteTexture();
  const tileTex = getOperaTileTexture();

  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0xcab6a5,
    map: graniteTex,
    roughness: 0.86,
    metalness: 0.04,
  });
  const concourseMat = new THREE.MeshStandardMaterial({
    color: 0xd6c5b5,
    map: graniteTex,
    roughness: 0.84,
    metalness: 0.03,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: 0xbfaea0,
    roughness: 0.88,
  });

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xfbf8f1,
    map: tileTex,
    roughness: 0.28,
    metalness: 0.06,
    emissive: new THREE.Color(0xffe6ba),
    emissiveIntensity: 0.0,
    side: THREE.DoubleSide,
  });
  const shellUplight = applyUplightShader(shellMat, {
    height: 60.0,
    span: 130.0,
    baseBoost: 1.15,
    topKeep: 0.35,
    roofDamp: 0.16,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x22303c,
    emissive: new THREE.Color(0xffbe68),
    emissiveIntensity: 0.0,
    roughness: 0.18,
    metalness: 0.55,
    side: THREE.DoubleSide,
  });
  const mullionMat = new THREE.MeshStandardMaterial({
    color: 0x4c3a28,
    roughness: 0.52,
    metalness: 0.45,
  });

  // 1. Exact mapped stepped granite podium grounded to -2.5 m seabed
  const podGroup = new THREE.Group();
  const baseSlab = new THREE.Mesh(extrudeLocalRing(OPERA_PODIUM_RING, -2.5, 6.5), podiumMat);
  baseSlab.receiveShadow = true;
  baseSlab.castShadow = true;
  podGroup.add(baseSlab);

  // Upper podium deck (y = 6.5 .. 13.0) supporting the two main halls, leaving southern forecourt lower
  const upperHallRing = [
    [194.5, -197.0],
    [282.5, -177.5],
    [309.5, -289.0],
    [279.0, -301.0],
    [261.0, -284.0],
    [256.5, -319.0],
    [206.0, -321.5],
    [202.0, -271.0],
  ];
  const upperDeck = new THREE.Mesh(extrudeLocalRing(upperHallRing, 6.5, 13.0), concourseMat);
  upperDeck.receiveShadow = true;
  upperDeck.castShadow = true;
  podGroup.add(upperDeck);

  // Monumental southern staircase flush against southern edge of upperHallRing ([194.5,-197.0] -> [282.5,-177.5])
  const stairGroup = new THREE.Group();
  stairGroup.position.set(238.5 - OPERA_CENTER.x, 0, -187.2 - OPERA_CENTER.z);
  stairGroup.rotation.y = -0.218; // Three.js rotation.y: local +X aligns with (88, +19.5), steps descend SSW (+Z)
  const stairSteps = 8;
  for (let i = 0; i < stairSteps; i++) {
    const f = i / stairSteps;
    const h = THREE.MathUtils.lerp(6.9, 13.0, f + 1 / stairSteps);
    const step = new THREE.Mesh(new THREE.BoxGeometry(58, h - 6.3, 3.0), stepMat);
    step.position.set(0, 6.3 + (h - 6.3) * 0.5, 21.0 - i * 2.8);
    step.receiveShadow = true;
    stairGroup.add(step);
  }
  podGroup.add(stairGroup);

  // Bennelong Restaurant SW terrace plinth (y = 6.5 .. 9.5) seated inside lower podium edge
  const bennRing = [
    [183.5, -172.0],
    [219.5, -163.5],
    [225.5, -211.0],
    [192.5, -219.0],
  ];
  const restDeck = new THREE.Mesh(extrudeLocalRing(bennRing, 6.5, 9.5), concourseMat);
  restDeck.receiveShadow = true;
  podGroup.add(restDeck);

  mergeStatic(podGroup);
  group.add(podGroup);

  // 2. Shell Groups — exact OSM positions, bearings & overlapping R = 75.2 m spherical vaults
  const shellsGroup = new THREE.Group();
  const glassGroup = new THREE.Group();
  const mullionsGroup = new THREE.Group();

  function addShellGroup(cfgList, gx, gy, gz, rotY) {
    const sg = new THREE.Group();
    sg.position.set(gx, gy, gz);
    sg.rotation.y = rotY;
    const gg = new THREE.Group();
    gg.position.set(gx, gy, gz);
    gg.rotation.y = rotY;
    const mg = new THREE.Group();
    mg.position.set(gx, gy, gz);
    mg.rotation.y = rotY;

    for (const cfg of cfgList) {
      const { geo, mouthProfileRight } = buildSphericalShellVault(cfg);
      const vault = new THREE.Mesh(geo, shellMat);
      vault.position.set(0, cfg.yOff || 0, cfg.zOff || 0);
      if (cfg.flipZ) vault.rotation.y = Math.PI;
      vault.castShadow = true;
      vault.receiveShadow = true;
      sg.add(vault);

      if (cfg.glass) {
        const gw = buildMouthGlassWall(mouthProfileRight, glassMat, mullionMat);
        const wallMesh = gw.children[0];
        gw.remove(wallMesh);
        wallMesh.position.set(0, 0, cfg.zOff || 0);
        if (cfg.flipZ) wallMesh.rotation.y = Math.PI;
        gg.add(wallMesh);

        gw.position.set(0, 0, cfg.zOff || 0);
        if (cfg.flipZ) gw.rotation.y = Math.PI;
        mg.add(gw);
      }
    }
    shellsGroup.add(sg);
    glassGroup.add(gg);
    mullionsGroup.add(mg);
  }

  // Concert Hall (west, OSM bearing +2.5 deg E of N -> rotY = -0.044)
  // World axis (229.3, -261.0) -> local (-16.4, 13.0, -25.3); peak = 13.0 + 54.0 = 67.0 m ASL!
  addShellGroup(
    [
      { peakHeight: 30, halfWidth: 22.5, depth: 34, zOff: -45, glass: true },
      { peakHeight: 43, halfWidth: 25.0, depth: 38, zOff: -24, glass: false },
      { peakHeight: 54.0, halfWidth: 25.5, depth: 44, zOff: -1, glass: false },
      { peakHeight: 34, halfWidth: 21.0, depth: 34, zOff: 15, flipZ: true, glass: false },
      { peakHeight: 37, halfWidth: 18.5, depth: 34, zOff: 30, flipZ: true, glass: true },
    ],
    229.3 - OPERA_CENTER.x, 13.0, -261.0 - OPERA_CENTER.z, -0.044
  );

  // Joan Sutherland Theatre (east, OSM bearing +24.5 deg E of N -> rotY = -0.428, authentic 22° fan!)
  // World axis (278.6, -254.6) -> local (32.9, 13.0, -18.9); peak = 13.0 + 44.0 = 57.0 m ASL
  addShellGroup(
    [
      { peakHeight: 24, halfWidth: 18.5, depth: 28, zOff: -37, glass: true },
      { peakHeight: 34, halfWidth: 20.5, depth: 32, zOff: -19, glass: false },
      { peakHeight: 44.0, halfWidth: 20.0, depth: 38, zOff: 0, glass: false },
      { peakHeight: 28, halfWidth: 17.0, depth: 28, zOff: 12, flipZ: true, glass: false },
      { peakHeight: 30, halfWidth: 15.5, depth: 28, zOff: 25, flipZ: true, glass: true },
    ],
    278.6 - OPERA_CENTER.x, 13.0, -254.6 - OPERA_CENTER.z, -0.428
  );

  // Bennelong Restaurant (SW forecourt, OSM bearing +16.5 deg E of N -> rotY = -0.288)
  // World axis (202.5, -193.0) -> local (-43.2, 9.5, 42.7); peak = 9.5 + 19.5 = 29.0 m ASL
  addShellGroup(
    [
      { peakHeight: 19.5, halfWidth: 13.8, depth: 26, zOff: 6, flipZ: true, glass: true },
      { peakHeight: 14.0, halfWidth: 11.5, depth: 21, zOff: -5, glass: false },
    ],
    202.5 - OPERA_CENTER.x, 9.5, -193.0 - OPERA_CENTER.z, -0.288
  );

  mergeStatic(shellsGroup);
  mergeStatic(glassGroup);
  mergeStatic(mullionsGroup);
  group.add(shellsGroup, glassGroup, mullionsGroup);

  const halos = [
    { position: [-16, 26, -68], radius: 42, color: 0xffd28c, strength: 0.30 },
    { position: [38, 22, -52], radius: 36, color: 0xffd28c, strength: 0.26 },
    { position: [-43, 15, 45], radius: 22, color: 0xffc670, strength: 0.24 },
    { position: [-16, 46, -26], radius: 68, color: 0x2ec4ff, strength: 0.40, theme: 'vivid', pulse: 0.18 },
    { position: [33, 38, -19], radius: 62, color: 0xf24ca8, strength: 0.38, theme: 'vivid', pulse: 0.18, phase: 1.7 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    shellUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    shellUplight.uUplightTime.value = elapsed;
    const isVivid = activeTheme === 'vivid';
    const isNye = activeTheme === 'nye';
    shellMat.emissiveIntensity = nightFactor * (isVivid ? 0.82 : isNye ? 0.52 : 0.30);
    glassMat.emissiveIntensity = nightFactor * 0.72;
  }

  return { group, halos, update, setAppearance };
}
