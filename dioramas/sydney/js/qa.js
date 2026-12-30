import * as THREE from 'three';
import { DEFAULT_CAMERA, APPEARANCES, findAppearance, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/**
 * Sydney Harbour Visual QA Harness (?qa=1, ?shot=..., ?clean=1, ?hour=..., ?appearance=..., ?transparent=1)
 */
export const QA_SHOTS = [
  { id: 'overview', label: '1. Overview', target: DEFAULT_CAMERA.target, cam: DEFAULT_CAMERA.position },
  { id: 'opera_house', label: '2. Opera House', latLon: [-33.85712, 151.21516], camOffset: [215, 115, -210], targetYOffset: 24 },
  { id: 'harbour_bridge', label: '3. Harbour Bridge', latLon: [-33.85230, 151.21080], camOffset: [420, 210, -290], targetYOffset: 64 },
  { id: 'circular_quay', label: '4. Circular Quay', latLon: [-33.86150, 151.21080], camOffset: [160, 120, -240], targetYOffset: 16 },
  { id: 'sydney_tower', label: '5. Sydney Tower', latLon: [-33.87049, 151.20895], camOffset: [290, 210, -290], targetYOffset: 160 },
  { id: 'slab_corner', label: '6. Slab Edge & Plinth', target: [WORLD_WIDTH * 0.34, -15, -WORLD_DEPTH * 0.34], cam: [WORLD_WIDTH * 0.72, 460, -WORLD_DEPTH * 0.72] },
];

export const EXTRA_QA_SHOTS = [
  { id: 'the_rocks', label: 'The Rocks', latLon: [-33.85820, 151.20900], camOffset: [195, 95, -140], targetYOffset: 14 },
  { id: 'luna_park', label: 'Luna Park', latLon: [-33.84770, 151.20980], camOffset: [-155, 85, 130], targetYOffset: 16 },
  { id: 'barangaroo', label: 'Barangaroo & Crown', latLon: [-33.86213, 151.20109], camOffset: [-260, 195, -240], targetYOffset: 95 },
  { id: 'qvb', label: 'Queen Victoria Building', latLon: [-33.87180, 151.20670], camOffset: [-45, 92, -170], targetYOffset: 24 },
  { id: 'st_marys', label: "St Mary's Cathedral", latLon: [-33.87120, 151.21330], camOffset: [165, 115, 165], targetYOffset: 30 },
  { id: 'botanic_garden', label: 'Royal Botanic Garden', latLon: [-33.86400, 151.21690], camOffset: [240, 145, -230], targetYOffset: 14 },
  { id: 'fort_denison', label: 'Fort Denison / Muddawahnyuh', latLon: [-33.85490, 151.22550], camOffset: [145, 78, -135], targetYOffset: 12 },
  { id: 'noon_top', label: 'Top-Down Noon', target: [0, 0, 0], cam: [0, 3200, 20] },
];

export function initQAHarness({ scene, camera, renderer, controller, environment, terrain, landmarks, buildings, transit = null, sound = null, getElevation, state, stepFrame = null }) {
  const params = new URLSearchParams(window.location.search);
  const qaActive = params.has('qa');
  const cleanMode = params.get('clean') === '1';
  const transparentMode = params.get('transparent') === '1';
  const initialShot = params.get('shot');
  const hourParam = params.get('hour');
  const appearanceParam = findAppearance(params.get('appearance'));
  const origMaxDist = controller.orbit.maxDistance;

  if (appearanceParam) {
    environment?.setAppearance?.(appearanceParam);
    landmarks?.setAppearance?.(appearanceParam);
    buildings?.setAppearance?.(appearanceParam);
    if (hourParam === null && APPEARANCES[appearanceParam].defaultHour !== null) {
      state.timeHours = APPEARANCES[appearanceParam].defaultHour;
      state.timePlaying = false;
    }
  }
  if (hourParam !== null && !Number.isNaN(parseFloat(hourParam))) {
    state.timeHours = parseFloat(hourParam);
    state.timePlaying = false;
  }

  function setTransparentSlab(on) {
    const halosObj = scene.getObjectByName('SydneyNightHalos');
    if (on) {
      // Lift maxDistance so the long-lens cutout camera (~2.4x diagonal) is not clamped
      controller.orbit.maxDistance = 25000;
      scene.background = null;
      scene.fog = null;
      if (environment?.skyDome) environment.skyDome.visible = false;
      if (environment?.cloudGroup) environment.cloudGroup.visible = false;
      if (terrain?.studioFloor) terrain.studioFloor.visible = false;
      if (halosObj) halosObj.userData._hiddenForTransparent = true;
      if (halosObj) halosObj.visible = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setClearAlpha(0);
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    } else {
      controller.orbit.maxDistance = origMaxDist;
      if (environment?.skyDome) environment.skyDome.visible = true;
      if (environment?.cloudGroup) environment.cloudGroup.visible = true;
      if (terrain?.studioFloor) terrain.studioFloor.visible = true;
      if (halosObj) delete halosObj.userData._hiddenForTransparent;
    }
  }
  if (transparentMode) setTransparentSlab(true);

  const debugGroup = new THREE.Group();
  debugGroup.name = 'QADebugOverlay';
  debugGroup.visible = false;
  const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(WORLD_WIDTH, 160, WORLD_DEPTH));
  const slabBox = new THREE.LineSegments(boxGeo, new THREE.LineBasicMaterial({ color: 0x00e5ff }));
  slabBox.position.set(0, -10, 0);
  debugGroup.add(slabBox);
  scene.add(debugGroup);

  function resolveShot(shot) {
    if (shot.latLon) {
      const pt = latLonToXZ(shot.latLon[0], shot.latLon[1]);
      const y = Math.max(1.5, getElevation(pt.x, pt.z));
      const tY = shot.targetYOffset ?? 10;
      return {
        target: new THREE.Vector3(pt.x, y + tY, pt.z),
        cam: new THREE.Vector3(pt.x + shot.camOffset[0], y + shot.camOffset[1], pt.z + shot.camOffset[2]),
      };
    }
    return {
      target: new THREE.Vector3(...shot.target),
      cam: new THREE.Vector3(...shot.cam),
    };
  }

  const ALL_QA_SHOTS = QA_SHOTS.concat(EXTRA_QA_SHOTS);

  function jumpToShot(shotId) {
    const shot = ALL_QA_SHOTS.find((s) => s.id === shotId) || QA_SHOTS[0];
    const { target, cam } = resolveShot(shot);
    controller.setMode('model', { fromFP: false });
    controller.flyTo(target, cam, 0.01);
    camera.position.copy(cam);
    controller.orbit.target.copy(target);
    controller.orbit.update();
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function exportContactSheet() {
    const prevPos = camera.position.clone();
    const prevQuat = camera.quaternion.clone();
    const prevLabels = state.showLabels;
    state.showLabels = false;
    const labelsEl = document.getElementById('labels-layer');
    if (labelsEl) labelsEl.classList.add('hidden');

    const tileW = 640, tileH = 380;
    const out = document.createElement('canvas');
    out.width = tileW * 3; out.height = tileH * 2;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#141a20';
    ctx.fillRect(0, 0, out.width, out.height);

    QA_SHOTS.forEach((shot, idx) => {
      const { target, cam } = resolveShot(shot);
      camera.position.copy(cam);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      const ox = (idx % 3) * tileW;
      const oy = Math.floor(idx / 3) * tileH;
      ctx.drawImage(renderer.domElement, ox, oy, tileW, tileH);
      ctx.fillStyle = 'rgba(18, 28, 36, 0.82)';
      ctx.fillRect(ox + 10, oy + 10, 260, 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(shot.label, ox + 20, oy + 30);
    });

    camera.position.copy(prevPos);
    camera.quaternion.copy(prevQuat);
    state.showLabels = prevLabels;
    if (labelsEl && prevLabels) labelsEl.classList.remove('hidden');

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'sydney-diorama-qa-contact-sheet.png';
    a.click();
  }

  window.__SYDNEY_QA__ = {
    jumpToShot,
    exportContactSheet,
    QA_SHOTS,
    EXTRA_QA_SHOTS,
    setTransparentSlab,
    setCamera: (camArr, tgtArr, fov = null) => {
      controller.setMode('model', { fromFP: false });
      const dist = Math.hypot(camArr[0] - tgtArr[0], camArr[1] - tgtArr[1], camArr[2] - tgtArr[2]);
      if (dist > controller.orbit.maxDistance) controller.orbit.maxDistance = dist + 1000;
      if (fov !== null) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.position.set(...camArr);
      controller.orbit.target.set(...tgtArr);
      controller.orbit.update();
      camera.lookAt(...tgtArr);
      camera.updateMatrixWorld();
    },
    setHour: (h) => { state.timeHours = h; state.timePlaying = false; },
    setAppearance: (id) => {
      environment?.setAppearance?.(id);
      landmarks?.setAppearance?.(id);
      buildings?.setAppearance?.(id);
    },
    setShowLabels: (v) => { state.showLabels = Boolean(v); },
    getState: () => ({ ...state, mode: controller.getMode(), cam: camera.position.toArray(), target: controller.orbit.target.toArray() }),
    projectPoint: (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return {
        px: (v.x * 0.5 + 0.5) * window.innerWidth,
        py: (-v.y * 0.5 + 0.5) * window.innerHeight,
        ndc: [v.x, v.y, v.z],
      };
    },
    getRenderInfo: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
    }),
    setDebug: (v) => { debugGroup.visible = v; },
    getTrafficSnapshot: () => transit?.getTrafficSnapshot?.() || [],
    getTrafficSinks: () => transit?.getTrafficSinks?.() || [],
    getBridgeTrafficInfo: () => transit?.getBridgeTrafficInfo?.() || {},
    getSignalStates: () => transit?.getSignalStates?.() || [],
    getTrainState: () => transit?.getTrainState?.() || null,
    getBoatState: () => transit?.getBoatState?.() || null,
    getSoundLevels: () => sound?.getLevels?.() || null,
    stepTraffic: (dt = 0.2) => { if (stepFrame) stepFrame(dt, false); },
    renderNow: (dt = 0.016, render = true) => { if (stepFrame) stepFrame(dt, render); else if (render) renderer.render(scene, camera); },
    captureDataURL: () => {
      if (stepFrame) stepFrame(0.016);
      else renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
  };

  if (!qaActive) {
    return { jumpToShot, exportContactSheet };
  }

  const qaLoaderEl = document.getElementById('loading-overlay');
  if (qaLoaderEl) {
    qaLoaderEl.classList.add('fade-out');
    qaLoaderEl.style.display = 'none';
  }

  if (cleanMode) {
    document.querySelectorAll('.hud-top-left, .scene-toggle, .hud-top-right, .hud-right-rail, .hud-bottom-left, .hud-bottom-bar, .hud-camera-pad').forEach((el) => {
      el.style.display = 'none';
    });
    const labelsEl = document.getElementById('labels-layer');
    if (labelsEl) labelsEl.style.display = 'none';
    state.showLabels = false;
    state.trafficPlaying = false;
  } else {
    const bar = document.createElement('div');
    bar.id = 'qa-toolbar';
    bar.style.cssText = [
      'position:fixed', 'top:68px', 'left:50%', 'transform:translateX(-50%)',
      'z-index:9999', 'display:flex', 'gap:6px', 'align-items:center',
      'padding:6px 10px', 'border-radius:999px',
      'background:rgba(20,30,38,0.9)', 'color:#fff', 'font:600 12px -apple-system,sans-serif',
      'box-shadow:0 8px 24px rgba(0,0,0,0.28)', 'pointer-events:auto',
    ].join(';');
    for (const shot of QA_SHOTS) {
      const btn = document.createElement('button');
      btn.textContent = shot.label;
      btn.style.cssText = 'border:0;border-radius:999px;padding:5px 10px;background:rgba(255,255,255,0.14);color:#fff;cursor:pointer;font-size:11px;';
      btn.addEventListener('click', () => jumpToShot(shot.id));
      bar.appendChild(btn);
    }
    document.body.appendChild(bar);
  }

  if (initialShot) jumpToShot(initialShot);
  return { jumpToShot, exportContactSheet };
}
