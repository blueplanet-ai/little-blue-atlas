import * as THREE from 'three';
import { MAP, inMap, getRoadWidth, APPEARANCES, DEFAULT_CAMERA, LANDMARKS, latLonToXZ } from './config.js';
import { buildSouthBeachHarbor } from './south_beach.js';
import { createRoadIndex, createBuildingIndex, createPierIndex } from './spatial.js';
import { buildTerrain } from './terrain.js';
import { unpackGround, buildGround, buildWaterBasins, createPathIndex, createAreaIndex, createObstacleIndex, createSolidIndex, buildPlanting } from './ground.js';
import { buildSFPlaces } from './places.js';
import { buildOSMBuildings, preloadIllustratedTextures } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { BALLPARK_OUTLINE, createBallpark } from './ballpark.js';
import { createSaintMarys } from './cathedral.js';
import { buildLots } from './lots.js';
import { buildStreetDetails } from './street_details.js';
import { buildRoadsAndTransit } from './roads_transit.js';
import { buildPedestrians } from './pedestrians.js';
import { buildEnvironment } from './environment.js';
import { createCameraController } from './controls.js';
import { initUI } from './ui.js';
import { initQAHarness } from './qa.js';
import { QUALITY, prefersCalm } from './device.js';
import { createGulls, createParrots, createWhale } from './living.js';
import { readSharedView } from './share.js';
import { createSound } from '../../shared/sound.js';
import { listSounds } from './sounds.js';

const loadingOverlay = document.getElementById('loading-overlay');
const loadingStatus = document.getElementById('loading-status');
const loaderFill = document.getElementById('loader-bar-fill');

function setProgress(pct, msg) {
  loaderFill.style.width = `${pct}%`;
  loadingStatus.textContent = msg;
}

const skipYield = new URLSearchParams(window.location.search).has('qa');

function yieldFrame() {
  if (skipYield) return Promise.resolve();
  // Browsers pause animation frames in background tabs, so a timer keeps the build going there
  return new Promise((resolve) => {
    requestAnimationFrame(resolve);
    setTimeout(resolve, 50);
  });
}

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  return res.json();
}

