import * as THREE from 'three';
import { mergeStatic } from './batch.js';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { createPolylinePath } from './spatial.js';
import { buildStreets, ROAD_LEVEL } from './streets.js';
import { buildBridges } from './bridges.js';
import { buildMetroLine } from './metro.js';

// Terrain-verified deep-water centerline of the Seine (Grand Bras north of Île de la Cité & Île Saint-Louis)
// Every point stays dead-center in the river channel and passes cleanly beneath every bridge arch.
export const boatWaypoints = [
  [-2400, 820], [-2280, 690], [-2160, 580], [-2040, 390], [-1920, 265],
  [-1800, 120], [-1680, 42], [-1560, -22], [-1440, -75], [-1320, -95],
  [-1200, -100], [-1080, -105], [-960, -105], [-840, -110], [-720, -115],
  [-600, -110], [-480, -115], [-360, -125], [-240, -125], [-120, -135],
  [0, -125], [120, -68], [240, -12], [360, 38], [480, 95],
  [600, 155], [720, 220], [840, 280], [960, 330], [1080, 370],
  [1200, 410], [1320, 440], [1440, 480], [1560, 485], [1680, 525],
  [1800, 560], [1920, 600], [2040, 655], [2160, 705], [2280, 760],
  [2400, 845],
];

/**
 * Paris road network, Seine stone/steel bridges, Métro Line 6 elevated viaduct,
 * European right-hand traffic, and Seine river boat (Bateau-Mouche) + Métro 6 ride.
 *
 * Key Paris rules:
 * - European markings: white dashed lane dividers, NO yellow center lines
 * - Traffic drives on the right
 * - Street surfaces and markings are in streets.js
 * - The Seine bridges are in bridges.js, the raised Métro and its stations in metro.js
 */
