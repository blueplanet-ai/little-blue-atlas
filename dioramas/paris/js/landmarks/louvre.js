import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader, addFoundation } from './shared.js';

/**
 * Landmark 3: Palais du Louvre & Cour Napoléon Pyramid
 * Verified facts:
 * - Cour Carrée + Sully, Denon (South) & Richelieu (North) wings + Flore & Marsan western arms
 * - I. M. Pei's Pyramid (opened 1989): 35.4 m square base, 21.6 m high, 673 glass panes,
 *   flanked by 3 smaller pyramids and 3 triangular reflecting pools
 * - Arc de Triomphe du Carrousel (1806–1808): 19 m high, 23 m wide, 7.3 m deep
 */
export function buildLouvre(getElevation) {
  const pos = latLonToXZ(48.86102, 2.33585); // Center of the Louvre Pyramid
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_Louvre';
  root.position.set(pos.x, baseY, pos.z);
  // Real palace axis: east-southeast (+18.8 deg in XZ -> -18.8 deg Three.js rotation.y)
  root.rotation.y = (-18.8 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = createLouvreFacade();
  const ashlarTex = getAshlarTexture();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe5dac4,
    map: facadeMap,
    emissive: new THREE.Color(0xffd088),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb2,
    map: ashlarTex,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 34, span: 400, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.88 });
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xcfc7b4,
    roughness: 0.92,
  });
  const slateRoofMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x3f4a56,
    roughness: 0.52,
    metalness: 0.28,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe4b846,
    roughness: 0.28,
    metalness: 0.82,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const pinkMarbleMat = new THREE.MeshStandardMaterial({
    color: 0xc89a8c, // Languedoc rose marble columns of Arc du Carrousel
    roughness: 0.58,
    metalness: 0.06,
    emissive: new THREE.Color(0xffc99e),
    emissiveIntensity: 0.0,
  });
  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: 0x347f96,
    roughness: 0.14,
    metalness: 0.38,
    emissive: new THREE.Color(0xc98a38),
    emissiveIntensity: 0.0,
  });
  const pyramidGlassMat = new THREE.MeshStandardMaterial({
    color: 0xaad8ea,
    emissive: new THREE.Color(0xffb958),
    emissiveIntensity: 0.0,
    roughness: 0.10,
    metalness: 0.24,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
  });
  const pyramidFrameMat = new THREE.MeshStandardMaterial({
    color: 0x2c343d,
    roughness: 0.42,
    metalness: 0.72,
  });
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x2a333e, roughness: 0.55 });
  const innerGlowMat = new THREE.MeshStandardMaterial({
    color: 0x2b3642, // Subtle dark interior depth by day; illuminates richly golden at night
    emissive: new THREE.Color(0xffb547),
    emissiveIntensity: 0.0,
    roughness: 0.45,
    transparent: true,
    opacity: 0.22,
  });

  // A wing runs along its centre line from (ax, az) to (bx, bz). Windows keep one real size, whatever its length.
  const BAY = 4.6;
  const wing = (ax, az, bx, bz, depth, wallH, roofH = 7.5, pavilion = false) => {
    const w = Math.hypot(bx - ax, bz - az);
    const g = new THREE.Group();
    g.position.set((ax + bx) / 2, 0, (az + bz) / 2);
    g.rotation.y = -Math.atan2(bz - az, bx - ax);
    root.add(g);

    const bodyGeo = new THREE.BoxGeometry(w, wallH, depth);
    const uv = bodyGeo.attributes.uv;
    for (let i = 0; i < 24; i++) {
      const length = i < 8 ? depth : w;
      uv.setX(i, uv.getX(i) * Math.max(1, Math.round(length / BAY)) / 4);
    }
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.y = wallH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 1.1, depth + 1.2), stoneMat);
    cornice.position.y = wallH + 0.3;
    g.add(body, cornice);
    addFoundation(g, stoneMat, w, depth);

    // Slate mansard with a flat crown
    const inset = pavilion ? roofH * 0.42 : roofH * 0.62;
    const roofGeo = new THREE.CylinderGeometry(1, 1, roofH, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    const rp = roofGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const cut = rp.getY(i) > 0 ? inset * 2 : -0.6;
      rp.setX(i, (rp.getX(i) * Math.max(1.5, w - cut)) / Math.SQRT2);
      rp.setZ(i, (rp.getZ(i) * Math.max(1.5, depth - cut)) / Math.SQRT2);
    }
    roofGeo.computeVertexNormals();
    const roof = new THREE.Mesh(roofGeo, slateRoofMat);
    roof.position.y = wallH + 0.8 + roofH / 2;
    roof.castShadow = true;
    g.add(roof);

    if (pavilion) {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(Math.max(2, w - inset * 2), 0.9, 0.5), goldMat);
      crest.position.y = wallH + 1.2 + roofH;
      g.add(crest);
      // Paired columns and a pediment on both long fronts
      for (const e of [-1, 1]) {
        for (let x = -w / 2 + 2; x <= w / 2 - 1.9; x += Math.max(3, (w - 4) / 6)) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, wallH * 0.62, 6), stoneMat);
          col.position.set(x, wallH * 0.64, e * (depth / 2 + 0.45));
          g.add(col);
        }
        const tri = new THREE.Shape([new THREE.Vector2(-w * 0.3, 0), new THREE.Vector2(w * 0.3, 0), new THREE.Vector2(0, 4.2)]);
        const pediment = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 1.2, bevelEnabled: false }), stoneMat);
        pediment.position.set(0, wallH + 0.8, e * (depth / 2) - 0.6);
        g.add(pediment);
      }
      return;
    }
    // Stone dormers every other bay, and chimney stacks along the crown
    for (let x = -w / 2 + BAY * 1.5; x < w / 2 - BAY; x += BAY * 2) {
      for (const e of [-1, 1]) {
        const dormer = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.1, 2.4), stoneMat);
        dormer.position.set(x, wallH + 2.3, e * (depth / 2 - 1.3));
        const pane = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.1), recessMat);
        pane.position.set(x, wallH + 2.4, e * (depth / 2 - 0.08));
        g.add(dormer, pane);
      }
    }
    for (let x = -w / 2 + 14; x < w / 2 - 8; x += 27) {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4, 1.3), stoneMat);
      stack.position.set(x, wallH + roofH + 1.4, 0);
      g.add(stack);
    }
  };

  // Paved Cour Napoléon & Cour Carrée plinths tucked cleanly inside the surrounding wings
  const napoleonPlaza = new THREE.Mesh(new THREE.BoxGeometry(204, 4.0, 124), plazaMat);
  napoleonPlaza.position.set(22, -1.25, 2);
  napoleonPlaza.receiveShadow = true;
  root.add(napoleonPlaza);

  const carreePlaza = new THREE.Mesh(new THREE.BoxGeometry(156, 4.0, 154), plazaMat);
  carreePlaza.position.set(210, -1.25, 5.5);
  carreePlaza.receiveShadow = true;
  root.add(carreePlaza);

  // The wings follow the IGN outline of the palace, in metres from the Pyramid along the palace axis.
  // 1. Cour Carrée, four wings around the square courtyard
  wing(127, -68, 294, -68, 24, 23.5, 7.5);
  wing(127, 79, 294, 79, 24, 23.5, 7.5);
  wing(139, -56, 139, 67, 23, 23.5, 7.5);
  wing(282, -56, 282, 67, 23, 23.5, 7.5);
  wing(139, -12, 139, 24, 28, 29, 12, true); // Pavillon de l'Horloge
  wing(282, -10, 282, 22, 27, 25.5, 6, true); // centre of Perrault's Colonnade
  for (const x of [139, 282]) for (const z of [-68, 79]) wing(x - 14, z, x + 14, z, 27, 26, 10, true);
  const carreeBasin = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 1.0, 16), poolWaterMat);
  carreeBasin.position.set(210, 0.45, 6);
  root.add(carreeBasin);

  // Perrault's East Colonnade (1667–1674): iconic paired Corinthian columns along the east front (x = 294)
  for (const [zStart, zEnd] of [[-54, -12], [24, 65]]) {
    const spanZ = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    // Tall rusticated stone podium + deep shadowed peristyle gallery behind the columns
    const podium = new THREE.Mesh(new THREE.BoxGeometry(3.2, 8.2, spanZ), stoneMat);
    podium.position.set(294.4, 4.1, zMid);
    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.6, 13.8, spanZ - 1.5), recessMat);
    backing.position.set(293.5, 15.1, zMid);
    const entab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, spanZ), stoneMat);
    entab.position.set(294.4, 22.8, zMid);
    root.add(podium, backing, entab);
    // Paired Corinthian columns (6 bays per side)
    const pairs = 6;
    for (let i = 0; i < pairs; i++) {
      const bz = zStart + 3.2 + (i * (spanZ - 6.4)) / (pairs - 1);
      for (const off of [-0.72, 0.72]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 13.5, 6), stoneMat);
        col.position.set(295.4, 15.0, bz + off);
        root.add(col);
      }
    }
  }

  // 2. Denon wing and the long river gallery out to the Pavillon de Flore
  wing(-90, 74, 128, 77, 22, 22.5);
  wing(-190, 131, 117, 135, 17, 22);
  wing(-372, 125, -190, 127, 22, 22);
  wing(-80, 84, -80, 124, 20, 22);
  wing(-3, 86, -3, 126, 25, 22);
  wing(91, 86, 91, 127, 50, 22);
  wing(-256, 121, -190, 121, 33, 24, 8);
  wing(-19, 74, 17, 74, 28, 27, 11, true); // Pavillon Denon
  wing(-91, 74, -68, 74, 26, 25.5, 10, true);
  wing(66, 76, 90, 76, 26, 25.5, 10, true);
  wing(-383, 126, -351, 126, 32, 28, 12, true); // Pavillon de Flore

  // 3. Richelieu wing and the Rue de Rivoli range out to the Pavillon de Marsan
  wing(-84, -71, 128, -69, 21, 22.5);
  wing(-342, -170, 118, -113, 25, 22.5);
  wing(-73, -82, -73, -128, 21, 22);
  wing(4, -80, 4, -124, 21, 22);
  wing(78, -80, 78, -115, 13, 22);
  wing(111, -80, 111, -112, 15, 22);
  wing(-15, -72, 21, -72, 28, 27, 11, true); // Pavillon Richelieu
  wing(-86, -73, -62, -73, 26, 25.5, 10, true);
  wing(66, -71, 90, -71, 26, 25.5, 10, true);
  wing(-347, -169, -315, -165, 32, 28, 12, true); // Pavillon de Marsan

  // 4. I. M. PEI'S LOUVRE PYRAMID (1989): 35.4 m square base, 21.6 m high
  const buildGlassPyramid = (px, pz, base, height, subdivisions) => {
    const half = base * 0.5;
    const y0 = 0.80;
    // Glazed 4-sided pyramid
    const pyrGeo = new THREE.ConeGeometry(base / Math.SQRT2, height, 4, 1, false);
    pyrGeo.rotateY(Math.PI / 4);
    const pyr = new THREE.Mesh(pyrGeo, pyramidGlassMat);
    pyr.position.set(px, height * 0.5 + y0, pz);
    root.add(pyr);

    // Warm lit interior hall beneath glass (subtle by day, glowing amber lantern at night)
    const innerGeo = new THREE.ConeGeometry((base * 0.56) / Math.SQRT2, height * 0.52, 4, 1, false);
    innerGeo.rotateY(Math.PI / 4);
    const inner = new THREE.Mesh(innerGeo, innerGlowMat);
    inner.position.set(px, height * 0.26 + y0, pz);
    root.add(inner);

    // Architectural steel edge mullions & diamond diagrid bars
    const corners = [
      new THREE.Vector3(px - half, y0, pz - half),
      new THREE.Vector3(px + half, y0, pz - half),
      new THREE.Vector3(px + half, y0, pz + half),
      new THREE.Vector3(px - half, y0, pz + half),
    ];
    const apex = new THREE.Vector3(px, height + y0, pz);
    const addStrut = (a, b, r) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.2) return;
      const geo = new THREE.CylinderGeometry(r, r, len, 4);
      const m = new THREE.Mesh(geo, pyramidFrameMat);
      m.position.addVectors(a, b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      root.add(m);
    };
    const rMain = base > 20 ? 0.34 : 0.16;
    const rSub = base > 20 ? 0.16 : 0.08;
    for (let i = 0; i < 4; i++) {
      const c0 = corners[i];
      const c1 = corners[(i + 1) % 4];
      addStrut(c0, apex, rMain);
      addStrut(c0, c1, rMain);
      for (let k = 1; k < subdivisions; k++) {
        const t = k / subdivisions;
        const pL = new THREE.Vector3().lerpVectors(c0, apex, t);
        const pR = new THREE.Vector3().lerpVectors(c1, apex, t);
        addStrut(pL, pR, rSub);
        const pB = new THREE.Vector3().lerpVectors(c0, c1, t);
        addStrut(pB, new THREE.Vector3().lerpVectors(c1, apex, 1 - t), rSub * 0.85);
        addStrut(pB, new THREE.Vector3().lerpVectors(c0, apex, t), rSub * 0.85);
      }
    }
  };

  // Main Pyramid (35.4 m × 21.6 m) + 3 flanking small pyramids
  buildGlassPyramid(0, 0, 35.4, 21.6, 5);
  buildGlassPyramid(-25, -24, 7.6, 5.0, 2);
  buildGlassPyramid(-25, 24, 7.6, 5.0, 2);
  buildGlassPyramid(28, 0, 7.6, 5.0, 2);

  // 3 triangular reflecting pools with limestone coping rims surrounding the Pyramid
  const addTriPool = (pts) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], -pts[0][1]);
    sh.lineTo(pts[1][0], -pts[1][1]);
    sh.lineTo(pts[2][0], -pts[2][1]);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.36, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, poolWaterMat);
    m.position.y = 0.72;
    root.add(m);
  };
  addTriPool([[-16, -21], [16, -21], [0, -40]]);
  addTriPool([[-16, 21], [16, 21], [0, 40]]);
  addTriPool([[-21, -16], [-21, 16], [-41, 0]]);

  // 5. ARC DE TRIOMPHE DU CARROUSEL (1806–1808; x = -232, z = 0; 19 m tall, 23 m wide, 7.3 m deep)
  const cx = -232;
  // The ground is lower here than at the pyramid, so the arch stands at its own level
  const car = new THREE.Group();
  car.position.y = getElevation(pos.x + cx * Math.cos(root.rotation.y), pos.z - cx * Math.sin(root.rotation.y)) + 0.1 - baseY;
  root.add(car);
  const carBase = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.2, 24.4), stoneMat);
  carBase.position.set(cx, 0.6, 0);
  car.add(carBase);

  // Continuous triple-arch limestone silhouette (all 3 semicircular vaults cleanly open!)
  const carShape = new THREE.Shape();
  carShape.moveTo(-11.5, 0);
  // North flanking arch (-6.8, halfW=1.45, springY=5.9)
  carShape.lineTo(-8.25, 0);
  carShape.lineTo(-8.25, 5.9);
  carShape.absarc(-6.8, 5.9, 1.45, Math.PI, 0, true);
  carShape.lineTo(-5.35, 0);
  // Central triumphant arch (0, halfW=2.15, springY=7.4)
  carShape.lineTo(-2.15, 0);
  carShape.lineTo(-2.15, 7.4);
  carShape.absarc(0, 7.4, 2.15, Math.PI, 0, true);
  carShape.lineTo(2.15, 0);
  // South flanking arch (+6.8, halfW=1.45, springY=5.9)
  carShape.lineTo(5.35, 0);
  carShape.lineTo(5.35, 5.9);
  carShape.absarc(6.8, 5.9, 1.45, Math.PI, 0, true);
  carShape.lineTo(8.25, 0);
  carShape.lineTo(11.5, 0);
  carShape.lineTo(11.5, 13.4);
  carShape.lineTo(-11.5, 13.4);
  carShape.closePath();

  const carBodyGeo = new THREE.ExtrudeGeometry(carShape, { depth: 7.3, bevelEnabled: false, curveSegments: 10 });
  carBodyGeo.translate(0, 0, -3.65);
  carBodyGeo.rotateY(Math.PI / 2);
  const carBody = new THREE.Mesh(carBodyGeo, stoneMat);
  carBody.position.set(cx, 1.0, 0);
  carBody.castShadow = true;
  carBody.receiveShadow = true;
  car.add(carBody);

  // Subtle shadowed stone intrados linings inside the 3 open vaults so the arches read clearly from every angle
  const vaultShadeMat = new THREE.MeshStandardMaterial({ color: 0x8f8574, roughness: 0.92 });
  for (const [vz, r, sy] of [[0, 2.12, 7.4], [-6.8, 1.42, 5.9], [6.8, 1.42, 5.9]]) {
    const vGeo = new THREE.CylinderGeometry(r, r, 7.36, 10, 1, true, 0, Math.PI);
    vGeo.rotateZ(Math.PI / 2);
    const vMesh = new THREE.Mesh(vGeo, vaultShadeMat);
    vMesh.position.set(cx, 1.0 + sy, vz);
    car.add(vMesh);
  }

  // 8 detached Languedoc rose-marble Corinthian columns (4 per face) on pedestals
  for (const sx of [-1, 1]) {
    for (const pz of [-9.9, -3.6, 3.6, 9.9]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 1.6), stoneMat);
      ped.position.set(cx + sx * 4.15, 2.1, pz);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 8.8, 7), pinkMarbleMat);
      col.position.set(cx + sx * 4.2, 7.6, pz);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.15), goldMat);
      cap.position.set(cx + sx * 4.2, 12.4, pz);
      // Marble soldier statue atop each column cornice
      const stat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.5, 5), stoneMat);
      stat.position.set(cx + sx * 4.2, 15.6, pz);
      car.add(ped, col, cap, stat);
    }
  }
  // Entablature cornice & carved attic
  const carCornice = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.3, 24.4), stoneMat);
  carCornice.position.set(cx, 14.2, 0);
  const carAttic = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 22.0), stoneMat);
  carAttic.position.set(cx, 16.4, 0);
  const carPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 8.0), stoneMat);
  carPlinth.position.set(cx, 18.4, 0);
  car.add(carCornice, carAttic, carPlinth);

  // Sculpted gilded bronze Quadriga (chariot + Peace figure + 4 rearing bronze horses facing west)
  const chariot = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.6), goldMat);
  chariot.position.set(cx + 1.2, 19.8, 0);
  const peaceFig = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.40, 2.4, 5), goldMat);
  peaceFig.position.set(cx + 1.1, 21.5, 0);
  car.add(chariot, peaceFig);
  for (const hz of [-2.1, -0.7, 0.7, 2.1]) {
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.95, 0.62), goldMat);
    hBody.position.set(cx - 1.1, 20.1, hz);
    hBody.rotation.z = -0.22;
    const hNeck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, 0.48), goldMat);
    hNeck.position.set(cx - 1.95, 20.95, hz);
    hNeck.rotation.z = 0.35;
    const hLegs = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.44), goldMat);
    hLegs.position.set(cx - 1.1, 19.35, hz);
    car.add(hBody, hNeck, hLegs);
  }

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneUplight.uUplightMode.value = id === 'christmas' ? 1 : 0;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    wallMat.emissiveIntensity = g * 0.88;
    stoneMat.emissiveIntensity = g * 0.24;
    pinkMarbleMat.emissiveIntensity = g * 0.22;
    pyramidGlassMat.opacity = 0.44 + nightFactor * 0.20;
    pyramidGlassMat.emissiveIntensity = g * 1.10;
    innerGlowMat.opacity = 0.18 + nightFactor * 0.72;
    innerGlowMat.emissiveIntensity = g * 2.15;
    poolWaterMat.emissiveIntensity = g * 0.55;
    goldMat.emissiveIntensity = g * 1.05;
  }

  return { group: root, update, setAppearance };
}

