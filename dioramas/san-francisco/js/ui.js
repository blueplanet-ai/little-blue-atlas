import * as THREE from 'three';
import { LANDMARKS, DISTRICT_LABELS, APPEARANCES, latLonToXZ } from './config.js';
import { isTouch, prefersCalm } from './device.js';
import { initTips } from './tips.js';
import { buildShareLink } from './share.js';
import { initExplore } from './explore.js';

const setIcon = (el, name) => el.querySelector('use').setAttribute('href', `#i-${name}`);

/**
 * Wires the controls around the model: landmark bar and tour, rides, camera tools,
 * the Scene panel (season, time, weather), sound, sharing, labels and pictures.
 */
export function initUI(ctx) {
  const {
    camera,
    renderer,
    scene,
    controller,
    environment,
    landmarks,
    buildings,
    transit,
    getElevation,
    state,
    stats,
    sound,
    terrain,
    maps,
  } = ctx;

  // Phones, either way up, fold the scene and view tools into one panel
  const compact = window.matchMedia('(max-width: 900px), (max-height: 560px)');
  document.body.classList.toggle('touch', isTouch);
  document.body.dataset.mode = 'model';

  const btnModel = document.getElementById('btn-mode-model');
  const btnWalk = document.getElementById('btn-mode-walk');
  const btnJetpack = document.getElementById('btn-mode-jetpack');
  const btnTourToggle = document.getElementById('btn-tour-toggle');
  const btnTourClose = document.getElementById('btn-tour-close');
  const tourDrawer = document.getElementById('tour-drawer');
  const tourTitle = document.getElementById('tour-title');
  const tourDesc = document.getElementById('tour-desc');
  const tourList = document.getElementById('tour-list');
  const btnTourPrev = document.getElementById('btn-tour-prev');
  const btnTourNext = document.getElementById('btn-tour-next');
  const btnTourAuto = document.getElementById('btn-tour-auto');
  const btnFollowCC = document.getElementById('btn-follow-cablecar');
  const btnFollowFerry = document.getElementById('btn-follow-ferry');
  const followBanner = document.getElementById('follow-banner');
  const followBannerText = document.getElementById('follow-banner-text');
  const btnFollowStop = document.getElementById('btn-follow-stop');

  const btnLabelsToggle = document.getElementById('btn-labels-toggle');
  const labelsLayer = document.getElementById('labels-layer');
  const btnSnapshot = document.getElementById('btn-snapshot');
  const btnHelp = document.getElementById('btn-help');
  const helpModal = document.getElementById('help-modal');
  const btnHelpClose = document.getElementById('btn-help-close');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnView2D3D = document.getElementById('btn-view-2d3d');
  const btnAutoOrbit = document.getElementById('btn-auto-orbit');
  const btnLevelHorizon = document.getElementById('btn-level-horizon');
  const btnResetView = document.getElementById('btn-reset-view');
  const cameraPad = document.getElementById('camera-pad');
  const btnCamPadToggle = document.getElementById('btn-cam-pad-toggle');
  const btnPanCenter = document.getElementById('btn-pan-center');

  const fpHint = document.getElementById('fp-hint');
  const touchControls = document.getElementById('touch-controls');
  const jetpackTouchBtns = document.getElementById('jetpack-touch-btns');
  const landmarkBar = document.getElementById('landmark-bar');

  const compassRing = document.getElementById('compass-ring');
  const compassWidget = document.getElementById('compass-widget');
  const scaleLabel = document.getElementById('scale-label');
  const scaleBarEl = document.getElementById('scale-bar');
  const helpStatsEl = document.getElementById('help-stats');

  if (helpStatsEl && stats) {
    helpStatsEl.textContent =
      `4.5 × 5.1 km of San Francisco. ${stats.buildingsBuilt.toLocaleString()} OpenStreetMap buildings stand around the hand-made landmarks, ` +
      `with ${stats.roads.toLocaleString()} roads, ${stats.piers.toLocaleString()} piers and ${stats.parks.toLocaleString()} parks laid over real elevation.`;
  }

  // Dynamic HUD occlusion rects & zero-overlap right-rail positioning
  let hudOcclusionRects = [];
  let explore = null; // set at the end
  function refreshHudRects() {
    const topRightEl = document.querySelector('.hud-top-right');
    const railEl = document.querySelector('.hud-right-rail');
    if (compact.matches) {
      railEl.style.top = railEl.style.maxHeight = '';
    } else {
      const railTop = Math.max(72, Math.ceil(topRightEl.getBoundingClientRect().bottom + 12));
      const padTop = cameraPad.getBoundingClientRect().top || window.innerHeight;
      railEl.style.top = `${railTop}px`;
      railEl.style.maxHeight = `${Math.max(120, padTop - railTop - 12)}px`;
    }
    const selectors = ['.hud-top-left', '.hud-top-right', '.hud-right-rail', '.hud-camera-pad'];
    const rects = [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    for (const el of [tourDrawer, ...explore?.elements ?? []]) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    hudOcclusionRects = rects;
  }
  window.addEventListener('resize', refreshHudRects);
  if (typeof ResizeObserver !== 'undefined') {
    const topRightObs = document.querySelector('.hud-top-right');
    if (topRightObs) {
      new ResizeObserver(() => refreshHudRects()).observe(topRightObs);
    }
  }

  // Phones keep every tool in the Menu panel. Larger screens have the rides beside the ways to explore,
  // and the less used camera tools in the Camera panel.
  function placeTools() {
    const rail = document.querySelector('.hud-right-rail');
    const put = (home, ...ids) => (compact.matches ? rail : document.getElementById(home)).append(...ids.map((id) => document.getElementById(id)));
    put('ride-group', 'btn-follow-ferry', 'btn-follow-cablecar');
    put('cam-pad-extra', 'btn-auto-orbit', 'btn-level-horizon');
    refreshHudRects();
  }
  placeTools();
  compact.addEventListener('change', placeTools);
  initTips();
  btnLabelsToggle.setAttribute('aria-pressed', String(state.showLabels));
  btnView2D3D.setAttribute('aria-pressed', 'false');
  btnAutoOrbit.setAttribute('aria-pressed', 'false');

  const timeSlider = document.getElementById('time-slider');
  const timeReadout = document.getElementById('time-readout');
  const btnTimePlay = document.getElementById('btn-time-play');
  const btnSpeed = document.getElementById('btn-speed');
  const btnTrafficPlay = document.getElementById('btn-traffic-play');
  const appearanceBtns = document.querySelectorAll('.appearance-btn');
  const btnLiveWeather = document.getElementById('btn-live-weather');
  const weatherIco = document.getElementById('weather-ico');
  const weatherLabel = document.getElementById('weather-label');

  controller.bindTouchControls(
    document.getElementById('joystick-zone'),
    document.getElementById('joystick-knob'),
    document.getElementById('btn-touch-up'),
    document.getElementById('btn-touch-down')
  );

  let activeLandmarkIdx = -1; // -1 = Overview
  let autoTourTimer = null;
  const landmarkPins = [];
  const labelWidth = (text) => text.length * 6.9 + 22; // close enough to keep labels apart
  const barButtons = [];

  const overviewBtn = document.createElement('button');
  overviewBtn.className = 'lm-bar-btn active';
  overviewBtn.textContent = 'Overview';
  overviewBtn.addEventListener('click', () => {
    stopAutoTour();
    activeLandmarkIdx = -1;
    updateActiveBar(-1);
    controller.resetOverview();
  });
  landmarkBar.appendChild(overviewBtn);
  barButtons.push(overviewBtn);

  LANDMARKS.forEach((lm, idx) => {
    const { x, z } = latLonToXZ(lm.lat, lm.lon);
    const baseY = Math.max(0.6, getElevation(x, z));
    const worldPos = new THREE.Vector3(x, baseY + lm.labelHeight, z);

    // Floating 3D Pin (built safely via DOM APIs)
    const pin = document.createElement('div');
    pin.className = 'landmark-pin';
    const tag = document.createElement('div');
    tag.className = 'landmark-pin-tag';
    tag.textContent = lm.name;
    const stem = document.createElement('div');
    stem.className = 'landmark-pin-stem';
    const dot = document.createElement('div');
    dot.className = 'landmark-pin-dot';
    pin.append(tag, stem, dot);
    pin.addEventListener('click', () => {
      goToLandmark(idx);
      explore.close();
      tourDrawer.classList.remove('hidden');
      btnTourToggle.setAttribute('aria-expanded', 'true');
      refreshHudRects();
    });
    labelsLayer.appendChild(pin);
    landmarkPins.push({ el: pin, worldPos, width: labelWidth(lm.name) });

    // Bottom quick-jump bar pill
    const shortName = lm.name.split(' (')[0].split(' &')[0];
    const barBtn = document.createElement('button');
    barBtn.className = 'lm-bar-btn';
    barBtn.textContent = shortName;
    barBtn.addEventListener('click', () => {
      stopAutoTour();
      goToLandmark(idx);
    });
    landmarkBar.appendChild(barBtn);
    barButtons.push(barBtn);

    // Drawer list item (built safely via DOM APIs)
    const item = document.createElement('button');
    item.className = 'tour-item' + (idx === 0 ? ' active' : '');
    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${idx + 1}. ${lm.name}`;
    const metaSpan = document.createElement('span');
    metaSpan.className = 'tour-item-meta';
    metaSpan.textContent = lm.subtitle;
    item.append(titleSpan, metaSpan);
    item.addEventListener('click', () => {
      stopAutoTour();
      goToLandmark(idx);
      showTourList(false);
    });
    tourList.appendChild(item);
  });

  // Zoom-aware secondary 3D building labels around SF City Hall / Civic Center
  DISTRICT_LABELS.forEach((dl) => {
    const { x, z } = latLonToXZ(dl.lat, dl.lon);
    const baseY = Math.max(0.6, getElevation(x, z));
    const worldPos = new THREE.Vector3(x, baseY + dl.labelHeight, z);

    const pin = document.createElement('div');
    pin.className = 'landmark-pin sub-label';
    const tag = document.createElement('div');
    tag.className = 'landmark-pin-tag';
    tag.textContent = dl.name;
    const stem = document.createElement('div');
    stem.className = 'landmark-pin-stem';
    const dot = document.createElement('div');
    dot.className = 'landmark-pin-dot';
    pin.append(tag, stem, dot);
    pin.addEventListener('click', () => {
      stopAutoTour();
      if (controller.getMode() === 'walk' || controller.getMode() === 'jetpack') {
        controller.teleportFP(x, z);
      } else {
        const y = Math.max(1.0, getElevation(x, z));
        const target = new THREE.Vector3(x, y + 18, z);
        const camPos = new THREE.Vector3(
          x + dl.camOffset[0],
          y + dl.camOffset[1],
          z + dl.camOffset[2]
        );
        controller.flyTo(target, camPos, 1.1);
      }
    });
    labelsLayer.appendChild(pin);
    landmarkPins.push({ el: pin, worldPos, isSubLabel: true, maxDist: dl.maxDist ?? 780, width: labelWidth(dl.name) });
  });

  function updateActiveBar(idx) {
    // null means a view that is neither the overview nor a landmark
    barButtons.forEach((btn, i) => {
      const active = idx !== null && i === idx + 1;
      btn.classList.toggle('active', active);
      if (active) btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: prefersCalm ? 'auto' : 'smooth' });
    });
    Array.from(tourList.children).forEach((el, i) => el.classList.toggle('active', i === idx));
  }

  function goToLandmark(idx) {
    activeLandmarkIdx = (idx + LANDMARKS.length) % LANDMARKS.length;
    const lm = LANDMARKS[activeLandmarkIdx];
    tourTitle.textContent = lm.name;
    tourDesc.textContent = lm.desc;
    updateActiveBar(activeLandmarkIdx);

    const { x, z } = latLonToXZ(lm.lat, lm.lon);
    const y = Math.max(1.0, getElevation(x, z));
    if (controller.getMode() === 'walk' || controller.getMode() === 'jetpack') {
      controller.teleportFP(x, z);
    } else {
      const target = new THREE.Vector3(x, y + (lm.aimHeight ?? 22), z);
      const camPos = new THREE.Vector3(
        x + lm.camOffset[0],
        y + lm.camOffset[1],
        z + lm.camOffset[2]
      );
      controller.flyTo(target, camPos, 1.25);
    }
  }

  function stopAutoTour() {
    if (autoTourTimer) {
      clearInterval(autoTourTimer);
      autoTourTimer = null;
      btnTourAuto.textContent = 'Play tour';
    }
  }

  btnTourAuto.addEventListener('click', () => {
    if (autoTourTimer) {
      stopAutoTour();
    } else {
      goToLandmark(activeLandmarkIdx < 0 ? 0 : activeLandmarkIdx);
      btnTourAuto.textContent = 'Stop tour';
      autoTourTimer = setInterval(() => {
        if (document.hidden) return;
        goToLandmark(activeLandmarkIdx + 1);
      }, 6500);
    }
  });

  btnTourPrev.addEventListener('click', () => {
    stopAutoTour();
    goToLandmark(activeLandmarkIdx <= 0 ? LANDMARKS.length - 1 : activeLandmarkIdx - 1);
  });
  btnTourNext.addEventListener('click', () => {
    stopAutoTour();
    goToLandmark(activeLandmarkIdx + 1);
  });

  // On phones the drawer opens as a short card, so the model stays in view. The full list is one tap away.
  const btnTourList = document.getElementById('btn-tour-list');
  function showTourList(open) {
    tourDrawer.classList.toggle('show-list', open);
    btnTourList.setAttribute('aria-expanded', String(open));
    setIcon(btnTourList, open ? 'down' : 'up');
    refreshHudRects();
  }
  btnTourList.addEventListener('click', () => showTourList(!tourDrawer.classList.contains('show-list')));

  btnTourToggle.addEventListener('click', () => {
    showTourList(false);
    const isHidden = tourDrawer.classList.toggle('hidden');
    btnTourToggle.setAttribute('aria-expanded', String(!isHidden));
    if (!isHidden) explore.close();
    if (!isHidden && activeLandmarkIdx < 0) {
      tourTitle.textContent = LANDMARKS[0].name;
      tourDesc.textContent = LANDMARKS[0].desc;
    }
    refreshHudRects();
  });
  function closeTour() {
    tourDrawer.classList.add('hidden');
    btnTourToggle.setAttribute('aria-expanded', 'false');
    refreshHudRects();
  }
  btnTourClose.addEventListener('click', closeTour);

  // Follow Cable Car & Bay Ferry (toggleable active state!)
  let activeFollow = null; // null | 'cablecar' | 'ferry' | 'vehicle'
  btnFollowCC.setAttribute('aria-pressed', 'false');
  btnFollowFerry.setAttribute('aria-pressed', 'false');

  btnFollowCC.addEventListener('click', () => {
    stopAutoTour();
    if (controller.getMode() === 'follow' && activeFollow === 'cablecar') {
      activeFollow = null;
      followBanner.classList.add('hidden');
      controller.setMode('model', { fromFP: true });
      return;
    }
    activeFollow = 'cablecar';
    followBannerText.textContent = 'Riding the Powell–Hyde cable car';
    followBanner.classList.remove('hidden');
    controller.setMode('follow', {
      target: transit.cableCar,
      offset: new THREE.Vector3(0, 14, -30),
    });
  });

  btnFollowFerry.addEventListener('click', () => {
    stopAutoTour();
    if (controller.getMode() === 'follow' && activeFollow === 'ferry') {
      activeFollow = null;
      followBanner.classList.add('hidden');
      controller.setMode('model', { fromFP: true });
      return;
    }
    activeFollow = 'ferry';
    followBannerText.textContent = 'Following the bay ferry';
    followBanner.classList.remove('hidden');
    controller.setMode('follow', {
      target: transit.ferry,
      offset: new THREE.Vector3(18, 22, -56),
    });
  });

  function endRide() {
    activeFollow = null;
    followBanner.classList.add('hidden');
    controller.setMode('model', { fromFP: true });
  }
  btnFollowStop.addEventListener('click', endRide);

  /** Rides along with any vehicle picked in the model (explore.js). */
  function startRide(vehicle) {
    stopAutoTour();
    activeFollow = 'vehicle';
    followBannerText.textContent = vehicle.banner;
    followBanner.classList.remove('hidden');
    controller.setMode('follow', { target: vehicle.object, offset: new THREE.Vector3(...vehicle.offset) });
  }

  // Mode buttons
  btnModel.addEventListener('click', () => {
    stopAutoTour();
    activeFollow = null;
    followBanner.classList.add('hidden');
    controller.setMode('model', { fromFP: controller.getMode() !== 'model' });
  });
  btnWalk.addEventListener('click', () => {
    stopAutoTour();
    activeFollow = null;
    followBanner.classList.add('hidden');
    controller.setMode('walk', { dropToTarget: controller.getMode() === 'model' });
  });
  btnJetpack.addEventListener('click', () => {
    stopAutoTour();
    activeFollow = null;
    followBanner.classList.add('hidden');
    controller.setMode('jetpack', { dropToTarget: controller.getMode() === 'model' });
  });

  let hintTimer = null;
  controller.onModeChange((mode) => {
    if (mode !== 'follow') activeFollow = null;
    const isRidingCC = mode === 'follow' && activeFollow === 'cablecar';
    const isRidingFerry = mode === 'follow' && activeFollow === 'ferry';

    btnModel.classList.toggle('active', mode === 'model');
    btnWalk.classList.toggle('active', mode === 'walk');
    btnJetpack.classList.toggle('active', mode === 'jetpack');
    btnFollowCC.classList.toggle('active', isRidingCC);
    btnFollowCC.setAttribute('aria-pressed', String(isRidingCC));
    btnFollowFerry.classList.toggle('active', isRidingFerry);
    btnFollowFerry.setAttribute('aria-pressed', String(isRidingFerry));

    const isFP = mode === 'walk' || mode === 'jetpack';
    document.body.dataset.mode = mode;
    themeNote.classList.add('hidden');
    fpHint.classList.toggle('hidden', !isFP);
    clearTimeout(hintTimer);
    if (isFP && isTouch) hintTimer = setTimeout(() => fpHint.classList.add('hidden'), 6000);
    if (mode !== 'model') setScenePanel(false);
    if (mode !== 'model' && compact.matches) {
      explore.close();
      tourDrawer.classList.add('hidden');
      btnTourToggle.setAttribute('aria-expanded', 'false');
    }
    touchControls.classList.toggle('hidden', !isFP || !isTouch);
    jetpackTouchBtns.classList.toggle('hidden', mode !== 'jetpack');
    if (mode !== 'follow') followBanner.classList.add('hidden');
  });

  btnZoomIn.addEventListener('click', () => controller.zoomStep(0.8));
  btnZoomOut.addEventListener('click', () => controller.zoomStep(1.24));

  // Hand button: dragging slides the land instead of turning it
  const btnGrab = document.getElementById('btn-grab');
  btnGrab.addEventListener('click', () => {
    stopAutoTour();
    const on = controller.toggleGrab();
    if (isTouch) say(on ? 'One finger slides the map, two turn it' : 'One finger turns the model, two slide it');
    else say(on ? 'Drag to slide the map, right-drag to turn it' : 'Drag to turn the model, right-drag to slide it');
    setScenePanel(false);
  });
  controller.onGrabChange((on) => {
    btnGrab.classList.toggle('active', on);
    btnGrab.setAttribute('aria-pressed', String(on));
  });

  // Extra Right-Rail Camera Buttons (2D/3D, Auto-Orbit, Level Horizon, Reset Overview)
  btnView2D3D.addEventListener('click', () => {
    stopAutoTour();
    controller.toggle2D3D();
  });
  controller.on2DChange((is2D) => {
    document.getElementById('view-2d3d-text').textContent = is2D ? '3D' : '2D';
    btnView2D3D.classList.toggle('active', is2D);
    btnView2D3D.setAttribute('aria-pressed', String(is2D));
  });

  btnAutoOrbit.addEventListener('click', () => {
    stopAutoTour();
    controller.toggleAutoOrbit();
  });
  controller.onAutoOrbitChange((on) => {
    btnAutoOrbit.classList.toggle('active', on);
    btnAutoOrbit.setAttribute('aria-pressed', String(on));
  });

  btnLevelHorizon.addEventListener('click', () => {
    stopAutoTour();
    controller.levelHorizon();
  });

  const doResetOverview = () => {
    stopAutoTour();
    activeLandmarkIdx = -1;
    updateActiveBar(-1);
    controller.resetOverview();
  };
  btnResetView.addEventListener('click', doResetOverview);
  btnPanCenter.addEventListener('click', doResetOverview);

  // Expanded Bottom-Right Camera Control Pad (Collapse/Expand + Press-and-Hold + Click Nudge)
  btnCamPadToggle.addEventListener('click', () => {
    const collapsed = cameraPad.classList.toggle('collapsed');
    setIcon(btnCamPadToggle, collapsed ? 'up' : 'down');
    btnCamPadToggle.setAttribute('aria-expanded', String(!collapsed));
    refreshHudRects();
  });

  const holdBindings = [
    ['btn-pan-up', 'panUp'],
    ['btn-pan-down', 'panDown'],
    ['btn-pan-left', 'panLeft'],
    ['btn-pan-right', 'panRight'],
    ['btn-rot-left', 'rotateLeft'],
    ['btn-rot-right', 'rotateRight'],
    ['btn-tilt-up', 'tiltUp'],
    ['btn-tilt-down', 'tiltDown'],
  ];

  for (const [elId, action] of holdBindings) {
    const el = document.getElementById(elId);
    if (!el) continue;
    let downAt = 0;
    const startHold = (e) => {
      e.preventDefault();
      stopAutoTour();
      downAt = performance.now();
      el.classList.add('holding');
      controller.setContinuousInput(action, true);
    };
    const endHold = () => {
      if (!el.classList.contains('holding')) return;
      el.classList.remove('holding');
      controller.setContinuousInput(action, false);
      if (performance.now() - downAt < 180) {
        controller.nudgeCamera(action);
      }
    };
    el.addEventListener('pointerdown', startHold);
    el.addEventListener('pointerup', endHold);
    el.addEventListener('pointerleave', endHold);
    el.addEventListener('pointercancel', endHold);
  }

  // Camera Bookmarks (3 slots persisted in localStorage)
  const BM_KEY = 'sf_diorama_bookmarks_v1';
  let bookmarks = [null, null, null];
  try {
    const raw = JSON.parse(localStorage.getItem(BM_KEY) || 'null');
    if (Array.isArray(raw) && raw.length === 3) bookmarks = raw;
  } catch { /* ignore storage errors */ }

  const bmBtns = [
    document.getElementById('btn-bm-1'),
    document.getElementById('btn-bm-2'),
    document.getElementById('btn-bm-3'),
  ];

  function refreshBookmarksUI() {
    bmBtns.forEach((btn, idx) => {
      const saved = Boolean(bookmarks[idx]);
      btn.classList.toggle('saved', saved);
      btn.textContent = `${idx + 1}`;
      btn.title = saved
        ? `Jump to Bookmark ${idx + 1} · Shift+Click to overwrite · Right-click to clear`
        : `Save current view to Bookmark ${idx + 1}`;
    });
  }

  function persistBookmarks() {
    try { localStorage.setItem(BM_KEY, JSON.stringify(bookmarks)); } catch { /* ignore */ }
    refreshBookmarksUI();
  }

  bmBtns.forEach((btn, idx) => {
    btn.addEventListener('click', (e) => {
      stopAutoTour();
      if (!bookmarks[idx] || e.shiftKey) {
        bookmarks[idx] = controller.getCameraSnapshot();
        persistBookmarks();
      } else {
        controller.restoreCameraSnapshot(bookmarks[idx]);
      }
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      bookmarks[idx] = null;
      persistBookmarks();
    });
  });
  refreshBookmarksUI();

  btnLabelsToggle.addEventListener('click', () => {
    state.showLabels = !state.showLabels;
    btnLabelsToggle.classList.toggle('active', state.showLabels);
    btnLabelsToggle.setAttribute('aria-pressed', String(state.showLabels));
    labelsLayer.classList.toggle('hidden', !state.showLabels);
  });

  let liveWeatherActive = false;
  let liveWeatherTimer = null;

  let appearance = 'normal';
  const themeNote = document.getElementById('theme-note');
  document.getElementById('btn-theme-note-close').addEventListener('click', () => themeNote.classList.add('hidden'));

  function setAppearance(id) {
    appearance = id;
    const { name, note } = APPEARANCES[id];
    document.getElementById('theme-note-name').textContent = `${name}.`;
    document.getElementById('theme-note-text').textContent = note ?? '';
    themeNote.classList.toggle('hidden', !note);
    appearanceBtns.forEach((b) => b.classList.toggle('active', b.dataset.appearance === id));
    environment.setAppearance(id);
    landmarks.setAppearance?.(id);
    buildings.setAppearance?.(id);
    transit.setAppearance?.(id);
  }

  function setHour(hour) {
    state.timeHours = hour;
    timeSlider.value = hour.toFixed(2);
    timeReadout.textContent = formatTime(hour);
  }

  appearanceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.appearance;
      setAppearance(id);
      const { defaultHour, view } = APPEARANCES[id];
      if (!liveWeatherActive) setHour(defaultHour);
      // Show the season's main sight. People who are walking, flying or riding stay where they are
      if (controller.getMode() !== 'model') return;
      if (!view) {
        doResetOverview();
        return;
      }
      stopAutoTour();
      activeLandmarkIdx = -1;
      updateActiveBar(null);
      controller.showView(view);
    });
  });

  function mapWMOCode(code, visibilityM) {
    if (code >= 95) return { ico: 'storm', cond: 'Thunderstorm', rain: 1.0, fog: 0.35, overcast: true };
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { ico: 'rain', cond: 'Rain', rain: 0.85, fog: 0.25, overcast: true };
    if (code >= 51 && code <= 57) return { ico: 'rain', cond: 'Drizzle', rain: 0.42, fog: 0.22, overcast: true };
    if (code === 45 || code === 48 || (typeof visibilityM === 'number' && visibilityM < 2500)) {
      return { ico: 'fog', cond: 'Fog', rain: 0.0, fog: 0.65, overcast: true };
    }
    if (code === 3) return { ico: 'cloud', cond: 'Overcast', rain: 0.0, fog: 0.12, overcast: true };
    if (code === 2) return { ico: 'partly', cond: 'Partly Cloudy', rain: 0.0, fog: 0.04, overcast: false };
    if (code === 1) return { ico: 'partly', cond: 'Mostly Clear', rain: 0.0, fog: 0.0, overcast: false };
    return { ico: 'sun', cond: 'Clear', rain: 0.0, fog: 0.0, overcast: false };
  }

  function getSFDecimalHour() {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Los_Angeles',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const hh = Number(parts.find((p) => p.type === 'hour')?.value || 12) % 24;
      const mm = Number(parts.find((p) => p.type === 'minute')?.value || 0);
      return hh + mm / 60;
    } catch {
      return state.timeHours;
    }
  }

  async function fetchLiveSFWeather() {
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=37.7955&longitude=-122.3937&current=temperature_2m,relative_humidity_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation,visibility&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FLos_Angeles';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const cur = data?.current || {};
      const tempF = Math.round(cur.temperature_2m ?? 60);
      const cloudCover = THREE.MathUtils.clamp((cur.cloud_cover ?? 25) / 100, 0, 1);
      const windSpeedMph = cur.wind_speed_10m ?? 10;
      const info = mapWMOCode(cur.weather_code ?? 0, cur.visibility);

      environment.setLiveWeather({
        cloudCover,
        rainIntensity: info.rain || ((cur.precipitation ?? 0) > 0 ? 0.55 : 0),
        fogOpacity: info.fog,
        windSpeedMph,
        isOvercast: info.overcast || cloudCover > 0.78,
        tempF,
        condition: info.cond,
      });

      const sfHour = getSFDecimalHour();
      state.timePlaying = false;
      setIcon(btnTimePlay, 'play');
      setHour(sfHour);

      setIcon(weatherIco, info.ico);
      if (weatherLabel) weatherLabel.textContent = `${tempF}°F, ${info.cond.toLowerCase()}`;
      if (btnLiveWeather) {
        btnLiveWeather.title = `San Francisco now: ${tempF}°F, ${info.cond.toLowerCase()}, wind ${Math.round(windSpeedMph)} mph`;
      }
      refreshHudRects();
    } catch {
      setIcon(weatherIco, 'partly');
      if (weatherLabel) weatherLabel.textContent = 'Weather unavailable';
      refreshHudRects();
    }
  }

  if (btnLiveWeather) {
    btnLiveWeather.addEventListener('click', () => {
      liveWeatherActive = !liveWeatherActive;
      btnLiveWeather.classList.toggle('active', liveWeatherActive);
      btnLiveWeather.setAttribute('aria-pressed', String(liveWeatherActive));
      if (liveWeatherActive) {
        if (weatherLabel) weatherLabel.textContent = 'Loading…';
        fetchLiveSFWeather();
        liveWeatherTimer = setInterval(fetchLiveSFWeather, 10 * 60 * 1000);
      } else {
        if (liveWeatherTimer) {
          clearInterval(liveWeatherTimer);
          liveWeatherTimer = null;
        }
        environment.setLiveWeather(null);
        setIcon(weatherIco, 'partly');
        if (weatherLabel) weatherLabel.textContent = 'Live weather';
        btnLiveWeather.title = "Match San Francisco's weather and time right now";
        refreshHudRects();
      }
    });
  }

  function formatTime(h) {
    const wrapped = ((h % 24) + 24) % 24;
    const hrs = Math.floor(wrapped);
    const mins = Math.floor((wrapped - hrs) * 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  timeSlider.addEventListener('input', () => {
    state.timeHours = parseFloat(timeSlider.value);
    timeReadout.textContent = formatTime(state.timeHours);
  });

  const toggleTimePlay = () => {
    state.timePlaying = !state.timePlaying;
    setIcon(btnTimePlay, state.timePlaying ? 'pause' : 'play');
  };
  btnTimePlay.addEventListener('click', toggleTimePlay);

  const speeds = [1, 2, 4];
  let speedIdx = 0;
  btnSpeed.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    state.timeSpeed = speeds[speedIdx];
    btnSpeed.textContent = `${state.timeSpeed}×`;
  });

  const toggleTraffic = () => {
    state.trafficPlaying = !state.trafficPlaying;
    btnTrafficPlay.setAttribute('aria-label', state.trafficPlaying ? 'Pause traffic and people' : 'Resume traffic and people');
    setIcon(btnTrafficPlay, state.trafficPlaying ? 'pause' : 'play');
  };
  btnTrafficPlay.addEventListener('click', toggleTraffic);

  compassWidget.addEventListener('click', () => controller.resetNorth());

  btnSnapshot.addEventListener('click', () => {
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `san-francisco-diorama-${formatTime(state.timeHours).replace(':', '')}.png`;
    a.click();
  });

  // Menu panel (phones)
  const scenePanel = document.getElementById('scene-panel');
  const btnScene = document.getElementById('btn-scene');
  function setScenePanel(open) {
    scenePanel.classList.toggle('open', open);
    if (open) explore.close();
    btnScene.setAttribute('aria-expanded', String(open));
    if (open) {
      tourDrawer.classList.add('hidden');
      btnTourToggle.setAttribute('aria-expanded', 'false');
    }
    refreshHudRects();
  }
  const sceneTabs = document.querySelectorAll('.scene-tab');
  sceneTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      scenePanel.dataset.tab = tab.dataset.tab;
      scenePanel.scrollTop = 0;
      sceneTabs.forEach((t) => {
        t.classList.toggle('active', t === tab);
        t.setAttribute('aria-pressed', String(t === tab));
      });
    });
  });
  btnScene.addEventListener('click', () => setScenePanel(!scenePanel.classList.contains('open')));
  document.getElementById('btn-scene-close').addEventListener('click', () => setScenePanel(false));
  btnTourToggle.addEventListener('click', () => setScenePanel(false));
  renderer.domElement.addEventListener('pointerdown', () => setScenePanel(false));
  compact.addEventListener('change', () => setScenePanel(false));

  // Short confirmations
  const toast = document.getElementById('toast');
  let toastTimer = null;
  function say(message) {
    toast.textContent = message;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('on'), 2600);
  }

  // First visit to any city: how to move the camera. It goes at the first touch, scroll or key, or after a while.
  const VIEW_HINT_KEY = 'little-blue-atlas-view-hint';
  function showViewHint() {
    try { if (localStorage.getItem(VIEW_HINT_KEY)) return; } catch { /* storage blocked: show it anyway */ }
    if (controller.getMode() !== 'model' || !themeNote.classList.contains('hidden')) return; // that note sits in the same spot
    const viewHint = document.getElementById('view-hint');
    const events = ['pointerdown', 'wheel', 'keydown'];
    const hide = () => {
      viewHint.classList.remove('on');
      clearTimeout(timer);
      events.forEach((type) => window.removeEventListener(type, dismiss, true));
    };
    const dismiss = () => {
      hide();
      try { localStorage.setItem(VIEW_HINT_KEY, 'seen'); } catch { /* ignore */ }
    };
    const timer = setTimeout(hide, 15000);
    events.forEach((type) => window.addEventListener(type, dismiss, { capture: true, passive: true }));
    viewHint.classList.add('on');
  }

  document.getElementById('btn-share').addEventListener('click', async () => {
    const url = buildShareLink({ camera: controller.getCameraSnapshot(), hour: state.timeHours, appearance });
    window.history.replaceState(null, '', url);
    if (isTouch && navigator.share) {
      navigator.share({ title: 'San Francisco in 3D', url }).catch(() => { /* closed without sharing */ });
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      say('Link to this view copied');
    } catch {
      say('Copy the link from the address bar');
    }
  });

  const btnSound = document.getElementById('btn-sound');
  btnSound.addEventListener('click', () => {
    const on = sound.toggle();
    btnSound.classList.toggle('active', on);
    btnSound.setAttribute('aria-pressed', String(on));
    setIcon(btnSound, on ? 'sound' : 'mute');
  });

  function applySharedView({ camera: view, hour, appearance: season }) {
    if (season) setAppearance(season);
    if (hour !== null) setHour(hour);
    else if (season) setHour(APPEARANCES[season].defaultHour);
    if (view) {
      controller.restoreCameraSnapshot(view, 0.01);
      updateActiveBar(null);
    }
  }

  btnHelp.addEventListener('click', () => helpModal.classList.remove('hidden'));
  btnHelpClose.addEventListener('click', () => helpModal.classList.add('hidden'));
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) helpModal.classList.add('hidden');
  });

  // Space in the model view: hold it to grab the land, tap it to pause traffic.
  // A button reached with the keyboard keeps the key. One that was only clicked gives it back.
  let spaceDownAt = null;
  let clicked = null;
  function usesSpace(el) {
    if (!el?.closest?.('button, a')) return false;
    if (el !== clicked) return true;
    el.blur();
    return false;
  }
  window.addEventListener('pointerdown', (e) => (clicked = e.target.closest?.('button, a')), true);
  window.addEventListener('focusout', () => (clicked = null));
  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || spaceDownAt === null) return;
    const dragged = controller.holdGrab(false);
    if (!dragged && e.timeStamp - spaceDownAt < 400) toggleTraffic();
    spaceDownAt = null;
  });

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'KeyG') {
      stopAutoTour();
      controller.setMode('walk', { dropToTarget: controller.getMode() === 'model' });
    } else if (e.code === 'KeyJ') {
      stopAutoTour();
      controller.setMode('jetpack', { dropToTarget: controller.getMode() === 'model' });
    } else if (e.code === 'KeyT') {
      toggleTimePlay();
    } else if (e.key === '/') {
      e.preventDefault();
      explore.openSearch();
    } else if (e.code === 'Space' && controller.getMode() !== 'jetpack' && !usesSpace(e.target)) {
      e.preventDefault();
      if (controller.getMode() !== 'model') toggleTraffic();
      else if (!e.repeat) {
        spaceDownAt = e.timeStamp;
        controller.holdGrab(true);
      }
    } else if (e.code === 'Escape') {
      stopAutoTour();
      helpModal.classList.add('hidden');
      themeNote.classList.add('hidden');
      setScenePanel(false);
      explore.close();
      followBanner.classList.add('hidden');
      if (controller.getMode() !== 'model') {
        controller.setMode('model', { fromFP: true });
      }
    } else if (e.key === '+' || e.key === '=') {
      controller.zoomStep(0.84);
    } else if (e.key === '-' || e.key === '_') {
      controller.zoomStep(1.18);
    }
  });

  const NICE_SCALES = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  const projVec = new THREE.Vector3();
  refreshHudRects();

  explore = initExplore({
    camera, scene, renderer, controller, transit, buildings, landmarks, terrain, ...maps, getElevation, goToLandmark, startRide, endRide, say,
    beforeOpen() {
      closeTour();
      setScenePanel(false);
    },
    onLayout: refreshHudRects,
  });

  function updateHUD() {
    explore.update();
    if (state.timePlaying) {
      timeSlider.value = state.timeHours.toFixed(2);
      timeReadout.textContent = formatTime(state.timeHours);
    }

    const azDeg = THREE.MathUtils.radToDeg(controller.getAzimuthRad());
    compassRing.style.transform = `rotate(${-azDeg}deg)`;

    // Accurate FOV-projected dynamic scale bar snapped to nice cartographic steps
    const dist = controller.getApproxDistance();
    const fovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
    const metersPerPx = (2 * dist * Math.tan(fovRad)) / Math.max(1, window.innerHeight);
    let chosenMeters = NICE_SCALES[0];
    for (let i = 0; i < NICE_SCALES.length; i++) {
      if (NICE_SCALES[i] / Math.max(1e-4, metersPerPx) <= 110) {
        chosenMeters = NICE_SCALES[i];
      } else {
        break;
      }
    }
    const barPx = THREE.MathUtils.clamp(Math.round(chosenMeters / Math.max(1e-4, metersPerPx)), 36, 110);
    scaleLabel.textContent = chosenMeters >= 1000 ? `${(chosenMeters / 1000).toFixed(chosenMeters % 1000 === 0 ? 0 : 1)} km` : `${chosenMeters} m`;
    if (scaleBarEl) scaleBarEl.style.width = `${barPx}px`;

    const showLabelsNow = state.showLabels && controller.getMode() === 'model' && followBanner.classList.contains('hidden');
    if (!showLabelsNow) {
      for (const item of landmarkPins) item.el.style.display = 'none';
    } else {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const pad = 8;
      const visiblePins = [];
      for (const item of landmarkPins) {
        const dist3D = camera.position.distanceTo(item.worldPos);
        if (item.isSubLabel) {
          if (dist3D < 45 || dist3D > item.maxDist) {
            item.el.style.display = 'none';
            continue;
          }
        } else if (dist3D < 65) {
          item.el.style.display = 'none';
          continue;
        }
        projVec.copy(item.worldPos).project(camera);
        const visible = projVec.z < 1 && projVec.x > -1.02 && projVec.x < 1.02 && projVec.y > -1.02 && projVec.y < 1.02;
        if (!visible) {
          item.el.style.display = 'none';
          continue;
        }
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        const reach = item.width / 2;
        let occluded = false;
        for (let i = 0; i < hudOcclusionRects.length; i++) {
          const r = hudOcclusionRects[i];
          if (sx >= r.left - reach && sx <= r.right + reach && sy >= r.top - pad && sy - 40 <= r.bottom) {
            occluded = true;
            break;
          }
        }
        if (occluded) {
          item.el.style.display = 'none';
          continue;
        }
        const opacity = item.isSubLabel
          ? THREE.MathUtils.clamp((item.maxDist - dist3D) / 180, 0, 1) *
            THREE.MathUtils.clamp((dist3D - 45) / 55, 0.25, 1)
          : THREE.MathUtils.clamp((dist3D - 65) / 80, 0.2, 1.0);
        visiblePins.push({ item, sx, sy, opacity });
      }
      // Keep labels apart: nudge one down where there is room, otherwise leave it out until the camera is closer
      visiblePins.sort((a, b) => a.sy - b.sy);
      const placed = [];
      const maxNudge = compact.matches ? 0 : 60;
      for (const cur of visiblePins) {
        const top = cur.sy;
        const gap = cur.item.isSubLabel ? 24 : 28;
        const clash = () => placed.find((p) =>
          Math.abs(cur.sx - p.sx) < (cur.item.width + p.item.width) / 2 && Math.abs(cur.sy - p.sy) < gap);
        // The extra pixel matters: landing exactly on the gap can round to a clash with the same label, forever
        for (let hit = clash(); hit && cur.sy - top <= maxNudge; hit = clash()) cur.sy = hit.sy + gap + 1;
        const cutOff = compact.matches && (cur.sx < cur.item.width / 2 || cur.sx > w - cur.item.width / 2);
        if (cutOff || cur.sy - top > maxNudge) {
          cur.item.el.style.display = 'none';
          continue;
        }
        placed.push(cur);
        cur.item.el.style.display = 'flex';
        cur.item.el.style.left = `${cur.sx}px`;
        cur.item.el.style.top = `${cur.sy}px`;
        cur.item.el.style.opacity = cur.opacity.toFixed(2);
      }
    }
  }

  return { updateHUD, applySharedView, showViewHint };
}
