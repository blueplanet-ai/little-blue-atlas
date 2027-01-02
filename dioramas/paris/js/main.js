import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, DEFAULT_CAMERA, APPEARANCES, getRoadWidth, latLonToXZ } from './config.js';
import { createRoadIndex, createBuildingIndex, createPierIndex, createFootprint } from './spatial.js';
import { smoothStreets } from './streets.js';
import { joinStreets } from './junctions.js';
import { buildTerrain } from './terrain.js';
import { buildOSMBuildings, preloadIllustratedTextures } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { PALACE_STATUES } from './landmarks/palais_surroundings.js';
import { buildStreetDetails } from './street_details.js';
import { buildRoadsAndTransit } from './roads_transit.js';
import { buildPedestrians } from './pedestrians.js';
import {
  unpackGround,
  buildGround,
  buildWaterBasins,
  buildPlanting,
  createPathIndex,
  createAreaIndex,
  createObstacleIndex,
  createSolidIndex,
} from './ground.js';
import { buildParisPlaces } from './places.js';
import { buildEnvironment } from './environment.js';
import { createCameraController } from './controls.js';
import { initUI } from './ui.js';
import { initQAHarness } from './qa.js';
import { QUALITY, isLite } from './device.js';
import { readSharedView } from './share.js';
import { createSound } from '../../shared/sound.js';
import { listSounds } from './sounds.js';
import { TROCADERO_OBSTACLES, isTrocaderoPaving, toTrocadero } from './trocadero_ground.js';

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
    const perf = {};
    const [terrainData, buildingsData, roadsData, rawParksData, rawGroundData, illustratedAssets] = await Promise.all([
      fetchJSON('./data/terrain.json'),
      fetchJSON('./data/buildings.json'),
      fetchJSON('./data/osm_roads.json'),
      fetchJSON('./data/osm_parks.json'),
      fetchJSON('./data/ground.json'),
      preloadIllustratedTextures(),
    ]);

    const tUnpackG = performance.now();
    const groundData = unpackGround(rawGroundData);
    perf.unpackGroundMs = Math.round((performance.now() - tUnpackG) * 10) / 10;
    const parksData = {
      parks: groundData.areas.filter((a) => a.k === 'park' || a.k === 'grass'),
      trees: rawParksData.trees || [],
    };

    setProgress(50, 'Carving the Seine and stone quays…');
    const container = document.getElementById('canvas-container');
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 1.5, 28000);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.maxPixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const EXPOSURE = 1.10;
    renderer.toneMappingExposure = EXPOSURE;
    container.appendChild(renderer.domElement);

    const box = { minX: -WORLD_WIDTH / 2, minZ: -WORLD_DEPTH / 2, width: WORLD_WIDTH, depth: WORLD_DEPTH };
    const inBounds = (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 - 4 && Math.abs(z) <= WORLD_DEPTH / 2 - 4;
    smoothStreets(roadsData);

    // 1. Terrain, Seine river, limestone quay walls & geological slab skirt
    const terrain = buildTerrain(terrainData, { buildingsData, roadsData });
    scene.add(terrain.group);

    joinStreets(roadsData, terrain.isWater, terrain.getElevation);
    const roadIndex = createRoadIndex(roadsData, inBounds);
    const groundPathIndex = createPathIndex(groundData);
    const treePathIndex = createRoadIndex(
      { roads: groundData.lines.filter((l) => l.k === 'footway' || l.k === 'pedestrian' || l.k === 'path').map((l) => ({ p: l.p, t: 4 })) },
      inBounds
    );
    const buildingIndex = createBuildingIndex(buildingsData, inBounds);
    const pierIndex = createPierIndex(roadsData, inBounds);

    // 2. IGN BD TOPO Paris buildings with courtyards & zinc mansard roofs
    setProgress(66, `Raising ${buildingsData.count.toLocaleString()} buildings…`);
    await yieldFrame();
    const buildings = buildOSMBuildings(buildingsData, terrain.getElevation, illustratedAssets, pierIndex);
    scene.add(buildings.group);

    // 3. Hand-crafted Paris landmarks
    setProgress(76, 'Placing the landmarks…');
    await yieldFrame();
    const landmarks = buildLandmarks(terrain.getElevation, roadsData, buildingIndex);
    scene.add(landmarks.group);

    // 4. Parisian streetlamps
    setProgress(84, 'Lighting the boulevards…');
    await yieldFrame();
    const streetDetails = buildStreetDetails(roadsData, terrain.getElevation, buildingIndex, roadIndex);
    scene.add(streetDetails.group);

    // 5. Streets, arched Seine bridges, Métro Line 6 viaduct, traffic & river boat
    const transit = buildRoadsAndTransit(roadsData, terrain.getElevation, roadIndex, terrain.isWater, terrain.getLandElevation, null, terrain.drawnHeight);
    scene.add(transit.group);

    // 6. Ground map canvas, missing mapped water basins, obstacle index & planting (shrubs, flowers, hedges, benches)
    setProgress(88, 'Laying gardens and paving…');
    await yieldFrame();
    const ground = buildGround(groundData, {
      box,
      roads: roadsData.roads,
      getRoadWidth,
      colors: {
        slab: 0xbab2a3,
        defaultGround: 0xb4ac9d,
        grass: APPEARANCES.normal.parkColor,
        gravel: 0xcab998,
        brick: 0xa6644c,
        // One colour: the shader changes colour every 95 m, which cut some courts in two
        courtA: 0x4b7f6e,
        courtB: 0x4b7f6e,
      },
      defaultLineKind: 'gravel',
      // The Trocadéro's terrace and stairs are paved in 3D; its mapped walking lines are not paths of their own
      classifyLine: (line, look) => (isTrocaderoPaving(line.p) ? null : look),
      hillBlend: { minElev: 18, range: 42, strength: 0 },
      classifyArea(area, kind) {
        // Champ de Mars OSM data omits several southern & side-grove lawns; keep base grass so paths paint cleanly over it
        if (/^Champ de Mars$/i.test(area.n)) return 'grass';
        // Sand and gravel pitches, the large play areas under the trees, and the École Militaire riding ground (its mapped parts are sand)
        if (area.k === 'pitch' && (/gravel|sand/.test(area.s) || area.area > 6000)) return 'gravel';
        if (area.k === 'play' && area.area > 1000) return 'gravel';
        if (/Place de la Concorde|Place Vendôme|Place du Musée du Louvre|Place du Carrousel|Parvis/i.test(area.n)) return 'slab';
        if (/^(Port |Quai )/i.test(area.n) && !/gravel|compacted/.test(area.s)) return 'slab';
        return kind;
      },
    });
    perf.paintGroundCanvasMs = Math.round(ground.paintMs * 10) / 10;
    ground.patchMaterial(terrain.terrainMesh, false);

    // Build mapped water basins that terrain.json does not already draw (e.g. Palais-Royal central basin & Pol Bury pools)
    const existingBasins = (terrainData.basins || []).map((bs) => {
      const o = bs.o || [];
      let sx = 0, sz = 0;
      for (let i = 0; i < o.length; i++) { sx += o[i][0]; sz += o[i][1]; }
      const inv = o.length ? 1 / o.length : 0;
      return { cx: sx * inv, cz: sz * inv, o };
    });
    const concordePt = latLonToXZ(48.86547, 2.32113);
    const louvrePt = latLonToXZ(48.86102, 2.33585);
    const petitPalaisPt = latLonToXZ(48.86605, 2.31455);
    const waterBasins = buildWaterBasins(groundData, {
      box,
      getElevation: terrain.getElevation,
      buildingIndex,
      rimColor: 0xc8bfb0,
      waterColor: 0x357c94,
      skipWater(a) {
        if (Math.hypot(a.cx - concordePt.x, a.cz - concordePt.z) < 88) return true;
        if (Math.hypot(a.cx - louvrePt.x, a.cz - louvrePt.z) < 55) return true;
        if (Math.hypot(a.cx - petitPalaisPt.x, a.cz - petitPalaisPt.z) < 55) return true;
        for (let i = 0; i < existingBasins.length; i++) {
          if (Math.hypot(a.cx - existingBasins[i].cx, a.cz - existingBasins[i].cz) < 20) return true;
        }
        return false;
      },
    });
    scene.add(waterBasins.group);

    const allWaterAreas = groundData.areas.filter((a) => a.k === 'water' && a.p.length >= 3);
    const waterIndex = createAreaIndex(allWaterAreas);
    const playPitchIndex = createAreaIndex(groundData.areas.filter((a) => a.k === 'play' || a.k === 'pitch'));
    const obstacleIndex = createObstacleIndex(20);
    for (const a of allWaterAreas) obstacleIndex.addPolygon(a, 0.6);
    for (const spot of TROCADERO_OBSTACLES) obstacleIndex.addCircle(...spot);
    for (const a of groundData.areas) {
      if (a.k === 'play') obstacleIndex.addPolygon(a, 0.5);
    }
    for (const st of PALACE_STATUES) obstacleIndex.addCircle(st.x, st.z, 2.8);

    const tSolid = performance.now();
    const solidIndex = createSolidIndex([landmarks.group], terrain.getElevation);
    perf.solidIndexMs = Math.round((performance.now() - tSolid) * 10) / 10;

    const isBuilt = createFootprint(landmarks.group, transit.isNearMetro, terrain.getElevation);
    const isClearForPlanting = (x, z, pad = 0.6) => {
      if (isLite) return false;
      if (terrain.isWater(x, z)) return false;
      // The mapped hedge on the steep west Trocadéro bank (x ≈ -46, z = 75..103) is drawn properly elevated in trocadero_details.js
      const [tlx, tlz] = toTrocadero(x, z);
      if (tlx > -48.5 && tlx < -43.5 && tlz > 73 && tlz < 105) return false;
      if (solidIndex.isSolid(x, z, 0.6 + pad)) return false;
      if (isBuilt(x, z)) return false;
      if (roadIndex.isOnRoadAsphalt(x, z, 1.1 + pad)) return false;
      if (buildingIndex.isInsideBuilding(x, z, 0.9 + pad)) return false;
      if (groundPathIndex.isOnPath(x, z, 0.8 + pad)) return false;
      if (waterIndex.contains(x, z, 1.4 + pad)) return false;
      if (playPitchIndex.contains(x, z, 0.8 + pad)) return false;
      return true;
    };

    const planting = buildPlanting(groundData, {
      box,
      getElevation: terrain.getElevation,
      ground,
      pathIndex: groundPathIndex,
      replaceTrees: false, // Paris keeps its mapped trees; add shrubs, flowers, hedges & benches
      isClearForPlanting,
      treePalette: APPEARANCES.normal.treePalette,
      initialCamera: DEFAULT_CAMERA.position,
      smallDist: isLite ? 0 : 900,
      obstacleIndex,
    });
    scene.add(planting.group);

    const places = buildParisPlaces(groundData, terrain.getElevation, {
      box,
      roads: roadsData.roads,
      ground,
      roadIndex,
      buildingIndex,
      pathIndex: groundPathIndex,
      waterIndex,
      solidIndex,
      isWater: terrain.isWater,
      obstacleIndex,
      treePalette: APPEARANCES.normal.treePalette,
    });
    scene.add(places.group);

    perf.placePlantingMs = Math.round(planting.placeMs * 10) / 10;
    perf.counts = { ...planting.counts, ...places.counts };
    window.__PARIS_GROUND_PERF__ = perf;

    // 7. Daylight rig, OSM parks & boulevard trees, live weather, mist, snow, leaves & 14 July fireworks
    const environment = buildEnvironment(scene, renderer, parksData, terrain.getElevation, {
      roadIndex,
      pathIndex: treePathIndex,
      buildingIndex,
      getLandElevation: terrain.getLandElevation,
      isBuilt,
      ground,
      planting,
      places,
      solidIndex,
      obstacleIndex,
    });

    // 8. Animated pedestrians on pavements, squares & quays (avoiding trees, beds, hedges, benches & basins)
    setProgress(92, 'Strolling along the quays…');
    await yieldFrame();
    const pedestrians = buildPedestrians(roadsData, terrain.getElevation, parksData, roadIndex, pierIndex, terrainData.basins, obstacleIndex);
    scene.add(pedestrians.group);

    // 9. Camera Controller & Interface
    const controller = createCameraController(
      camera,
      renderer.domElement,
      terrain.getElevation,
      [terrain.terrainMesh, terrain.waterMesh, buildings.group, landmarks.group],
      { roadIndex, buildingIndex, getSmoothElevation: terrain.getSmoothElevation }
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
    });

    const stillMode = new URLSearchParams(window.location.search).get('still') === '1';
    const clock = new THREE.Clock();
    const focusTarget = new THREE.Vector3();
    let elapsed = 0;
    let contextLost = false;
    let rafId = null;
    let frame = 0;

    function stepFrame(dt = 0.016, draw = true) {
      elapsed += dt;
      if (state.timePlaying) {
        state.timeHours = (state.timeHours + (24 / 120) * state.timeSpeed * dt) % 24;
      }
      controller.update(dt);
      controller.getFocusTarget(focusTarget);
      const { dayFactor, nightFactor, horizonColor, sunDir, sunColor, gray, lamps } = environment.updateEnvironment(
        state.timeHours,
        dt,
        focusTarget,
        controller.getApproxDistance(),
        camera.position,
        elapsed
      );
      const far = THREE.MathUtils.clamp((controller.getApproxDistance() - 1600) / 2800, 0, 1);
      renderer.toneMappingExposure = EXPOSURE * (1 + nightFactor * far * 0.65);
      terrain.updateWater(elapsed, dayFactor, horizonColor, sunDir, sunColor, gray);
      buildings.updateNightLights(lamps);
      landmarks.updateLandmarks(elapsed, nightFactor);
      streetDetails.updateStreetDetails(elapsed, nightFactor);
      transit.updateTransit(dt, state.trafficPlaying, lamps);
      pedestrians.updatePedestrians(dt, state.trafficPlaying, dayFactor, camera.position);
      ui.updateHUD();
      sound.update(dt);

      if (draw) {
        if (stillMode || frame++ % QUALITY.shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
      }
    }

    initQAHarness({
      scene,
      camera,
      renderer,
      controller,
      environment,
      terrain,
      landmarks,
      buildings,
      getElevation: terrain.getElevation,
      state,
      stepFrame,
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      controller.resize();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    setProgress(97, 'Turning on the lights…');
    await yieldFrame();
    await renderer.compileAsync(scene, camera);

    const sharedView = readSharedView();
    if (sharedView) ui.applySharedView(sharedView);
    if (!sharedView?.camera && !skipYield) controller.playIntro();

    setProgress(100, 'Ready!');
    setTimeout(() => loadingOverlay.classList.add('fade-out'), 260);
    if (!skipYield) setTimeout(ui.showViewHint, 1200);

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
      if (!stillMode) rafId = requestAnimationFrame(animate);
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      keepSmooth(rawDt);
      stepFrame(dt);
    }

    function resumeLoop() {
      if (!contextLost && !document.hidden && rafId === null) {
        clock.getDelta();
        animate();
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) resumeLoop();
    });

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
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
