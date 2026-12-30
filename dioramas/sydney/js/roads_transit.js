import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_WIDTH, WORLD_DEPTH, WATER_LEVEL } from './config.js';
import { buildStreets, ROAD_LEVEL } from './streets.js';
import { buildBridgesAndPiers, getHarbourBridgeTrafficPaths } from './bridges.js';
import { buildRailTracks, bridgeRailElevationAt, worldToBridgeLocalXZ } from './rail.js';
import {
  BRIDGE_RAIL_X,
  BRIDGE_ROT_Y,
  bridgeLocalToWorld,
} from './landmarks/harbour_bridge.js';
import { createGulls } from './living.js';
import { buildTraffic } from './traffic.js';
import { TUNNEL_MOUTHS } from './junctions.js';
import { mergeStatic } from './batch.js';
import { isLite } from './device.js';

const isCalm = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// Verified 100%-water closed loop: Circular Quay Wharf 4 -> Opera House -> under Harbour Bridge -> Milsons Point Wharf -> back
export const ferryWaypoints = [
  [-135, 112],  // 0: Circular Quay Wharf 4 slip
  [-112, 30],
  [-62, -120],
  [65, -275],
  [210, -425],  // past Opera House / Bennelong Point
  [115, -555],
  [15, -670],
  [-168, -775], // under Harbour Bridge main arch
  [-255, -945],
  [-218, -1070],
  [-204, -1094], // 10: Milsons Point Wharf slip
  [-228, -1020],
  [-205, -870],
  [-130, -730],
  [-40, -510],
  [-55, -255],
  [-95, -20],
  [-128, 85],
];

// Secondary background ferry loops (verified 0 dry points in terrain.json)
const BG_FERRY_EAST = [
  [-42, 125], [-18, 0], [15, -200], [155, -455], [500, -510],
  [920, -470], [1120, -350], [1100, -610], [880, -680], [540, -620],
  [210, -555], [50, -355], [-22, -70],
];
const BG_FERRY_WEST = [
  [-180, 108], [-130, -20], [-60, -260], [20, -480], [-100, -690],
  [-350, -790], [-680, -760], [-980, -680], [-1240, -520], [-1360, -180],
  [-1360, 180], [-1300, -120], [-1200, -450], [-920, -610], [-600, -670],
  [-290, -710], [-110, -610], [-5, -400], [-75, -160], [-148, 20],
];

// Verified 100%-water cruising sailboat loops across Port Jackson, Farm Cove, Lavender Bay & Walsh Bay
const SAIL_LOOPS = [
  [[560, -360], [860, -340], [960, -540], [720, -610], [480, -520]],
  [[680, -240], [1040, -240], [1060, -410], [760, -440]],
  [[520, 260], [680, 220], [700, 30], [540, -40], [480, 100]],
  [[220, -500], [480, -460], [520, -640], [260, -660], [60, -580]],
  [[-680, -640], [-1020, -580], [-1120, -740], [-820, -820]],
  [[-1240, -320], [-1380, -260], [-1400, 120], [-1260, 100]],
  [[-380, -1100], [-520, -1080], [-560, -1220], [-420, -1260]],
  [[-500, -680], [-720, -660], [-760, -780], [-540, -790]],
];

// Mapped left-hand Harbour Bridge heavy rail corridor (south portal -> bridge west tracks -> Milsons Point station)
function buildBridgeTrainTracks() {
  const nbBridgeStart = bridgeLocalToWorld(BRIDGE_RAIL_X.north, 0, 316);
  const nbBridgeMid = bridgeLocalToWorld(BRIDGE_RAIL_X.north, 0, 0);
  const nbBridgeEnd = bridgeLocalToWorld(BRIDGE_RAIL_X.north, 0, -316);
  const sbBridgeStart = bridgeLocalToWorld(BRIDGE_RAIL_X.south, 0, -316);
  const sbBridgeMid = bridgeLocalToWorld(BRIDGE_RAIL_X.south, 0, 0);
  const sbBridgeEnd = bridgeLocalToWorld(BRIDGE_RAIL_X.south, 0, 316);

  return {
    north: [
      [-559.8, -63.5],
      [-493.3, -189.3],
      [-346.4, -467.4],
      [nbBridgeStart.x, nbBridgeStart.z],
      [nbBridgeMid.x, nbBridgeMid.z],
      [nbBridgeEnd.x, nbBridgeEnd.z],
      [-30.3, -1087.5],
      [-15.6, -1127.3],
      [-9.9, -1150.1],
      [-3.0, -1195.3],
      [-0.6, -1233.1],
      [-2.0, -1272.2],
      [-6.5, -1307.2],
      [-11.8, -1332.7],
      [-22.7, -1367.9],
    ],
    south: [
      [-27.1, -1397.6],
      [-3.6, -1313.0],
      [1.8, -1273.3],
      [3.2, -1235.2],
      [1.2, -1195.3],
      [-2.4, -1169.3],
      [-11.9, -1125.9],
      [-25.6, -1084.6],
      [sbBridgeStart.x, sbBridgeStart.z],
      [sbBridgeMid.x, sbBridgeMid.z],
      [sbBridgeEnd.x, sbBridgeEnd.z],
      [-315.4, -517.8],
      [-488.8, -187.5],
      [-505.2, -156.2],
      [-554.3, -62.8],
    ],
  };
}
export const bridgeTrainTracks = buildBridgeTrainTracks();