/** Four window bays and three storeys: ground arcade, main floor, attic. Drawn once, repeated along every wing. */
function createLouvreFacade() {
  const W = 512, H = 512;
  const day = document.createElement('canvas');
  const night = document.createElement('canvas');
  day.width = night.width = W;
  day.height = night.height = H;
  const d = day.getContext('2d');
  const n = night.getContext('2d');
  n.fillStyle = '#000';
  n.fillRect(0, 0, W, H);
  d.fillStyle = '#e7ddc9';
  d.fillRect(0, 0, W, H);
  d.fillStyle = 'rgba(115, 100, 82, 0.13)';
  for (let y = 0; y < H; y += 14) d.fillRect(0, y, W, 1.5);
  const band = (y, h) => {
    d.fillStyle = '#d3c7b0';
    d.fillRect(0, y, W, h);
    d.fillStyle = '#9f917a';
    d.fillRect(0, y + h, W, 4);
  };
  band(0, 22);
  band(142, 14);
  band(318, 18);
  const bay = W / 4;
  const opening = (g, x, y, w, h, arched) => {
    g.beginPath();
    if (arched) { g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); }
    else g.rect(x, y, w, h);
    g.closePath();
    g.fill();
  };
  for (let i = 0; i < 4; i++) {
    const x = i * bay;
    d.fillStyle = '#f0e8d8';
    d.fillRect(x - 9, 26, 18, 116);
    d.fillRect(x - 9, 160, 18, 158);
    d.fillStyle = 'rgba(120, 104, 84, 0.35)';
    d.fillRect(x + 9, 26, 3, 116);
    d.fillRect(x + 9, 160, 3, 158);
    for (const [y, h, w, arched] of [[52, 76, 40, false], [188, 118, 46, false], [366, 146, 58, true]]) {
      const wx = x + (bay - w) / 2;
      d.fillStyle = '#c9bca4';
      opening(d, wx - 7, y - 8, w + 14, h + 10, arched);
      d.fillStyle = '#33404d';
      opening(d, wx, y, w, h, arched);
      d.strokeStyle = '#aeb3b1';
      d.lineWidth = 3;
      d.beginPath();
      d.moveTo(x + bay / 2, y); d.lineTo(x + bay / 2, y + h);
      for (let k = 1; k < 4; k++) { d.moveTo(wx, y + (h * k) / 4); d.lineTo(wx + w, y + (h * k) / 4); }
      d.stroke();
      if ((i * 5 + y) % 3) {
        n.fillStyle = i % 2 ? '#ffc877' : '#ffd99a';
        opening(n, wx + 2, y + 2, w - 4, h - 4, arched);
      }
    }
    // Pediments over the main floor, curved and pointed in turn
    d.fillStyle = '#d8ccb5';
    d.beginPath();
    if (i % 2) { d.moveTo(x + bay / 2 - 34, 182); d.lineTo(x + bay / 2, 162); d.lineTo(x + bay / 2 + 34, 182); }
    else d.ellipse(x + bay / 2, 182, 34, 18, 0, Math.PI, 0);
    d.fill();
  }
  const finish = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: finish(day), emissiveMap: finish(night) };
}
