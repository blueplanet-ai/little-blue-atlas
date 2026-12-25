import * as THREE from 'three';
import { LANDMARKS, DISTRICT_LABELS, APPEARANCES, latLonToXZ } from './config.js';

/**
 * Wires the museum-style light HUD, bottom one-click Landmark Jump Bar,
 * Story Tour Drawer, Follow Cable Car / Bay Ferry, right zoom/compass rail,
 * seasons, 24h daylight slider, floating 3D pins, and PNG snapshot.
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
  } = ctx;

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
      `3.6 × 4.2 km San Francisco architectural diorama built from ${stats.buildingsTotal.toLocaleString()} real OpenStreetMap buildings ` +
      `(${stats.buildingsBuilt.toLocaleString()} rendered around hand-crafted hero landmarks), ${stats.roads.toLocaleString()} roads, ` +
      `${stats.piers.toLocaleString()} piers, and ${stats.parks.toLocaleString()} parks draped over Mapzen / USGS SRTM Terrarium elevation data.`;
  }

  // Dynamic HUD occlusion rects & zero-overlap right-rail positioning
  let hudOcclusionRects = [];
  function refreshHudRects() {
    const topRightEl = document.querySelector('.hud-top-right');
    const railEl = document.querySelector('.hud-right-rail');
    if (topRightEl && railEl) {
      const tr = topRightEl.getBoundingClientRect();
      const railTop = Math.max(72, Math.ceil(tr.bottom + 12));
      railEl.style.top = `${railTop}px`;
      railEl.style.maxHeight = `calc(100vh - ${railTop + 122}px)`;
    }
    const selectors = ['.hud-top-left', '.hud-top-right', '.hud-right-rail', '.hud-camera-pad'];
    const rects = [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    if (tourDrawer && !tourDrawer.classList.contains('hidden')) {
      const r = tourDrawer.getBoundingClientRect();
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

  // Auto-collapse Camera Pad on narrow viewports so it doesn't crowd the bottom bar
  if (window.innerWidth <= 900) {
    cameraPad.classList.add('collapsed');
    btnCamPadToggle.textContent = '▴';
    btnCamPadToggle.setAttribute('aria-expanded', 'false');
  } else {
    btnCamPadToggle.setAttribute('aria-expanded', 'true');
  }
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
  const barButtons = [];

  // Bottom bar: Overview button first (matching Suwon Hwaseong's 전경 / Seoul Station's Overview)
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
      tourDrawer.classList.remove('hidden');
      btnTourToggle.setAttribute('aria-expanded', 'true');
      refreshHudRects();
    });
    labelsLayer.appendChild(pin);
    landmarkPins.push({ el: pin, worldPos });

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
        controller.teleportFP(x + 28, z + 28);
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
    landmarkPins.push({ el: pin, worldPos, isSubLabel: true, maxDist: dl.maxDist ?? 780 });
  });

  function updateActiveBar(idx) {
    barButtons.forEach((btn, i) => btn.classList.toggle('active', i === idx + 1));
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
      controller.teleportFP(x + 28, z + 28);
    } else {
      const target = new THREE.Vector3(x, y + 22, z);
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
      btnTourAuto.textContent = '▶ Auto Tour';
    }
  }

  btnTourAuto.addEventListener('click', () => {
    if (autoTourTimer) {
      stopAutoTour();
    } else {
      goToLandmark(activeLandmarkIdx < 0 ? 0 : activeLandmarkIdx);
      btnTourAuto.textContent = '❚❚ Stop Tour';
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

  btnTourToggle.addEventListener('click', () => {
    const isHidden = tourDrawer.classList.toggle('hidden');
    btnTourToggle.setAttribute('aria-expanded', String(!isHidden));
    if (!isHidden && activeLandmarkIdx < 0) {
      tourTitle.textContent = LANDMARKS[0].name;
      tourDesc.textContent = LANDMARKS[0].desc;
    }
    refreshHudRects();
  });
  btnTourClose.addEventListener('click', () => {
    tourDrawer.classList.add('hidden');
    btnTourToggle.setAttribute('aria-expanded', 'false');
    refreshHudRects();
  });

  // Follow Cable Car & Bay Ferry (toggleable active state!)
  let activeFollow = null; // null | 'cablecar' | 'ferry'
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
    followBannerText.textContent = 'Riding Powell–Hyde Cable Car';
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
    followBannerText.textContent = 'Following San Francisco Bay Ferry';
    followBanner.classList.remove('hidden');
    controller.setMode('follow', {
      target: transit.ferry,
      offset: new THREE.Vector3(18, 22, -56),
    });
  });

  btnFollowStop.addEventListener('click', () => {
    activeFollow = null;
    followBanner.classList.add('hidden');
    controller.setMode('model', { fromFP: true });
  });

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
    fpHint.classList.toggle('hidden', !isFP);
    touchControls.classList.toggle('hidden', !isFP);
    jetpackTouchBtns.classList.toggle('hidden', mode !== 'jetpack');
    document.querySelectorAll('.jetpack-only').forEach((el) => {
      el.style.display = mode === 'jetpack' ? 'inline' : 'none';
    });
    if (mode !== 'follow') followBanner.classList.add('hidden');
  });

  btnZoomIn.addEventListener('click', () => controller.zoomStep(0.8));
  btnZoomOut.addEventListener('click', () => controller.zoomStep(1.24));

  // Extra Right-Rail Camera Buttons (2D/3D, Auto-Orbit, Level Horizon, Reset Overview)
  btnView2D3D.addEventListener('click', () => {
    stopAutoTour();
    controller.toggle2D3D();
  });
  controller.on2DChange((is2D) => {
    btnView2D3D.textContent = is2D ? '3D' : '2D';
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
    btnCamPadToggle.textContent = collapsed ? '▴' : '▾';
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
      btn.textContent = saved ? `★${idx + 1}` : `${idx + 1}`;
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

  appearanceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.appearance;
      appearanceBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      environment.setAppearance(id);
      if (landmarks?.setAppearance) landmarks.setAppearance(id);
      if (buildings?.setAppearance) buildings.setAppearance(id);
      const app = APPEARANCES[id];
      if (app && app.defaultHour !== null && !liveWeatherActive) {
        state.timeHours = app.defaultHour;
        timeSlider.value = app.defaultHour.toFixed(2);
        timeReadout.textContent = formatTime(app.defaultHour);
      }
    });
  });

  function mapWMOCode(code, visibilityM) {
    if (code >= 95) return { ico: '⛈', cond: 'Thunderstorm', rain: 1.0, fog: 0.35, overcast: true };
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { ico: '🌧', cond: 'Rain', rain: 0.85, fog: 0.25, overcast: true };
    if (code >= 51 && code <= 57) return { ico: '🌦', cond: 'Drizzle', rain: 0.42, fog: 0.22, overcast: true };
    if (code === 45 || code === 48 || (typeof visibilityM === 'number' && visibilityM < 2500)) {
      return { ico: '🌫', cond: 'Karl Fog', rain: 0.0, fog: 0.65, overcast: true };
    }
    if (code === 3) return { ico: '☁️', cond: 'Overcast', rain: 0.0, fog: 0.12, overcast: true };
    if (code === 2) return { ico: '⛅', cond: 'Partly Cloudy', rain: 0.0, fog: 0.04, overcast: false };
    if (code === 1) return { ico: '🌤', cond: 'Mostly Clear', rain: 0.0, fog: 0.0, overcast: false };
    return { ico: '☀️', cond: 'Clear', rain: 0.0, fog: 0.0, overcast: false };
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
      state.timeHours = sfHour;
      state.timePlaying = false;
      btnTimePlay.textContent = '▶';
      timeSlider.value = sfHour.toFixed(2);
      timeReadout.textContent = formatTime(sfHour);

      if (weatherIco) weatherIco.textContent = info.ico;
      if (weatherLabel) weatherLabel.textContent = `${tempF}°F · Live`;
      if (btnLiveWeather) {
        btnLiveWeather.title = `${tempF}°F · ${info.cond} · Wind ${Math.round(windSpeedMph)} mph · Clouds ${Math.round(cloudCover * 100)}% · Live SF`;
      }
      refreshHudRects();
    } catch {
      if (weatherIco) weatherIco.textContent = '⛅';
      if (weatherLabel) weatherLabel.textContent = 'Offline';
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
        if (weatherIco) weatherIco.textContent = '⛅';
        if (weatherLabel) weatherLabel.textContent = 'Live SF';
        btnLiveWeather.title = 'Sync Live San Francisco Weather & Local Time (Open-Meteo)';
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
    btnTimePlay.textContent = state.timePlaying ? '❚❚' : '▶';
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
    btnTrafficPlay.classList.toggle('active', state.trafficPlaying);
    btnTrafficPlay.textContent = state.trafficPlaying ? '▶' : '❚❚';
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

  btnHelp.addEventListener('click', () => helpModal.classList.remove('hidden'));
  btnHelpClose.addEventListener('click', () => helpModal.classList.add('hidden'));
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) helpModal.classList.add('hidden');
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
    } else if (e.code === 'Space' && controller.getMode() !== 'jetpack' && tag !== 'BUTTON' && tag !== 'A') {
      e.preventDefault();
      toggleTraffic();
    } else if (e.code === 'Escape') {
      stopAutoTour();
      helpModal.classList.add('hidden');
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

  function updateHUD() {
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
        let occluded = false;
        for (let i = 0; i < hudOcclusionRects.length; i++) {
          const r = hudOcclusionRects[i];
          if (sx >= r.left - pad && sx <= r.right + pad && sy >= r.top - pad && sy <= r.bottom + pad) {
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
      // 2D vertical de-overlap pass so overview/district labels never stack directly on top of each other
      visiblePins.sort((a, b) => a.sy - b.sy);
      for (let i = 0; i < visiblePins.length; i++) {
        const cur = visiblePins[i];
        const minGap = cur.item.isSubLabel ? 22 : 26;
        const step = cur.item.isSubLabel ? 24 : 28;
        for (let j = 0; j < i; j++) {
          const prev = visiblePins[j];
          if (Math.abs(cur.sx - prev.sx) < 95 && Math.abs(cur.sy - prev.sy) < minGap) {
            cur.sy = prev.sy + step;
          }
        }
        cur.item.el.style.display = 'flex';
        cur.item.el.style.left = `${cur.sx}px`;
        cur.item.el.style.top = `${cur.sy}px`;
        cur.item.el.style.opacity = cur.opacity.toFixed(2);
      }
    }
  }

  return { updateHUD };
}