function createFerryWindowTexture() {
  const w = 256, h = 64;
  const dC = document.createElement('canvas'); dC.width = w; dC.height = h;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = w; eC.height = h;
  const e = eC.getContext('2d');
  d.fillStyle = '#f4efde'; d.fillRect(0, 0, w, h);
  e.fillStyle = '#000000'; e.fillRect(0, 0, w, h);
  const panes = 10, pw = w / panes;
  for (let i = 0; i < panes; i++) {
    d.fillStyle = '#1f3644'; d.fillRect(i * pw + 3, 7, pw - 6, h - 14);
    e.fillStyle = '#ffda92'; e.fillRect(i * pw + 4, 9, pw - 8, h - 18);
  }
  const wrap = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC), emissiveMap: wrap(eC) };
}

function createWakeTexture() {
  const w = 256, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  for (let y = 0; y < h; y += 2) {
    const t = y / h;
    const fade = Math.pow(1 - t, 1.55) * Math.min(1, t * 7.5 + 0.18);
    const spread = 24 + t * 88;
    const width = 10 + t * 34;
    for (const side of [-1, 1]) {
      const gx = cx + side * spread;
      const g = ctx.createRadialGradient(gx, y, 0, gx, y, width);
      g.addColorStop(0, `rgba(242, 250, 255, ${(fade * 0.56).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(220, 242, 255, ${(fade * 0.22).toFixed(3)})`);
      g.addColorStop(1, 'rgba(220, 242, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(gx, y, width, 0, Math.PI * 2); ctx.fill();
    }
    const washAlpha = Math.pow(1 - t, 1.9) * 0.30;
    for (const off of [-20, 20]) {
      const wg = ctx.createRadialGradient(cx + off, y, 0, cx + off, y, 14 + t * 18);
      wg.addColorStop(0, `rgba(235, 247, 255, ${washAlpha.toFixed(3)})`);
      wg.addColorStop(1, 'rgba(235, 247, 255, 0)');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.arc(cx + off, y, 14 + t * 18, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Iconic green-and-cream DOUBLE-ENDED Sydney Harbour ferry (symmetric bow & stern wheelhouses).
 */
export function createSydneyFerryMesh(nightMats = [], wakeMat = null, scale = 1.0) {
  const g = new THREE.Group();
  const hullGreen = new THREE.MeshStandardMaterial({ color: 0x0f6b47, roughness: 0.38, metalness: 0.16 });
  const bootRed = new THREE.MeshStandardMaterial({ color: 0x7c2e28, roughness: 0.55 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4edda, roughness: 0.44 });
  const goldBand = new THREE.MeshStandardMaterial({ color: 0xe6b432, roughness: 0.42 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a333b, roughness: 0.65 });
  const winTex = createFerryWindowTexture();
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTex.map,
    emissive: 0xffd98c,
    emissiveMap: winTex.emissiveMap,
    emissiveIntensity: 0.12,
    roughness: 0.18,
    metalness: 0.55,
  });
  const navRed = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const navGreen = new THREE.MeshBasicMaterial({ color: 0x34c759 });
  const navWhite = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  nightMats.push({ mat: winMat, base: 0.10, max: 1.35 });

  // Double-ended pointed hull extruded vertically (symmetric at +Z and -Z)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 17.0);
  hullShape.quadraticCurveTo(4.9, 13.5, 5.2, 7.2);
  hullShape.lineTo(5.2, -7.2);
  hullShape.quadraticCurveTo(4.9, -13.5, 0, -17.0);
  hullShape.quadraticCurveTo(-4.9, -13.5, -5.2, -7.2);
  hullShape.lineTo(-5.2, 7.2);
  hullShape.quadraticCurveTo(-4.9, 13.5, 0, 17.0);
  hullShape.closePath();

  const bootGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.65, bevelEnabled: false });
  bootGeo.rotateX(-Math.PI / 2);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 2.35, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  const boot = new THREE.Mesh(bootGeo, bootRed); boot.position.y = 0.0;
  const hull = new THREE.Mesh(hullGeo, hullGreen); hull.position.y = 0.55; hull.castShadow = true;
  const fender = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.45, 22.0), darkMat); fender.position.y = 2.6;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.55, 0.55, 22.4), goldBand); stripe.position.y = 3.05;
  g.add(boot, hull, fender, stripe);

  // Warm cream main passenger deck + mullioned panoramic windows
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(9.4, 2.7, 23.0), creamMat);
  deck1.position.y = 4.55; deck1.castShadow = true;
  const win1 = new THREE.Mesh(new THREE.BoxGeometry(9.58, 1.32, 20.6), winMat);
  win1.position.y = 4.72;
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.35, 16.5), creamMat);
  deck2.position.y = 7.05; deck2.castShadow = true;
  const win2 = new THREE.Mesh(new THREE.BoxGeometry(8.38, 1.15, 14.2), winMat);
  win2.position.y = 7.18;
  const roofGreen = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.55, 17.6), hullGreen);
  roofGreen.position.y = 8.45;
  g.add(deck1, win1, deck2, win2, roofGreen);

  // SYMMETRIC double-ended pilothouses at BOTH bow (+Z) and stern (-Z)!
  for (const dir of [-1, 1]) {
    const house = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.9, 4.2), creamMat);
    house.position.set(0, 9.55, dir * 5.2);
    const hRoof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.35, 4.6), hullGreen);
    hRoof.position.set(0, 10.65, dir * 5.2);
    const hWin = new THREE.Mesh(new THREE.BoxGeometry(5.78, 0.9, 3.4), winMat);
    hWin.position.set(0, 9.72, dir * 5.45);
    g.add(house, hRoof, hWin);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 4.2, 6), darkMat);
  mast.position.set(0, 10.8, 0);
  const mastLamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), navWhite);
  mastLamp.position.set(0, 13.0, 0);
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), navRed);
  portLight.position.set(4.5, 8.7, 7.6);
  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), navGreen);
  stbdLight.position.set(-4.5, 8.7, 7.6);
  g.add(mast, mastLamp, portLight, stbdLight);

  if (wakeMat) {
    const wakeGeo = new THREE.PlaneGeometry(24, 44);
    wakeGeo.rotateX(-Math.PI / 2);
    wakeGeo.rotateY(Math.PI);
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.14, -24);
    g.add(wake);
  }

  g.scale.setScalar(scale);
  return g;
}