async function boot() {
  try {
    setProgress(25, 'Unpacking the map…');
    const [terrainData, buildingsData, roadsData, rawGroundData, freewayData, lotsData, illustratedAssets] = await Promise.all([
      fetchJSON('./data/terrain.json'),
      fetchJSON('./data/osm_buildings.json'),
      fetchJSON('./data/osm_roads.json'),
      fetchJSON('./data/ground.json'),
      fetchJSON('./data/freeway.json'),
      fetchJSON('./data/lots.json'),
      preloadIllustratedTextures(),
    ]);

    const perf = {};
    // Unpack delta-encoded building footprints immediately (exact 0.1 m coordinates, same index order)
    const tUnpackB = performance.now();
    if (buildingsData.unit) {
      const u = buildingsData.unit;
      const unpackRing = (arr) => {
        if (!arr?.length || Array.isArray(arr[0])) return arr || [];
        const out = new Array(arr.length >> 1);
        let x = 0;
        let z = 0;
        for (let i = 0, j = 0; i < arr.length; i += 2, j++) {
          x += arr[i];
          z += arr[i + 1];
          out[j] = [Math.round(x * u * 10) / 10, Math.round(z * u * 10) / 10];
        }
        return out;
      };
      for (const b of buildingsData.buildings) {
        b.p = unpackRing(b.p);
        if (b.i) b.i = b.i.map(unpackRing);
      }
    }
    perf.unpackBuildingsMs = Math.round((performance.now() - tUnpackB) * 10) / 10;

    const tUnpackG = performance.now();
    const groundData = unpackGround(rawGroundData);
    perf.unpackGroundMs = Math.round((performance.now() - tUnpackG) * 10) / 10;
    const parksData = {
      parks: groundData.areas.filter((a) => a.k === 'park' || a.k === 'grass'),
    };

    setProgress(52, 'Shaping the hills and the bay…');
    const container = document.getElementById('canvas-container');
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 1.5, 24000);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.maxPixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; // redrawn every few frames in animate()
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const EXPOSURE = 1.12;
    renderer.toneMappingExposure = EXPOSURE;
    container.appendChild(renderer.domElement);

    // Build shared spatial indices once for pedestrians, street details & trees
    const inBounds = (x, z) => inMap(x, z, 4);
    const roadIndex = createRoadIndex(roadsData, inBounds);
    // The freeway is raised (freeway.js), so it is no longer a street. The index above still keeps trees and people off its line
    for (const road of roadsData.roads) if (road.f) road.p = [];
    const buildingIndex = createBuildingIndex({ buildings: [...buildingsData.buildings, { p: BALLPARK_OUTLINE }] }, inBounds);
    const pierIndex = createPierIndex(roadsData, inBounds);

    // 1. Watertight Terrain, Earth-Strata Skirt Plinth & San Francisco Bay (GPU waves)
    const terrain = buildTerrain(terrainData, { buildingsData, roadsData });
    scene.add(terrain.group);

    // 2. Real OSM Buildings with Per-Wall UVs, 5 SF Facade Atlases, Inset Parapet Roofs & Rooftop Details
    setProgress(68, `Raising ${buildingsData.count.toLocaleString()} buildings…`);
    await yieldFrame();
    const buildings = buildOSMBuildings(buildingsData, terrain.getElevation, illustratedAssets, pierIndex);
    scene.add(buildings.group);

    // 3. Hand-Crafted Hero Landmarks, Ferry Building Plaza, Salesforce Park, Pier 39 Marina & Chinatown Lanterns
    setProgress(78, 'Placing the landmarks…');
    await yieldFrame();
    const landmarks = buildLandmarks(terrain.getElevation, roadsData, buildingIndex);
    const ballpark = createBallpark(terrain.getElevation);
    landmarks.group.add(ballpark.group, createSaintMarys(terrain.getElevation));
    scene.add(landmarks.group);

    // 4. Multi-Mode SF Transit (Cable Cars, F-Market Streetcar, Muni Buses, Ferry, Sailboats & Traffic)
    setProgress(86, 'Painting the crosswalks…');
    await yieldFrame();
    const transit = buildRoadsAndTransit(roadsData, terrain.getElevation, roadIndex, { freewayData, buildingIndex });
    scene.add(transit.group);
    scene.add(buildLots(lotsData, terrain.getElevation, { roadIndex, buildingIndex, pierIndex }).group);

    scene.add(buildSouthBeachHarbor());

    // 5. OSM-Snapped Crosswalks, Muni Shelters, Palms, and Traffic Signals where transit has not placed any
    const streetDetails = buildStreetDetails(roadsData, terrain.getElevation, buildingIndex, transit.signals, transit.traffic);
    scene.add(streetDetails.group);

    // Seagulls over the waterfront
    const gulls = createGulls();
    const parrots = createParrots();
    const whale = createWhale();
    scene.add(gulls.group, parrots.group, whale.group);

    // Ground map canvas, mapped water basins, obstacle index & LOD trees/planting
    setProgress(90, 'Planting trees and parks…');
    await yieldFrame();
    const ground = buildGround(groundData, {
      box: MAP,
      roads: roadsData.roads,
      getRoadWidth,
      colors: {
        slab: 0xa9a295,
        defaultGround: 0xa49d90,
        grass: APPEARANCES.normal.parkColor,
        gravel: 0xb6a180,
        brick: 0x9b4f3b,
        courtA: 0x457464,
        courtB: 0x96513a,
      },
      defaultLineKind: 'slab',
      hillBlend: { minElev: 18, range: 42, strength: 0.72 },
      classifyArea(area, kind) {
        if (/Salesforce Park|Rooftop Park/i.test(area.n)) return null;
        if (/Embarcadero Plaza|United Nations Plaza|Hallidie Plaza/i.test(area.n)) return 'brick';
        if (/Washington Square Park/i.test(area.n)) return 'slab';
        if (/Levi's Plaza/i.test(area.n)) return area.k === 'plaza' ? 'slab' : 'grass';
        return kind;
      },
    });
    perf.paintGroundCanvasMs = Math.round(ground.paintMs * 10) / 10;

    const pathIndex = createPathIndex(groundData);

    // Skip mapped water polygons that already have hand-built basins or sit on elevated rooftops
    const byId = (id) => {
      const lm = LANDMARKS.find((l) => l.id === id);
      return latLonToXZ(lm.lat, lm.lon);
    };
    const fbPt = byId('ferry-building');
    const fbCos = Math.cos(0.56);
    const fbSin = Math.sin(0.56);
    const sfPt = byId('salesforce-tower');
    const tcX = sfPt.x - 10;
    const tcZ = sfPt.z + 77;
    const tcCos = Math.cos(0.72);
    const tcSin = Math.sin(0.72);
    const taPt = byId('transamerica-pyramid');
    const rwPt = { x: 394.5, z: -104.2 };
    const coitPt = byId('coit-tower');
    const gracePt = byId('nob-hill');
    const p39Pt = byId('pier-39');
    const hpFtnPt = latLonToXZ(37.792174, -122.412176);
    const usqPt = latLonToXZ(37.78793, -122.40751);
    const fairmontPt = latLonToXZ(37.79240, -122.41012);
    const chPt = latLonToXZ(37.77919, -122.41924);
    const ccpCenter = latLonToXZ(37.77939, -122.41763);
    const ghirPt = latLonToXZ(37.80587, -122.42290);
    const bathPt = latLonToXZ(37.80641, -122.42395);
    const ccpCos = Math.cos(0.156);
    const ccpSin = Math.sin(0.156);
    const isInsideCivicCustomPlaza = (x, z) => {
      const dx = x - chPt.x;
      const dz = z - chPt.z;
      const lx = dx * ccpCos - dz * ccpSin;
      const lz = dx * ccpSin + dz * ccpCos;
      if (lx >= 75 && lx <= 212 && lz >= -98 && lz <= 98) return true;
      if (lx >= -205 && lx <= -102 && lz >= -26 && lz <= 26) return true;
      if (lx >= 222 && lx <= 365 && lz >= -28 && lz <= 38) return true;
      return false;
    };
    const isInsideFerryTerrace = (x, z) => {
      const dx = x - fbPt.x;
      const dz = z - fbPt.z;
      const lx = dx * fbCos - dz * fbSin;
      const lz = dx * fbSin + dz * fbCos;
      return lx >= -64 && lx <= 32 && lz >= -98 && lz <= 98;
    };
    const isInsideTransitCenter = (x, z) => {
      const dx = x - tcX;
      const dz = z - tcZ;
      const lx = dx * tcCos - dz * tcSin;
      const lz = dx * tcSin + dz * tcCos;
      return Math.abs(lx) <= 18 && Math.abs(lz) <= 102;
    };
    const isInsideLombardCrooked = (x, z) => x >= -1142 && x <= -982 && z >= -912 && z <= -870;

    const waterBasins = buildWaterBasins(groundData, {
      box: MAP,
      getElevation: terrain.getElevation,
      buildingIndex,
      createMeshes: false,
      skipWater(a) {
        // Salesforce Transit Center rooftop park basins
        if (a.cx > sfPt.x - 120 && a.cx < sfPt.x + 150 && a.cz > sfPt.z - 80 && a.cz < sfPt.z + 180) return true;
        // Transamerica Redwood Park (already has fountain + lily pond in landmarks.js)
        if (Math.hypot(a.cx - rwPt.x, a.cz - rwPt.z) < 28) return true;
        // Already custom-built landmark water features
        if (Math.hypot(a.cx - ccpCenter.x, a.cz - ccpCenter.z) < 70) return true;
        if (Math.hypot(a.cx - usqPt.x, a.cz - usqPt.z) < 60) return true;
        if (Math.hypot(a.cx - hpFtnPt.x, a.cz - hpFtnPt.z) < 20) return true;
        if (Math.hypot(a.cx - fairmontPt.x, a.cz - fairmontPt.z) < 60) return true;
        if (Math.hypot(a.cx - ghirPt.x, a.cz - ghirPt.z) < 55) return true;
        return false;
      },
    });
    const waterIndex = createAreaIndex(waterBasins.activeWaterAreas);
    const playPitchIndex = createAreaIndex(groundData.areas.filter((a) => a.k === 'play' || a.k === 'pitch'));

    const obstacleIndex = createObstacleIndex(20);
    for (const a of waterBasins.activeWaterAreas) obstacleIndex.addPolygon(a, 0.6);
    for (const a of groundData.areas) {
      if (a.k === 'play') obstacleIndex.addPolygon(a, 0.5);
    }

    // Spatial hash for street obstacles (Embarcadero palms, Path of Gold lamps, Muni shelters, BART canopies, signals) + tram islands
    const obsCell = 20;
    const streetObsGrid = new Map();
    const addStreetObs = (x, z, r) => {
      const entry = [x, z, r];
      const gx0 = Math.floor((x - r) / obsCell);
      const gx1 = Math.floor((x + r) / obsCell);
      const gz0 = Math.floor((z - r) / obsCell);
      const gz1 = Math.floor((z + r) / obsCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = `${gx},${gz}`;
          let arr = streetObsGrid.get(key);
          if (!arr) { arr = []; streetObsGrid.set(key, arr); }
          arr.push(entry);
        }
      }
    };
    for (const obs of streetDetails.obstacles || []) addStreetObs(obs.x, obs.z, obs.r + 3.2);
    for (const a of transit.islandAnchors || []) addStreetObs(a.x, a.z, 6.0);
    const hitsStreetObs = (x, z) => {
      const arr = streetObsGrid.get(`${Math.floor(x / obsCell)},${Math.floor(z / obsCell)}`);
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const o = arr[i];
        const dx = x - o[0];
        const dz = z - o[1];
        if (dx * dx + dz * dz < o[2] * o[2]) return true;
      }
      return false;
    };

    // Hand-built landmarks are not in the building data, so read where they stand from the models themselves
    const tSolid = performance.now();
    const solidIndex = createSolidIndex([landmarks.group, transit.group.getObjectByName('FreewayGroup')].filter(Boolean), terrain.getElevation);
    perf.solidIndexMs = Math.round((performance.now() - tSolid) * 10) / 10;

    const isClearForTree = (x, z) => {
      if (solidIndex.isSolid(x, z, 2.0)) return false;
      if (roadIndex.isOnRoadAsphalt(x, z, 1.4)) return false;
      if (buildingIndex.isInsideBuilding(x, z, 1.6)) return false;
      if (pierIndex.isOnPier(x, z)) return false;
      if (pathIndex.isOnPath(x, z, 1.8)) return false;
      if (waterIndex.contains(x, z, 2.0)) return false;
      if (playPitchIndex.contains(x, z, 1.5)) return false;
      if (isInsideFerryTerrace(x, z)) return false;
      if (isInsideTransitCenter(x, z)) return false;
      if (Math.hypot(x - sfPt.x, z - sfPt.z) < 42) return false;
      if (Math.hypot(x - taPt.x, z - taPt.z) < 36) return false;
      if (Math.hypot(x - rwPt.x, z - rwPt.z) < 26) return false;
      if (Math.hypot(x - coitPt.x, z - coitPt.z) < 28) return false;
      if (Math.hypot(x - gracePt.x, z - gracePt.z) < 42) return false;
      if (Math.hypot(x - p39Pt.x, z - p39Pt.z) < 85) return false;
      if (Math.hypot(x - hpFtnPt.x, z - hpFtnPt.z) < 16) return false;
      if (Math.hypot(x - usqPt.x, z - usqPt.z) < 64) return false;
      if (Math.hypot(x - fairmontPt.x, z - fairmontPt.z) < 66) return false;
      if (Math.hypot(x - chPt.x, z - chPt.z) < 76) return false;
      if (Math.hypot(x - ghirPt.x, z - ghirPt.z) < 54) return false;
      if (Math.hypot(x - bathPt.x, z - bathPt.z) < 34) return false;
      if (isInsideCivicCustomPlaza(x, z)) return false;
      if (isInsideLombardCrooked(x, z)) return false;
      if (hitsStreetObs(x, z)) return false;
      return true;
    };

    const isClearForPlanting = (x, z, pad = 0.6) => {
      if (solidIndex.isSolid(x, z, 0.6 + pad)) return false;
      if (roadIndex.isOnRoadAsphalt(x, z, 1.1 + pad)) return false;
      if (buildingIndex.isInsideBuilding(x, z, 0.9 + pad)) return false;
      if (pierIndex.isOnPier(x, z)) return false;
      if (pathIndex.isOnPath(x, z, 0.9 + pad)) return false;
      if (waterIndex.contains(x, z, 1.2 + pad)) return false;
      if (playPitchIndex.contains(x, z, 0.8 + pad)) return false;
      if (isInsideFerryTerrace(x, z)) return false;
      if (isInsideTransitCenter(x, z)) return false;
      if (Math.hypot(x - usqPt.x, z - usqPt.z) < 55) return false;
      if (Math.hypot(x - chPt.x, z - chPt.z) < 72) return false;
      if (isInsideCivicCustomPlaza(x, z)) return false;
      if (Math.hypot(x - ghirPt.x, z - ghirPt.z) < 50) return false;
      if (Math.hypot(x - p39Pt.x, z - p39Pt.z) < 85) return false;
      if (isInsideLombardCrooked(x, z)) return false;
      return true;
    };

    const planting = buildPlanting(groundData, {
      box: MAP,
      getElevation: terrain.getElevation,
      ground,
      pathIndex,
      replaceTrees: true,
      isClearForTree,
      isClearForPlanting,
      skipParkFill: (a) => /Fort Mason/i.test(a.n),
      treePalette: APPEARANCES.normal.treePalette,
      initialCamera: DEFAULT_CAMERA.position,
      obstacleIndex,
    });
    const places = buildSFPlaces(groundData, terrain.getElevation, {
      box: MAP,
      waterBasins,
      roadIndex,
      buildingIndex,
      pierIndex,
      pathIndex,
      waterIndex,
      solidIndex,
      ground,
      isClearForPlanting,
      obstacleIndex,
      cafeSpots: streetDetails.cafeSpots || [],
      initialCamera: DEFAULT_CAMERA.position,
    });

    perf.placeTreesAndPlantingMs = Math.round(planting.placeMs * 10) / 10;
    perf.treeCount = planting.counts.trees;
    perf.plantingCounts = planting.counts;
    perf.placesCounts = places.counts;
    window.__SF_PERF__ = perf;
    window.__SF_UPDATE_GROUND__ = (pos) => { planting.update(pos, true); places.update(pos, true); };

    // Add before buildEnvironment so weather.js patches NearTreeCrowns and FarTreeCrowns
    scene.add(places.group, planting.group);

    // 6. Animated Pedestrians (strictly on sidewalks, pedestrian plazas & OSM parks, avoiding planting/obstacles)
    setProgress(93, 'Letting people out for a walk…');
    await yieldFrame();
    const pedestrians = buildPedestrians(roadsData, terrain.getElevation, parksData, roadIndex, pierIndex, obstacleIndex);
    scene.add(pedestrians.group);

    // 7. Museum Daylight, OSM Park Lawns, PMREM Reflections, Karl Fog & Live Weather
    const environment = buildEnvironment(scene, renderer, parksData, terrain.getElevation, {
      roadIndex,
      buildingIndex,
      pierIndex,
      roadsData,
      ground,
      planting,
      terrainMesh: terrain.terrainMesh,
      streetObstacles: streetDetails.obstacles,
      signals: transit.signals,
      islandAnchors: transit.islandAnchors,
    });

    // 8. Camera Controller & Museum HUD
    const controller = createCameraController(
      camera,
      renderer.domElement,
      terrain.getElevation,
      [terrain.terrainMesh, buildings.group, landmarks.group],
      { roadIndex, buildingIndex }
    );

    const state = {
      timeHours: 14.5,
      timePlaying: false,
      timeSpeed: 1,
      trafficPlaying: true,
      showLabels: true,
    };

    const stats = {
      buildingsBuilt: buildings.builtCount,
      buildingsTotal: buildingsData.count,
      roads: roadsData.roads.length,
      piers: roadsData.piers.length,
      parks: parksData.parks.length,
    };

    const city = listSounds({ transit, getElevation: terrain.getElevation });
    const sound = createSound({ city, camera, controller, environment, state, getElevation: terrain.getElevation });

    const ui = initUI({
      camera,
      renderer,
      scene,
      controller,
      environment,
      landmarks,
      buildings,
      transit,
      getElevation: terrain.getElevation,
      state,
      stats,
      sound,
      terrain: terrain.terrainMesh,
      maps: { buildingsData, roadsData, parksData },
    });

    initQAHarness({
      scene,
      camera,
      renderer,
      controller,
      environment,
      landmarks,
      buildings,
      transit,
      getElevation: terrain.getElevation,
      state,
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      controller.resize();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Compile shaders in the background where the browser can, instead of freezing on the first frame
    setProgress(97, 'Turning on the lights…');
    await yieldFrame();
    await renderer.compileAsync(scene, camera);

    const sharedView = readSharedView();
    if (sharedView) ui.applySharedView(sharedView);
    if (!sharedView?.camera && !skipYield) controller.playIntro();

    setProgress(100, 'Ready!');
    setTimeout(() => loadingOverlay.classList.add('fade-out'), 260);
    if (!skipYield) setTimeout(ui.showViewHint, 1200);

    const clock = new THREE.Clock();
    const focusTarget = new THREE.Vector3();
    let elapsed = 0;
    let contextLost = false;
    let rafId = null;
    let frame = 0;

    // Trade sharpness for smoothness when the device can't keep up
    let slowTime = 0;
    let slowFrames = 0;
    function keepSmooth(rawDt) {
      if (skipYield || QUALITY.fixed || rawDt > 0.5) return;
      slowTime += rawDt;
      if (++slowFrames < 45) return;
      const average = slowTime / slowFrames;
      slowTime = 0;
      slowFrames = 0;
      const ratio = renderer.getPixelRatio();
      const lowest = Math.min(window.devicePixelRatio, QUALITY.minPixelRatio);
      if (average > 1 / 32 && ratio > lowest) renderer.setPixelRatio(Math.max(lowest, ratio * 0.82));
    }

    function animate() {
      if (contextLost || document.hidden) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      keepSmooth(rawDt);
      elapsed += dt;

      if (state.timePlaying) {
        state.timeHours = (state.timeHours + (24 / 120) * state.timeSpeed * dt) % 24;
      }

      controller.update(dt);
      controller.getFocusTarget(focusTarget);
      const { dayFactor, nightFactor, horizonColor, sunDir, sunColor, gray, blow, lamps } = environment.updateEnvironment(
        state.timeHours,
        dt,
        focusTarget,
        controller.getApproxDistance(),
        camera.position,
        elapsed
      );
      // From far away the lit windows are too small to show, so open the lens a little at night
      const far = THREE.MathUtils.clamp((controller.getApproxDistance() - 1500) / 2500, 0, 1);
      renderer.toneMappingExposure = EXPOSURE * (1 + nightFactor * far * 0.7);
      terrain.updateWater(elapsed, dayFactor, horizonColor, sunDir, sunColor, gray, blow);
      buildings.updateNightLights(lamps);
      landmarks.updateLandmarks(elapsed, nightFactor);
      ballpark.update(nightFactor);
      gulls.update(prefersCalm ? 0 : elapsed, nightFactor);
      parrots.update(prefersCalm ? 0 : elapsed, nightFactor);
      whale.update(prefersCalm ? 0 : elapsed, dayFactor);
      transit.updateTransit(dt, state.trafficPlaying, lamps, state.timeHours);
      planting.update(camera.position);
      places.update(camera.position);
      pedestrians.updatePedestrians(dt, state.trafficPlaying, dayFactor, camera.position);
      ui.updateHUD();
      sound.update(dt);

      if (frame++ % QUALITY.shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    }

    function resumeLoop() {
      if (!contextLost && !document.hidden && rafId === null) {
        clock.getDelta(); // discard paused duration
        animate();
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) resumeLoop();
    });

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      loadingOverlay.classList.remove('fade-out');
      setProgress(100, 'The 3D view stopped. Restarting it…');
    });

    renderer.domElement.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      loadingOverlay.classList.add('fade-out');
      resumeLoop();
    });

    animate();
  } catch (err) {
    console.error(err);
    loadingOverlay.classList.add('failed');
    loadingStatus.textContent = document.createElement('canvas').getContext('webgl2')
      ? 'The model did not load. Check your connection, then reload the page.'
      : 'This browser cannot show 3D graphics. Try a recent version of Chrome, Safari, Edge or Firefox.';
  }
}

boot();
