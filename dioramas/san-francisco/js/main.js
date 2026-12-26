import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';
import { createRoadIndex, createBuildingIndex, createPierIndex } from './spatial.js';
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
    setProgress(25, 'Loading OpenStreetMap data, USGS SRTM elevation & illustrated gouache facades…');
    const [terrainData, buildingsData, roadsData, parksData, illustratedAssets] = await Promise.all([
      fetchJSON('./data/terrain.json'),
      fetchJSON('./data/osm_buildings.json'),
      fetchJSON('./data/osm_roads.json'),
      fetchJSON('./data/osm_parks.json'),
      preloadIllustratedTextures(),
    ]);

    setProgress(52, 'Building Three.js architectural diorama…');
    const container = document.getElementById('canvas-container');
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 1.5, 14000);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.appendChild(renderer.domElement);

    // Build shared spatial indices once for pedestrians, street details & trees
    const inBounds = (x, z) => Math.abs(x) <= WORLD_WIDTH / 2 - 4 && Math.abs(z) <= WORLD_DEPTH / 2 - 4;
    const roadIndex = createRoadIndex(roadsData, inBounds);
    const buildingIndex = createBuildingIndex(buildingsData, inBounds);
    const pierIndex = createPierIndex(roadsData, inBounds);

    // 1. Watertight Terrain, Earth-Strata Skirt Plinth & San Francisco Bay (GPU waves)
    const terrain = buildTerrain(terrainData, { buildingsData, roadsData });
    scene.add(terrain.group);

    // 2. Real OSM Buildings with Per-Wall UVs, 5 SF Facade Atlases, Inset Parapet Roofs & Rooftop Details
    setProgress(68, `Building ${buildingsData.count.toLocaleString()} architectural San Francisco buildings…`);
    await yieldFrame();
    const buildings = buildOSMBuildings(buildingsData, terrain.getElevation, illustratedAssets, pierIndex);
    scene.add(buildings.group);

    // 3. Hand-Crafted Hero Landmarks, Ferry Building Plaza, Salesforce Park, Pier 39 Marina & Chinatown Lanterns
    setProgress(78, 'Crafting Ferry Building, Transamerica, Salesforce Park, Pier 39 & Chinatown…');
    await yieldFrame();
    const landmarks = buildLandmarks(terrain.getElevation, roadsData, buildingIndex);
    scene.add(landmarks.group);

    // 4. OSM-Snapped Crosswalks, Traffic Signals, Muni Shelters, Palms & BART Canopies
    setProgress(86, 'Snapping crosswalks, traffic signals & BART canopies to real OSM roads…');
    await yieldFrame();
    const streetDetails = buildStreetDetails(roadsData, terrain.getElevation, buildingIndex);
    scene.add(streetDetails.group);

    // 5. Multi-Mode SF Transit (Cable Cars, F-Market Streetcar, Muni Buses, Ferry, Sailboats & Traffic)
    const transit = buildRoadsAndTransit(roadsData, terrain.getElevation, roadIndex);
    scene.add(transit.group);

    // 6. Animated Pedestrians (strictly on sidewalks, pedestrian plazas & OSM parks)
    setProgress(93, 'Populating sidewalks & waterfront plazas with animated pedestrians…');
    await yieldFrame();
    const pedestrians = buildPedestrians(roadsData, terrain.getElevation, parksData, roadIndex, pierIndex);
    scene.add(pedestrians.group);

    // 7. Museum Daylight, OSM Park Lawns, PMREM Reflections, Multi-Clustered Trees, Karl Fog & Winter Rain
    const environment = buildEnvironment(scene, renderer, parksData, terrain.getElevation, {
      roadIndex,
      buildingIndex,
    });

    // 8. Camera Controller & Museum HUD
    const controller = createCameraController(
      camera,
      renderer.domElement,
      terrain.getElevation,
      [terrain.terrainMesh, buildings.group, landmarks.group]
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
    });

    initQAHarness({
      scene,
      camera,
      renderer,
      controller,
      environment,
      landmarks,
      buildings,
      getElevation: terrain.getElevation,
      state,
    });

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Compile shaders in the background where the browser can, instead of freezing on the first frame
    setProgress(97, 'Mixing paints & lighting the city…');
    await yieldFrame();
    await renderer.compileAsync(scene, camera);

    setProgress(100, 'Ready!');
    setTimeout(() => loadingOverlay.classList.add('fade-out'), 260);

    const clock = new THREE.Clock();
    const focusTarget = new THREE.Vector3();
    let elapsed = 0;
    let contextLost = false;
    let rafId = null;

    function animate() {
      if (contextLost || document.hidden) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      if (state.timePlaying) {
        state.timeHours = (state.timeHours + (24 / 120) * state.timeSpeed * dt) % 24;
      }

      controller.update(dt);
      controller.getFocusTarget(focusTarget);
      const { dayFactor, nightFactor, horizonColor, sunDir, sunColor } = environment.updateEnvironment(
        state.timeHours,
        dt,
        focusTarget,
        controller.getApproxDistance(),
        camera.position,
        elapsed
      );
      terrain.updateWater(elapsed, dayFactor, horizonColor, sunDir, sunColor);
      buildings.updateNightLights(nightFactor);
      landmarks.updateLandmarks(elapsed, nightFactor);
      streetDetails.updateStreetDetails(elapsed);
      transit.updateTransit(dt, state.trafficPlaying, nightFactor);
      pedestrians.updatePedestrians(dt, state.trafficPlaying, dayFactor);
      ui.updateHUD();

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
      setProgress(100, 'WebGL graphics context lost. Waiting to restore…');
    });

    renderer.domElement.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      loadingOverlay.classList.add('fade-out');
      resumeLoop();
    });

    animate();
  } catch (err) {
    console.error(err);
    loadingStatus.textContent = `Error: ${err.message}. Serve this folder via python3 -m http.server.`;
    loaderFill.style.background = '#c95232';
  }
}

boot();
