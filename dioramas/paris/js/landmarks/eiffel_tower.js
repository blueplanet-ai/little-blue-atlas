import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';

/**
 * Landmark 1: Tour Eiffel (1889, Gustave Eiffel)
 * Real dimensions: 125 x 125 m base, decks at 57.6 m, 115.7 m, 276.1 m,
 * iron top at 300 m, broadcast antenna tip at 330 m.
 * Built as true open wrought-iron lattice (4-chord curved legs, X-bracing,
 * decorative arches, 3 observation platforms), merged via mergeStatic, with
 * golden night floodlighting, diamond sparkle points, and rotating summit beacon.
 */
export function buildEiffelTower(getElevation) {
  // Exact IGN BD TOPO center of the Eiffel Tower on Champ de Mars
  const pos = latLonToXZ(48.85826, 2.29448);
  const baseY = Math.max(2.0, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_EiffelTower';
  root.position.set(pos.x, baseY, pos.z);
  // Real orientation: legs aligned NW/NE/SE/SW along the Champ de Mars - Trocadéro axis (-45°)
  root.rotation.y = Math.PI / 4;

  // Shared PBR materials (merged cleanly by mergeStatic)
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x6f5a48, // Brun Tour Eiffel
    roughness: 0.56,
    metalness: 0.48,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.0,
  });
  const ironDarkMat = new THREE.MeshStandardMaterial({
    color: 0x574638,
    roughness: 0.62,
    metalness: 0.44,
    emissive: new THREE.Color(0xffa438),
    emissiveIntensity: 0.0,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8cfc0,
    roughness: 0.88,
    metalness: 0.04,
  });
  const deckGlassMat = new THREE.MeshStandardMaterial({
    color: 0x456072,
    emissive: new THREE.Color(0xffe09c),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x484d54,
    roughness: 0.45,
    metalness: 0.72,
  });

  // Helper: place a rectangular strut between two 3D points
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  function addStrut(a, b, thickness, mat = ironMat) {
    tmpDir.subVectors(b, a);
    const len = tmpDir.length();
    if (len < 0.05) return;
    tmpMid.addVectors(a, b).multiplyScalar(0.5);
    tmpDir.divideScalar(len);
    tmpQuat.setFromUnitVectors(upVec, tmpDir);
    const m = new THREE.Mesh(unitBox, mat);
    m.position.copy(tmpMid);
    m.quaternion.copy(tmpQuat);
    m.scale.set(thickness, len, thickness);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // Exact curved Eiffel profile: outer edge half-span & inner leg edge half-span vs height y
  function outerHalf(y) {
    if (y <= 57.6) {
      const t = y / 57.6;
      return 62.5 - 26.8 * Math.pow(t, 0.88); // 62.5 -> 35.7
    }
    if (y <= 115.7) {
      const t = (y - 57.6) / (115.7 - 57.6);
      return 35.7 - 15.5 * Math.pow(t, 0.86); // 35.7 -> 20.2
    }
    if (y <= 276.1) {
      const t = (y - 115.7) / (276.1 - 115.7);
      return 20.2 - 12.6 * Math.pow(t, 0.66); // 20.2 -> 7.6
    }
    const t = Math.min(1, (y - 276.1) / 24.0);
    return 7.6 - 2.6 * t; // 7.6 -> 5.0
  }

  function legWidth(y) {
    if (y <= 57.6) {
      const t = y / 57.6;
      return 24.5 - 10.5 * t; // 24.5 -> 14.0
    }
    const t = Math.min(1, (y - 57.6) / (115.7 - 57.6));
    return 14.0 - 5.2 * t; // 14.0 -> 8.8
  }

  // 1. Four monumental masonry foundation caissons
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cOff = 62.5 - 12.25;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(25.5, 5.5, 25.5), stoneMat);
      plinth.position.set(sx * cOff, 0.6, sz * cOff);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      root.add(plinth);
    }
  }

  // 2. Four lower open-lattice legs (0 -> 57.6 m and 57.6 -> 115.7 m)
  // Each leg is a true 4-chord open truss with horizontal girts & X-bracing on all 4 sides
  function buildLegSegment(yLevels, chordT, braceT) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rings = yLevels.map((y) => {
          const o = outerHalf(y);
          const w = legWidth(y);
          const i = Math.max(0.8, o - w);
          // 4 corners of this leg's cross-section in order around its perimeter
          return [
            new THREE.Vector3(sx * o, y, sz * o), // outer corner
            new THREE.Vector3(sx * i, y, sz * o), // side A
            new THREE.Vector3(sx * i, y, sz * i), // inner corner
            new THREE.Vector3(sx * o, y, sz * i), // side B
          ];
        });

        for (let lv = 0; lv < rings.length - 1; lv++) {
          const r0 = rings[lv];
          const r1 = rings[lv + 1];
          for (let c = 0; c < 4; c++) {
            const cn = (c + 1) % 4;
            // Corner chord
            addStrut(r0[c], r1[c], chordT, ironMat);
            // Horizontal girt at top of bay
            addStrut(r1[c], r1[cn], braceT * 1.15, ironDarkMat);
            // Open X-diagonals on each of the 4 leg faces
            addStrut(r0[c], r1[cn], braceT, ironDarkMat);
            addStrut(r0[cn], r1[c], braceT, ironDarkMat);
          }
        }
      }
    }
  }

  buildLegSegment([2.5, 13.5, 24.5, 35.5, 46.5, 57.6], 1.55, 0.72);
  buildLegSegment([61.5, 75.0, 88.5, 102.0, 115.7], 1.35, 0.65);

  // 3. Four iconic semicircular decorative wrought-iron arches below the 1st deck
  const archSpanHalf = 37.5;
  const archPeakY = 44.5;
  const archBaseY = 7.0;
  const archSegs = 12;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const sign = side % 2 === 0 ? 1 : -1;
    const prevPts = [];
    for (let k = 0; k <= archSegs; k++) {
      const a = (k / archSegs) * Math.PI;
      const u = -Math.cos(a) * archSpanHalf;
      const y = archBaseY + Math.sin(a) * (archPeakY - archBaseY);
      const planePos = outerHalf(y) - 1.2;
      const pOuter = isX
        ? new THREE.Vector3(u, y, sign * planePos)
        : new THREE.Vector3(sign * planePos, y, u);
      const pInner = isX
        ? new THREE.Vector3(u, y - 3.0, sign * (planePos - 1.0))
        : new THREE.Vector3(sign * (planePos - 1.0), y - 3.0, u);
      prevPts.push([pOuter, pInner]);

      if (k > 0) {
        const [po0, pi0] = prevPts[k - 1];
        addStrut(po0, pOuter, 1.25, ironMat);
        addStrut(pi0, pInner, 1.05, ironDarkMat);
        addStrut(po0, pInner, 0.62, ironDarkMat);
        addStrut(pi0, pOuter, 0.62, ironDarkMat);
      }
      // Vertical spandrel struts tying arch up to the 1st-deck belt girder
      if (k >= 2 && k <= archSegs - 2) {
        const topPos = outerHalf(55.0) - 0.8;
        const pTop = isX
          ? new THREE.Vector3(u, 55.2, sign * topPos)
          : new THREE.Vector3(sign * topPos, 55.2, u);
        addStrut(pOuter, pTop, 0.68, ironDarkMat);
      }
    }
  }

  // 4. Upper tapered open-lattice shaft (115.7 m -> 276.1 m -> 300 m)
  const upperY = [119.5, 134, 150, 168, 188, 208, 228, 246, 262, 276.1, 289, 300.0];
  const upperRings = upperY.map((y) => {
    const o = outerHalf(y);
    return [
      new THREE.Vector3(-o, y, -o),
      new THREE.Vector3(o, y, -o),
      new THREE.Vector3(o, y, o),
      new THREE.Vector3(-o, y, o),
    ];
  });
  for (let lv = 0; lv < upperRings.length - 1; lv++) {
    const r0 = upperRings[lv];
    const r1 = upperRings[lv + 1];
    const tFrac = lv / (upperRings.length - 1);
    const cT = 1.25 - 0.45 * tFrac;
    const bT = 0.62 - 0.20 * tFrac;
    for (let c = 0; c < 4; c++) {
      const cn = (c + 1) % 4;
      addStrut(r0[c], r1[c], cT, ironMat);
      addStrut(r1[c], r1[cn], bT * 1.15, ironMat);
      addStrut(r0[c], r1[cn], bT, ironDarkMat);
      addStrut(r0[cn], r1[c], bT, ironDarkMat);
    }
  }

  // 5. Three Observation Decks (1st at 57.6 m, 2nd at 115.7 m, 3rd Summit at 276.1 m)
  // First Deck (open courtyard center with 4 perimeter beams & glass pavilions)
  const d1Outer = 71.0, d1Inner = 39.0;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const s = side % 2 === 0 ? 1 : -1;
    const beamLen = isX ? d1Outer : d1Inner;
    const beamDepth = (d1Outer - d1Inner) * 0.5;
    const offset = (d1Outer + d1Inner) * 0.25;
    const deckBox = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? beamLen : beamDepth, 4.4, isX ? beamDepth : beamLen),
      ironMat
    );
    deckBox.position.set(isX ? 0 : s * offset, 58.2, isX ? s * offset : 0);
    deckBox.castShadow = true;
    deckBox.receiveShadow = true;
    root.add(deckBox);

    // Engraved frieze cornice & promenade balustrade
    const frieze = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? d1Outer + 2.4 : 1.4, 2.2, isX ? 1.4 : d1Outer + 2.4),
      ironDarkMat
    );
    frieze.position.set(isX ? 0 : s * (d1Outer * 0.5 + 0.5), 57.2, isX ? s * (d1Outer * 0.5 + 0.5) : 0);
    root.add(frieze);

    // Glass observation pavilions on the 1st floor
    if (isX) {
      const pav = new THREE.Mesh(new THREE.BoxGeometry(34, 4.2, 8.5), deckGlassMat);
      pav.position.set(0, 62.2, s * (offset - 1.5));
      root.add(pav);
    }
  }

  // Second Deck (115.7 m, two-tier platform)
  const d2Low = new THREE.Mesh(new THREE.BoxGeometry(42.0, 3.6, 42.0), ironMat);
  d2Low.position.y = 115.7;
  d2Low.castShadow = true;
  const d2Glass = new THREE.Mesh(new THREE.BoxGeometry(36.0, 3.8, 36.0), deckGlassMat);
  d2Glass.position.y = 119.2;
  const d2Top = new THREE.Mesh(new THREE.BoxGeometry(39.0, 2.0, 39.0), ironDarkMat);
  d2Top.position.y = 121.6;
  root.add(d2Low, d2Glass, d2Top);

  // Third (Summit) Deck (276.1 m) + Lantern Cupola (300 m) + Broadcast Antenna (330 m)
  const d3Base = new THREE.Mesh(new THREE.BoxGeometry(19.0, 3.2, 19.0), ironMat);
  d3Base.position.y = 276.1;
  const d3Glass = new THREE.Mesh(new THREE.BoxGeometry(16.0, 4.2, 16.0), deckGlassMat);
  d3Glass.position.y = 279.6;
  const d3Upper = new THREE.Mesh(new THREE.BoxGeometry(17.2, 2.0, 17.2), ironDarkMat);
  d3Upper.position.y = 282.5;
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.4, 8.5, 8), ironMat);
  cupola.position.y = 296.0;
  const cupolaCap = new THREE.Mesh(new THREE.SphereGeometry(4.2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), ironDarkMat);
  cupolaCap.position.y = 300.2;
  const antennaLower = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.85, 13.0, 6), mastMat);
  antennaLower.position.y = 309.5;
  const antennaTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.85, 15.0, 6), mastMat);
  antennaTop.position.y = 322.5; // Tip lands right at 330.0 m!
  root.add(d3Base, d3Glass, d3Upper, cupola, cupolaCap, antennaLower, antennaTop);

  // 6. Moving / dynamic night elements (excluded from mergeStatic!)
  const dynamicSkip = new Set();

  // Rotating twin summit searchlight beams (Phare de la Tour Eiffel) with soft alpha fade
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 302.0;
  const beamGeo = new THREE.ConeGeometry(24, 340, 14, 1, true);
  beamGeo.translate(0, -170, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamTex = createBeaconFadeTexture();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    map: beamTex,
    alphaMap: beamTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamA = new THREE.Mesh(beamGeo, beamMat);
  const beamB = new THREE.Mesh(beamGeo, beamMat);
  beamB.rotation.y = Math.PI;
  const beaconBulb = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0 })
  );
  beaconGroup.add(beamA, beamB, beaconBulb);
  root.add(beaconGroup);
  dynamicSkip.add(beaconGroup);

  // Evening diamond sparkle lights (scintillement) distributed strictly on the iron lattice
  const sparkleCount = 240;
  const sparklePos = new Float32Array(sparkleCount * 3);
  for (let i = 0; i < sparkleCount; i++) {
    const t = Math.pow(i / sparkleCount, 0.82);
    const sy = 14 + t * 280;
    const oh = outerHalf(sy) * 0.98;
    const face = i % 4;
    const raw = Math.sin(i * 41.7 + 3.1) * 43758.5453;
    const u = (raw - Math.floor(raw)) * 2 - 1;
    let sx = 0, sz = 0;
    if (face === 0) { sx = u * oh; sz = oh; }
    else if (face === 1) { sx = u * oh; sz = -oh; }
    else if (face === 2) { sx = oh; sz = u * oh; }
    else { sx = -oh; sz = u * oh; }
    sparklePos[i * 3] = sx;
    sparklePos[i * 3 + 1] = sy;
    sparklePos[i * 3 + 2] = sz;
  }
  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePos, 3));
  const sparkleMat = new THREE.PointsMaterial({
    color: 0xfff6d8,
    map: createSparkleDotTexture(),
    size: 7.5,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
  root.add(sparkles);
  dynamicSkip.add(sparkles);

  // Merge all static struts, arches, decks, and foundation plinths by material!
  mergeStatic(root, dynamicSkip);

  let currentGold = new THREE.Color(APPEARANCES.normal.landmarkLights.eiffelGold);
  let currentSparkle = new THREE.Color(APPEARANCES.normal.landmarkLights.eiffelSparkle);
  let themeGain = 1.0;

  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    currentGold.setHex(cfg.eiffelGold);
    currentSparkle.setHex(cfg.eiffelSparkle);
    themeGain = cfg.uplightGain ?? 1.0;
    ironMat.emissive.copy(currentGold);
    ironDarkMat.emissive.copy(currentGold).multiplyScalar(0.8);
    sparkleMat.color.copy(currentSparkle);
  }

  function update(elapsed, nightFactor) {
    const glow = Math.pow(nightFactor, 1.2) * themeGain;
    ironMat.emissiveIntensity = glow * 0.72;
    ironDarkMat.emissiveIntensity = glow * 0.52;
    deckGlassMat.emissiveIntensity = glow * 1.35;

    beaconGroup.rotation.y = elapsed * 0.55;
    beamMat.opacity = glow * 0.22;
    beaconBulb.material.opacity = glow * 0.95;

    // Gentle shimmering diamond sparkle along the lattice at night
    sparkleMat.opacity = glow * (0.45 + 0.45 * Math.abs(Math.sin(elapsed * 4.2)));
    sparkleMat.size = 4.5 + 2.5 * Math.sin(elapsed * 3.1);
  }

  return { group: root, update, setAppearance };
}

function createBeaconFadeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.08)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createSparkleDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,248,220,0.6)');
  g.addColorStop(1.0, 'rgba(255,248,220,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