function createSailboatMesh(sailAccentHex, wakeMat, scale = 1.0) {
  const g = new THREE.Group();
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.45, -5.2);
  hullShape.lineTo(1.45, -5.2);
  hullShape.lineTo(1.55, 1.2);
  hullShape.quadraticCurveTo(1.1, 4.8, 0, 6.2);
  hullShape.quadraticCurveTo(-1.1, 4.8, -1.55, 1.2);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.4, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.rotateY(Math.PI);
  const hull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: 0xf8fbfe, roughness: 0.30 }));
  hull.castShadow = true;
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 3.8), new THREE.MeshStandardMaterial({ color: 0x8d6342, roughness: 0.78 }));
  cockpit.position.set(0, 1.32, -2.0);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 13.5, 6), new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.35, metalness: 0.65 }));
  mast.position.set(0, 7.2, 0.5);
  const mainSail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 10.6, 3), new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.65, side: THREE.DoubleSide }));
  mainSail.position.set(0.15, 8.1, -1.6); mainSail.scale.set(0.1, 1, 1);
  const jib = new THREE.Mesh(new THREE.ConeGeometry(1.8, 8.2, 3), new THREE.MeshStandardMaterial({ color: sailAccentHex, roughness: 0.60, side: THREE.DoubleSide }));
  jib.position.set(-0.2, 6.8, 2.8); jib.scale.set(0.1, 1, 1); jib.rotation.x = -0.22;
  g.add(hull, cockpit, mast, mainSail, jib);
  if (wakeMat) {
    const wakeGeo = new THREE.PlaneGeometry(8.5, 22);
    wakeGeo.rotateX(-Math.PI / 2);
    wakeGeo.rotateY(Math.PI);
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.25, -13);
    g.add(wake);
  }
  g.scale.setScalar(scale);
  return g;
}

/**
 * Cruise ship berthed cleanly alongside Overseas Passenger Terminal at (-176, WATER_LEVEL, -126).
 * Length 138 m, beam 22 m, parallel to OPT bearing -9.0 deg (-0.157 rad). Verified 100% over water.
 */
function buildOPTCruiseShip(nightMats) {
  const ship = new THREE.Group();
  ship.name = 'OPTCruiseShip';
  ship.position.set(-176, WATER_LEVEL, -126);
  ship.rotation.y = -0.157;

  const hullNavy = new THREE.MeshStandardMaterial({ color: 0x162b46, roughness: 0.36, metalness: 0.24 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.42 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x6c88a0, roughness: 0.62 });
  const funnelMat = new THREE.MeshStandardMaterial({ color: 0xc2352c, roughness: 0.48 });
  const winTex = createFerryWindowTexture();
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTex.map,
    emissive: 0xffdc9c,
    emissiveMap: winTex.emissiveMap,
    emissiveIntensity: 0.14,
    roughness: 0.20,
    metalness: 0.50,
  });
  nightMats.push({ mat: winMat, base: 0.12, max: 1.25 });

  // Tapered cruise ship hull pointing north (-Z)
  const hShape = new THREE.Shape();
  hShape.moveTo(-10.5, -56);
  hShape.lineTo(10.5, -56);
  hShape.lineTo(11.0, 44);
  hShape.quadraticCurveTo(9.0, 62, 0, 69);
  hShape.quadraticCurveTo(-9.0, 62, -11.0, 44);
  hShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hShape, { depth: 9.5, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.rotateY(Math.PI);
  const hull = new THREE.Mesh(hullGeo, hullNavy);
  hull.position.y = -0.4;
  hull.castShadow = true;
  ship.add(hull);

  // Tiered white passenger accommodation decks with glowing cabin bands
  const tiers = [
    { w: 21.4, h: 4.8, l: 112, y: 11.4, z: -2 },
    { w: 20.4, h: 4.8, l: 102, y: 16.2, z: -1 },
    { w: 19.2, h: 4.4, l: 90, y: 20.8, z: 0 },
    { w: 17.6, h: 3.4, l: 74, y: 24.6, z: -2 },
  ];
  for (const t of tiers) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.l), whiteMat);
    blk.position.set(0, t.y, t.z); blk.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.35, t.h * 0.48, t.l - 4), winMat);
    band.position.set(0, t.y, t.z);
    ship.add(blk, band);
  }
  const lido = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.7, 68), deckMat);
  lido.position.set(0, 26.6, -2);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(22.8, 3.2, 10.5), whiteMat);
  bridge.position.set(0, 24.8, 38);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 9.5, 10), funnelMat);
  funnel.scale.set(0.75, 1.0, 1.55);
  funnel.position.set(0, 31.2, -14);
  const funnelCap = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 1.8, 10), hullNavy);
  funnelCap.scale.set(0.75, 1.0, 1.55);
  funnelCap.position.set(0, 35.8, -14);
  const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 8.5, 6), whiteMat);
  radar.position.set(0, 30.2, 36);
  ship.add(lido, bridge, funnel, funnelCap, radar);

  mergeStatic(ship);
  return ship;
}

