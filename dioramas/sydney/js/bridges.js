import * as THREE from 'three';
import { getRoadWidth, WATER_LEVEL } from './config.js';
import { mergeStatic } from './batch.js';

/**
 * Sydney Harbour piers/wharves (Walsh Bay timber finger wharves on hardwood piles,
 * concrete wharf aprons at Circular Quay & Darling Harbour) and non-landmark road bridges
 * (Pyrmont Bridge, Western Distributor & Cahill approaches).
 * The Sydney Harbour Bridge main arch and Circular Quay station viaduct are built in Phase 3.
 */
export function buildBridgesAndPiers(roadsData, getLandElevation, isWater) {
  const group = new THREE.Group();
  group.name = 'SydneyBridgesAndPiers';

  const piers = roadsData?.piers || [];
  const timberDeckMat = new THREE.MeshStandardMaterial({ color: 0x8b6848, roughness: 0.88, metalness: 0.04 });
  const pileMat = new THREE.MeshStandardMaterial({ color: 0x3f3023, roughness: 0.94, metalness: 0.05 });
  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.85, metalness: 0.04 });

  const timberGroup = new THREE.Group();
  const concreteGroup = new THREE.Group();
  const pileTransforms = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < piers.length; i++) {
    const pier = piers[i];
    const pts = pier.p;
    if (!pts || pts.length < 3) continue;
    const isTimber = pier.k === 'timber';
    const deckY = isTimber ? WATER_LEVEL + 2.3 : WATER_LEVEL + 2.1;
    const thickness = isTimber ? 0.65 : 1.05;

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let j = 1; j < pts.length; j++) shape.lineTo(pts[j][0], -pts[j][1]);
    shape.closePath();

    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, deckY - thickness, 0);
    } catch {
      continue;
    }
    const mesh = new THREE.Mesh(geo, isTimber ? timberDeckMat : concreteDeckMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    if (isTimber) timberGroup.add(mesh);
    else concreteGroup.add(mesh);

    // Timber piles underneath pier perimeter (capped so draw/tri budget stays lean)
    if (pileTransforms.length < 900) {
      for (let j = 0; j < pts.length; j += Math.max(1, Math.floor(pts.length / 8))) {
        const [px, pz] = pts[j];
        if (!isWater(px, pz)) continue;
        dummy.position.set(px, WATER_LEVEL - 0.8, pz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pileTransforms.push(dummy.matrix.clone());
      }
    }
  }

  mergeStatic(timberGroup);
  mergeStatic(concreteGroup);
  group.add(timberGroup, concreteGroup);

  if (pileTransforms.length > 0) {
    const pileGeo = new THREE.CylinderGeometry(0.32, 0.36, 4.8, 5);
    const pileInst = new THREE.InstancedMesh(pileGeo, pileMat, pileTransforms.length);
    for (let i = 0; i < pileTransforms.length; i++) pileInst.setMatrixAt(i, pileTransforms[i]);
    pileInst.instanceMatrix.needsUpdate = true;
    pileInst.name = 'PierPiles';
    group.add(pileInst);
  }

  // Non-landmark road bridges (skip Harbour Bridge main deck corridor; keep Pyrmont Bridge & ramps)
  const deckPos = [];
  const railPos = [];
  const pierColPos = [];
  const roads = roadsData?.roads || [];

  const isHarbourBridgeCore = (r) => {
    const name = (r.n || '').toLowerCase();
    if (!name.includes('bradfield')) return false;
    return r.p.some(([, z]) => z > -1200 && z < -320);
  };

  const pushBoxSeg = (arr, x1, y1, z1, x2, y2, z2, halfW, thick) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.4) return;
    const nx = -dz / len;
    const nz = dx / len;
    const aL = [x1 + nx * halfW, y1, z1 + nz * halfW];
    const aR = [x1 - nx * halfW, y1, z1 - nz * halfW];
    const bL = [x2 + nx * halfW, y2, z2 + nz * halfW];
    const bR = [x2 - nx * halfW, y2, z2 - nz * halfW];
    // Top face
    arr.push(...aL, ...bL, ...bR, ...aL, ...bR, ...aR);
    // Side faces
    arr.push(
      aL[0], aL[1], aL[2], aL[0], aL[1] - thick, aL[2], bL[0], bL[1] - thick, bL[2],
      aL[0], aL[1], aL[2], bL[0], bL[1] - thick, bL[2], bL[0], bL[1], bL[2],
      bR[0], bR[1], bR[2], bR[0], bR[1] - thick, bR[2], aR[0], aR[1] - thick, aR[2],
      bR[0], bR[1], bR[2], aR[0], aR[1] - thick, aR[2], aR[0], aR[1], aR[2],
      // Underside
      aR[0], aR[1] - thick, aR[2], bR[0], bR[1] - thick, bR[2], bL[0], bL[1] - thick, bL[2],
      aR[0], aR[1] - thick, aR[2], bL[0], bL[1] - thick, bL[2], aL[0], aL[1] - thick, aL[2]
    );
  };

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.b || !r.p || r.p.length < 2) continue;
    // Harbour Bridge & Circular Quay Cahill Expressway are built with landmarks #2 & #3
    if (isHarbourBridgeCore(r)) continue;
    const isCQViaduct = r.p.some(([x, z]) => x > -390 && x < 50 && z > 190 && z < 285);
    if (isCQViaduct) continue;

    const halfW = getRoadWidth(r) * 0.5;
    const isPyrmont = (r.n || '').toLowerCase().includes('pyrmont bridge');
    const deckElevOffset = isPyrmont ? 7.5 : 8.5;

    const y0 = Math.max(WATER_LEVEL + deckElevOffset, getLandElevation(r.p[0][0], r.p[0][1]) + 0.35);
    const yEnd = Math.max(WATER_LEVEL + deckElevOffset, getLandElevation(r.p[r.p.length - 1][0], r.p[r.p.length - 1][1]) + 0.35);

    const segLens = [0];
    for (let j = 1; j < r.p.length; j++) {
      segLens.push(segLens[j - 1] + Math.hypot(r.p[j][0] - r.p[j - 1][0], r.p[j][1] - r.p[j - 1][1]));
    }
    const total = segLens[segLens.length - 1] || 1;
    for (let j = 0; j < r.p.length - 1; j++) {
      const t0 = segLens[j] / total;
      const t1 = segLens[j + 1] / total;
      const [x1, z1] = r.p[j];
      const [x2, z2] = r.p[j + 1];
      const sy1 = isPyrmont ? WATER_LEVEL + 9.0 : y0 + (yEnd - y0) * t0;
      const sy2 = isPyrmont ? WATER_LEVEL + 9.0 : y0 + (yEnd - y0) * t1;
      pushBoxSeg(deckPos, x1, sy1, z1, x2, sy2, z2, halfW + 0.5, 1.4);

      // Subtle low parapets on sides
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      pushBoxSeg(railPos, x1 + nx * (halfW + 0.35), sy1 + 0.9, z1 + nz * (halfW + 0.35), x2 + nx * (halfW + 0.35), sy2 + 0.9, z2 + nz * (halfW + 0.35), 0.25, 0.9);
      pushBoxSeg(railPos, x1 - nx * (halfW + 0.35), sy1 + 0.9, z1 - nz * (halfW + 0.35), x2 - nx * (halfW + 0.35), sy2 + 0.9, z2 - nz * (halfW + 0.35), 0.25, 0.9);

      if (j === Math.floor(r.p.length / 2) && (isWater(x1, z1) || total > 35)) {
        pierColPos.push(x1, sy1 - 1.2, z1);
      }
    }
  }

  if (deckPos.length > 0) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0x52575e, roughness: 0.85, side: THREE.DoubleSide }));
    dm.castShadow = true;
    dm.receiveShadow = true;
    dm.name = 'SydneyRoadBridges';
    group.add(dm);
  }
  if (railPos.length > 0) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0xb5afa3, roughness: 0.82, side: THREE.DoubleSide }));
    group.add(rm);
  }
  if (pierColPos.length > 0) {
    const colGeo = new THREE.BoxGeometry(2.6, 22, 2.6);
    const colMat = new THREE.MeshStandardMaterial({ color: 0x99958c, roughness: 0.88 });
    const count = pierColPos.length / 3;
    const inst = new THREE.InstancedMesh(colGeo, colMat, count);
    for (let i = 0; i < count; i++) {
      dummy.position.set(pierColPos[i * 3], pierColPos[i * 3 + 1] - 11, pierColPos[i * 3 + 2]);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  return { group };
}
