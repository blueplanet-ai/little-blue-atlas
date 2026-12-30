import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from './batch.js';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';
import { createPolylinePath } from './spatial.js';
import { buildStreets } from './streets.js';
import { buildTraffic } from './traffic.js';
import { TUNNEL_MOUTHS } from './junctions.js';
import { alexandreRoad } from './landmarks/pont_alexandre_iii.js';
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

  const transitNightMats = [];

  const isOverWater = (x, z) => (isWater ? isWater(x, z) : getElevation(x, z) < 0.55);
  const roadYAt = (x, z, lift = 0) => Math.max(2.1, getLandElevation(x, z)) + lift;

  const roads = roadsData?.roads || [];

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

  const bridges = buildBridges({
    isWater: isOverWater,
    groundY: roadYAt,
    pushRoad: (tier, corners) => streets.asphalt.quad(...corners),
  });
  group.add(bridges.group);
  for (const { points } of bridges.paths) {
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
  group.add(...streets.meshes(), buildTunnelMouths(roads, roadYAt));

  // 2. Raised Métro line 6, from its two mapped tracks
  const tracks = (roadsData?.rail || []).filter((w) => w.r === 'subway' && w.p.length > 4 && /6/.test(w.n || ''));
  const metroLine = tracks.length > 1
    ? buildMetroLine({ track: tracks[0].p, twin: tracks[1].p, groundY: getLandElevation, isWater: isOverWater })
    : null;
  if (metroLine) {
    group.add(metroLine.group);
    transitNightMats.push(...metroLine.nightMats);
  }

  // 3. Cars that drive on from street to street, on the right (3 draw calls)
  const traffic = buildTraffic({
    roads,
    bridgePaths: [...bridges.paths, alexandreRoad(getElevation)],
    heightAt: roadYAt,
    inBounds: (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 && Math.abs(z) <= WORLD_DEPTH / 2,
    isWater: isOverWater,
    skip: (r) => isSeineBridge(r) || crossesWater(r),
  });
  if (traffic) {
    group.add(...traffic.meshes);
    transitNightMats.push(traffic.lightMat);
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

    traffic?.update(dt, playing);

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

  return { group, boat, metro, cars: traffic?.cars ?? [], updateTransit, isNearMetro: metroLine ? metroLine.isNear : () => false };
}

/** Low walls around the end of a street that goes underground, with the roadway fading into the dark. */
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
    const lay = ([x, z], alpha) => { shade.pos.push(x, heightAt(x, z, 0.46), z); shade.alpha.push(0.05, 0.06, 0.08, alpha); };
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
  const stone = new THREE.Mesh(mergeGeometries(walls), new THREE.MeshStandardMaterial({ color: 0xc4b9a3, roughness: 0.86 }));
  stone.castShadow = true;
  stone.receiveShadow = true;
  group.add(dark, stone);
  return group;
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