/**
 * Build a 4-car articulated silver-and-yellow Sydney Waratah double-deck EMU train.
 */
function buildWaratahCar(noseDir, nightMats) {
  const car = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc9cfd4, roughness: 0.36, metalness: 0.58 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf0a81e, roughness: 0.42 }); // Sydney Trains Waratah yellow
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c646c, roughness: 0.65 });
  const bogieMat = new THREE.MeshStandardMaterial({ color: 0x2a2f34, roughness: 0.85 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x1a2836,
    emissive: 0xffdea0,
    emissiveIntensity: 0.25,
    roughness: 0.18,
    metalness: 0.60,
  });
  nightMats.push({ mat: winMat, base: 0.18, max: 1.3 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(3.05, 4.15, 17.6), steelMat);
  body.position.y = 2.65; body.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.45, 17.65), yellowMat);
  stripe.position.y = 1.65;
  const upperWin = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.95, 15.6), winMat);
  upperWin.position.y = 3.72;
  const lowerWin = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.85, 11.4), winMat);
  lowerWin.position.y = 2.28;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 16.8), roofMat);
  roof.position.y = 4.92;
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 2.8), bogieMat); b1.position.set(0, 0.42, 5.8);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 2.8), bogieMat); b2.position.set(0, 0.42, -5.8);
  car.add(body, stripe, upperWin, lowerWin, roof, b1, b2);

  if (noseDir !== 0) {
    const nose = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.85, 1.4), yellowMat);
    nose.position.set(0, 2.55, noseDir * 8.85);
    const cabWin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 0.25), winMat);
    cabWin.position.set(0, 3.55, noseDir * 9.52);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.28, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff5d6 }));
    lamp.position.set(0, 1.35, noseDir * 9.58);
    car.add(nose, cabWin, lamp);
  }
  return car;
}

/**
 * Build a sleek red-and-silver articulated Sydney Light Rail (Citadis) tram — ZERO overhead wires on George St!
 */
function buildLightRailTram(nightMats) {
  const tram = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc82b2e, roughness: 0.36, metalness: 0.20 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.38, metalness: 0.42 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x202a34, roughness: 0.22, metalness: 0.6 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x1d2d3a,
    emissive: 0xffdea2,
    emissiveIntensity: 0.2,
    roughness: 0.18,
  });
  nightMats.push({ mat: winMat, base: 0.15, max: 1.25 });

  for (const cz of [-10.8, 0, 10.8]) {
    const sec = new THREE.Mesh(new THREE.BoxGeometry(2.55, 3.1, 9.8), silverMat);
    sec.position.set(0, 1.95, cz); sec.castShadow = true;
    const redBand = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.85, 9.85), redMat);
    redBand.position.set(0, 1.05, cz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.64, 1.25, 8.6), winMat);
    win.position.set(0, 2.35, cz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 9.6), darkMat);
    roof.position.set(0, 3.62, cz);
    tram.add(sec, redBand, win, roof);
  }
  return tram;
}

function makeLinearPath(pts, elevFn) {
  const v = pts.map(([x, z]) => new THREE.Vector3(x, elevFn(x, z), z));
  const segLens = [];
  let total = 0;
  for (let i = 0; i < v.length - 1; i++) {
    const l = v[i].distanceTo(v[i + 1]);
    segLens.push(l);
    total += l;
  }
  return {
    pts: v,
    total,
    sample(dist, outPos, outTan) {
      let rem = Math.max(0, Math.min(total - 0.01, dist));
      for (let i = 0; i < segLens.length; i++) {
        if (rem <= segLens[i] || i === segLens.length - 1) {
          const f = segLens[i] > 0 ? rem / segLens[i] : 0;
          outPos.lerpVectors(v[i], v[i + 1], f);
          outTan.subVectors(v[i + 1], v[i]).normalize();
          return;
        }
        rem -= segLens[i];
      }
    },
  };
}

