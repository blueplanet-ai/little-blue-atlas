import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { applyUplightShader } from './shared.js';

/**
 * Landmark 2: Cathédrale Notre-Dame de Paris (1163–1345, Île de la Cité)
 * Verified dimensions: 128 m long, 48 m wide, 35 m nave walls (43.5 m roof ridge),
 * twin 69 m western towers, 96 m crossing spire (flèche), flying buttresses & rose windows.
 */
export function buildNotreDame(getElevation) {
  const pos = latLonToXZ(48.85298, 2.35003);
  const baseY = Math.max(2.4, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_NotreDame';
  root.position.set(pos.x, baseY, pos.z);
  // Real orientation on Île de la Cité: west facade (-X) faces Parvis Notre-Dame (WNW)
  root.rotation.y = (-26.2 * Math.PI) / 180;

  const ashlarTex = createLimestoneAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8cbb4,
    map: ashlarTex,
    roughness: 0.88,
    metalness: 0.03,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2b399,
    map: ashlarTex,
    roughness: 0.90,
    metalness: 0.03,
    emissive: new THREE.Color(0xffc578),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 69, span: 128, baseBoost: 1.05, topKeep: 0.24, roofDamp: 0.86 });
  const trimUplight = applyUplightShader(stoneTrimMat, { height: 69, span: 128, baseBoost: 0.95, topKeep: 0.20, roofDamp: 0.90 });
  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x3b352e,
    roughness: 0.94,
  });
  const louverMat = new THREE.MeshStandardMaterial({
    color: 0x262320,
    roughness: 0.88,
  });
  const lancetMat = new THREE.MeshStandardMaterial({
    color: 0x232d38,
    emissive: new THREE.Color(0xffb85c),
    emissiveIntensity: 0.0,
    roughness: 0.35,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5a3524, roughness: 0.8 });
  const leadRoofMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x56606a,
    roughness: 0.56,
    metalness: 0.32,
  });
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0x454f59,
    roughness: 0.50,
    metalness: 0.42,
    emissive: new THREE.Color(0x9fb2c8),
    emissiveIntensity: 0.0,
  });
  const copperStatueMat = new THREE.MeshStandardMaterial({
    color: 0x4d7e6f, // Oxidized verdigris copper (Viollet-le-Duc's 12 Apostles & 4 Evangelists)
    roughness: 0.48,
    metalness: 0.46,
    emissive: new THREE.Color(0x6fb89d),
    emissiveIntensity: 0.0,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe8b944,
    roughness: 0.28,
    metalness: 0.82,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const roseTex = createRoseWindowTexture();
  const roseGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xffd9a0),
    emissiveIntensity: 0.0,
    roughness: 0.25,
    metalness: 0.0,
    map: roseTex,
    emissiveMap: roseTex,
  });

  const addBox = (w, h, d, x, y, z, mat = stoneMat, rotZ = 0, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rotZ) m.rotation.z = rotZ;
    if (rotY) m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // Openings are drawn on the XY plane facing +z, then turned to face outwards
  const place = (mesh, x, y, z, turn) => {
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    root.add(mesh);
    return mesh;
  };
  const pointed = (w, h) => {
    // Two arcs meeting in a point, as in a Gothic arch
    const spring = h - w * 0.866;
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0);
    sh.lineTo(-w / 2, spring);
    sh.absarc(w / 2, spring, w, Math.PI, (Math.PI * 2) / 3, true);
    sh.absarc(-w / 2, spring, w, Math.PI / 3, 0, true);
    sh.lineTo(w / 2, 0);
    return sh;
  };
  const addLancet = (w, h, x, y, z, turn) => place(new THREE.Mesh(new THREE.ShapeGeometry(pointed(w, h), 4), lancetMat), x, y, z, turn);
  const addRose = (r, x, y, z, turn) => {
    place(new THREE.Mesh(new THREE.CircleGeometry(r, 32), roseGlassMat), x, y, z, turn);
    place(new THREE.Mesh(new THREE.TorusGeometry(r + 0.25, 0.45, 6, 32), stoneTrimMat), x, y, z, turn);
  };
  // Nested arches stepping back into the wall, with two doors and a carved tympanum
  const addPortal = (x, z, w, h, turn) => {
    const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
    for (let k = 0; k < 4; k++) {
      const outer = pointed(w + 3.2 - k * 0.8, h + 2.6 - k * 0.65);
      outer.holes.push(new THREE.Path(pointed(w + 2.4 - k * 0.8, h + 1.95 - k * 0.65).getPoints(6)));
      const ring = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.45, bevelEnabled: false, curveSegments: 6 }), k % 2 ? stoneMat : stoneTrimMat);
      const o = 1.35 - k * 0.42;
      place(ring, x + out.x * o, 0.6, z + out.z * o, turn);
    }
    place(new THREE.Mesh(new THREE.ShapeGeometry(pointed(w, h), 6), stoneTrimMat), x + out.x * 0.1, 0.6, z + out.z * 0.1, turn);
    for (const e of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.42, h * 0.52), doorMat);
      const along = e * w * 0.23;
      place(door, x + out.x * 0.16 + Math.cos(turn) * along, 0.6 + h * 0.26, z + out.z * 0.16 - Math.sin(turn) * along, turn);
    }
  };

  // Grounding stone plinth (Parvis terrace)
  addBox(132, 7, 59, 0, -2.9, 0, stoneTrimMat);
  addBox(24.5, 4, 11.2, 24, -1.95, 38, stoneTrimMat);
  for (const x of [13.5, 34.5]) addBox(3.4, 4, 12.5, x, -1.95, 29.5, stoneTrimMat);

  // 1. Main Nave + Choir Body (x = -46 to +40, height 35 m, width 24 m central clerestory + 48 m lower aisles)
  addBox(86, 35, 22, -3, 17.5, 0, stoneMat);
  // Lower side aisles + chapels
  addBox(84, 19, 46, -2, 9.5, 0, stoneTrimMat);

  // Steep pitched lead roof over nave & choir (peaking at 44 m)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-11.4, 0);
  roofShape.lineTo(11.4, 0);
  roofShape.lineTo(0, 10.5);
  roofShape.closePath();
  const naveRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 86, bevelEnabled: false });
  naveRoofGeo.rotateY(Math.PI / 2);
  const naveRoof = new THREE.Mesh(naveRoofGeo, leadRoofMat);
  naveRoof.position.set(-46, 34.8, 0);
  naveRoof.castShadow = true;
  root.add(naveRoof);

  // 2. Semicircular Eastern Apse (Chevet, x = +40 to +64)
  const apseBody = new THREE.Mesh(
    new THREE.CylinderGeometry(11.2, 11.4, 34.8, 12, 1, false, 0, Math.PI),
    stoneMat
  );
  apseBody.position.set(40, 17.4, 0);
  apseBody.castShadow = true;
  const apseAisle = new THREE.Mesh(
    new THREE.CylinderGeometry(23.0, 23.2, 18.5, 14, 1, false, 0, Math.PI),
    stoneTrimMat
  );
  apseAisle.position.set(40, 9.25, 0);
  const apseRoof = new THREE.Mesh(
    new THREE.ConeGeometry(11.4, 10.6, 12, 1, false, 0, Math.PI),
    leadRoofMat
  );
  apseRoof.position.set(40, 40.0, 0);
  root.add(apseBody, apseAisle, apseRoof);

  // 3. North & South Transepts (centered at x = -2, extending to z = ±27.5 m)
  addBox(20, 35, 55, -2, 17.5, 0, stoneMat);
  const transRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 55, bevelEnabled: false });
  transRoofGeo.scale(0.88, 1.0, 1.0);
  const transRoof = new THREE.Mesh(transRoofGeo, leadRoofMat);
  transRoof.position.set(-2, 34.8, -27.5);
  root.add(transRoof);

  // Transept Gothic pierced stone gables (gâbles), pinnacles & famous 13 m Rose Windows
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-9.2, 0);
  gableShape.lineTo(9.2, 0);
  gableShape.lineTo(0, 11.8);
  gableShape.closePath();
  const gableOculus = new THREE.Path();
  gableOculus.absarc(0, 4.2, 2.2, 0, Math.PI * 2, true);
  gableShape.holes.push(gableOculus);

  for (const sz of [-1, 1]) {
    const turn = sz > 0 ? 0 : Math.PI;
    addRose(6.4, -2, 23.5, sz * 27.55, turn);
    // Band of tall lancets below the rose + deep Gothic portal
    for (let k = -3; k <= 3; k++) addLancet(1.5, 7.5, -2 + k * 2.1, 8.6, sz * 27.56, turn);
    addPortal(-2, sz * 27.5, 5.2, 7.4, turn);

    // Pierced triangular Gothic gable crowning each transept facade above the rose
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 1.1, bevelEnabled: false, curveSegments: 8 });
    gableGeo.translate(0, 0, -0.55);
    place(new THREE.Mesh(gableGeo, stoneMat), -2, 33.4, sz * 27.4, turn);
    // Small glowing trefoil oculus inset in the gable
    place(new THREE.Mesh(new THREE.CircleGeometry(2.15, 16), roseGlassMat), -2, 37.6, sz * 27.55, turn);
    // Gable apex crocket finial
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.6, 4), stoneTrimMat);
    finial.position.set(-2, 46.8, sz * 27.4);
    root.add(finial);

    // Flanking corner turrets/pinnacles
    for (const sx of [-1, 1]) {
      addBox(2.4, 42, 2.4, -2 + sx * 9.5, 21, sz * 27.2, stoneTrimMat);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7.5, 4), stoneTrimMat);
      pin.position.set(-2 + sx * 9.5, 45.5, sz * 27.2);
      root.add(pin);
    }
  }

  // 4. Monumental West Facade & Twin 69 m Bell Towers (x = -63 to -46)
  addBox(16, 44, 44, -55, 22, 0, stoneMat);
  // Three deep portals, the central one of the Last Judgement the tallest
  const west = -Math.PI / 2;
  for (const pz of [-14.2, 0, 14.2]) addPortal(-63, pz, pz === 0 ? 8.4 : 7.0, pz === 0 ? 13.2 : 11.6, west);
  // Gallery of Kings: 28 crowned statues, each under its own little arch
  addBox(1.4, 0.9, 44.8, -63.3, 17.4, 0, stoneTrimMat);
  addBox(1.4, 0.9, 44.8, -63.3, 22.4, 0, stoneTrimMat);
  addBox(0.3, 4.2, 43.6, -63.0, 19.9, 0, recessMat);
  for (let k = 0; k < 28; k++) {
    const z = -21 + (k * 42) / 27;
    const king = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 3.0, 5), stoneMat);
    king.position.set(-63.5, 19.4, z);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), stoneMat);
    head.position.set(-63.5, 21.2, z);
    root.add(king, head);
    if (k < 27) addBox(0.5, 4.1, 0.22, -63.5, 19.9, z + 42 / 54, stoneTrimMat);
  }
  // West rose, just under 10 m across, between two pairs of tall windows
  addRose(4.8, -63.15, 29.2, 0, west);
  for (const e of [-1, 1]) for (const o of [-2.1, 2.1]) addLancet(3.2, 9.5, -63.1, 24.2, e * 14.5 + o, west);
  // Open arcaded Gallery of Chimeras
  addBox(2.0, 2.2, 44.8, -63.1, 36.2, 0, stoneTrimMat);
  addBox(2.0, 2.2, 44.8, -63.1, 43.8, 0, stoneTrimMat);
  for (let gz = -20; gz <= 20; gz += 3.3) {
    addBox(1.2, 6.0, 0.9, -63.2, 40.0, gz, stoneTrimMat);
  }

  // Twin 69 m Western Bell Towers (North & South) with recessed Gothic louvered belfries
  for (const sz of [-1, 1]) {
    const tz = sz * 14.5;
    addBox(15.5, 69, 15.5, -55, 34.5, tz, stoneMat);
    // Vertical corner buttress ribs on towers
    for (const bx of [-7.4, 7.4]) {
      for (const bz of [-7.4, 7.4]) {
        addBox(2.2, 69.5, 2.2, -55 + bx, 34.75, tz + bz, stoneTrimMat);
      }
    }
    // Tall twin Gothic louvered belfry windows on west, east & outer tower faces
    for (const off of [-3.2, 3.2]) {
      addBox(1.2, 16.5, 3.2, -62.9, 55.5, tz + off, recessMat);
      addBox(1.2, 16.5, 3.2, -47.1, 55.5, tz + off, recessMat);
      addBox(3.2, 16.5, 1.2, -55 + off, 55.5, tz + sz * 7.9, recessMat);
      // Central stone mullion + acoustic louver blades on west & outer faces
      addBox(0.45, 15.8, 0.35, -63.35, 55.5, tz + off, stoneTrimMat);
      addBox(0.35, 15.8, 0.45, -55 + off, 55.5, tz + sz * 8.35, stoneTrimMat);
      for (let ly = 49.0; ly <= 62.0; ly += 2.6) {
        addBox(0.4, 0.45, 2.9, -63.25, ly, tz + off, louverMat);
        addBox(2.9, 0.45, 0.4, -55 + off, ly, tz + sz * 8.25, louverMat);
      }
    }
    // Flat crowned parapet terrace at 69 m
    addBox(16.6, 2.2, 16.6, -55, 68.8, tz, stoneTrimMat);
  }

  // One arch in the plane x = cx (turned by turn), from radius r0 at height y0 in to r1 at y1
  const flyer = (cx, cz, turn, dir, r0, r1, y0, y1) => {
    const sh = new THREE.Shape();
    const steps = 6;
    for (let i = 0; i <= steps; i++) { const t = i / steps; sh.lineTo(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t + 1.3); }
    for (let i = steps; i >= 0; i--) { const t = i / steps; sh.lineTo(r0 + (r1 - r0) * t, y0 + (y1 - y0) * (1 - (1 - t) ** 2) - (1 - t) * 2.4); }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 1.1, bevelEnabled: false });
    geo.translate(0, 0, -0.55);
    geo.rotateY(dir > 0 ? -Math.PI / 2 : Math.PI / 2);
    const m = new THREE.Mesh(geo, stoneMat);
    m.position.set(cx, 0, cz);
    m.rotation.y = turn;
    m.castShadow = true;
    return m;
  };

  // 5. Flying Buttresses (Arcs-Boutants) along Nave, Choir & Radiating Apse
  const buttressXs = [-40, -32, -24, -16, 12, 20, 28, 36];
  for (const bx of buttressXs) {
    for (const sz of [-1, 1]) {
      // Outer masonry pier + pinnacle
      addBox(2.4, 26, 3.8, bx, 13, sz * 23.2, stoneTrimMat);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(1.2, 5.2, 4), stoneTrimMat);
      pin.position.set(bx, 28.6, sz * 23.2);
      root.add(pin);
      // Two flying arches, springing from the pier up to the clerestory wall
      root.add(flyer(bx, 0, 0, sz, 23.2, 11.2, 23.5, 29.5), flyer(bx, 0, 0, sz, 23.2, 11.2, 17.5, 23));
    }
  }
  // Clerestory and chapel windows between the buttresses
  for (const x of [-44, -36, -28, -20, 16, 24, 32]) {
    for (const sz of [-1, 1]) {
      addLancet(3.6, 11, x, 21.5, sz * 11.05, sz > 0 ? 0 : Math.PI);
      addLancet(3.8, 9.5, x, 5, sz * 23.05, sz > 0 ? 0 : Math.PI);
    }
  }
  // The long flyers fanning out around the choir
  for (let k = -3; k <= 3; k++) {
    const a = (k * Math.PI) / 7.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    addBox(3.4, 25, 1.8, 40 + ca * 24.6, 12.5, sa * 24.6, stoneTrimMat, 0, -a);
    const pin = new THREE.Mesh(new THREE.ConeGeometry(1.1, 5, 4), stoneTrimMat);
    pin.position.set(40 + ca * 24.6, 27.5, sa * 24.6);
    root.add(pin, flyer(40, 0, Math.PI / 2 - a, 1, 24, 11, 22.5, 29.5));
    if (k < 3) {
      const m = a + Math.PI / 15;
      const turn = Math.PI / 2 - m;
      addLancet(3.0, 11, 40 + Math.cos(m) * 11.25, 21.5, Math.sin(m) * 11.25, turn);
      addLancet(4.2, 9.5, 40 + Math.cos(m) * 23.4, 5, Math.sin(m) * 23.4, turn);
    }
  }

  // 5b. Neo-Gothic Sacristy of Notre-Dame (Lassus & Viollet-le-Duc, 1845–1850) on south side of choir
  const sacX = 24;
  const sacZ = 38;
  // Low cloister connecting wings framing the small Sacristy courtyard
  addBox(3.4, 6.8, 12.5, 13.5, 3.4, 29.5, stoneTrimMat);
  addBox(3.4, 6.8, 12.5, 34.5, 3.4, 29.5, stoneTrimMat);
  // Main Sacristy hall + steep pitched slate/lead roof
  addBox(24.5, 9.4, 11.2, sacX, 4.7, sacZ, stoneMat);
  const sacRoofShape = new THREE.Shape();
  sacRoofShape.moveTo(-5.8, 0);
  sacRoofShape.lineTo(5.8, 0);
  sacRoofShape.lineTo(0, 5.2);
  sacRoofShape.closePath();
  const sacRoofGeo = new THREE.ExtrudeGeometry(sacRoofShape, { depth: 24.5, bevelEnabled: false });
  sacRoofGeo.rotateY(Math.PI / 2);
  const sacRoof = new THREE.Mesh(sacRoofGeo, leadRoofMat);
  sacRoof.position.set(sacX - 12.25, 9.3, sacZ);
  sacRoof.castShadow = true;
  root.add(sacRoof);
  // Neo-Gothic buttresses, pinnacles & pointed lancets along the south Sacristy facade
  for (let bx = sacX - 10; bx <= sacX + 10; bx += 5) {
    addBox(1.1, 9.8, 1.6, bx, 4.9, sacZ + 5.9, stoneTrimMat);
    const spin = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.4, 4), stoneTrimMat);
    spin.position.set(bx, 11.0, sacZ + 5.9);
    root.add(spin);
    if (bx < sacX + 10) {
      addLancet(2.1, 5.2, bx + 2.5, 2.8, sacZ + 5.65, 0);
    }
  }

  // 6. Iconic 96 m Crossing Spire (Flèche, Viollet-le-Duc / restored 2024)
  const sx = -2;
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.8, 11, 8), spireMat);
  spireBase.position.set(sx, 47.8, 0);
  const spireMid = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.5, 11.5, 8), spireMat);
  spireMid.position.set(sx, 58.6, 0);
  const spireNeedle = new THREE.Mesh(new THREE.ConeGeometry(2.55, 29.8, 8), spireMat);
  spireNeedle.position.set(sx, 78.8, 0);
  root.add(spireBase, spireMid, spireNeedle);

  // Open Gothic lantern colonnettes & gablets around spire drum
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 10.5, 5), spireMat);
    col.position.set(sx + Math.cos(a) * 4.5, 48.2, Math.sin(a) * 4.5);
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.0, 4), spireMat);
    p.position.set(sx + Math.cos(a) * 4.5, 54.8, Math.sin(a) * 4.5);
    root.add(col, p);
  }
  // Viollet-le-Duc's oxidized copper 12 Apostles (3 per diagonal ridge) & 4 Evangelist symbols
  for (let c = 0; c < 4; c++) {
    const a = (c * Math.PI) / 2 + Math.PI / 4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let step = 0; step < 3; step++) {
      const r = 4.9 + step * 1.45;
      const sy = 50.8 - step * 2.55;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 2.7, 5), copperStatueMat);
      body.position.set(sx + ca * r, sy, sa * r);
      const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), copperStatueMat);
      head.position.set(sx + ca * r, sy + 1.55, sa * r);
      root.add(body, head);
    }
    // Winged Evangelist tetramorph sculpture at the foot of each diagonal hip
    const ev = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 1.8), copperStatueMat);
    ev.position.set(sx + ca * 9.1, 43.3, sa * 9.1);
    ev.rotation.y = -a + Math.PI / 2;
    root.add(ev);
  }

  // Golden cross & restored 2024 rooster finial peaking right at 96.0 m
  const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 4.8, 6), goldMat);
  crossV.position.set(sx, 93.6, 0);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 0.28), goldMat);
  crossH.position.set(sx, 94.2, 0);
  root.add(crossV, crossH);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneTrimMat.emissive.setHex(cfg.uplightHex);
    const mode = id === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    trimUplight.uUplightMode.value = mode;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    trimUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.36;
    stoneTrimMat.emissiveIntensity = g * 0.30;
    spireMat.emissiveIntensity = g * 0.08;
    copperStatueMat.emissiveIntensity = g * 0.14;
    goldMat.emissiveIntensity = g * 1.1;
    roseGlassMat.emissiveIntensity = g * 1.45;
    lancetMat.emissiveIntensity = g * 0.72;
  }

  return { group: root, update, setAppearance };
}

function createLimestoneAshlarTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2ede3';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const row = (y / 16) | 0;
    const off = (row % 2) * 16;
    for (let x = -16; x < s; x += 32) {
      const v = 232 + ((row * 17 + x * 7) & 15);
      ctx.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(110, 96, 78, 0.18)';
    ctx.fillRect(0, y, s, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Stained glass in stone tracery: a central eye, twelve inner petals and twenty-four outer ones. */
function createRoseWindowTexture() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.translate(s / 2, s / 2);
  ctx.fillStyle = '#d8cbb4';
  ctx.fillRect(-s / 2, -s / 2, s, s);
  const glass = ['#7d2f5c', '#2f4f9e', '#a83246', '#3b6db5'];
  const petals = (count, r0, r1, width, shift) => {
    for (let i = 0; i < count; i++) {
      ctx.save();
      ctx.rotate(((i + shift) / count) * Math.PI * 2);
      ctx.fillStyle = glass[(i + (count > 12 ? 1 : 0)) % glass.length];
      ctx.beginPath();
      ctx.moveTo(r0, -width * 0.32);
      ctx.lineTo(r1 - width / 2, -width / 2);
      ctx.arc(r1 - width / 2, 0, width / 2, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(r0, width * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(244, 205, 110, 0.85)';
      ctx.beginPath();
      ctx.arc((r0 + r1) / 2, 0, width * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };
  petals(24, 142, 240, 32, 0.5);
  petals(12, 50, 130, 34, 0);
  ctx.fillStyle = '#2f4f9e';
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#eec35c';
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
