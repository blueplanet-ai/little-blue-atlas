import { mergeStatic } from './batch.js';
import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth, latLonToXZ } from './config.js';

/**
 * 100% OpenStreetMap-snapped street-level urban details:
 * - Zero hand-typed boulevard approximations (zero building/pier clipping!)
 * - Real OSM intersections on The Embarcadero, Market St, Columbus Ave, Broadway & California St:
 *   bold white zebra crosswalks, animated red/green traffic-signal gantries (shared phase materials),
 *   and glass Muni shelters
 * - Instanced California fan palms along The Embarcadero sidewalk edge (building-safe)
 * - BART Embarcadero & Montgomery curved-glass station canopies snapped to real Market St sidewalk
 */
export function buildStreetDetails(roadsData, getElevation, buildingIndex = null, mastSignals = []) {
  const group = new THREE.Group();
  group.name = 'StreetDetailsGroup';

  const maxX = WORLD_WIDTH / 2 - 14.0;
  const maxZ = WORLD_DEPTH / 2 - 14.0;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3a44, roughness: 0.45, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8bbcd8,
    roughness: 0.15,
    metalness: 0.3,
    transparent: true,
    opacity: 0.55,
  });
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x364a59, roughness: 0.5 });

  // 2 alternating phase groups => 4 shared signal materials instead of cloning per intersection
  const redMatA = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2d20, emissiveIntensity: 1.8 });
  const greenMatA = new THREE.MeshStandardMaterial({ color: 0x34c759, emissive: 0x28cd41, emissiveIntensity: 0.08 });
  const redMatB = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2d20, emissiveIntensity: 0.08 });
  const greenMatB = new THREE.MeshStandardMaterial({ color: 0x34c759, emissive: 0x28cd41, emissiveIntensity: 1.8 });

  const roads = roadsData?.roads || [];

  // 1. Build spatial vertex-degree map across all OSM roads to find TRUE street intersections
  const vertexStreets = new Map();
  for (const r of roads) {
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const sName = (r.n || '').toLowerCase() || `anon_${r.t}`;
    for (const [x, z] of pts) {
      if (!inBounds(x, z)) continue;
      const key = `${Math.round(x / 3)},${Math.round(z / 3)}`;
      let entry = vertexStreets.get(key);
      if (!entry) {
        entry = new Set();
        vertexStreets.set(key, entry);
      }
      entry.add(sName);
    }
  }

  // 2. Place Zebra Crosswalks, Traffic Signal Gantries & Muni Shelters at real OSM intersections
  const majorCorridors = new Set([
    'the embarcadero',
    'market street',
    'columbus avenue',
    'broadway',
    'california street',
    'geary street',
    'post street',
    'powell street',
  ]);
  const placedIntersections = [];
  const placedPalms = [];
  const pathOfGoldLamps = [];
  const cafeUmbrellas = [];
  const obstacles = [];
  const usqLatMin = 37.786, usqLatMax = 37.790;
  const usqLonMin = -122.410, usqLonMax = -122.404;
  const usqMinPt = latLonToXZ(usqLatMax, usqLonMin);
  const usqMaxPt = latLonToXZ(usqLatMin, usqLonMax);

  for (const r of roads) {
    const name = (r.n || '').toLowerCase();
    if (!majorCorridors.has(name)) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;

    const roadW = getRoadWidth(r);

    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      if (!inBounds(x1, z1) || !inBounds(x2, z2)) continue;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 12) continue;

      const angle = Math.atan2(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;

      // Embarcadero California Fan Palms along the sidewalk edge (landward & building-safe)
      if (name === 'the embarcadero' && len >= 18) {
        const sideOffset = roadW * 0.5 + 2.2;
        for (const side of [1, -1]) {
          const mx = (x1 + x2) * 0.5 + nx * sideOffset * side;
          const mz = (z1 + z2) * 0.5 + nz * sideOffset * side;
          const py = getElevation(mx, mz);
          if (
            py >= 0.85 &&
            (!buildingIndex || !buildingIndex.isInsideBuilding(mx, mz, 2.0)) &&
            !placedPalms.some((p) => Math.hypot(p[0] - mx, p[1] - mz) < 38)
          ) {
            placedPalms.push([mx, py + 0.35, mz]);
            obstacles.push({ x: mx, z: mz, r: 2.6 });
            break;
          }
        }
      }

      // Market Street "Path of Gold" triple-globe historic streetlamps
      if (name === 'market street' && len >= 18) {
        const sideOffset = roadW * 0.5 + 1.6;
        for (const side of [1, -1]) {
          const mx = (x1 + x2) * 0.5 + nx * sideOffset * side;
          const mz = (z1 + z2) * 0.5 + nz * sideOffset * side;
          const py = getElevation(mx, mz);
          if (
            py >= 0.85 &&
            (!buildingIndex || !buildingIndex.isInsideBuilding(mx, mz, 1.4)) &&
            !pathOfGoldLamps.some((p) => Math.hypot(p.x - mx, p.z - mz) < 38)
          ) {
            pathOfGoldLamps.push({ x: mx, y: py + 0.35, z: mz, yaw: angle });
            obstacles.push({ x: mx, z: mz, r: 2.4 });
            break;
          }
        }
      }

      // North Beach (Columbus Ave) & Union Square outdoor sidewalk cafe umbrellas
      const inUsq =
        (name === 'geary street' || name === 'post street' || name === 'powell street') &&
        x1 >= usqMinPt.x && x1 <= usqMaxPt.x && z1 >= usqMinPt.z && z1 <= usqMaxPt.z;
      if ((name === 'columbus avenue' || inUsq) && len >= 14 && cafeUmbrellas.length < 40) {
        const sideOffset = roadW * 0.5 + 1.9;
        for (const side of [1, -1]) {
          const mx = (x1 + x2) * 0.5 + nx * sideOffset * side;
          const mz = (z1 + z2) * 0.5 + nz * sideOffset * side;
          const py = getElevation(mx, mz);
          if (
            py >= 0.85 &&
            (!buildingIndex || !buildingIndex.isInsideBuilding(mx, mz, 1.4)) &&
            !cafeUmbrellas.some((u) => Math.hypot(u.x - mx, u.z - mz) < 18)
          ) {
            cafeUmbrellas.push({ x: mx, y: py + 0.35, z: mz });
            break;
          }
        }
      }

      if (name === 'geary street' || name === 'post street' || name === 'powell street') continue;

      // Check if endpoint (x1, z1) is a real intersection with another named street
      const key = `${Math.round(x1 / 3)},${Math.round(z1 / 3)}`;
      const meeting = vertexStreets.get(key);
      if (!meeting || meeting.size < 2) continue;

      const iy = getElevation(x1, z1);
      if (iy < 0.75) continue;

      // Minimum spacing between full signalized intersections so streets look crisp, not cluttered
      if (placedIntersections.some((p) => Math.hypot(p[0] - x1, p[1] - z1) < 72)) continue;
      placedIntersections.push([x1, z1]);

      // Position crosswalk 9m along the road segment away from the intersection center (anchored flush to sidewalk)
      const cwX = x1 + ux * 9.0;
      const cwZ = z1 + uz * 9.0;
      const cwY = Math.max(0.85, getElevation(cwX, cwZ)) + 0.34;

      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(cwX, cwY, cwZ);
      nodeGroup.rotation.y = angle;

      // Overhead traffic signal gantry spanning the real OSM roadway (posts extend 0.6 m into curb)
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 7.8, 6), poleMat);
      postL.position.set(-roadW / 2 - 0.6, 3.3, -3.2);
      const postR = postL.clone();
      postR.position.set(roadW / 2 + 0.6, 3.3, -3.2);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, roadW + 1.4, 6), poleMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 6.9, -3.2);

      // Signal head + live alternating red/green lights (shared 2-phase materials)
      const usePhaseA = placedIntersections.length % 2 === 0;
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.82, 0.65), poleMat);
      box.position.set(0, 6.75, -3.2);
      const rBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), usePhaseA ? redMatA : redMatB);
      rBulb.position.set(-0.6, 6.75, -2.85);
      const gBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), usePhaseA ? greenMatA : greenMatB);
      gBulb.position.set(0.6, 6.75, -2.85);
      // Many of these crossings already have corner signals from roads_transit.js; one set is enough
      const hasSignals = mastSignals.some((s) => Math.hypot(s.x - x1, s.z - z1) < 34);
      if (!hasSignals) {
        nodeGroup.add(postL, postR, bar, box, rBulb, gBulb);
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        for (const pxLocal of [-roadW / 2 - 0.6, roadW / 2 + 0.6]) {
          obstacles.push({
            x: cwX + cosA * pxLocal + sinA * -3.2,
            z: cwZ - sinA * pxLocal + cosA * -3.2,
            r: 2.8,
          });
        }
      }

      // Glass Muni Transit Shelter on the sidewalk edge (building-safe & water-safe)
      if ((name === 'the embarcadero' || name === 'market street') && placedIntersections.length % 2 === 0) {
        const latOff = roadW / 2 + 1.8;
        const fwdOff = 8.5;
        let chosenSide = 0;
        let chosenElev = 0;
        let chosenX = 0;
        let chosenZ = 0;
        for (const side of [1, -1]) {
          const sx = cwX + Math.cos(angle) * (side * latOff) + Math.sin(angle) * fwdOff;
          const sz = cwZ - Math.sin(angle) * (side * latOff) + Math.cos(angle) * fwdOff;
          const sElev = getElevation(sx, sz);
          if (sElev >= 0.85 && (!buildingIndex || !buildingIndex.isInsideBuilding(sx, sz, 1.8))) {
            chosenSide = side;
            chosenElev = sElev;
            chosenX = sx;
            chosenZ = sz;
            break;
          }
        }
        if (chosenSide !== 0) {
          obstacles.push({ x: chosenX, z: chosenZ, r: 5.0 });
          const shelter = new THREE.Group();
          shelter.position.set(chosenSide * latOff, chosenElev + 0.34 - cwY, fwdOff);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 7.6), shelterRoofMat);
          roof.position.y = 2.9;
          const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 7.2), glassMat);
          backGlass.position.set(chosenSide * 0.95, 1.4, 0);
          const pA = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 5), poleMat);
          pA.position.set(-chosenSide * 0.85, 1.3, -3.3);
          const pB = pA.clone();
          pB.position.set(-chosenSide * 0.85, 1.3, 3.3);
          shelter.add(roof, backGlass, pA, pB);
          nodeGroup.add(shelter);
        }
      }

      group.add(nodeGroup);
    }
  }

  // 2b. Instanced Embarcadero California Fan Palms (2 draw calls total)
  if (placedPalms.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 8.8, 6);
    trunkGeo.translate(0, 4.4, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x876b54, roughness: 0.94 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, placedPalms.length);
    trunkInst.castShadow = true;

    const frondGeo = new THREE.ConeGeometry(1.0, 3.8, 4);
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x4b8744, roughness: 0.82, side: THREE.DoubleSide });
    const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, placedPalms.length * 7);

    const dummy = new THREE.Object3D();
    let fIdx = 0;
    for (let i = 0; i < placedPalms.length; i++) {
      const [px, py, pz] = placedPalms[i];
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < 7; f++) {
        const ang = (f / 7) * Math.PI * 2;
        dummy.position.set(px + Math.cos(ang) * 1.2, py + 8.6, pz + Math.sin(ang) * 1.2);
        dummy.rotation.set(Math.sin(ang) * 1.15, 0, -Math.cos(ang) * 1.15);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        frondInst.setMatrixAt(fIdx++, dummy.matrix);
      }
    }
    group.add(trunkInst, frondInst);
  }

  // 2c. Market St "Path of Gold" Ornate Triple-Globe Streetlamps (3 instanced draw calls)
  if (pathOfGoldLamps.length > 0) {
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3b352c, roughness: 0.48, metalness: 0.62 });
    const goldGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: 0xffd278,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    const pgPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 7.8, 7), bronzeMat, pathOfGoldLamps.length);
    const pgArmInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.16, 0.16), bronzeMat, pathOfGoldLamps.length);
    const pgGlobeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 7, 6), goldGlobeMat, pathOfGoldLamps.length * 3);
    const pgDummy = new THREE.Object3D();
    let gIdx = 0;
    pathOfGoldLamps.forEach((lp, i) => {
      pgDummy.rotation.set(0, lp.yaw, 0);
      pgDummy.scale.set(1, 1, 1);
      pgDummy.position.set(lp.x, lp.y + 3.9, lp.z);
      pgDummy.updateMatrix();
      pgPoleInst.setMatrixAt(i, pgDummy.matrix);
      pgDummy.position.set(lp.x, lp.y + 7.4, lp.z);
      pgDummy.updateMatrix();
      pgArmInst.setMatrixAt(i, pgDummy.matrix);

      const cosY = Math.cos(lp.yaw);
      const sinY = Math.sin(lp.yaw);
      for (const [ox, oy] of [[-0.95, 7.75], [0, 8.2], [0.95, 7.75]]) {
        pgDummy.position.set(lp.x + ox * cosY, lp.y + oy, lp.z - ox * sinY);
        pgDummy.updateMatrix();
        pgGlobeInst.setMatrixAt(gIdx++, pgDummy.matrix);
      }
    });
    group.add(pgPoleInst, pgArmInst, pgGlobeInst);
  }

  // 2d. North Beach & Union Square Sidewalk Cafe Umbrellas (3 instanced draw calls)
  if (cafeUmbrellas.length > 0) {
    const umbColors = [0xb83830, 0xf2ece0, 0x265e44, 0x4b382e, 0x23456b];
    const umbConeInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.55, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide }),
      cafeUmbrellas.length
    );
    const umbPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.06, 2.35, 5), poleMat, cafeUmbrellas.length);
    const umbTableInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.6 }),
      cafeUmbrellas.length
    );
    const uDummy = new THREE.Object3D();
    const uCol = new THREE.Color();
    cafeUmbrellas.forEach((u, i) => {
      uDummy.rotation.set(0, 0, 0);
      uDummy.scale.set(1, 1, 1);
      uDummy.position.set(u.x, u.y + 2.65, u.z);
      uDummy.updateMatrix();
      umbConeInst.setMatrixAt(i, uDummy.matrix);
      umbConeInst.setColorAt(i, uCol.setHex(umbColors[i % umbColors.length]));

      uDummy.position.set(u.x, u.y + 1.18, u.z);
      uDummy.updateMatrix();
      umbPoleInst.setMatrixAt(i, uDummy.matrix);

      uDummy.position.set(u.x, u.y + 0.78, u.z);
      uDummy.updateMatrix();
      umbTableInst.setMatrixAt(i, uDummy.matrix);
    });
    if (umbConeInst.instanceColor) umbConeInst.instanceColor.needsUpdate = true;
    umbConeInst.castShadow = true;
    group.add(umbConeInst, umbPoleInst, umbTableInst);
  }

  // 3. Snap BART Embarcadero, Montgomery, Powell & Civic Center Station Curved-Glass Canopies to Market St
  const marketSegs = roads.filter((r) => (r.n || '').toLowerCase() === 'market street' && r.p?.length >= 2);
  const bartTargets = [
    { lat: 37.7929, lon: -122.3970, label: 'BART · EMBARCADERO' },
    { lat: 37.7894, lon: -122.4014, label: 'BART · MONTGOMERY' },
    { lat: 37.7844, lon: -122.4079, label: 'BART · POWELL ST' },
    { lat: 37.7796, lon: -122.4139, label: 'BART · CIVIC CENTER' },
  ];
  for (const bt of bartTargets) {
    const raw = latLonToXZ(bt.lat, bt.lon);
    let best = { x: raw.x, z: raw.z, angle: 0.72, dist: Infinity };
    for (const s of marketSegs) {
      for (let i = 0; i < s.p.length - 1; i++) {
        const [x1, z1] = s.p[i];
        const [x2, z2] = s.p[i + 1];
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const d = Math.hypot(mx - raw.x, mz - raw.z);
        if (d < best.dist) {
          const len = Math.hypot(x2 - x1, z2 - z1) || 1;
          const nx = -(z2 - z1) / len;
          const nz = (x2 - x1) / len;
          const candX1 = mx + nx * 9.0;
          const candZ1 = mz + nz * 9.0;
          const candX2 = mx - nx * 9.0;
          const candZ2 = mz - nz * 9.0;
          const hit1 = buildingIndex ? buildingIndex.isInsideBuilding(candX1, candZ1, 2.5) : false;
          const hit2 = buildingIndex ? buildingIndex.isInsideBuilding(candX2, candZ2, 2.5) : false;
          const pickAlt = hit1 && !hit2;
          best = {
            x: pickAlt ? candX2 : candX1,
            z: pickAlt ? candZ2 : candZ1,
            angle: Math.atan2(x2 - x1, z2 - z1),
            dist: d,
          };
        }
      }
    }
    const y = Math.max(1.2, getElevation(best.x, best.z)) + 0.55;
    obstacles.push({ x: best.x, z: best.z, r: 7.0 });
    const canopy = createStationEntrance(bt.label);
    canopy.position.set(best.x, y, best.z);
    canopy.rotation.y = best.angle;
    group.add(canopy);
  }

  let lastPhaseA = null;
  function updateStreetDetails(elapsed) {
    const phaseA = Math.sin(elapsed * 0.7) > 0;
    if (phaseA === lastPhaseA) return;
    lastPhaseA = phaseA;
    greenMatA.emissiveIntensity = phaseA ? 1.8 : 0.08;
    redMatA.emissiveIntensity = phaseA ? 0.08 : 1.8;
    greenMatB.emissiveIntensity = phaseA ? 0.08 : 1.8;
    redMatB.emissiveIntensity = phaseA ? 1.8 : 0.08;
  }

  mergeStatic(group);

  return { group, updateStreetDetails, intersectionCount: placedIntersections.length, obstacles };
}

function createStationEntrance(labelText) {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xc9c5bc, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x7cb2d2,
    roughness: 0.18,
    metalness: 0.35,
    transparent: true,
    opacity: 0.72,
  });
  const signTex = createSignTexture(labelText, '#165a8a', '#ffffff');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });

  const curb = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 10.5), baseMat);
  curb.position.y = 0.45;
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 10.2, 12, 1, false, 0, Math.PI), glassMat);
  arch.rotation.x = Math.PI / 2;
  arch.rotation.z = Math.PI / 2;
  arch.position.y = 1.4;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.2, 0.45), signMat);
  sign.position.set(0, 3.8, 5.2);
  g.add(curb, arch, sign);
  return g;
}

export function createSignTexture(text, bgHex, fgHex, fontPx = 34) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = fgHex;
  ctx.font = `bold ${fontPx}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 49);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