export function buildRoadsAndTransit(roadsData, getElevation, _roadIndex = null, isWater = null, getLandElevation = getElevation, gardens = null) {
  const group = new THREE.Group();
  group.name = 'ParisRoadsTransitGroup';

  const maxX = WORLD_WIDTH / 2 - 2.0;
  const maxZ = WORLD_DEPTH / 2 - 2.0;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const trafficPaths = [];
  const transitNightMats = [];

  const isOverWater = (x, z) => (isWater ? isWater(x, z) : getElevation(x, z) < 0.55);
  const roadYAt = (x, z, lift = 0) => Math.max(2.1, getLandElevation(x, z)) + lift;

  // The map leaves out the short street from the Pont d'Iéna to the Quai Jacques-Chirac
  const roads = [...(roadsData?.roads || []), { p: [[-1898.5, 351.8], [-1884, 366], [-1864, 385.5]], t: 1, w: 23 }];

  // 1. Streets. The Seine bridges are built whole in bridges.js, so ways that cross water are left out here
  const crossesWater = ({ p }) => {
    for (let i = 0; i < p.length - 1; i++) {
      const steps = Math.max(1, Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 8));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        if (isOverWater(p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f)) return true;
      }
    }
    return false;
  };
  const isSeineBridge = (r) => Boolean(r.b) && crossesWater(r);
  const streets = buildStreets({ roads, gardens, heightAt: roadYAt, inBounds, isWater: isOverWater, skip: isSeineBridge });

  for (const r of roads) {
    if (trafficPaths.length >= 180) break;
    if (r.t > 2 || !r.p || r.p.length < 3 || isSeineBridge(r)) continue;
    const pathPts = r.p.filter(([x, z]) => inBounds(x, z) && !isOverWater(x, z))
      .map(([x, z]) => ({ x, y: roadYAt(x, z, ROAD_LEVEL + 0.02), z }));
    if (pathPts.length < 3) continue;
    const path = createPolylinePath(pathPts);
    if (path.length >= 110) trafficPaths.push({ path, halfW: getRoadWidth(r) / 2 });
  }

  const bridges = buildBridges({
    isWater: isOverWater,
    groundY: roadYAt,
    pushRoad: (tier, corners) => streets.asphalt.quad(...corners),
  });
  group.add(bridges.group);
  for (const { points, halfW } of bridges.paths) {
    trafficPaths.unshift({ path: createPolylinePath(points), halfW });
    let due = 6;
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [dx, dz, slope] = [(b.x - a.x) / len, (b.z - a.z) / len, (b.y - a.y) / len];
      for (; due < len; due += 9) {
        const spot = (l, e) => [a.x + dx * (due + l) - dz * e, a.y + slope * (due + l) + 0.05, a.z + dz * (due + l) + dx * e];
        streets.marking.quad(spot(-1.5, -0.12), spot(-1.5, 0.12), spot(1.5, 0.12), spot(1.5, -0.12));
      }
      due -= len;
    }
  }
  group.add(...streets.meshes());

  // 2. Raised Métro line 6, from its two mapped tracks
  const tracks = (roadsData?.rail || []).filter((w) => w.r === 'subway' && w.p.length > 4 && /6/.test(w.n || ''));
  const metroLine = tracks.length > 1
    ? buildMetroLine({ track: tracks[0].p, twin: tracks[1].p, groundY: getLandElevation, isWater: isOverWater })
    : null;
  if (metroLine) {
    group.add(metroLine.group);
    transitNightMats.push(...metroLine.nightMats);
  }

  // 3. Animated European right-hand road traffic (InstancedMesh cars, 3 draw calls total)
  const cars = [];
  const carCount = Math.min(220, trafficPaths.length * 2);
  for (let i = 0; i < carCount && trafficPaths.length > 0; i++) {
    const tp = trafficPaths[i % trafficPaths.length];
    const dir = i % 2 === 0 ? 1 : -1;
    cars.push({
      path: tp.path,
      laneOff: Math.max(1.5, Math.min(3.2, tp.halfW * 0.42)),
      t: (i * 0.193) % 1,
      dir,
      speed: (10 + (i % 5) * 2.2) / tp.path.length,
    });
  }

  let carBodyInst = null;
  let carCabinInst = null;
  let carLightsInst = null;
  if (cars.length > 0) {
    const bodyGeo = new THREE.BoxGeometry(1.9, 0.85, 4.1);
    bodyGeo.translate(0, 0.65, 0);
    const cabinGeo = new THREE.BoxGeometry(1.65, 0.65, 2.2);
    cabinGeo.translate(0, 1.35, -0.15);
    const lightGeo = new THREE.BoxGeometry(1.5, 0.25, 4.16);
    lightGeo.translate(0, 0.68, 0);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x26323e, roughness: 0.22, metalness: 0.55 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c2,
      emissive: 0xffdf94,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    transitNightMats.push(lightMat);

    carBodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, cars.length);
    carCabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, cars.length);
    carLightsInst = new THREE.InstancedMesh(lightGeo, lightMat, cars.length);
    carBodyInst.castShadow = true;

    const palette = [0xe8e6e1, 0x3b424c, 0x6b737c, 0x242930, 0x8d2b2b, 0x2e4a6b, 0xc9c2b6, 0x455a52];
    const tmpC = new THREE.Color();
    for (let i = 0; i < cars.length; i++) {
      tmpC.setHex(palette[i % palette.length]);
      carBodyInst.setColorAt(i, tmpC);
    }
    if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
    group.add(carBodyInst, carCabinInst, carLightsInst);
  }

  // 4. Rideable Seine River Boat (Bateau-Mouche) & Métro Line 6 Train
  const boatBeamMats = [];
  const boat = createSeineBoat(transitNightMats, boatBeamMats);
  const metro = createMetro6Train(transitNightMats);
  group.add(boat, metro);

  // The train shuttles between Passy and the edge of the model, and waits at every station
  const metroPath = metroLine ? createPolylinePath(metroLine.path) : null;
  const metroStops = metroLine ? metroLine.stops : [];
  const metroEnds = metroLine ? [metroStops[0], metroLine.total - 32] : [0, 0];
  let metroS = metroStops[1] ? metroStops[1] - 180 : 0;
  let metroDir = 1;
  let metroWait = 0;

  const boatPath = createPolylinePath(boatWaypoints.map(([x, z]) => ({ x, y: 0.72, z })));
  let boatT = 0.38;
  let boatDir = 1;

  const dummy = new THREE.Object3D();
  const pPos = new THREE.Vector3();
  const pNext = new THREE.Vector3();

  function updateTransit(dt, playing, nightFactor) {
    const glow = 0.12 + nightFactor * 1.65;
    for (let i = 0; i < transitNightMats.length; i++) {
      transitNightMats[i].emissiveIntensity = glow;
    }
    bridges.updateNight?.(nightFactor);
    const beamOp = Math.pow(nightFactor, 1.4) * 0.24;
    for (let i = 0; i < boatBeamMats.length; i++) {
      boatBeamMats[i].opacity = beamOp;
    }

    // Cars (European right-hand side of roadway)
    if (carBodyInst) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (playing) {
          c.t += dt * c.speed * c.dir;
          if (c.t >= 1) { c.t = 1; c.dir = -1; }
          else if (c.t <= 0) { c.t = 0; c.dir = 1; }
        }
        c.path.getSegmentHeadingAt(c.t, c.dir, pPos, pNext);
        const hx = pNext.x - pPos.x;
        const hz = pNext.z - pPos.z;
        const hl = Math.hypot(hx, hz) || 1;
        // Right-hand side vector in XZ when facing (hx, hz) is (-hz, hx)
        const rx = (-hz / hl) * c.laneOff;
        const rz = (hx / hl) * c.laneOff;
        dummy.position.set(pPos.x + rx, pPos.y, pPos.z + rz);
        dummy.rotation.set(0, Math.atan2(hx, hz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carBodyInst.setMatrixAt(i, dummy.matrix);
        carCabinInst.setMatrixAt(i, dummy.matrix);
        carLightsInst.setMatrixAt(i, dummy.matrix);
      }
      carBodyInst.instanceMatrix.needsUpdate = true;
      carCabinInst.instanceMatrix.needsUpdate = true;
      carLightsInst.instanceMatrix.needsUpdate = true;
    }

    // Seine river boat
    if (playing) {
      boatT += dt * (11.5 / Math.max(100, boatPath.length)) * boatDir;
      if (boatT >= 0.98) { boatT = 0.98; boatDir = -1; }
      else if (boatT <= 0.02) { boatT = 0.02; boatDir = 1; }
    }
    boatPath.getSegmentHeadingAt(boatT, boatDir, pPos, pNext);
    boat.position.copy(pPos);
    boat.lookAt(pNext.x, pPos.y, pNext.z);

    // Métro Line 6 train
    if (metroPath) {
      if (playing && metroWait > 0) {
        metroWait -= dt;
      } else if (playing) {
        const ahead = metroStops.find((stop) => (stop - metroS) * metroDir > 0.01 && (stop - metroS) * metroDir < 60);
        const behind = metroStops.find((stop) => (metroS - stop) * metroDir >= 0 && (metroS - stop) * metroDir < 60);
        const gap = Math.min(ahead === undefined ? 60 : Math.abs(ahead - metroS), behind === undefined ? 60 : Math.abs(behind - metroS) + 1);
        const speed = Math.max(1.2, 16.5 * Math.sqrt(gap / 60));
        const next = metroS + dt * speed * metroDir;
        if (ahead !== undefined && (ahead - next) * metroDir <= 0) {
          metroS = ahead;
          metroWait = 4;
        } else {
          metroS = next;
        }
        if (metroS >= metroEnds[1]) { metroS = metroEnds[1]; metroDir = -1; }
        else if (metroS <= metroEnds[0]) { metroS = metroEnds[0]; metroDir = 1; }
      }
      metroPath.getSegmentHeadingAt(metroS / metroLine.total, metroDir, pPos, pNext);
      metro.position.copy(pPos);
      metro.lookAt(pNext);
    }
  }

  return { group, boat, metro, updateTransit, isNearMetro: metroLine ? metroLine.isNear : () => false };
}

