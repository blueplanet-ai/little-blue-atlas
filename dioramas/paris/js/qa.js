import * as THREE from 'three';
import { DEFAULT_CAMERA, APPEARANCES, findAppearance, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/**
 * Paris Visual QA Harness (?qa=1, ?shot=..., ?clean=1, ?hour=..., ?appearance=..., ?transparent=1)
 */
export const QA_SHOTS = [
  { id: 'overview', label: '1. Overview', target: DEFAULT_CAMERA.target, cam: DEFAULT_CAMERA.position },
  { id: 'eiffel', label: '2. Eiffel Tower', latLon: [48.85837, 2.29448], camOffset: [-390, 260, 390], targetYOffset: 135 },
  { id: 'notre_dame', label: '3. Notre-Dame', latLon: [48.85297, 2.34990], camOffset: [-210, 125, 185], targetYOffset: 35 },
  { id: 'louvre', label: '4. The Louvre', latLon: [48.86102, 2.33585], camOffset: [-260, 175, 225], targetYOffset: 16 },
  { id: 'arc', label: '5. Arc de Triomphe', latLon: [48.87379, 2.29503], camOffset: [165, 115, 155], targetYOffset: 24 },
  { id: 'slab_corner', label: '6. Slab Edge & Plinth', target: [-WORLD_WIDTH * 0.36, -15, WORLD_DEPTH * 0.36], cam: [-WORLD_WIDTH * 0.68, 460, WORLD_DEPTH * 0.72] },
];

export const EXTRA_QA_SHOTS = [
  { id: 'trocadero', label: 'Trocadéro (Palais de Chaillot)', latLon: [48.86205, 2.28835], camOffset: [230, 145, 220], targetYOffset: 18 },
  { id: 'grand_palais', label: 'Grand Palais & Petit Palais', latLon: [48.86610, 2.31335], camOffset: [-230, 155, 240], targetYOffset: 20 },
  { id: 'pont_alexandre', label: 'Pont Alexandre III', latLon: [48.86364, 2.31355], camOffset: [-155, 78, 125], targetYOffset: 10 },
  { id: 'invalides', label: 'Les Invalides', latLon: [48.85655, 2.31255], camOffset: [-260, 175, -240], targetYOffset: 44 },
  { id: 'concorde', label: 'Place de la Concorde', latLon: [48.86547, 2.32113], camOffset: [-185, 115, 185], targetYOffset: 14 },
  { id: 'orsay', label: "Musée d'Orsay", latLon: [48.85997, 2.32656], camOffset: [-175, 105, -165], targetYOffset: 16 },
  { id: 'garnier', label: 'Palais Garnier', latLon: [48.87196, 2.33160], camOffset: [75, 105, 220], targetYOffset: 26 },
  { id: 'metro6', label: 'Métro Line 6 & Pont de Bir-Hakeim', latLon: [48.8556, 2.2877], camOffset: [-150, 88, 165], targetYOffset: 10 },
  { id: 'courtyards', label: 'Haussmann Courtyards & Quays', latLon: [48.8625, 2.3340], camOffset: [-180, 210, 180], targetYOffset: 10 },
  { id: 'seine_bridges', label: 'Seine Bridges', latLon: [48.8588, 2.3360], camOffset: [-220, 115, 170], targetYOffset: 8 },
];

export function initQAHarness({ scene, camera, renderer, controller, environment, terrain, landmarks, buildings, getElevation, state, stepFrame = null }) {
  const params = new URLSearchParams(window.location.search);
  const qaActive = params.has('qa');
  const cleanMode = params.get('clean') === '1';
  const transparentMode = params.get('transparent') === '1';
  const initialShot = params.get('shot');
  const hourParam = params.get('hour');
  const appearanceParam = findAppearance(params.get('appearance'));

  if (appearanceParam) {
    environment?.setAppearance?.(appearanceParam);
    landmarks?.setAppearance?.(appearanceParam);
    buildings?.setAppearance?.(appearanceParam);
    if (hourParam === null) {
      state.timeHours = APPEARANCES[appearanceParam].defaultHour;
      state.timePlaying = false;
    }
  }
  if (hourParam !== null && !Number.isNaN(parseFloat(hourParam))) {
    state.timeHours = parseFloat(hourParam);
    state.timePlaying = false;
  }

  function setTransparentSlab(on) {
    if (on) {
      scene.background = null;
      scene.fog = null;
      if (environment?.skyDome) environment.skyDome.visible = false;
      if (environment?.cloudGroup) environment.cloudGroup.visible = false;
      if (terrain?.studioFloor) terrain.studioFloor.visible = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setClearAlpha(0);
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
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
    a.download = 'paris-diorama-qa-contact-sheet.png';
    a.click();
  }

  // Expose diagnostic handle even when qa is off (useful for automated checks)
  window.__PARIS_QA__ = {
    jumpToShot,
    exportContactSheet,
    QA_SHOTS,
    EXTRA_QA_SHOTS,
    setTransparentSlab,
    setCamera: (camArr, tgtArr, fov = null) => {
      controller.setMode('model', { fromFP: false });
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
    getObjectPose: (name) => {
      const obj = scene.getObjectByName(name);
      if (!obj) return null;
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      obj.getWorldPosition(wp);
      obj.getWorldQuaternion(wq);
      return { pos: [wp.x, wp.y, wp.z], quat: [wq.x, wq.y, wq.z, wq.w] };
    },
    getCameraPose: () => ({
      pos: [camera.position.x, camera.position.y, camera.position.z],
      target: [controller.orbit.target.x, controller.orbit.target.y, controller.orbit.target.z],
    }),
    setDebug: (v) => { debugGroup.visible = v; },
    stepLogic: (dt = 0.016) => { if (stepFrame) stepFrame(dt, false); },
    getMeshState: (name) => {
      const m = scene.getObjectByName(name);
      if (!m) return null;
      return { visible: m.visible, emissive: m.material?.emissive?.getHex?.() ?? null };
    },
    renderNow: (dt = 0.016) => { if (stepFrame) stepFrame(dt, true); else renderer.render(scene, camera); },
    captureDataURL: () => {
      if (stepFrame) stepFrame(0.016, true);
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
    const dbgBtn = document.createElement('button');
    dbgBtn.textContent = 'Slab Box';
    dbgBtn.style.cssText = 'border:0;border-radius:999px;padding:5px 10px;background:#0d7c94;color:#fff;cursor:pointer;font-size:11px;';
    dbgBtn.addEventListener('click', () => { debugGroup.visible = !debugGroup.visible; });
    bar.appendChild(dbgBtn);

    const sheetBtn = document.createElement('button');
    sheetBtn.textContent = 'Export 6-Shot PNG';
    sheetBtn.style.cssText = 'border:0;border-radius:999px;padding:5px 11px;background:#c95232;color:#fff;cursor:pointer;font-size:11px;font-weight:700;';
    sheetBtn.addEventListener('click', exportContactSheet);
    bar.appendChild(sheetBtn);
    document.body.appendChild(bar);
  }

  if (initialShot) jumpToShot(initialShot);

  return { jumpToShot, exportContactSheet };
}