export function buildRoadsAndTransit(roadsData, getElevation, _roadIndex, isWater, getLandElevation = getElevation, gardens = null) {
  const group = new THREE.Group();
  group.name = 'SydneyRoadsAndTransit';

  const hw = WORLD_WIDTH / 2 - 4;
  const hd = WORLD_DEPTH / 2 - 4;
  const inBounds = (x, z) => Math.abs(x) <= hw && Math.abs(z) <= hd;
  const streetHeight = (x, z, lift = ROAD_LEVEL) => Math.max(2.45, getLandElevation(x, z)) + lift;

  // 1. Continuous street sheets, piers/bridges, and surface rail / wire-free light rail tracks
  const streets = buildStreets({
    roads: roadsData.roads || [],
    gardens,
    heightAt: streetHeight,
    inBounds,
    isWater,
    skip: (r) => Boolean(r.b),
  });
  for (const m of streets.meshes()) group.add(m);

  const bridges = buildBridgesAndPiers(roadsData, getLandElevation, isWater);
  group.add(bridges.group);

  const rail = buildRailTracks(roadsData, getLandElevation, isWater);
  group.add(rail.group);

  // 2. Tunnel mouths along interior highway portals (low retaining walls + dark road fade)
  const roads = roadsData.roads || [];
  group.add(buildTunnelMouths(roads, streetHeight));

  // 3. Continuous LEFT-HAND street & bridge traffic network (respects ow one-way streets)
  const crossesWater = ({ p }) => {
    for (let i = 0; i < p.length - 1; i++) {
      const steps = Math.max(1, Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 8));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        if (isWater(p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f)) return true;
      }
    }
    return false;
  };
  const isHarbourApproachMotorway = (r) => {
    if (!r.b || r.t !== 1) return false;
    const nm = (r.n || '').toLowerCase();
    if (!nm.includes('bradfield') && !nm.includes('cahill')) return false;
    return r.p.some(([x, z]) => {
      const l = worldToBridgeLocalXZ(x, z);
      return Math.abs(l.lx) < 300 && l.lz > -820 && l.lz < 860;
    });
  };
  const isCQViaduct = (r) => Boolean(r.b) && (
    r.p.some(([x, z]) => x > -390 && x < 50 && z > 190 && z < 285) ||
    ((r.n || '').toLowerCase().includes('cahill') && r.p.some(([x, z]) => x > -580 && x < 80 && z > 145 && z < 285))
  );

  const cqExpyY = Math.max(2.6, getLandElevation(-200.25, 229.25)) + 15.6;
  const cqRampEndY = Math.max(cqExpyY, getLandElevation(70.0, 265.5) + 0.55);
  const cqDeckY = (x, z) => {
    if (x <= 6.5) return cqExpyY;
    const t = Math.max(0, Math.min(1, (x - 6.5) / (70.0 - 6.5)));
    return THREE.MathUtils.lerp(cqExpyY, Math.max(cqRampEndY, streetHeight(x, z, ROAD_LEVEL + 0.02)), t);
  };
  const makeLinePts = (pts, yFn) => pts.map(([x, z]) => ({ x, y: typeof yFn === 'function' ? yFn(x, z) : yFn, z }));
  const trafficBridgePaths = [
    ...getHarbourBridgeTrafficPaths(getLandElevation).map((p) => ({
      points: p.pts.map(([x, y, z]) => ({ x, y, z })),
      halfW: 2.0,
      tier: 1,
      ow: true,
      laneOverride: 0,
    })),
    // Circular Quay Cahill Expressway eastbound (left-hand north lane) ramping smoothly to (70, 261.6)
    {
      points: makeLinePts([[-571.0, 151.3], [-407.0, 205.5], [5.9, 249.6], [29.8, 252.6], [52.0, 256.5], [70.0, 261.6]], cqDeckY),
      halfW: 2.0,
      tier: 1,
      ow: true,
      laneOverride: 0,
    },
    // Westbound Cahill Expressway (south lane) ramping down from (68.9, 270.0) across station viaduct
    {
      points: makeLinePts([[68.9, 270.0], [50.1, 263.1], [28.3, 260.3], [6.5, 257.5], [-408.1, 214.5], [-530.0, 201.8]], cqDeckY),
      halfW: 2.0,
      tier: 1,
      ow: true,
      laneOverride: 0,
    },
    // Westbound Cahill Expressway onramp merging cleanly into (28.3, 260.3)
    {
      points: makeLinePts([[68.1, 277.5], [53.3, 269.2], [28.3, 260.3], [6.5, 257.5], [-408.1, 214.5], [-530.0, 201.8]], cqDeckY),
      halfW: 2.0,
      tier: 1,
      ow: true,
      laneOverride: 0,
    },
  ];

  const traffic = buildTraffic({
    roads,
    bridgePaths: trafficBridgePaths,
    heightAt: streetHeight,
    inBounds: (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 && Math.abs(z) <= WORLD_DEPTH / 2,
    isWater,
    skip: (r) => isHarbourApproachMotorway(r) || isCQViaduct(r) || crossesWater(r),
    hw: WORLD_WIDTH / 2,
    hd: WORLD_DEPTH / 2,
  });
  if (traffic) {
    traffic.meshes[0].name = 'SydneyStreetTraffic';
    group.add(...traffic.meshes);
  }

  // 4. Night-lit transit materials collector
  const nightMats = [];
  if (traffic) {
    nightMats.push({ mat: traffic.lightMat, base: 0.12, max: 1.45 });
  }
  const wakeTex = createWakeTexture();
  const ferryWakeMat = new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.72, depthWrite: false });
  const sailWakeMat = new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.56, depthWrite: false });

  // 4. HERO RIDE #1: Green-and-cream double-ended Sydney Harbour Ferry (Circular Quay <-> Opera House <-> Bridge <-> Milsons Pt)
  const mainFerryCurve = new THREE.CatmullRomCurve3(
    ferryWaypoints.map(([x, z]) => new THREE.Vector3(x, WATER_LEVEL, z)),
    true,
    'catmullrom',
    0.35
  );
  const boat = createSydneyFerryMesh(nightMats, ferryWakeMat, 1.05);
  boat.name = 'SydneyHarbourFerryRide';
  group.add(boat);
  let ferryU = 0.20; // start clearly visible off Opera House / Sydney Cove on creation!
  let ferryDwell = 0;
  let lastWharfStop = -1;
  let ferryHorn = 0;
  const _ferryPos = new THREE.Vector3();
  const _ferryTan = new THREE.Vector3();
  const _ferryLook = new THREE.Vector3();

  function placeHeroFerry() {
    mainFerryCurve.getPointAt(ferryU, _ferryPos);
    mainFerryCurve.getTangentAt(ferryU, _ferryTan);
    boat.position.copy(_ferryPos);
    _ferryLook.copy(_ferryPos).add(_ferryTan);
    boat.lookAt(_ferryLook);
  }
  placeHeroFerry();

  // 5. Background green-and-cream ferries (2 separate open-water loops)
  const bgFerries = [BG_FERRY_EAST, BG_FERRY_WEST].map((pts, idx) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, WATER_LEVEL, z)), true, 'catmullrom', 0.35);
    const mesh = createSydneyFerryMesh(nightMats, ferryWakeMat, 0.88);
    mesh.name = `SydneyBgFerry_${idx}`;
    group.add(mesh);
    return { curve, mesh, u: idx === 0 ? 0.32 : 0.62, speed: idx === 0 ? 0.011 : 0.009 };
  });
  for (const bf of bgFerries) {
    const p = bf.curve.getPointAt(bf.u);
    const t = bf.curve.getTangentAt(bf.u);
    bf.mesh.position.copy(p);
    bf.mesh.lookAt(p.clone().add(t));
  }

  // 6. Cruising harbour sailboats with feathered wakes (16 high / 10 lite)
  const sailColors = [0xd83a34, 0x2268a8, 0xf2bc2e, 0x228b68, 0xfffaf0];
  const sailboatCount = isLite ? 10 : 16;
  const sailboats = [];
  for (let i = 0; i < sailboatCount; i++) {
    const pts = SAIL_LOOPS[i % SAIL_LOOPS.length];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, WATER_LEVEL, z)), true, 'catmullrom', 0.5);
    const mesh = createSailboatMesh(sailColors[i % sailColors.length], sailWakeMat, 0.92 + (i % 3) * 0.14);
    const u = (i * 0.37 + Math.floor(i / SAIL_LOOPS.length) * 0.5) % 1;
    const speed = (i % 2 === 0 ? 1 : -1) * (0.014 + (i % 4) * 0.003);
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).multiplyScalar(Math.sign(speed));
    mesh.position.copy(p);
    mesh.lookAt(p.clone().add(t));
    group.add(mesh);
    sailboats.push({ curve, mesh, u, speed });
  }

  // 7. Berthed Cruise Ship at Overseas Passenger Terminal
  group.add(buildOPTCruiseShip(nightMats));

  // 8. HERO RIDE #2: 4-car silver-and-yellow Waratah Train across Sydney Harbour Bridge (keeping LEFT!)
  const nbTrainPath = makeLinearPath(bridgeTrainTracks.north, (x, z) => bridgeRailElevationAt(x, z, getLandElevation));
  const sbTrainPath = makeLinearPath(bridgeTrainTracks.south, (x, z) => bridgeRailElevationAt(x, z, getLandElevation));
  const metro = new THREE.Group();
  metro.name = 'SydneyBridgeTrainRide';
  group.add(metro);

  const carCountTrain = 4;
  const carGap = 18.6;
  const trainCars = [];
  for (let i = 0; i < carCountTrain; i++) {
    const noseDir = i === 0 ? 1 : i === carCountTrain - 1 ? -1 : 0;
    const car = buildWaratahCar(noseDir, nightMats);
    group.add(car);
    trainCars.push(car);
  }
  let trainDir = 'north'; // 'north' on west track, 'south' on east track (keeping left!)
  let trainDist = nbTrainPath.total * 0.42; // start cleanly visible ON the Harbour Bridge steel arch!
  let trainDwell = 0;
  const _trPos = new THREE.Vector3();
  const _trTan = new THREE.Vector3();
  const _trLook = new THREE.Vector3();

  function placeTrain() {
    const path = trainDir === 'north' ? nbTrainPath : sbTrainPath;
    for (let i = 0; i < carCountTrain; i++) {
      const cd = Math.max(0, Math.min(path.total - 0.01, trainDist - i * carGap));
      path.sample(cd, _trPos, _trTan);
      const car = trainCars[i];
      car.position.copy(_trPos);
      _trLook.copy(_trPos).add(_trTan);
      car.lookAt(_trLook);
      if (i === 0) {
        metro.position.copy(_trPos);
        metro.lookAt(_trLook);
      }
    }
  }
  placeTrain();

  // 9. Wire-free George Street Light Rail trams (NO overhead wires!) running along mapped CBD corridor
  const lightSegs = (roadsData.rail || []).filter((r) => r.r === 'light_rail' && r.p && r.p.length >= 2 && r.p.some(([x, z]) => x > -560 && x < -310 && z > 250 && z < 1650));
  const tramChains = [
    // Southbound western George St track (keeping left: northbound east, southbound west)
    { pts: [[-436, 320], [-459, 449], [-459, 488], [-480, 705], [-488, 793], [-512.6, 1592]], dir: 1 },
    { pts: [[-515.5, 1589], [-483.2, 705], [-466.4, 507], [-462.7, 449], [-436, 320]], dir: 1 },
  ].map((ch) => makeLinearPath(ch.pts, (x, z) => getLandElevation(x, z) + 0.50));
  void lightSegs;
  const trams = tramChains.map((path, idx) => {
    const mesh = buildLightRailTram(nightMats);
    mesh.name = `SydneyLightRail_${idx}`;
    group.add(mesh);
    return { path, mesh, dist: path.total * (idx === 0 ? 0.65 : 0.35), speed: 9.2 };
  });
  const _tramP = new THREE.Vector3();
  const _tramT = new THREE.Vector3();
  for (const tr of trams) {
    tr.path.sample(tr.dist, _tramP, _tramT);
    tr.mesh.position.copy(_tramP);
    tr.mesh.lookAt(_tramP.clone().add(_tramT));
  }

  // 10. Silver gulls
  const gulls = createGulls();
  group.add(gulls.group);

  // Spatial helper for tree placement to avoid Harbour Bridge rail tracks
  const isNearMetro = (x, z, pad = 6) => {
    for (const track of [bridgeTrainTracks.north, bridgeTrainTracks.south]) {
      for (let i = 0; i < track.length - 1; i++) {
        const [ax, az] = track[i], [bx, bz] = track[i + 1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < pad) return true;
      }
    }
    return false;
  };

  function updateTransit(dt, playing = true, nightFactor = 0) {
    for (const nm of nightMats) {
      nm.mat.emissiveIntensity = nm.base + (nm.max - nm.base) * nightFactor;
    }
    gulls.update(dt, nightFactor, playing);
    if (traffic) traffic.update(dt, playing && !isCalm());

    if (!playing || isCalm()) return;

    // Hero Harbour Ferry (brief dock dwell at CQ Wharf 4 u≈0.0 and Milsons Point Wharf u≈0.55)
    ferryHorn = Math.max(0, ferryHorn - dt * 0.6);
    if (ferryDwell > 0) {
      ferryDwell -= dt;
      if (ferryDwell <= 0) ferryHorn = 1.0;
    } else {
      ferryU = (ferryU + dt * 0.0155) % 1;
      placeHeroFerry();
      const nearCQ = ferryU < 0.015 || ferryU > 0.985;
      const nearMP = Math.abs(ferryU - 0.56) < 0.014;
      if (nearCQ && lastWharfStop !== 0) { lastWharfStop = 0; ferryDwell = 2.6; }
      else if (nearMP && lastWharfStop !== 1) { lastWharfStop = 1; ferryDwell = 2.6; }
      else if (!nearCQ && !nearMP) lastWharfStop = -1;
    }

    // Background ferries
    for (const bf of bgFerries) {
      bf.u = (bf.u + bf.speed * dt) % 1;
      const p = bf.curve.getPointAt(bf.u);
      const t = bf.curve.getTangentAt(bf.u);
      bf.mesh.position.copy(p);
      bf.mesh.lookAt(p.clone().add(t));
    }

    // Cruising sailboats
    for (const sb of sailboats) {
      sb.u = (sb.u + sb.speed * dt + 1) % 1;
      const p = sb.curve.getPointAt(sb.u);
      const t = sb.curve.getTangentAt(sb.u).multiplyScalar(Math.sign(sb.speed));
      sb.mesh.position.copy(p);
      sb.mesh.lookAt(p.clone().add(t));
    }

    // Harbour Bridge Waratah train (left-hand tracks with brief Milsons Point & Wynyard turnarounds)
    if (trainDwell > 0) {
      trainDwell -= dt;
    } else {
      const path = trainDir === 'north' ? nbTrainPath : sbTrainPath;
      trainDist += dt * 26.0;
      if (trainDist >= path.total) {
        trainDir = trainDir === 'north' ? 'south' : 'north';
        trainDist = 20.0;
        trainDwell = 2.2;
      }
      placeTrain();
    }

    // Wire-free George St light rail trams
    for (const tr of trams) {
      tr.dist = (tr.dist + tr.speed * dt) % tr.path.total;
      tr.path.sample(tr.dist, _tramP, _tramT);
      tr.mesh.position.copy(_tramP);
      tr.mesh.lookAt(_tramP.clone().add(_tramT));
    }
  }

  const trainWestOut = new THREE.Vector3(-Math.cos(BRIDGE_ROT_Y), 0, Math.sin(BRIDGE_ROT_Y)).normalize();
  const trainFwd = new THREE.Vector3();
  const trainCameraPose = (target, outPos, outLook) => {
    trainFwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    trainFwd.y = 0;
    if (trainFwd.lengthSq() < 1e-4) trainFwd.set(0, 0, -1);
    trainFwd.normalize();
    outPos.copy(target.position).addScaledVector(trainWestOut, 28).addScaledVector(trainFwd, -42);
    outPos.y = target.position.y + 20;
    outLook.copy(target.position).addScaledVector(trainFwd, 16);
    outLook.y = target.position.y + 4;
  };
  const vehicles = [
    {
      object: boat,
      label: 'Sydney Harbour ferry',
      note: 'Double-ended green-and-cream ferry running between Circular Quay Wharf 4, the Opera House, the Harbour Bridge and Milsons Point.',
      banner: 'Cruising the Sydney Harbour ferry',
      middle: 5,
      offset: [10, 14, -40],
      isOut: () => true,
    },
    {
      object: metro,
      label: 'Harbour Bridge train',
      note: 'Four-car double-deck train crossing the western tracks of the Sydney Harbour Bridge, keeping left.',
      banner: 'Riding the train across the Harbour Bridge',
      middle: 3,
      offset: [-26, 20, -42],
      getCameraPose: trainCameraPose,
      isOut: () => true,
    },
    ...bgFerries.map((bf) => ({
      object: bf.mesh,
      label: 'Sydney Harbour ferry',
      note: 'Double-ended green-and-cream ferry crossing Port Jackson.',
      banner: 'Cruising Sydney Harbour',
      middle: 4,
      offset: [10, 13, -38],
      isOut: () => true,
    })),
    ...trams.map((tr) => ({
      object: tr.mesh,
      label: 'Sydney Light Rail',
      note: 'Wire-free tram running along George Street through the CBD.',
      banner: 'Riding George Street light rail',
      middle: 2,
      offset: [9, 10, -24],
      isOut: () => true,
    })),
    ...sailboats.map((sb) => ({
      object: sb.mesh,
      label: 'Harbour sailboat',
      note: 'Sailing boat cruising Sydney Harbour.',
      banner: 'Sailing Sydney Harbour',
      middle: 4,
      offset: [12, 10, -26],
      isOut: () => true,
    })),
  ];

  return {
    group,
    boat,
    metro,
    cars: traffic?.cars ?? [],
    vehicles,
    updateTransit,
    isNearMetro,
    getBoatView: () => ({ position: _ferryPos.clone(), target: _ferryPos.clone().add(_ferryTan.clone().multiplyScalar(60)) }),
    getMetroView: () => ({ position: _trPos.clone(), target: _trPos.clone().add(_trTan.clone().multiplyScalar(50)) }),
    getBoatState: () => ({ active: ferryDwell <= 0, horn: ferryHorn, speed: ferryDwell > 0 ? 0 : 12, pos: _ferryPos }),
    getTrainState: () => {
      const onBridge = metro.position.z > -1060 && metro.position.z < -470;
      return { active: trainDwell <= 0, onBridge, speed: trainDwell > 0 ? 0 : 26, pos: metro.position };
    },
    getBridgeTrafficInfo: () => ({ count: traffic ? traffic.cars.length : 0, signals: traffic ? traffic.signalCount : 0, bridgeEdges: traffic ? traffic.bridgeEdgeCount : 0 }),
    getSignalStates: () => (traffic ? traffic.getSignalStates() : []),
    getTrafficSinks: () => (traffic ? traffic.getInteriorSinks() : []),
    getTrafficSnapshot: () => (traffic ? traffic.getSnapshot() : []),
  };
}

