import * as THREE from 'three';
import { latLonToXZ } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getGraniteTexture, getOperaTileTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

const SPHERE_RADIUS = 75.2; // Utzon's exact spherical solution: every shell cut from R = 75.2 m

/**
 * Compute circumcenter and circumradius of a 3D triangle (a, b, c).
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
  // Choose normal pointing outward (+X side for right cheek)
  if (normal.x < 0) normal.negate();
  return O.clone().addScaledVector(normal, -d);
}

/**
 * Build a single continuous Opera House vault from two mirrored spherical triangles
 * strictly on spheres of radius R = 75.2 m. Opens toward -Z (harbour north) with a razor-sharp
 * central ridge seam at x = 0 and returns both the shell geometry and the exact mouth arch points.
 */
function buildSphericalShellVault({
  peakHeight = 52,
  halfWidth = 20,
  depth = 28,
  thickness = 0.9,
  uSegs = 14,
  vSegs = 12,
}) {
  const R = SPHERE_RADIUS;
  // Right-cheek 3 exact corners:
  //   A: rear spine footing on podium (x = 0, y = 0, z = +depth*0.58)
  //   B: soaring front ridge crest overhanging the harbour mouth (x = 0, y = peakHeight, z = -depth*0.42)
  //   C: flared outer pedestal springpoint (x = halfWidth, y = 0, z = +depth*0.02)
  const A = new THREE.Vector3(0, 0, depth * 0.58);
  const B = new THREE.Vector3(0, peakHeight, -depth * 0.42);
  const C = new THREE.Vector3(halfWidth, 0, depth * 0.02);

  // Sphere center for the right cheek: EVERY point on the right cheek is strictly R = 75.2 m from CR!
  const CR = circumsphereCenter(A, B, C, R);
  const rYZ = Math.sqrt(Math.max(1.0, R * R - CR.x * CR.x)); // radius of exact ridge circle on x = 0

  // Angles of A and B on the x = 0 ridge circle centered at (0, CR.y, CR.z)
  const angA = Math.atan2(A.y - CR.y, A.z - CR.z);
  const angB = Math.atan2(B.y - CR.y, B.z - CR.z);
  let dAng = angB - angA;
  // Take the shorter arc bowing upward over the shell
  if (dAng > Math.PI) dAng -= Math.PI * 2;
  if (dAng < -Math.PI) dAng += Math.PI * 2;

  const nC = C.clone().sub(CR).normalize();
  const pos = [];
  const uv = [];
  const indices = [];
  const mouthProfileRight = [];

  // Build exact spherical triangle using (u: 0=A..1=B along true ridge circle, v: 0=ridge..1=foot C)
  const sampleRightPoint = (u, v) => {
    const a = angA + dAng * u;
    const ridgePt = new THREE.Vector3(0, CR.y + rYZ * Math.sin(a), CR.z + rYZ * Math.cos(a));
    if (v <= 0.0001) return ridgePt;
    const nR = ridgePt.sub(CR).normalize();
    // Smooth spherical lerp from ridge circle point to outer pedestal footing C, keeping exact radius R = 75.2
    const blend = nR.clone().multiplyScalar(1 - v).addScaledVector(nC, v).normalize();
    // For the bottom skirt (u = 0, back-to-foot), gently seat y >= 0 on the podium
    const p = CR.clone().addScaledVector(blend, R);
    if (u < 0.02 || v > 0.99) p.y = Math.max(0, p.y);
    return p;
  };

  // Capture exact mouth curve (u = 1, v = 0..1) so bronze glass curtain wall fits 100% flush!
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
        if (j === 0) p.x = 0; // razor-sharp central ridge seam
        // Ensure outer skirt pins smoothly down to podium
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

  // Outer tiled spherical surface + inner concrete ribbed thickness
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
  const zInset = 2.6; // recessed cleanly beneath the dramatic overhanging shell lip
  const pos = [];
  const uv = [];
  const idx = [];
  const ptsFull = [];
  for (let i = mouthRight.length - 1; i >= 0; i--) {
    const p = mouthRight[i];
    ptsFull.push([-p.x * 0.94, Math.max(0, p.y * 0.92), p.z + zInset]);
  }
  for (let i = 1; i < mouthRight.length; i++) {
    const p = mouthRight[i];
    ptsFull.push([p.x * 0.94, Math.max(0, p.y * 0.92), p.z + zInset]);
  }
  // Drop vertical quad ribbon from each arch curve point down to podium y = 0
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
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  g.add(glassMesh);

  // Dark bronze vertical mullions following the EXACT 3D mouth curve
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
 * Sydney Opera House on Bennelong Point / Dubbagullee.
 * 183 m long x 120 m wide, broad stepped pink-grey granite podium grounded to -2.5 m,
 * highest shell peaking at 67 m above sea level (13 m podium + 54 m vault).
 */
export function buildOperaHouse(getElevation) {
  const group = new THREE.Group();
  group.name = 'SydneyOperaHouse';

  const pt = latLonToXZ(-33.85680, 151.21530);
  const groundY = Math.max(2.6, getElevation(pt.x, pt.z));
  group.position.set(pt.x - 4, 0, pt.z - 2);
  group.rotation.y = -0.10;

  addPedestrianObstacle(pt.x - 4, pt.z - 2, 72);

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

  // 1. Broad stepped granite podium (183 m long x 120 m wide), grounded down to -2.5 m seabed
  const podGroup = new THREE.Group();
  const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(116, 9.0, 178), podiumMat);
  baseSlab.position.set(0, 2.0, 4); // top y = 6.5 m, bottom y = -2.5 m
  baseSlab.receiveShadow = true;
  baseSlab.castShadow = true;
  podGroup.add(baseSlab);

  const northApron = new THREE.Mesh(new THREE.BoxGeometry(112, 6.8, 30), concourseMat);
  northApron.position.set(0, 0.9, -74);
  northApron.receiveShadow = true;
  podGroup.add(northApron);

  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(106, 6.5, 118), concourseMat);
  upperDeck.position.set(0, 9.75, -14); // top y = 13.0 m
  upperDeck.receiveShadow = true;
  upperDeck.castShadow = true;
  podGroup.add(upperDeck);

  // Monumental southern forecourt staircase
  const stairSteps = 8;
  for (let i = 0; i < stairSteps; i++) {
    const f = i / stairSteps;
    const h = THREE.MathUtils.lerp(groundY + 1.2, 13.0, f + 1 / stairSteps);
    const step = new THREE.Mesh(new THREE.BoxGeometry(92, h, 3.6), stepMat);
    step.position.set(0, h * 0.5, 72 - i * 3.4);
    step.receiveShadow = true;
    podGroup.add(step);
  }
  // Low Bennelong Restaurant terrace jutting west-south on the podium
  const restDeck = new THREE.Mesh(new THREE.BoxGeometry(34, 4.2, 34), concourseMat);
  restDeck.position.set(-34, 8.6, 54);
  podGroup.add(restDeck);

  // Concrete piers flanking the podium edges down to -2.5 m
  for (let z = -72; z <= 58; z += 20) {
    for (const sx of [-56, 56]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.0, 9.0, 2.2), podiumMat);
      pier.position.set(sx, 2.0, z);
      podGroup.add(pier);
    }
  }
  mergeStatic(podGroup);
  group.add(podGroup);

  // 2. Shell Groups (exact R = 75.2 m spherical vaults opening NORTH over the harbour)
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

  // Concert Hall (western, larger group): highest shell peaks at 13.0 + 54.0 = 67.0 m above sea level!
  addShellGroup(
    [
      { peakHeight: 33, halfWidth: 16.5, depth: 24, zOff: -44, glass: true },
      { peakHeight: 54, halfWidth: 22.0, depth: 30, zOff: -24, glass: true },
      { peakHeight: 47, halfWidth: 20.5, depth: 28, zOff: -1, glass: false },
      { peakHeight: 38, halfWidth: 18.0, depth: 25, zOff: 18, glass: false },
      { peakHeight: 36, halfWidth: 18.5, depth: 26, zOff: 32, flipZ: true, glass: true },
    ],
    -24, 13.0, -6, 0.0
  );

  // Joan Sutherland Theatre (eastern group, rotated slightly non-parallel ~6° = 0.105 rad!)
  addShellGroup(
    [
      { peakHeight: 27, halfWidth: 14.2, depth: 21, zOff: -40, glass: true },
      { peakHeight: 42, halfWidth: 18.2, depth: 27, zOff: -21, glass: true },
      { peakHeight: 36, halfWidth: 17.0, depth: 24, zOff: 0, glass: false },
      { peakHeight: 29, halfWidth: 15.0, depth: 22, zOff: 16, glass: false },
      { peakHeight: 28, halfWidth: 15.2, depth: 23, zOff: 30, flipZ: true, glass: true },
    ],
    26, 13.0, -8, -0.105
  );

  // Bennelong Restaurant (third small shell group on SW forecourt)
  addShellGroup(
    [
      { peakHeight: 20, halfWidth: 11.5, depth: 18, zOff: 0, glass: true },
      { peakHeight: 14, halfWidth: 9.5, depth: 15, zOff: 10, flipZ: true, glass: true },
    ],
    -34, 10.7, 52, 0.18
  );

  mergeStatic(shellsGroup);
  mergeStatic(glassGroup);
  mergeStatic(mullionsGroup);
  group.add(shellsGroup, glassGroup, mullionsGroup);

  const halos = [
    { position: [-24, 24, -46], radius: 40, color: 0xffd28c, strength: 0.30 },
    { position: [26, 22, -40], radius: 34, color: 0xffd28c, strength: 0.26 },
    { position: [-34, 14, 54], radius: 22, color: 0xffc670, strength: 0.24 },
    { position: [-24, 46, -18], radius: 68, color: 0x2ec4ff, strength: 0.40, theme: 'vivid', pulse: 0.18 },
    { position: [26, 38, -14], radius: 62, color: 0xf24ca8, strength: 0.38, theme: 'vivid', pulse: 0.18, phase: 1.7 },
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