function createSeineBoat(nightMats, beamMats) {
  const g = new THREE.Group();
  g.name = 'SeineRiverBoat';
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.45, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d3f5e, roughness: 0.4, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x6ca2bd,
    emissive: 0xffdfa0,
    emissiveIntensity: 0.2,
    roughness: 0.15,
    metalness: 0.3,
  });
  nightMats.push(glassMat);

  // Low-profile Bateau-Mouche (3.4 m tall above water -> easily clears every bridge arch!)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.3, 24), hullMat);
  hull.position.y = 0.55;
  hull.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.38, 24.1), trimMat);
  stripe.position.y = 0.85;
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 2.9, 4.2, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.3);
  bow.position.set(0, 0.65, 13.4);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.9, 1.6, 17.5), glassMat);
  cabin.position.set(0, 1.95, -0.5);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 18.0), hullMat);
  roof.position.set(0, 2.85, -0.5);
  g.add(hull, stripe, bow, cabin, roof);
  mergeStatic(g);

  // Signature Parisian Bateau-Mouche twin evening floodlights sweeping the quays ahead
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c4,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  beamMats.push(beamMat);
  const beamGeo = new THREE.ConeGeometry(4.2, 26, 8, 1, true);
  beamGeo.translate(0, -13, 0);
  beamGeo.rotateX(-Math.PI / 2);
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(sx * 1.8, 2.55, 8.6);
    beam.rotation.y = sx * 0.28;
    beam.rotation.x = -0.04;
    g.add(beam);
  }
  return g;
}

function createMetro6Train(nightMats) {
  const g = new THREE.Group();
  g.name = 'MetroLine6Train';
  // Classic RATP Paris Métro livery: clean white body, jade-teal doors & stripe, dark roof
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeeeff0, roughness: 0.45, metalness: 0.2 });
  const jadeMat = new THREE.MeshStandardMaterial({ color: 0x00997a, roughness: 0.45, metalness: 0.2 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x454d55, roughness: 0.65, metalness: 0.25 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x263544,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  nightMats.push(winMat);

  // 4 articulated cars (~52 m total)
  for (let c = 0; c < 4; c++) {
    const cz = (c - 1.5) * 12.6;
    const car = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.9, 11.8), bodyMat);
    car.position.set(0, 1.85, cz);
    car.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.52, 11.82), jadeMat);
    stripe.position.set(0, 1.05, cz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.95, 10.6), winMat);
    win.position.set(0, 2.1, cz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.28, 11.6), roofMat);
    roof.position.set(0, 3.4, cz);
    g.add(car, stripe, win, roof);
  }
  mergeStatic(g);
  return g;
}
