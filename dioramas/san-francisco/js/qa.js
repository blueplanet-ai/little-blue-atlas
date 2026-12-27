import * as THREE from 'three';
import { DEFAULT_CAMERA, APPEARANCES, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/**
 * Built-in Visual QA Harness (?qa=1 or ?qa=1&shot=embarcadero&clean=1&hour=22.5&season=fog):
 * - 6 deterministic diagnostic camera angles (Overview, Embarcadero/Ferry Plaza,
 *   Market & FiDi, Chinatown/Columbus, Bay Bridge East Edge, Slab Perimeter Corner)
 * - Extra named verification shots (lombard, pier39)
 * - Toggleable Slab-Perimeter & Grounding Wireframe Debug Overlay
 * - One-click 3x2 labeled Contact Sheet PNG exporter
 */
export const QA_SHOTS = [
  {
    id: 'overview',
    label: '1. Overview',
    target: DEFAULT_CAMERA.target,
    cam: DEFAULT_CAMERA.position,
  },
  {
    id: 'embarcadero',
    label: '2. Embarcadero & Ferry',
    // Top-down oblique right over Ferry Building, Embarcadero & Piers
    latLon: [37.7955, -122.3937],
    camOffset: [210, 260, 210],
  },
  {
    id: 'market_fidi',
    label: '3. Market St & FiDi',
    latLon: [37.7918, -122.3982],
    camOffset: [160, 220, 190],
  },
  {
    id: 'chinatown',
    label: '4. Chinatown & Columbus',
    latLon: [37.7968, -122.4068],
    camOffset: [180, 195, -180],
  },
  {
    id: 'bay_bridge_edge',
    label: '5. Bay Bridge East Edge',
    latLon: [37.7889, -122.3877],
    camOffset: [-220, 195, 250],
  },
  {
    id: 'slab_corner',
    label: '6. Slab Edge & Plinth',
    target: [WORLD_WIDTH * 0.36, -15, -WORLD_DEPTH * 0.36],
    cam: [WORLD_WIDTH * 0.72, 460, -WORLD_DEPTH * 0.72],
  },
];

export const EXTRA_QA_SHOTS = [
  {
    id: 'lombard',
    label: 'Lombard Street',
    latLon: [37.8021, -122.4187],
    camOffset: [130, 95, -120],
  },
  {
    id: 'pier39',
    label: 'Pier 39 Marina',
    latLon: [37.80979, -122.41024],
    camOffset: [220, 145, -210],
  },
  {
    id: 'pier39_bay_end',
    label: 'Pier 39 Bay End & Courtyard',
    latLon: [37.81055, -122.41065],
    camOffset: [-75, 58, -68],
  },
  {
    id: 'k_dock_seals',
    label: 'K-Dock Sea Lions & Seals',
    latLon: [37.81042, -122.41115],
    camOffset: [-62, 36, -48],
  },
  {
    id: 'grace_nob_hill',
    label: 'Grace Cathedral',
    latLon: [37.7919, -122.4133],
    camOffset: [165, 120, 145],
  },
  {
    id: 'salesforce',
    label: 'Salesforce Tower',
    latLon: [37.7897, -122.3969],
    camOffset: [420, 320, 380],
    targetYOffset: 155,
  },
  {
    id: 'transamerica',
    label: 'Transamerica Pyramid',
    latLon: [37.7952, -122.4028],
    camOffset: [265, 290, -265],
  },
  {
    id: 'coit',
    label: 'Coit Tower',
    latLon: [37.8024, -122.4058],
    camOffset: [125, 95, 125],
  },
  {
    id: 'dragon_gate',
    label: 'Chinatown Dragon Gate',
    latLon: [37.7908, -122.4056],
    camOffset: [4.2, 6.5, 29.0],
  },
  {
    id: 'ferry_water',
    label: 'Bay Ferry Close-up',
    latLon: [37.7983, -122.3897],
    camOffset: [58, 42, 62],
  },
  {
    id: 'powell_street',
    label: 'Powell St Hill & Intersections',
    latLon: [37.7924, -122.4093],
    camOffset: [18, 22, 58],
  },
  {
    id: 'hyde_street',
    label: 'Hyde St Hill & Intersections',
    latLon: [37.80007, -122.41924],
    camOffset: [9.2, 22, 58],
  },
  {
    id: 'gateway_plaza',
    label: 'Gateway Center & Embarcadero Lot',
    latLon: [37.7966, -122.3984],
    camOffset: [160, 14, -17],
  },
  {
    id: 'embarcadero_piers',
    label: 'Embarcadero Piers & Moored Ships',
    latLon: [37.7984, -122.3951],
    camOffset: [-130, 48, 160],
  },
  {
    id: 'fishermans_wharf',
    label: 'Fishermans Wharf & Pier 45 Ships',
    latLon: [37.8095, -122.4169],
    camOffset: [130, 110, 260],
  },
  {
    id: 'jeremiah_obrien',
    label: 'SS Jeremiah OBrien & Pier 35',
    latLon: [37.8087, -122.4069],
    camOffset: [141, 95, 189],
  },
  {
    id: 'christmas_skyline',
    label: 'SF Holiday Skyline (Embarcadero + Pyramid + Ferry)',
    latLon: [37.7950, -122.4002],
    camOffset: [1040, 210, -280],
  },
  {
    id: 'city_hall',
    label: 'SF City Hall & Civic Center Plaza',
    latLon: [37.77926, -122.41840],
    camOffset: [210, 125, 155],
  },
  {
    id: 'union_square',
    label: 'Union Square & Great Tree',
    latLon: [37.78793, -122.40751],
    camOffset: [-80, 118, 120],
  },
  {
    id: 'ghirardelli',
    label: 'Ghirardelli Square & Aquatic Park',
    latLon: [37.80610, -122.42310],
    camOffset: [120, 95, -165],
  },
  {
    id: 'hyde_pier',
    label: 'Hyde Street Pier Historic Fleet',
    latLon: [37.80945, -122.42155],
    camOffset: [115, 72, -135],
  },
  {
    id: 'wharf_corridor',
    label: 'Fishermans Wharf to Ghirardelli Corridor',
    latLon: [37.80800, -122.41880],
    camOffset: [210, 185, -340],
  },
  {
    id: 'wharf_sign',
    label: 'Fishermans Wharf Crab-Wheel Sign & Lagoon',
    latLon: [37.80855, -122.41560],
    camOffset: [42, 48, -96],
  },
  {
    id: 'civic_aerial',
    label: 'Civic Center District Aerial',
    latLon: [37.77910, -122.41880],
    camOffset: [250, 175, 220],
  },
  {
    id: 'city_hall_street',
    label: 'SF City Hall Front (Polk St)',
    latLon: [37.77919, -122.41924],
    camOffset: [125, 34, 18],
  },
  {
    id: 'van_ness_opera',
    label: 'Van Ness BRT, Opera House & Davies',
    latLon: [37.77880, -122.42010],
    camOffset: [-95, 78, 175],
  },
  {
    id: 'civic_east',
    label: 'Asian Art Museum, Main Library & Bill Graham',
    latLon: [37.77900, -122.41640],
    camOffset: [-120, 88, 130],
  },
  {
    id: 'city_hall_dome',
    label: 'SF City Hall Facade & Dome Close-up',
    latLon: [37.77919, -122.41924],
    camOffset: [95, 72, 65],
    targetYOffset: 42,
  },
  {
    id: 'davies_hall',
    label: 'Davies Symphony Hall Curved Glass Rotunda',
    latLon: [37.77755, -122.42025],
    camOffset: [120, 62, -95],
  },
  {
    id: 'van_ness_fell_hayes',
    label: 'Van Ness BRT Fell to Hayes (Reference Angle)',
    latLon: [37.77685, -122.41962],
    camOffset: [22, 42, 95],
  },
  {
    id: 'civic_topdown_center',
    label: 'Civic Center Top-Down (City Hall & Plaza)',
    latLon: [37.77930, -122.41770],
    camOffset: [0, 340, 2],
  },
  {
    id: 'civic_topdown_west',
    label: 'Civic Center Top-Down (Van Ness & Opera)',
    latLon: [37.77880, -122.42000],
    camOffset: [0, 340, 2],
  },
  {
    id: 'civic_topdown_east',
    label: 'Civic Center Top-Down (Fulton Mall & Library)',
    latLon: [37.77940, -122.41630],
    camOffset: [0, 260, 2],
  },
  {
    id: 'van_ness_mcallister',
    label: 'Van Ness BRT McAllister & Redwood St',
    latLon: [37.78052, -122.42038],
    camOffset: [6, 38, 62],
  },
  {
    id: 'lombard_closeup',
    label: 'Lombard Street Hairpins Close-up',
    latLon: [37.80205, -122.41865],
    camOffset: [58, 36, -54],
  },
  {
    id: 'union_square_north',
    label: 'Union Square North (Saks, Tiffany, Apple, Hyatt)',
    latLon: [37.78835, -122.40755],
    camOffset: [12, 62, 108],
  },
  {
    id: 'union_square_south',
    label: 'Union Square South (Macys, Neiman Marcus, St Francis)',
    latLon: [37.78755, -122.40765],
    camOffset: [35, 68, -155],
  },
  {
    id: 'fairmont_nob_hill',
    label: 'The Fairmont San Francisco (Nob Hill)',
    latLon: [37.79240, -122.41012],
    camOffset: [148, 105, -140],
  },
  {
    id: 'market_corridor',
    label: 'Market Street Corridor (FiDi Looking SW)',
    latLon: [37.79068, -122.39963],
    camOffset: [130, 82, -130],
  },
  {
    id: 'market_mid',
    label: 'Mid-Market (Van Ness to 6th St)',
    latLon: [37.7795, -122.4138],
    camOffset: [130, 88, -130],
  },
  {
    id: 'market_island_closeup',
    label: 'F-Market Boarding Island Close-up',
    latLon: [37.79068, -122.39963],
    camOffset: [22, 14, -22],
  },
  {
    id: 'van_ness_cityhall',
    label: 'Van Ness BRT City Hall Station',
    latLon: [37.77918, -122.42010],
    camOffset: [16, 48, 86],
  },
  {
    id: 'union_square_topdown',
    label: 'Union Square Top-Down Roads Check',
    latLon: [37.78793, -122.40751],
    camOffset: [0, 240, 2],
  },
  {
    id: 'pier_water_audit',
    label: 'Embarcadero Pier Sheds Water Check',
    latLon: [37.79722, -122.39451],
    camOffset: [120, 68, -95],
  },
  {
    id: 'fidi_skyline_heroes',
    label: 'FiDi Skyline Hero Towers (555 CA, 101 CA, 181 Fremont)',
    latLon: [37.7916, -122.3988],
    camOffset: [290, 230, -310],
    targetYOffset: 85,
  },
  {
    id: 'columbus_broadway',
    label: 'Columbus Ave & Broadway (Toward Transamerica)',
    latLon: [37.7985, -122.4070],
    camOffset: [-155, 118, -165],
    targetYOffset: 6,
  },
  {
    id: 'pride_market',
    label: 'Pride Parade (Market & Powell)',
    latLon: [37.7844, -122.4079],
    camOffset: [120, 90, -120],
    targetYOffset: 4,
  },
  {
    id: 'pride_civic',
    label: 'Pride Civic Center Plaza & Market',
    latLon: [37.77939, -122.41763],
    camOffset: [155, 100, 145],
    targetYOffset: 8,
  },
  {
    id: 'fleet_bay',
    label: 'Fleet Week Bay Ships & Jets',
    target: [0, 35, -1900],
    cam: [1100, 420, -2900],
  },
  {
    id: 'fleet_pier27',
    label: 'Fleet Week Visiting Ship (Pier 27)',
    target: [553, 10, -1323],
    cam: [720, 95, -1480],
  },
  {
    id: 'fleet_waterfront',
    label: 'Fleet Week Embarcadero Pier 27-39',
    target: [90, 6, -1420],
    cam: [260, 110, -1720],
  },
];

export function initQAHarness({ scene, camera, renderer, controller, environment, landmarks, buildings, transit, getElevation, state }) {
  const params = new URLSearchParams(window.location.search);
  const qaActive = params.has('qa');
  const cleanMode = params.get('clean') === '1';
  const initialShot = params.get('shot');
  const hourParam = params.get('hour');
  const seasonParam = params.get('season');
  const appearanceParam = params.get('appearance');

  if (appearanceParam && APPEARANCES[appearanceParam]) {
    if (environment?.setAppearance) environment.setAppearance(appearanceParam);
    if (landmarks?.setAppearance) landmarks.setAppearance(appearanceParam);
    if (buildings?.setAppearance) buildings.setAppearance(appearanceParam);
    if (transit?.setAppearance) transit.setAppearance(appearanceParam);
    if (hourParam === null && APPEARANCES[appearanceParam].defaultHour !== null) {
      state.timeHours = APPEARANCES[appearanceParam].defaultHour;
      state.timePlaying = false;
    }
  }
  if (hourParam !== null && !Number.isNaN(parseFloat(hourParam))) {
    state.timeHours = parseFloat(hourParam);
    state.timePlaying = false;
  }
  if (seasonParam && environment?.setSeason) {
    environment.setSeason(seasonParam);
  }

  // Optional glowing cyan slab-perimeter debug wireframe
  const debugGroup = new THREE.Group();
  debugGroup.name = 'QADebugOverlay';
  debugGroup.visible = false;

  const hw = WORLD_WIDTH / 2;
  const hd = WORLD_DEPTH / 2;
  const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(WORLD_WIDTH, 160, WORLD_DEPTH));
  const boxMat = new THREE.LineBasicMaterial({ color: 0x00e5ff });
  const slabBox = new THREE.LineSegments(boxGeo, boxMat);
  slabBox.position.set(0, -10, 0);
  debugGroup.add(slabBox);
  scene.add(debugGroup);

  function resolveShot(shot) {
    if (shot.latLon) {
      const pt = latLonToXZ(shot.latLon[0], shot.latLon[1]);
      const y = Math.max(1.0, getElevation(pt.x, pt.z));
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

    const tileW = 640;
    const tileH = 380;
    const out = document.createElement('canvas');
    out.width = tileW * 3;
    out.height = tileH * 2;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#141a20';
    ctx.fillRect(0, 0, out.width, out.height);

    QA_SHOTS.forEach((shot, idx) => {
      const { target, cam } = resolveShot(shot);
      camera.position.copy(cam);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);

      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const ox = col * tileW;
      const oy = row * tileH;
      ctx.drawImage(renderer.domElement, ox, oy, tileW, tileH);

      // Crisp caption strip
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
    a.download = 'sf-diorama-qa-contact-sheet.png';
    a.click();
  }

  if (!qaActive) {
    return { jumpToShot, exportContactSheet };
  }

  const qaLoaderEl = document.getElementById('loading-overlay');
  if (qaLoaderEl) {
    qaLoaderEl.classList.add('fade-out');
    qaLoaderEl.style.display = 'none';
  }

  if (cleanMode) {
    // Hide HUD chrome & loading overlay for clean automated headless Chrome captures
    document.querySelectorAll('.hud-top-left, .scene-toggle, .hud-top-right, .hud-right-rail, .hud-bottom-left, .hud-bottom-bar, .hud-camera-pad, .theme-note').forEach((el) => {
      el.style.display = 'none';
    });
    const labelsEl = document.getElementById('labels-layer');
    if (labelsEl) labelsEl.style.display = 'none';
    const loaderEl = document.getElementById('loading-overlay');
    if (loaderEl) loaderEl.style.display = 'none';
    state.showLabels = false;
    state.trafficPlaying = false;
  } else {
    // Render compact floating QA toolbar at top-center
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
    dbgBtn.addEventListener('click', () => {
      debugGroup.visible = !debugGroup.visible;
    });
    bar.appendChild(dbgBtn);

    const sheetBtn = document.createElement('button');
    sheetBtn.textContent = 'Export 6-Shot PNG';
    sheetBtn.style.cssText = 'border:0;border-radius:999px;padding:5px 11px;background:#c95232;color:#fff;cursor:pointer;font-size:11px;font-weight:700;';
    sheetBtn.addEventListener('click', exportContactSheet);
    bar.appendChild(sheetBtn);

    document.body.appendChild(bar);
  }

  if (initialShot) {
    jumpToShot(initialShot);
  }

  // Expose helper on window for programmatic inspection
  window.__SF_QA__ = { jumpToShot, exportContactSheet, QA_SHOTS, setDebug: (v) => { debugGroup.visible = v; } };
  return { jumpToShot, exportContactSheet };
}
