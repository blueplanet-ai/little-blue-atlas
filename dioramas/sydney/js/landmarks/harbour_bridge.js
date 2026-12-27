import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getGraniteTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

// Exact Harbour Bridge alignment from OSM pylon centres & rail spans
export const BRIDGE_CENTER = { x: -168.725, z: -775.15 };
export const BRIDGE_ROT_Y = -0.47856; // -27.42 deg: local -Z points NNE toward Milsons Point
export const BRIDGE_DECK_Y = WATER_LEVEL + 52.2; // 49 m shipping clearance below ~3.2 m deck girder
export const BRIDGE_ARCH_SPAN = 503.0;           // clear steel arch span (hinge to hinge)
export const BRIDGE_ARCH_SUMMIT = WATER_LEVEL + 134.0; // 134 m above sea level
export const BRIDGE_DECK_WIDTH = 49.0;           // 49 m total width
export const BRIDGE_RAIL_X = { north: -19.6, south: -16.2 }; // western side, keeping left!
export const BRIDGE_ROAD_LANES_X = [-12.0, -8.2, -4.4, -0.6, 3.2, 7.0, 10.8, 14.6]; // 8 lanes (4 NB west, 4 SB east)

/**
 * Helper to convert local bridge coordinates (lx east, ly up, lz south) to world coordinates.
 */
export function bridgeLocalToWorld(lx, ly, lz) {
  const c = Math.cos(BRIDGE_ROT_Y);
  const s = Math.sin(BRIDGE_ROT_Y);
  // Three.js rotation.y: x' = x*c + z*s, z' = -x*s + z*c
  return new THREE.Vector3(
    BRIDGE_CENTER.x + lx * c + lz * s,
    ly,
    BRIDGE_CENTER.z - lx * s + lz * c
  );
}

/**
 * Build a steel strut/chord cylinder/box connecting two 3D points.
 */
function makeBeam(p1, p2, thick, mat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 0.05) return null;
  const geo = new THREE.BoxGeometry(thick, thick, len);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.addVectors(p1, p2).multiplyScalar(0.5);
  mesh.lookAt(p2);
  return mesh;
}

/**
 * Sydney Harbour Bridge (opened 1932):
 * - 503 m parabolic open 28-panel steel through-arch (18 m crown depth -> 57 m springing depth)
 * - Arch summit 134 m above sea level, 49 m deck clearance, 49 m wide deck
 * - Four 89 m granite-faced pylons flanking the steel hinge bearings (NOT supporting the arch)
 * - Deck west-to-east: cycleway, 2 railway tracks (left-hand), 8 road lanes (left-hand), east footway
 * - Both southern (Dawes Point) and northern (Milsons Point) approach viaducts joining mapped roads/rail
 * - Patyegarang northern cycleway ramp (opened January 2026, ~170 m linear curving ramp)
 * - Australian & Aboriginal summit flags (restrained night illumination so colours stay crisp)
 */
