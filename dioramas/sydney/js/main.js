import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, DEFAULT_HOUR } from './config.js';
import { createRoadIndex, createBuildingIndex, createPierIndex, createFootprint } from './spatial.js';
import { smoothStreets } from './streets.js';
import { joinStreets } from './junctions.js';
import { planDecks, fitBuildingsUnderDecks } from './decks.js';
import { bridgeApproachHeight } from './bridges.js';
import { buildTerrain } from './terrain.js';
import { buildOSMBuildings, preloadIllustratedTextures } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildStreetDetails } from './street_details.js';
import { buildRoadsAndTransit } from './roads_transit.js';
import { buildPedestrians } from './pedestrians.js';
import { buildEnvironment } from './environment.js';
import { createCameraController } from './controls.js';
import { initUI } from './ui.js';
import { initQAHarness } from './qa.js';
import { QUALITY } from './device.js';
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
    const [terrainData, buildingsData, roadsData, parksData, gardens, illustratedAssets] = await Promise.all([
      fetchJSON('./data/terrain.json'),
      fetchJSON('./data/buildings.json'),
      fetchJSON('./data/osm_roads.json'),
      fetchJSON('./data/osm_parks.json'),
      fetchJSON('./data/park_paths.json'),
      preloadIllustratedTextures(),
    ]);

    setProgress(50, 'Shaping Sydney Harbour and sandstone shores…');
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
    const EXPOSURE = 1.08;
    renderer.toneMappingExposure = EXPOSURE;
    container.appendChild(renderer.domElement);

    const inBounds = (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 - 4 && Math.abs(z) <= WORLD_DEPTH / 2 - 4;
    joinStreets(roadsData);
    smoothStreets(roadsData);
    smoothStreets({ roads: gardens.paths });
    const roadIndex = createRoadIndex(roadsData, inBounds);
    const pathIndex = createRoadIndex({ roads: gardens.paths }, inBounds);
    const buildingIndex = createBuildingIndex(buildingsData, inBounds);
    const pierIndex = createPierIndex(roadsData, inBounds);

    const terrain = buildTerrain(terrainData, { buildingsData, roadsData });
    scene.add(terrain.group);
    planDecks(roadsData, terrain.getLandElevation, terrain.isWater);
    fitBuildingsUnderDecks(buildingsData, roadsData, terrain.getLandElevation, bridgeApproachHeight);

    setProgress(66, `Raising ${buildingsData.count.toLocaleString()} buildings…`);
    await yieldFrame();
    const buildings = buildOSMBuildings(buildingsData, terrain.getElevation, illustratedAssets, pierIndex);
    scene.add(buildings.group);

    setProgress(76, 'Placing the landmarks…');
    await yieldFrame();
    const landmarks = buildLandmarks(terrain.getElevation, roadsData, buildingIndex);
    scene.add(landmarks.group);

    setProgress(84, 'Lighting the streets…');
    await yieldFrame();
    const streetDetails = buildStreetDetails(roadsData, terrain.getElevation, buildingIndex, roadIndex);
    scene.add(streetDetails.group);

    const transit = buildRoadsAndTransit(roadsData, terrain.getElevation, roadIndex, terrain.isWater, terrain.getLandElevation, gardens);
    scene.add(transit.group);

    setProgress(92, 'Strolling along the foreshore…');
    await yieldFrame();
    const pedestrians = buildPedestrians(roadsData, terrain.getElevation, parksData, roadIndex, pierIndex, terrainData.basins);
    scene.add(pedestrians.group);

    const environment = buildEnvironment(scene, renderer, parksData, terrain.getElevation, {
      roadIndex,
      pathIndex,
      buildingIndex,
      basins: terrainData.basins,
      isBuilt: createFootprint(landmarks.group, transit.isNearMetro, terrain.getElevation),
    });

    const controller = createCameraController(
      camera,
      renderer.domElement,
      terrain.getElevation,
      [terrain.terrainMesh, buildings.group, landmarks.group],
      {
        roadIndex,
        pathIndex,
        buildingIndex,
        pierIndex,
        isWater: terrain.isWater,
        basins: terrainData.basins,
        getSmoothElevation: terrain.getSmoothElevation,
      }
    );

    const state = {
      timeHours: DEFAULT_HOUR,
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
      terrain: terrain.terrainMesh,
      buildingsData,
      roadsData,
      parksData,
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

    function stepFrame(dt = 0.016, render = true) {
      elapsed += dt;
      if (state.timePlaying) {
        state.timeHours = (state.timeHours + (24 / 120) * state.timeSpeed * dt) % 24;
      }
      controller.update(dt);
      controller.getFocusTarget(focusTarget);
      const { gray, blow, lamps, dayFactor, nightFactor, horizonColor, sunDir, sunColor, fireworkGlow } = environment.updateEnvironment(
        state.timeHours,
        dt,
        focusTarget,
        controller.getApproxDistance(),
        camera.position,
        elapsed
      );
      const far = THREE.MathUtils.clamp((controller.getApproxDistance() - 1600) / 2800, 0, 1);
      renderer.toneMappingExposure = EXPOSURE * (1 + nightFactor * far * 0.65);
      terrain.setFireworkGlow(fireworkGlow || null);
      terrain.updateWater(elapsed, dayFactor, horizonColor, sunDir, sunColor, gray, blow);
      buildings.updateNightLights(nightFactor, lamps);
      landmarks.updateLandmarks(elapsed, nightFactor);
      streetDetails.updateStreetDetails(elapsed, nightFactor);
      transit.updateTransit(dt, state.trafficPlaying, lamps);
      pedestrians.updatePedestrians(dt, state.trafficPlaying, dayFactor, camera.position);
      ui.updateHUD();
      sound.update(dt);

      if (render) {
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
      transit,
      getElevation: terrain.getElevation,
      state,
      stepFrame,
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      controller.resize();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    setProgress(97, 'Turning on the harbour lights…');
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
