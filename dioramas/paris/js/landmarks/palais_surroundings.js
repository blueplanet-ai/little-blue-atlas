import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from '../batch.js';
import { getAshlarTexture } from './shared.js';
import { addExtrudedRing, getPalaceGalleryTextures } from './grand_palais.js';

// Mapped world coordinates for Théâtre du Rond-Point, statues, and 11 moored Seine boats
// Source: OpenStreetMap (ODbL)
const THEATRE_ROTUNDA = [
  [-590.3,-576.4],[-587.8,-570.1],[-584.5,-566.1],[-581.1,-563.5],[-578.1,-561.9],[-573.9,-560.7],[-570.1,-560.5],
  [-566.2,-560.9],[-562.3,-562.2],[-557.8,-564.9],[-554.7,-568.0],[-551.5,-573.9],[-550.5,-577.8],[-550.3,-581.3],
  [-550.8,-585.2],[-552.1,-588.9],[-553.3,-591.3],[-556.4,-595.2],[-561.9,-598.9],[-566.0,-600.4],[-569.4,-600.8],
  [-574.2,-600.5],[-578.0,-599.4],[-581.9,-597.4],[-584.6,-595.1],[-586.9,-592.5],[-589.1,-588.5],[-590.4,-584.2],
  [-590.7,-579.7],
];

const THEATRE_LANTERN = [
  [-572.1,-579.0],[-571.2,-578.5],[-570.2,-578.5],[-569.6,-578.9],[-569.0,-580.2],[-569.2,-581.1],
  [-569.9,-581.8],[-570.8,-582.0],[-571.7,-581.8],[-572.3,-581.2],[-572.6,-580.4],[-572.5,-579.7],
];

const THEATRE_ANNEX = [
  [-596.7,-598.8],[-599.6,-600.3],[-601.2,-599.7],[-604.4,-592.8],[-603.9,-591.2],[-601.0,-589.9],
  [-606.5,-578.4],[-597.3,-574.0],[-597.0,-574.8],[-588.2,-570.8],[-589.8,-574.6],[-590.7,-579.7],
  [-590.4,-584.2],[-589.1,-588.5],[-586.9,-592.5],[-583.3,-596.3],[-578.0,-599.4],[-574.2,-600.5],
  [-582.3,-605.0],[-581.9,-605.8],[-591.0,-610.3],
];

const THEATRE_GABLE = [[-597.3,-574.0],[-581.9,-605.8],[-591.0,-610.3],[-606.5,-578.4]];
const THEATRE_HIP = [[-603.2,-592.3],[-600.4,-591.0],[-597.1,-597.9],[-599.9,-599.2]];

export const PALACE_STATUES = [
  { name: 'Winston Churchill', x: -348.2, z: -309.9, rotY: -Math.PI * 0.52, pose: 'churchill' },
  { name: 'Georges Clemenceau', x: -319.1, z: -510.7, rotY: Math.PI * 0.18, pose: 'clemenceau' },
  { name: 'Charles de Gaulle', x: -377.3, z: -555.7, rotY: Math.PI * 0.36, pose: 'degaulle' },
];

export const MOORED_BOATS = [
  { bank: 'N', x: -780, z: -173.7, rotationYDeg: 1.8, kind: 0 },
  { bank: 'N', x: -735, z: -174.9, rotationYDeg: 1.8, kind: 2 },
  { bank: 'N', x: -690, z: -176.0, rotationYDeg: 0.9, kind: 1 },
  { bank: 'N', x: -480, z: -175.9, rotationYDeg: 1.8, kind: 1 },
  { bank: 'N', x: -440, z: -177.4, rotationYDeg: 1.8, kind: 2 },
  { bank: 'N', x: -300, z: -182.4, rotationYDeg: 2.2, kind: 0 },
  { bank: 'N', x: -260, z: -183.7, rotationYDeg: 2.2, kind: 3 },
  { bank: 'S', x: -500, z:  -75.9, rotationYDeg: 1.8, kind: 0 },
  { bank: 'S', x: -460, z:  -77.4, rotationYDeg: 1.8, kind: 1 },
  { bank: 'S', x: -300, z:  -82.9, rotationYDeg: 2.2, kind: 2 },
  { bank: 'S', x: -240, z:  -85.1, rotationYDeg: 2.2, kind: 3 },
];