export function buildHarbourBridge(getElevation) {
  const group = new THREE.Group();
  group.name = 'SydneyHarbourBridge';
  group.position.set(BRIDGE_CENTER.x, 0, BRIDGE_CENTER.z);
  group.rotation.y = BRIDGE_ROT_Y;

  // Register pylon obstacles for pedestrians
  for (const lz of [-283.4, 283.4]) {
    for (const lx of [-25.5, 25.5]) {
      const w = bridgeLocalToWorld(lx, 0, lz);
      addPedestrianObstacle(w.x, w.z, 12);
    }
  }

  const graniteTex = getGraniteTexture();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x5c666e, // iconic Sydney Harbour Bridge grey paint
    roughness: 0.56,
    metalness: 0.42,
    emissive: new THREE.Color(0xffe1aa),
    emissiveIntensity: 0.0,
  });
  const archUplight = applyUplightShader(steelMat, {
    height: 135.0,
    span: 520.0,
    baseBoost: 0.95,
    topKeep: 0.35,
    roofDamp: 0.25,
  });

  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0xb2a696,
    map: graniteTex,
    roughness: 0.85,
    metalness: 0.04,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const pylonUplight = applyUplightShader(pylonMat, {
    height: 90.0,
    span: 65.0,
    baseBoost: 1.2,
    topKeep: 0.32,
    roofDamp: 0.65,
  });

  const deckAsphaltMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.88, metalness: 0.04 });
  const walkwayMat = new THREE.MeshStandardMaterial({ color: 0x9fa3a6, roughness: 0.85 });
  const railBedMat = new THREE.MeshStandardMaterial({ color: 0x4b4c4e, roughness: 0.92 });
  const railMetalMat = new THREE.MeshStandardMaterial({ color: 0xaab2b8, roughness: 0.35, metalness: 0.8 });
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x677a74, roughness: 0.72, metalness: 0.25 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xeaecef });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xf0c24b });

  const steelGroup = new THREE.Group();
  const pylonGroup = new THREE.Group();
  const deckGroup = new THREE.Group();

  const halfSpan = BRIDGE_ARCH_SPAN * 0.5; // 251.5 m
  const hingeY = WATER_LEVEL + 13.0;       // main steel hinge bearing pins above granite abutment skewbacks
  const ribX = [-14.2, 16.5];              // main through-arch trusses frame the 8 road lanes; 2 rail tracks run outside west rib!
  const panels = 28;                       // authentic 28-panel Sydney Harbour Bridge arch

  // Parabolic lower & upper chords:
  //   Lower chord: hingeY (13.65) at |z|=251.5 -> rises to 116.65 at z=0 (18 m below summit 134.65)
  //   Upper chord: depth tapers smoothly from 57 m at ends to 18 m at crown!
  const lowerY = (z) => {
    const f = z / halfSpan;
    const crownLower = BRIDGE_ARCH_SUMMIT - 18.0;
    return hingeY + (crownLower - hingeY) * (1 - f * f);
  };
  const upperY = (z) => {
    const f = Math.min(1, Math.abs(z) / halfSpan);
    const depth = 18.0 + 39.0 * Math.pow(f, 1.85);
    return Math.min(BRIDGE_ARCH_SUMMIT, lowerY(z) + depth);
  };

  // 1. Open 28-panel steel arch trusses, verticals, cross-bracing & hangers
  for (let i = 0; i < panels; i++) {
    const z0 = -halfSpan + (i / panels) * BRIDGE_ARCH_SPAN;
    const z1 = -halfSpan + ((i + 1) / panels) * BRIDGE_ARCH_SPAN;
    const zm = (z0 + z1) * 0.5;

    for (let r = 0; r < 2; r++) {
      const rx = ribX[r];
      const L0 = new THREE.Vector3(rx, lowerY(z0), z0);
      const L1 = new THREE.Vector3(rx, lowerY(z1), z1);
      const U0 = new THREE.Vector3(rx, upperY(z0), z0);
      const U1 = new THREE.Vector3(rx, upperY(z1), z1);

      const bLow = makeBeam(L0, L1, 2.0, steelMat);
      const bUp = makeBeam(U0, U1, 1.85, steelMat);
      const bVert = makeBeam(L0, U0, 1.25, steelMat);
      if (bLow) steelGroup.add(bLow);
      if (bUp) steelGroup.add(bUp);
      if (bVert) steelGroup.add(bVert);

      // Authentic Warren-style alternating diagonal web struts
      const dStart = i % 2 === 0 ? L0 : U0;
      const dEnd = i % 2 === 0 ? U1 : L1;
      const bDiag = makeBeam(dStart, dEnd, 1.05, steelMat);
      if (bDiag) steelGroup.add(bDiag);

      // Vertical deck hanger suspending deck from lower chord (skip panels where arch sits below deck)
      if (i > 0 && lowerY(z0) > BRIDGE_DECK_Y + 1.0) {
        const hanger = makeBeam(
          new THREE.Vector3(rx, lowerY(z0), z0),
          new THREE.Vector3(rx, BRIDGE_DECK_Y - 1.5, z0),
          0.55,
          steelMat
        );
        if (hanger) steelGroup.add(hanger);
      }
      // Support stub columns where deck rises above the lower chord near bearings
      if (i > 0 && i < panels && lowerY(z0) < BRIDGE_DECK_Y - 1.5) {
        const col = makeBeam(
          new THREE.Vector3(rx, lowerY(z0), z0),
          new THREE.Vector3(rx, BRIDGE_DECK_Y - 1.5, z0),
          0.9,
          steelMat
        );
        if (col) steelGroup.add(col);
      }
    }

    // Overhead lateral cross-beams & X wind bracing between east & west ribs
    if (i > 0 && i < panels) {
      const UL = new THREE.Vector3(ribX[0], upperY(z0), z0);
      const UR = new THREE.Vector3(ribX[1], upperY(z0), z0);
      const crossU = makeBeam(UL, UR, 1.05, steelMat);
      if (crossU) steelGroup.add(crossU);

      // X bracing on alternate panels
      if (i % 2 === 0 && lowerY(z0) > BRIDGE_DECK_Y + 10) {
        const nextUR = new THREE.Vector3(ribX[1], upperY(z1), z1);
        const nextUL = new THREE.Vector3(ribX[0], upperY(z1), z1);
        const xb1 = makeBeam(UL, nextUR, 0.52, steelMat);
        const xb2 = makeBeam(UR, nextUL, 0.52, steelMat);
        if (xb1) steelGroup.add(xb1);
        if (xb2) steelGroup.add(xb2);
      }
      // Lower portal bracing above road clearance
      if (lowerY(zm) > BRIDGE_DECK_Y + 11.5) {
        const LL = new THREE.Vector3(ribX[0], lowerY(zm), zm);
        const LR = new THREE.Vector3(ribX[1], lowerY(zm), zm);
        const crossL = makeBeam(LL, LR, 0.85, steelMat);
        if (crossL) steelGroup.add(crossL);
      }
    }
  }
  // End verticals at ±halfSpan
  for (const rz of [-halfSpan, halfSpan]) {
    for (const rx of ribX) {
      const endV = makeBeam(
        new THREE.Vector3(rx, lowerY(rz), rz),
        new THREE.Vector3(rx, upperY(rz), rz),
        1.55,
        steelMat
      );
      if (endV) steelGroup.add(endV);
      // Huge visible steel hinge pin bearing directly onto granite skewback abutment!
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 4.4, 10), steelMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(rx, hingeY, rz);
      steelGroup.add(pin);
    }
  }

  // 2. Deck slab (49 m wide) spanning arch + northern & southern approach viaducts joining mapped roads/rail
  const mainDeckLen = 640.0; // -320 (north) .. +320 (south)
  const deckGeo = new THREE.BoxGeometry(BRIDGE_DECK_WIDTH, 2.6, mainDeckLen);
  const deckMesh = new THREE.Mesh(deckGeo, deckAsphaltMat);
  deckMesh.position.set(1.2, BRIDGE_DECK_Y - 1.3, 0);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  deckGroup.add(deckMesh);

  // Under-deck transverse cantilevered cross girders
  for (let z = -310; z <= 310; z += 18) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_DECK_WIDTH + 0.8, 1.4, 1.1), steelMat);
    g.position.set(1.2, BRIDGE_DECK_Y - 3.1, z);
    steelGroup.add(g);
  }

  // West cycleway strip (-24.5..-21.6) & East footway strip (+20.5..+24.5)
  const westCycle = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, mainDeckLen), walkwayMat);
  westCycle.position.set(-22.2, BRIDGE_DECK_Y + 0.12, 0);
  const eastWalk = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.25, mainDeckLen), walkwayMat);
  eastWalk.position.set(23.2, BRIDGE_DECK_Y + 0.12, 0);
  deckGroup.add(westCycle, eastWalk);

  // Western railway corridor (2 tracks, keeping left!)
  const railBed = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, mainDeckLen + 40), railBedMat);
  railBed.position.set(-17.9, BRIDGE_DECK_Y + 0.11, 0);
  deckGroup.add(railBed);
  for (const tx of [BRIDGE_RAIL_X.north, BRIDGE_RAIL_X.south]) {
    for (const off of [-0.72, 0.72]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, mainDeckLen + 40), railMetalMat);
      r.position.set(tx + off, BRIDGE_DECK_Y + 0.26, 0);
      deckGroup.add(r);
    }
  }

  // Road deck centre median (separating 4 NB west / 4 SB east left-hand lanes) & dashed lane lines
  const median = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, mainDeckLen), yellowLineMat);
  median.position.set(1.3, BRIDGE_DECK_Y + 0.08, 0);
  deckGroup.add(median);
  for (let z = -300; z <= 300; z += 18) {
    for (const lx of [-10.1, -6.3, -2.5, 5.1, 8.9, 12.7]) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 4.5), stripeMat);
      dash.position.set(lx, BRIDGE_DECK_Y + 0.05, z);
      deckGroup.add(dash);
    }
  }

  // Steel approach spans gently descending at Dawes Point (south +z) and Milsons Point (north -z)
  const buildApproach = (dirSign) => {
    const startZ = dirSign * 316;
    const endZ = dirSign * 475;
    const midZ = (startZ + endZ) * 0.5;
    const len = Math.abs(endZ - startZ);
    const wEnd = bridgeLocalToWorld(0, 0, endZ);
    const endGroundY = Math.max(16.0, getElevation(wEnd.x, wEnd.z)) + 0.6;
    const dy = endGroundY - BRIDGE_DECK_Y;
    const slopeAngle = Math.atan2(dy, len) * (dirSign > 0 ? -1 : 1);
    const appDeck = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_DECK_WIDTH - 2, 2.2, len + 12), deckAsphaltMat);
    appDeck.position.set(1.2, (BRIDGE_DECK_Y + endGroundY) * 0.5 - 1.1, midZ);
    appDeck.rotation.x = slopeAngle;
    appDeck.receiveShadow = true;
    deckGroup.add(appDeck);

    // Concrete/steel piers beneath approach spans
    for (let f = 0.25; f <= 0.80; f += 0.27) {
      const pz = startZ + (endZ - startZ) * f;
      const py = BRIDGE_DECK_Y + dy * f - 1.5;
      const wp = bridgeLocalToWorld(0, 0, pz);
      const gy = Math.max(-1.0, getElevation(wp.x, wp.z));
      const ch = Math.max(4, py - gy);
      for (const px of [-16, 0, 18]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, ch, 3.2), pylonMat);
        pier.position.set(px, gy + ch * 0.5, pz);
        pylonGroup.add(pier);
      }
    }
  };
  buildApproach(1);  // Dawes Point / York St approach
  buildApproach(-1); // Milsons Point / Warringah Fwy approach

  // 3. Four 89 m Granite-Faced Pylons + independent arch skewback abutments
  // Pylons stand flanking the bridge deck at lx = ±25.5 m (do NOT hold up the arch!).
  const pylonH = 89.0;
  for (const lz of [-283.4, 283.4]) {
    // Low granite abutment block under the steel arch hinge bearings (at ±251.5 m)
    const skewZ = Math.sign(lz) * (halfSpan + 11.0);
    for (const rx of ribX) {
      const ab = new THREE.Mesh(new THREE.BoxGeometry(10.5, hingeY + 4.0, 24.0), pylonMat);
      ab.position.set(rx, (hingeY - 2.0) * 0.5, skewZ);
      ab.receiveShadow = true;
      ab.castShadow = true;
      pylonGroup.add(ab);
    }

    // Twin 89 m granite-faced pylons framing the outer edges of the 49 m deck
    for (const side of [-1, 1]) {
      const px = side * 26.2 + 1.2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(10.2, pylonH, 16.5), pylonMat);
      body.position.set(px, pylonH * 0.5 - 2.0, lz);
      body.castShadow = true;
      body.receiveShadow = true;
      pylonGroup.add(body);

      // Stepped Art Deco granite crown & vertical recessed observation pilasters
      const cap = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.5, 17.8), pylonMat);
      cap.position.set(px, pylonH - 2.2, lz);
      pylonGroup.add(cap);
      const lookout = new THREE.Mesh(new THREE.BoxGeometry(8.2, 5.2, 14.0), pylonMat);
      lookout.position.set(px, pylonH + 1.2, lz);
      pylonGroup.add(lookout);

      // Subtle arched window recess motif facing the harbour
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(10.4, 14.0, 5.4),
        new THREE.MeshStandardMaterial({ color: 0x3b352d, roughness: 0.9 })
      );
      win.position.set(px, 66.0, lz);
      pylonGroup.add(win);
    }
    // Granite roadway portal cross-arch plinth connecting the pylon pair below deck
    const subWall = new THREE.Mesh(new THREE.BoxGeometry(46.0, BRIDGE_DECK_Y - 1.5, 12.0), pylonMat);
    subWall.position.set(1.2, (BRIDGE_DECK_Y - 1.5) * 0.5 - 2.0, lz);
    pylonGroup.add(subWall);
  }

  // 4. Patyegarang Cycleway Ramp (opened January 2026 at Milsons Point western side!)
  // ~170 m gently curving linear ramp descending from west cycleway (y = 52.8) down to Bradfield Park North
  const rampPts = [];
  for (let i = 0; i <= 14; i++) {
    const f = i / 14;
    const lx = -24.2 - Math.sin(f * Math.PI * 0.9) * 18.0 - f * 10.0;
    const lz = -298.0 - f * 155.0;
    const w = bridgeLocalToWorld(lx, 0, lz);
    const gy = Math.max(12.0, getElevation(w.x, w.z)) + 1.2;
    const ly = THREE.MathUtils.lerp(BRIDGE_DECK_Y + 0.2, gy, f);
    rampPts.push(new THREE.Vector3(lx, ly, lz));
  }
  const rampCurve = new THREE.CatmullRomCurve3(rampPts);
  const rampGeo = new THREE.TubeGeometry(rampCurve, 28, 1.85, 6, false);
  rampGeo.scale(1.0, 0.35, 1.0); // flatten into sleek deck ribbon
  // Correct vertical offset after Y-scale by building oriented boxes per segment instead:
  rampGeo.dispose();
  for (let i = 0; i < rampPts.length - 1; i++) {
    const p0 = rampPts[i];
    const p1 = rampPts[i + 1];
    const seg = new THREE.Vector3().subVectors(p1, p0);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.65, seg.length() + 0.35), rampMat);
    deck.position.addVectors(p0, p1).multiplyScalar(0.5);
    deck.lookAt(p1);
    deckGroup.add(deck);
    if (i % 3 === 1 || i === rampPts.length - 2) {
      const wp = bridgeLocalToWorld(p0.x, 0, p0.z);
      const gy = Math.max(4.0, getElevation(wp.x, wp.z));
      const h = Math.max(2, p0.y - gy);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, h, 6), rampMat);
      col.position.set(p0.x, gy + h * 0.5, p0.z);
      steelGroup.add(col);
    }
  }

  mergeStatic(steelGroup);
  mergeStatic(pylonGroup);
  mergeStatic(deckGroup);
  group.add(steelGroup, pylonGroup, deckGroup);

  // 5. Summit flags (Australian flag east & Aboriginal flag west) — crisp colours by day & night!
  const flagGroup = new THREE.Group();
  const poleGeo = new THREE.CylinderGeometry(0.22, 0.32, 16, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xcad0d6, roughness: 0.4, metalness: 0.6 });
  const makeFlagTex = (kind) => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const ctx = c.getContext('2d');
    if (kind === 'aboriginal') {
      ctx.fillStyle = '#111111'; ctx.fillRect(0, 0, 128, 32);
      ctx.fillStyle = '#cc221f'; ctx.fillRect(0, 32, 128, 32);
      ctx.fillStyle = '#ffcf12';
      ctx.beginPath(); ctx.arc(64, 32, 15, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#00247d'; ctx.fillRect(0, 0, 128, 64);
      // Union Jack canton
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(24, 0, 12, 32); ctx.fillRect(0, 12, 60, 8);
      ctx.fillStyle = '#cc142b';
      ctx.fillRect(27, 0, 6, 32); ctx.fillRect(0, 14, 60, 4);
      // Southern Cross & Commonwealth stars
      ctx.fillStyle = '#ffffff';
      for (const [sx, sy, sr] of [[30, 48, 5], [96, 14, 3.2], [112, 26, 3.2], [96, 48, 3.2], [80, 30, 3.2], [104, 36, 2]]) {
        ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const flags = [];
  for (const [lx, kind] of [[-14.2, 'aboriginal'], [16.5, 'australia']]) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(lx, BRIDGE_ARCH_SUMMIT + 7.5, 0);
    flagGroup.add(pole);
    const fTex = makeFlagTex(kind);
    const fMat = new THREE.MeshStandardMaterial({
      map: fTex,
      roughness: 0.85,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: fTex,
      emissiveIntensity: 0.22, // low restrained glow so flag colours never wash out at night!
    });
    const fMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 5.8, 4, 1), fMat);
    fMesh.position.set(lx + 5.75, BRIDGE_ARCH_SUMMIT + 12.2, 0);
    flagGroup.add(fMesh);
    flags.push({ mesh: fMesh, baseMat: fMat });
  }
  group.add(flagGroup);

  // Evening halos (warm arch glow + subtle Vivid lighting)
  const halos = [
    { position: [1.2, BRIDGE_ARCH_SUMMIT + 2, 0], radius: 42, color: 0xffd28c, strength: 0.32 },
    { position: [-25.0, 74, -283.4], radius: 34, color: 0xffd28c, strength: 0.28 },
    { position: [27.4, 74, -283.4], radius: 34, color: 0xffd28c, strength: 0.28 },
    { position: [-25.0, 74, 283.4], radius: 34, color: 0xffd28c, strength: 0.28 },
    { position: [27.4, 74, 283.4], radius: 34, color: 0xffd28c, strength: 0.28 },
    { position: [1.2, 108, 0], radius: 72, color: 0x38b6ff, strength: 0.36, theme: 'vivid', pulse: 0.14 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    const mode = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
    archUplight.uUplightMode.value = mode;
    pylonUplight.uUplightMode.value = mode;
  }

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function update(elapsed, nightFactor) {
    archUplight.uUplightTime.value = elapsed;
    pylonUplight.uUplightTime.value = elapsed;
    const vivid = activeTheme === 'vivid';
    const nye = activeTheme === 'nye';
    steelMat.emissiveIntensity = nightFactor * (vivid ? 0.85 : nye ? 0.62 : 0.28);
    pylonMat.emissiveIntensity = nightFactor * (vivid ? 0.72 : nye ? 0.50 : 0.34);
    for (const fl of flags) {
      fl.baseMat.emissiveIntensity = 0.08 + nightFactor * 0.28;
      if (!isCalm()) {
        fl.mesh.rotation.y = Math.sin(elapsed * 2.1) * 0.12;
      }
    }
  }

  return { group, halos, update, setAppearance };
}