/** Low sandstone/concrete retaining walls around interior tunnel portals with the road fading into dark. */
function buildTunnelMouths(roads, heightAt) {
  const DEPTH = 16;
  const group = new THREE.Group();
  group.name = 'TunnelMouths';
  const shade = { pos: [], alpha: [] };
  const walls = [];
  for (const { at, dir, w } of TUNNEL_MOUTHS) {
    let [dx, dz] = dir || [0, 0];
    if (!dir) {
      const ends = roads.flatMap((r) => [[r.p[0], r.p[1]], [r.p[r.p.length - 1], r.p[r.p.length - 2]]]);
      const [end, before] = ends.reduce((m, e) => (Math.hypot(e[0][0] - at[0], e[0][1] - at[1]) < Math.hypot(m[0][0] - at[0], m[0][1] - at[1]) ? e : m));
      const len = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
      [dx, dz] = [(end[0] - before[0]) / len, (end[1] - before[1]) / len];
    }
    const spot = (along, side) => [at[0] + dx * along - dz * side, at[1] + dz * along + dx * side];
    const lay = ([x, z], alpha) => { shade.pos.push(x, heightAt(x, z, ROAD_LEVEL + 0.14), z); shade.alpha.push(0.05, 0.06, 0.08, alpha); };
    const half = w / 2;
    for (let k = 0; k < 4; k++) {
      const [d0, d1] = [-DEPTH + (DEPTH * k) / 4, -DEPTH + (DEPTH * (k + 1)) / 4];
      const [a0, a1] = [k / 4, (k + 1) / 4].map((f) => f * f * 0.97);
      for (const [d, s, a] of [[d0, -half, a0], [d1, half, a1], [d1, -half, a1], [d0, -half, a0], [d0, half, a0], [d1, half, a1]]) lay(spot(d, s), a);
    }
    const turn = Math.atan2(dx, dz);
    const wall = (along, side, width, height, length) => {
      const [x, z] = spot(along, side);
      walls.push(new THREE.BoxGeometry(width, height + 1, length).rotateY(turn).translate(x, heightAt(x, z) + (height - 1) / 2, z));
    };
    for (const e of [-1, 1]) wall(-DEPTH / 2, e * (half + 0.3), 0.6, 1.3, DEPTH);
    wall(0.3, 0, w + 1.2, 1.9, 0.9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(shade.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade.alpha, 4));
  const dark = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -14,
  }));
  const stone = new THREE.Mesh(mergeGeometries(walls), new THREE.MeshStandardMaterial({ color: 0xc2b79f, roughness: 0.86 }));
  stone.castShadow = true;
  stone.receiveShadow = true;
  group.add(dark, stone);
  return group;
}