function paintGeometryColor(rawGeo, hex) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  g.deleteAttribute('uv');
  const col = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function makeBoatKindGeometry(kind) {
  const parts = [];
  const addBox = (w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(paintGeometryColor(g, hex));
  };
  const addCyl = (rt, rb, h, segs, x, y, z, hex) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    parts.push(paintGeometryColor(g, hex));
  };

  if (kind === 0) {
    // Old French/Dutch péniche barge (26 m x 5.2 m)
    addBox(22.0, 1.35, 5.0, 0, 0.55, 0, 0x262b30);       // dark steel hull
    addBox(22.4, 0.35, 5.15, 0, 0.15, 0, 0x6f2d28);      // rust-red boot-top
    addCyl(2.4, 2.2, 1.35, 8, -11.0, 0.55, 0, 0x262b30); // rounded stern
    addCyl(2.4, 2.2, 1.35, 8,  11.0, 0.55, 0, 0x262b30); // rounded bow
    addBox(14.5, 1.1, 4.0, 1.2, 1.65, 0, 0x4b5c52);      // rounded cargo hold cover
    addBox(13.8, 0.35, 3.2, 1.2, 2.25, 0, 0x5c6d63);     // hatch crown
    addBox(4.2, 1.8, 3.6, -8.2, 2.0, 0, 0xe8dfd0);       // aft cream wheelhouse
    addBox(4.5, 0.25, 3.9, -8.2, 2.95, 0, 0x6e4730);     // timber wheelhouse roof
  } else if (kind === 1) {
    // Floating restaurant / event boat (29 m x 5.8 m)
    addBox(25.0, 1.25, 5.6, 0, 0.50, 0, 0xece7dc);       // cream-white hull
    addBox(25.4, 0.32, 5.72, 0, 0.22, 0, 0x29445e);      // navy waterline stripe
    addCyl(2.7, 2.5, 1.25, 8, -12.5, 0.50, 0, 0xece7dc);
    addCyl(2.7, 2.5, 1.25, 8,  12.5, 0.50, 0, 0xece7dc);
    addBox(20.5, 2.1, 4.9, 0.0, 2.1, 0, 0x2d3f4d);       // wide glazed dining saloon
    addBox(21.4, 0.35, 5.3, 0.0, 3.25, 0, 0xf2ede2);     // upper terrace deck
    addBox(19.6, 0.75, 0.16, 0, 3.75, -2.45, 0x3b4854);  // terrace railing port
    addBox(19.6, 0.75, 0.16, 0, 3.75,  2.45, 0x3b4854);  // terrace railing starboard
    for (const tx of [-6, 0, 6]) {
      addBox(2.2, 0.18, 2.2, tx, 4.15, 0, 0xc9b89c);     // terrace tables/awnings
    }
  } else if (kind === 2) {
    // Timber houseboat / péniche-logement (24 m x 4.8 m)
    addBox(20.0, 1.25, 4.6, 0, 0.50, 0, 0x274038);       // deep forest-green hull
    addCyl(2.2, 2.0, 1.25, 8, -10.0, 0.50, 0, 0x274038);
    addCyl(2.2, 2.0, 1.25, 8,  10.0, 0.50, 0, 0x274038);
    addBox(13.5, 1.7, 3.9, -1.2, 1.9, 0, 0x9c6e46);      // warm timber cabin
    addBox(13.9, 0.28, 4.2, -1.2, 2.85, 0, 0xd8d1c4);    // cabin roof
    addBox(4.2, 0.4, 3.4, 7.6, 1.35, 0, 0x876445);       // forward wooden terrace
    addBox(1.4, 0.75, 1.4, 7.6, 1.85, 1.0, 0x4c8248);    // terrace planter
    addBox(1.4, 0.75, 1.4, 7.6, 1.85, -1.0, 0x5c9152);   // terrace planter
  } else {
    // Compact classic cruiser / atelier barge (20 m x 4.6 m)
    addBox(16.4, 1.2, 4.4, 0, 0.48, 0, 0x2b3644);        // dark slate-navy hull
    addBox(16.7, 0.28, 4.5, 0, 0.96, 0, 0x8e3b36);       // burgundy sheer stripe
    addCyl(2.1, 1.9, 1.2, 8, -8.2, 0.48, 0, 0x2b3644);
    addCyl(2.1, 1.9, 1.2, 8,  8.2, 0.48, 0, 0x2b3644);
    addBox(10.5, 1.55, 3.6, 0.4, 1.8, 0, 0xede6d8);      // white cabin
    addBox(10.9, 0.26, 3.9, 0.4, 2.68, 0, 0x566470);     // slate cabin roof
    addBox(3.0, 1.8, 2.8, -6.2, 1.95, 0, 0xede6d8);      // small aft wheelhouse
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds Théâtre du Rond-Point, the Churchill / Clemenceau / de Gaulle statues,
 * and the 11 instanced moored boats along the Seine quays.
 */
export function buildPalaisSurroundings(getElevation) {
  const root = new THREE.Group();
  root.name = 'Landmark_PalaisSurroundings';

  const staticGroup = new THREE.Group();
  const ashlarTex = getAshlarTexture();
  const { map: galMap, emissiveMap: galEmissive } = getPalaceGalleryTextures();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe4dac6,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
  });
  const theatreWallMat = new THREE.MeshStandardMaterial({
    color: 0xebe3d3,
    map: galMap,
    emissive: new THREE.Color(0xffcc7c),
    emissiveMap: galEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const coneRoofMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x90ccb9, // Pale green copper/zinc cone roof of Théâtre du Rond-Point (#A3E3D1)
    roughness: 0.50,
    metalness: 0.26,
  });
  const annexRoofMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0xc9ced1, // Pale grey (#D6D6D6) roof over the low entrance wings
    roughness: 0.56,
    metalness: 0.20,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d42,
    roughness: 0.42,
    metalness: 0.68,
  });

  // =========================================================================
  // 1. THÉÂTRE DU ROND-POINT (from exact world.theatreParts)
  // =========================================================================
  const thY = getElevation(-570.5, -580.9);
  const thGroup = new THREE.Group();
  thGroup.position.set(0, thY, 0);

  // Main rotunda low walls (y = -4.0 to 10.0 m) + wide pale green cone roof (y = 10.0 to 18.0 m)
  addExtrudedRing(thGroup, THEATRE_ROTUNDA, -4.0, 1.4, stoneMat, { uScale: 1 / 10 });
  addExtrudedRing(thGroup, THEATRE_ROTUNDA, 1.4, 9.6, theatreWallMat, { uScale: 1 / 14 });
  addExtrudedRing(thGroup, THEATRE_ROTUNDA, 9.6, 10.2, stoneMat, { uScale: 1 / 10 });

  // Wide pale-green conical roof over the rotunda ring (apex at (-570.5, 18.0, -580.9))
  const apexX = -570.5, apexZ = -580.9;
  const conePos = [];
  const coneUv = [];
  for (let i = 0; i < THEATRE_ROTUNDA.length; i++) {
    const [x1, z1] = THEATRE_ROTUNDA[i];
    const [x2, z2] = THEATRE_ROTUNDA[(i + 1) % THEATRE_ROTUNDA.length];
    conePos.push(x1, 10.1, z1, x2, 10.1, z2, apexX, 18.0, apexZ);
    coneUv.push(i / 6, 0, (i + 1) / 6, 0, (i + 0.5) / 6, 1);
  }
  const coneGeo = new THREE.BufferGeometry();
  coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(conePos, 3));
  coneGeo.setAttribute('uv', new THREE.Float32BufferAttribute(coneUv, 2));
  coneGeo.computeVertexNormals();
  const coneMesh = new THREE.Mesh(coneGeo, coneRoofMat);
  coneMesh.castShadow = true;
  coneMesh.receiveShadow = true;
  thGroup.add(coneMesh);

  // Small central lantern (y = 17.5 to 19.2 m) + pale green cap to 20.2 m
  addExtrudedRing(thGroup, THEATRE_LANTERN, 17.4, 19.2, stoneMat, { uScale: 1 / 4 });
  const lantCap = new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.1, 12), coneRoofMat);
  lantCap.position.set(-570.9, 19.75, -580.3);
  thGroup.add(lantCap);

  // Low entrance / annex wings (6.5 m walls + pale grey roofs to 8.0 m)
  addExtrudedRing(thGroup, THEATRE_ANNEX, -4.0, 6.5, stoneMat, { roofMat: annexRoofMat, uScale: 1 / 12 });
  addExtrudedRing(thGroup, THEATRE_GABLE, 6.5, 7.8, annexRoofMat, { roofMat: annexRoofMat, uScale: 1 / 10 });
  addExtrudedRing(thGroup, THEATRE_HIP, 6.5, 7.9, annexRoofMat, { roofMat: annexRoofMat, uScale: 1 / 8 });

  staticGroup.add(thGroup);

  // =========================================================================
  // 2. THREE BRONZE STATUES (Churchill, Clemenceau, de Gaulle)
  // =========================================================================
  for (const st of PALACE_STATUES) {
    const sy = getElevation(st.x, st.z);
    const sg = new THREE.Group();
    sg.position.set(st.x, sy, st.z);
    sg.rotation.y = st.rotY;

    if (st.pose === 'churchill') {
      // Winston Churchill (Jean Cardot, 1998): rectangular limestone plinth + striding greatcoat figure with walking stick
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.1, 1.6), stoneMat);
      plinth.position.set(0, 0.05, 0); // -1.5 to +1.6 m
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.2), stoneMat);
      step.position.set(0, -0.75, 0);
      const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.62, 1.9, 7), bronzeMat);
      coat.position.set(0, 2.65, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 7, 6), bronzeMat);
      head.position.set(0, 3.85, 0.05);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.55, 5), bronzeMat);
      stick.position.set(0.48, 2.45, 0.38);
      stick.rotation.x = 0.24;
      const armR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), bronzeMat);
      armR.position.set(0.46, 3.15, 0.16);
      armR.rotation.x = -0.35;
      sg.add(plinth, step, coat, head, stick, armR);
    } else if (st.pose === 'clemenceau') {
      // Georges Clemenceau (François Cogné, 1932): dramatic stepped rock plinth + windblown striding coat & stick
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 2.8), stoneMat);
      base.position.set(0, -0.2, 0);
      const rock = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.45, 1.6, 7), stoneMat);
      rock.position.set(0, 1.8, 0);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.68, 2.0, 7), bronzeMat);
      torso.position.set(0, 3.6, 0.05);
      torso.rotation.x = 0.12; // leaning boldly into the wind
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.5, 0.32), bronzeMat);
      cape.position.set(0, 3.4, -0.42);
      cape.rotation.x = -0.32; // coat billowing back
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 6), bronzeMat);
      head.position.set(0, 4.78, 0.15);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.16, 7), bronzeMat);
      hat.position.set(0, 5.02, 0.15);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5), bronzeMat);
      stick.position.set(0.42, 3.3, 0.48);
      stick.rotation.x = 0.28;
      sg.add(base, rock, torso, cape, head, hat, stick);
    } else {
      // Charles de Gaulle (Jean Cardot, 2000): tall slender limestone pedestal + briskly walking tall officer in képi
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 2.4), stoneMat);
      base.position.set(0, -0.5, 0);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 1.6), stoneMat);
      ped.position.set(0, 1.45, 0);
      const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 2.25, 7), bronzeMat);
      coat.position.set(0, 3.72, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), bronzeMat);
      head.position.set(0, 5.05, 0.04);
      const kepi = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.20, 7), bronzeMat);
      kepi.position.set(0, 5.28, 0.06);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.85, 0.20), bronzeMat);
      armL.position.set(-0.42, 4.15, 0.22);
      armL.rotation.x = -0.45; // striding arm swing
      const armR = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.85, 0.20), bronzeMat);
      armR.position.set(0.42, 4.15, -0.18);
      armR.rotation.x = 0.38;
      sg.add(base, ped, coat, head, kepi, armL, armR);
    }

    staticGroup.add(sg);
  }

  mergeStatic(staticGroup);
  root.add(staticGroup);

  // =========================================================================
  // 3. ELEVEN INSTANCED MOORED SEINE BOATS (water at y = 0.65 m)
  // =========================================================================
  const WATER_Y = 0.65;
  const boatMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.16,
  });
  const boatWindowGlowMat = new THREE.MeshStandardMaterial({
    color: 0x263544,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.25,
  });

  const boatGroupsByKind = [[], [], [], []];
  for (let i = 0; i < MOORED_BOATS.length; i++) {
    boatGroupsByKind[MOORED_BOATS[i].kind].push({ ...MOORED_BOATS[i], idx: i });
  }

  const instancedBoats = [];
  const dummy = new THREE.Object3D();
  for (let k = 0; k < 4; k++) {
    const list = boatGroupsByKind[k];
    if (!list.length) continue;
    const geo = makeBoatKindGeometry(k);
    const mesh = new THREE.InstancedMesh(geo, boatMat, list.length);
    mesh.name = `MooredBoatsKind${k}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      dummy.position.set(b.x, WATER_Y, b.z);
      dummy.rotation.set(0, (b.rotationYDeg * Math.PI) / 180, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
    instancedBoats.push({ mesh, list });
  }

  // Subtle warm cabin-window glow strips for the 3 restaurant boats (1 extra instanced mesh)
  const restBoats = boatGroupsByKind[1];
  let restGlowMesh = null;
  if (restBoats.length) {
    const glowGeo = new THREE.BoxGeometry(19.6, 1.35, 5.02);
    glowGeo.translate(0, 2.05, 0);
    restGlowMesh = new THREE.InstancedMesh(glowGeo, boatWindowGlowMat, restBoats.length);
    restGlowMesh.name = 'MooredBoatWindows';
    for (let i = 0; i < restBoats.length; i++) {
      const b = restBoats[i];
      dummy.position.set(b.x, WATER_Y, b.z);
      dummy.rotation.set(0, (b.rotationYDeg * Math.PI) / 180, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      restGlowMesh.setMatrixAt(i, dummy.matrix);
    }
    restGlowMesh.instanceMatrix.needsUpdate = true;
    root.add(restGlowMesh);
  }

  const reduceMotionQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function update(elapsed, nightFactor) {
    theatreWallMat.emissiveIntensity = Math.pow(nightFactor, 1.25) * 0.65;
    boatWindowGlowMat.emissiveIntensity = Math.pow(nightFactor, 1.2) * 1.05;

    const reduceMotion = Boolean(reduceMotionQuery && reduceMotionQuery.matches);
    if (reduceMotion) return;

    for (let k = 0; k < instancedBoats.length; k++) {
      const { mesh, list } = instancedBoats[k];
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const phase = b.idx * 1.37;
        const bob = Math.sin(elapsed * 1.15 + phase) * 0.035;
        const roll = Math.sin(elapsed * 0.85 + phase * 1.3) * 0.009;
        dummy.position.set(b.x, WATER_Y + bob, b.z);
        dummy.rotation.set(roll, (b.rotationYDeg * Math.PI) / 180, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (restGlowMesh) {
      for (let i = 0; i < restBoats.length; i++) {
        const b = restBoats[i];
        const phase = b.idx * 1.37;
        const bob = Math.sin(elapsed * 1.15 + phase) * 0.035;
        const roll = Math.sin(elapsed * 0.85 + phase * 1.3) * 0.009;
        dummy.position.set(b.x, WATER_Y + bob, b.z);
        dummy.rotation.set(roll, (b.rotationYDeg * Math.PI) / 180, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        restGlowMesh.setMatrixAt(i, dummy.matrix);
      }
      restGlowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return { group: root, update };
}
