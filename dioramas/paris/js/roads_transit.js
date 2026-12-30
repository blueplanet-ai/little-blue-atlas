import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';
import { createPolylinePath } from './spatial.js';
import { buildStreets, STREET_LEVELS } from './streets.js';
import { buildTraffic } from './traffic.js';
import { TUNNEL_MOUTHS } from './junctions.js';
import { alexandreRoad, ALEXANDRE_DECK_Y } from './landmarks/pont_alexandre_iii.js';
import { buildBridges } from './bridges.js';
import { closeScraps, layBridgeEnds } from './bridge_ends.js';
import { buildMetroLine } from './metro.js';
import { isLite, prefersCalm } from './device.js';
import { buildBoatLoop, createSeineBoat as createDetailedSeineBoat, METRO_HALF_TRAIN, createMetro6Train as createDetailedMetro6Train } from './rides.js';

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
export function buildRoadsAndTransit(roadsData, getElevation, _roadIndex = null, isWater = null, getLandElevation = getElevation, gardens = null, drawnHeight = getLandElevation) {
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
  const streets = buildStreets({ roads, gardens, heightAt: roadYAt, inBounds, isWater: isOverWater, skip: (r) => r.under || isSeineBridge(r) });

  const bridgeEnds = roadsData?.bridgeEnds || [];
  const bridges = buildBridges({
    isWater: isOverWater,
    groundY: roadYAt,
    pushRoad: (tier, corners) => streets.asphalt.quad(...corners),
    ends: (stone) => layBridgeEnds({
      ends: bridgeEnds,
      streets,
      heightAt: roadYAt,
      levels: STREET_LEVELS,
      deckYAt: (edge, name) => (name === 'Pont Alexandre III' ? ALEXANDRE_DECK_Y : 0.37 + Math.max(...edge.map(([x, z]) => roadYAt(x, z)))),
      skirt: stone,
    }),
  });
  closeScraps({ ends: bridgeEnds, asphalt: streets.asphalt, pavement: streets.pavement, heightAt: roadYAt, drawnHeight, level: STREET_LEVELS.asphalt });
  group.add(bridges.group);
  // Pont Alexandre III: the same asphalt and lane lines as everywhere else, on the landmark's deck
  const alexandre = alexandreRoad(getElevation);
  const level = alexandre.points.filter((p) => p.y > ALEXANDRE_DECK_Y);
  for (let i = 0, [a, b] = [level[0], level[level.length - 1]]; i < 13; i++) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const [dx, dz] = [(b.x - a.x) / len, (b.z - a.z) / len];
    const spot = (f, side) => [a.x + (b.x - a.x) * f - dz * side, ALEXANDRE_DECK_Y, a.z + (b.z - a.z) * f + dx * side];
    streets.asphalt.quad(spot(i / 13, -13), spot(i / 13, 13), spot((i + 1) / 13, 13), spot((i + 1) / 13, -13));
  }
  const lined = [...bridges.paths.map(({ points }) => [points, 0]), ...[-6.4, 0, 6.4].map((side) => [side ? level : alexandre.points, side])];
  for (const [points, side] of lined) {
    let due = 6;
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [dx, dz, slope] = [(b.x - a.x) / len, (b.z - a.z) / len, (b.y - a.y) / len];
      for (; due < len; due += 9) {
        const spot = (l, off) => { const e = off + side; return [a.x + dx * (due + l) - dz * e, a.y + slope * (due + l) + 0.05, a.z + dz * (due + l) + dx * e]; };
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
    bridgePaths: [...bridges.paths, alexandre],
    heightAt: roadYAt,
    inBounds: (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 && Math.abs(z) <= WORLD_DEPTH / 2,
    isWater: isOverWater,
    skip: (r) => isSeineBridge(r) || crossesWater(r),
  });
  if (traffic) {
    group.add(...traffic.meshes);
    transitNightMats.push(traffic.lightMat);
  }

  // 4. Rideable Seine River Boat (Bateau-Mouche) & 5-car articulated MP 89 CC Métro Line 6 Train
  const boatRig = createDetailedSeineBoat(transitNightMats, isLite);
  const boat = boatRig.group;
  const metroRig = createDetailedMetro6Train(transitNightMats, isLite);
  const metro = metroRig.group;
  group.add(boat, metro);

  // Project station track centres onto metroPath so the 72.2 m train stops dead-centre in every 74 m platform
  const metroPath = metroLine ? createPolylinePath(metroLine.path) : null;
  const metroTotalLen = metroPath ? metroPath.length : 0;
  const pPos = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const metroStopDists = [];
  if (metroPath) {
    for (const st of metroLine.stationPositions || []) {
      let bestS = 0;
      let bestD2 = Infinity;
      for (let s = 0; s <= metroTotalLen; s += 0.5) {
        metroPath.getPointAt(s / metroTotalLen, pPos);
        const d2 = (pPos.x - st.x) ** 2 + (pPos.z - st.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestS = s; }
      }
      metroStopDists.push(bestS);
    }
    metroStopDists.sort((a, b) => a - b);
  }
  const metroEnds = metroPath && metroStopDists.length
    ? [metroStopDists[0], Math.max(metroStopDists[0] + 10, metroTotalLen - METRO_HALF_TRAIN - 2.0)]
    : [0, 0];
  let metroS = metroStopDists[1] ? metroStopDists[1] - 180 : metroEnds[0];
  let metroDir = 1;
  let metroWait = 0;
  let metroLastStop = null;

  const boatLoop = buildBoatLoop();
  let boatDist = boatLoop.startDist;
  let boatCurv = 0;

  function placeBoat() {
    boatCurv = boatLoop.sample(boatDist, pPos, pNext);
    boat.position.copy(pPos);
    boat.lookAt(pNext.x, pPos.y, pNext.z);
  }
  placeBoat();
  boatRig.update(0, false, 0, boatCurv);

  if (metroPath) {
    metroRig.setDirection(metroDir);
    metroRig.updatePose(metroPath, metroS, metroDir);
  }

  const EASE_ZONE = 75;
  const STOP_TARGETS = metroPath ? [...metroStopDists, metroEnds[1]] : [];

  function updateTransit(dt, playing, nightFactor) {
    const moving = playing && !prefersCalm;
    const glow = 0.12 + nightFactor * 1.65;
    for (let i = 0; i < transitNightMats.length; i++) {
      transitNightMats[i].emissiveIntensity = glow;
    }
    bridges.updateNight?.(nightFactor);

    traffic?.update(dt, moving);

    // Seine sightseeing boat along smooth closed loop with curved end turnarounds
    if (moving) {
      const boatSpeed = 11.5 / (1 + Math.abs(boatCurv) * 18);
      boatDist = (boatDist + dt * boatSpeed) % boatLoop.length;
    }
    placeBoat();
    boatRig.update(dt, moving, nightFactor, boatCurv);

    // Métro Line 6 articulated 5-car MP 89 CC shuttle (Passy <-> SE viaduct end)
    if (metroPath) {
      if (moving && metroWait > 0) {
        metroWait -= dt;
      } else if (moving) {
        if (metroLastStop !== null && Math.abs(metroS - metroLastStop) > 2.0) metroLastStop = null;
        let ahead;
        let aheadDist = EASE_ZONE;
        let behind;
        let behindDist = EASE_ZONE;
        for (let i = 0; i < STOP_TARGETS.length; i++) {
          const st = STOP_TARGETS[i];
          const delta = (st - metroS) * metroDir;
          if (st !== metroLastStop && delta > 0 && delta < aheadDist) {
            ahead = st;
            aheadDist = delta;
          } else if (delta <= 0 && -delta < behindDist) {
            behind = st;
            behindDist = -delta;
          }
        }
        const gap = Math.min(
          ahead === undefined ? EASE_ZONE : aheadDist,
          behind === undefined ? EASE_ZONE : behindDist + 1.0
        );
        const speed = Math.max(0.8, 16.5 * Math.sqrt(gap / EASE_ZONE));
        const next = metroS + dt * speed * metroDir;
        if (ahead !== undefined && (ahead - next) * metroDir <= 0.1) {
          metroS = ahead;
          metroLastStop = ahead;
          if (metroS <= metroEnds[0] + 0.05) {
            metroS = metroEnds[0];
            metroDir = 1;
            metroWait = 4.0;
            metroRig.setDirection(metroDir);
          } else if (metroS >= metroEnds[1] - 0.05) {
            metroS = metroEnds[1];
            metroDir = -1;
            metroWait = 2.5;
            metroRig.setDirection(metroDir);
          } else {
            metroWait = 4.0;
          }
        } else {
          metroS = next;
          if (metroS >= metroEnds[1]) {
            metroS = metroEnds[1];
            metroLastStop = metroEnds[1];
            metroDir = -1;
            metroWait = 2.5;
            metroRig.setDirection(metroDir);
          } else if (metroS <= metroEnds[0]) {
            metroS = metroEnds[0];
            metroLastStop = metroEnds[0];
            metroDir = 1;
            metroWait = 4.0;
            metroRig.setDirection(metroDir);
          }
        }
      }
      metroRig.updatePose(metroPath, metroS, metroDir);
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
