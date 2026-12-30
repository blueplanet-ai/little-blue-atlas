import * as THREE from 'three';
import { MAP, inMap, getRoadWidth, APPEARANCES, latLonToXZ } from './config.js';
import { buildSouthBeachHarbor } from './south_beach.js';
import { createRoadIndex, createBuildingIndex, createPierIndex } from './spatial.js';
import { buildTerrain } from './terrain.js';
import { unpackGround, buildGround, buildWaterBasins } from './ground.js';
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
import { createSound } from './sound.js';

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

    // 6. Animated Pedestrians (strictly on sidewalks, pedestrian plazas & OSM parks)
    setProgress(93, 'Letting people out for a walk…');
    await yieldFrame();
    const pedestrians = buildPedestrians(roadsData, terrain.getElevation, parksData, roadIndex, pierIndex);
    scene.add(pedestrians.group);

    // Ground map canvas + mapped water basins (Step 1)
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

    // Skip mapped water polygons that already have hand-built basins or sit on elevated rooftops
    const sfTcCenter = latLonToXZ(37.7897, -122.3969);
    const rwCenter = { x: 394.5, z: -104.2 };
    const ccpCenter = latLonToXZ(37.77939, -122.41763);
    const usqCenter = latLonToXZ(37.78793, -122.40751);
    const hpCenter = latLonToXZ(37.792174, -122.412176);
    const fmCenter = latLonToXZ(37.79240, -122.41012);
    const ghCenter = latLonToXZ(37.80587, -122.42290);
    const waterBasins = buildWaterBasins(groundData, {
      box: MAP,
      getElevation: terrain.getElevation,
      buildingIndex,
      skipWater(a) {
        // Salesforce Transit Center rooftop park basins
        if (a.cx > sfTcCenter.x - 120 && a.cx < sfTcCenter.x + 150 && a.cz > sfTcCenter.z - 80 && a.cz < sfTcCenter.z + 180) return true;
        // Transamerica Redwood Park (already has fountain + lily pond in landmarks.js)
        if (Math.hypot(a.cx - rwCenter.x, a.cz - rwCenter.z) < 28) return true;
        // Already custom-built landmark water features
        if (Math.hypot(a.cx - ccpCenter.x, a.cz - ccpCenter.z) < 70) return true;
        if (Math.hypot(a.cx - usqCenter.x, a.cz - usqCenter.z) < 60) return true;
        if (Math.hypot(a.cx - hpCenter.x, a.cz - hpCenter.z) < 20) return true;
        if (Math.hypot(a.cx - fmCenter.x, a.cz - fmCenter.z) < 60) return true;
        if (Math.hypot(a.cx - ghCenter.x, a.cz - ghCenter.z) < 55) return true;
        return false;
      },
    });
    scene.add(waterBasins.group);
    window.__SF_PERF__ = perf;

    // 7. Museum Daylight, OSM Park Lawns, PMREM Reflections, Multi-Clustered Trees, Karl Fog & Live Weather
    const environment = buildEnvironment(scene, renderer, parksData, terrain.getElevation, {
      roadIndex,
      buildingIndex,
      pierIndex,
      roadsData,
      ground,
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

    const sound = createSound({ camera, controller, environment, transit, state, getElevation: terrain.getElevation });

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
