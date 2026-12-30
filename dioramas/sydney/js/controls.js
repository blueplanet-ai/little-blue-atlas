import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGrab } from './grab.js';
import { prefersCalm } from './device.js';
import { OVERVIEW, WORLD_WIDTH, WORLD_DEPTH, WATER_LEVEL } from './config.js';
import { worldToBridgeLocalXZ, BRIDGE_DECK_Y, BRIDGE_MAIN_HALF_LEN } from './landmarks/harbour_bridge.js';

/**
 * Unified camera controller supporting:
 * - Model View (OrbitControls + double-click focus + smooth fly-to)
 * - Smooth press-and-hold & click-nudge Rotate, Tilt, and Heading-Relative Pan
 * - 2D/3D Top-Down Toggle, Auto-Orbit Turntable, Architectural Level Pitch, Reset & Bookmarks
 * - Walk Mode (G), Jetpack Mode (J), and Transit Follow Mode
 */
export function createCameraController(camera, domElement, getElevation, raycastTargets, spatial = {}) {
  const {
    buildingIndex = null,
    roadIndex = null,
    pathIndex = null,
    pierIndex = null,
    isWater = null,
    basins = [],
    getSmoothElevation = getElevation,
  } = spatial;
  const DEFAULT_TARGET = new THREE.Vector3(...OVERVIEW.target);
  const DEFAULT_CAM = new THREE.Vector3();

  const slabCorners = [];
  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.5, 0.5]) {
      for (const y of [-98, 90]) slabCorners.push(new THREE.Vector3(sx * WORLD_WIDTH, y, sz * WORLD_DEPTH));
    }
  }

  /** Widens the lens on narrow windows, then backs the overview off until the whole slab fits. */
  function fitToWindow() {
    const halfTan = Math.tan(THREE.MathUtils.degToRad(22));
    const narrow = Math.max(1, 0.78 / camera.aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfTan * narrow));
    camera.updateProjectionMatrix();

    const probe = camera.clone();
    probe.near = 1;
    probe.far = 40000;
    probe.updateProjectionMatrix();
    // Upright phones look from higher up, so the slab fills a tall screen better
    const dir = new THREE.Vector3(...OVERVIEW.direction);
    dir.y *= 1 + (narrow - 1) * 0.9;
    dir.normalize();
    // Leave room for the title above and the landmark bar below
    const topEdge = 1 - 190 / window.innerHeight;
    const bottomEdge = -1 + 150 / window.innerHeight;
    const fits = (dist) => {
      probe.position.copy(DEFAULT_TARGET).addScaledVector(dir, dist);
      probe.lookAt(DEFAULT_TARGET);
      probe.updateMatrixWorld(true);
      return slabCorners.every((corner) => {
        const p = corner.clone().project(probe);
        return Math.abs(p.x) < 0.96 && p.y < topEdge && p.y > bottomEdge;
      });
    };
    let near = 2000;
    let far = 16000;
    for (let i = 0; i < 18; i++) {
      const mid = (near + far) / 2;
      if (fits(mid)) far = mid;
      else near = mid;
    }
    DEFAULT_CAM.copy(DEFAULT_TARGET).addScaledVector(dir, far);
    return far;
  }
  let overviewDist = fitToWindow();

  const orbit = new OrbitControls(camera, domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.07;
  orbit.maxPolarAngle = Math.PI * 0.485;
  orbit.minPolarAngle = 0.05;
  orbit.minDistance = 45;
  orbit.maxDistance = overviewDist * 1.35;
  orbit.screenSpacePanning = false; // two fingers slide over the map, never down through it
  orbit.target.copy(DEFAULT_TARGET);
  camera.position.copy(DEFAULT_CAM);
  orbit.update();

  let mode = 'model'; // 'model' | 'walk' | 'jetpack' | 'follow'
  let followTarget = null;
  let followOffset = new THREE.Vector3(0, 18, -36);
  let followPoseFn = null;
  let onModeChangeCb = null;
  let onAutoOrbitChangeCb = null;
  let on2DChangeCb = null;

  const grab = createGrab(camera, domElement, orbit, raycastTargets, () => mode === 'model');

  // Smooth fly-to & mode transition animation state
  let flyState = null;
  let modeTransition = null;
  const jetVel = new THREE.Vector3();
  let jetBobClock = 0;

  // Extra camera modes
  let autoOrbit = false;
  let is2DMode = false;
  let saved3DState = { polar: 1.02, azimuth: 0.78 };

  // Continuous press-and-hold inputs for UI buttons
  const holdInputs = {
    rotateLeft: false,
    rotateRight: false,
    tiltUp: false,
    tiltDown: false,
    panUp: false,
    panDown: false,
    panLeft: false,
    panRight: false,
  };

  // Pause auto-orbit when user manually grabs the canvas
  orbit.addEventListener('start', () => {
    if (autoOrbit) {
      autoOrbit = false;
      if (onAutoOrbitChangeCb) onAutoOrbitChangeCb(false);
    }
    flyState = null;
  });

  // First-person state
  let yaw = 0;
  let pitch = -0.06;
  const keys = {};
  let isDraggingLook = false;
  let lastPointer = { x: 0, y: 0 };
  const joyVec = { x: 0, y: 0 };
  let touchAlt = 0;

  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const tmpSpherical = new THREE.Spherical();
  const tmpOffset = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpWorldOff = new THREE.Vector3();
  const tmpDesired = new THREE.Vector3();
  const tmpLookAt = new THREE.Vector3();

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
  }

  function clearTransientInputs() {
    for (const k in keys) keys[k] = false;
    for (const k in holdInputs) holdInputs[k] = false;
    isDraggingLook = false;
    joyVec.x = 0;
    joyVec.y = 0;
    touchAlt = 0;
  }

  function stopAutoOrbit() {
    if (autoOrbit) {
      autoOrbit = false;
      if (onAutoOrbitChangeCb) onAutoOrbitChangeCb(false);
    }
  }

  function setMode(newMode, opts = {}) {
    const prevMode = mode;
    mode = newMode;
    flyState = null;
    modeTransition = null;
    jetVel.set(0, 0, 0);
    stopAutoOrbit();
    if (mode !== 'follow') {
      followTarget = null;
      followPoseFn = null;
    }

    if (mode === 'model') {
      orbit.enabled = true;
      if (opts.fromFP && prevMode !== 'model') {
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        const tgt = camera.position.clone().addScaledVector(dir, 140);
        tgt.y = Math.max(0, getElevation(tgt.x, tgt.z));
        const endPos = camera.position.clone();
        endPos.y = Math.max(camera.position.y + 85, tgt.y + 115);
        flyState = {
          startPos: camera.position.clone(),
          endPos,
          startTarget: orbit.target.clone(),
          endTarget: tgt,
          elapsed: 0,
          duration: 0.9,
        };
      }
    } else if (mode === 'walk' || mode === 'jetpack') {
      orbit.enabled = false;
      const startPos = camera.position.clone();
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const startYaw = Math.atan2(-dir.x, -dir.z);
      const startPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95)), -1.2, 1.2);
      yaw = startYaw;
      pitch = startPitch;

      let tx = opts.dropToTarget
        ? THREE.MathUtils.clamp(orbit.target.x, -WORLD_WIDTH * 0.44, WORLD_WIDTH * 0.44)
        : THREE.MathUtils.clamp(camera.position.x, -WORLD_WIDTH * 0.44, WORLD_WIDTH * 0.44);
      let tz = opts.dropToTarget
        ? THREE.MathUtils.clamp(orbit.target.z, -WORLD_DEPTH * 0.44, WORLD_DEPTH * 0.44)
        : THREE.MathUtils.clamp(camera.position.z, -WORLD_DEPTH * 0.44, WORLD_DEPTH * 0.44);
      if (mode === 'walk') {
        ({ x: tx, z: tz } = findStandingSpot(tx, tz));
        yaw = openHeading(tx, tz);
      }
      const gy = mode === 'walk' ? standingY(tx, tz) ?? 1.35 : Math.max(1.2, getElevation(tx, tz));

      if (mode === 'walk') {
        const endPos = new THREE.Vector3(tx, gy + EYE_HEIGHT, tz);
        modeTransition = {
          startPos,
          endPos,
          startPitch,
          endPitch: 0.06,
          elapsed: 0,
          duration: 1.0,
        };
      } else {
        // Jetpack: smooth rising arc into a slow scenic high-altitude aerial glide
        const targetY = THREE.MathUtils.clamp(Math.max(gy + 165, startPos.y + 70), 155, 320);
        const endPos = new THREE.Vector3(
          opts.dropToTarget ? tx * 0.65 + startPos.x * 0.35 : startPos.x,
          targetY,
          opts.dropToTarget ? tz * 0.65 + startPos.z * 0.35 : startPos.z
        );
        modeTransition = {
          startPos,
          endPos,
          startPitch,
          endPitch: -0.30,
          elapsed: 0,
          duration: 1.25,
        };
      }
    } else if (mode === 'follow') {
      orbit.enabled = false;
      followTarget = opts.target || null;
      followOffset.copy(opts.offset || new THREE.Vector3(0, 22, -48));
      followPoseFn = typeof opts.getCameraPose === 'function' ? opts.getCameraPose : null;
    }

    grab.refresh();
    if (onModeChangeCb) onModeChangeCb(mode);
  }

  function flyTo(targetPos, camPos, duration = 1.25) {
    if (mode !== 'model') setMode('model');
    stopAutoOrbit();
    flyState = {
      startPos: camera.position.clone(),
      endPos: camPos.clone(),
      startTarget: orbit.target.clone(),
      endTarget: targetPos.clone(),
      elapsed: 0,
      duration,
    };
  }

  const EYE_HEIGHT = 2.6;
  const MODEL_CLEARANCE = 12;
  const WALL_GAP = 2.2;
  const pointInRing = (x, z, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  };
  const isInBasin = (x, z) => {
    for (let i = 0; i < basins.length; i++) {
      const bs = basins[i];
      const outer = bs?.o;
      if (!outer || outer.length < 3 || !pointInRing(x, z, outer)) continue;
      let onIsland = false;
      const holes = bs.i || [];
      for (let h = 0; h < holes.length; h++) {
        if (holes[h].length >= 3 && pointInRing(x, z, holes[h])) { onIsland = true; break; }
      }
      if (!onIsland) return true;
    }
    return false;
  };
  const pointToSegDist = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };
  // Quays built by hand: [x, z, turn, half width, half length, height, box centre along x and z], as in landmarks/
  const QUAY_DECKS = [
    ...[[-41, 146], [-91, 139], [-136, 138], [-181, 133], [-229, 136]].map(([x, z]) => [x, z, -0.05, 8.4, 36.5, 2.1, 0, 11.5]), // ferry wharves
    [-221, -133, -0.157, 18, 80, 2.45, 2, 0], // cruise terminal
    [-238, -1288, 0.24, 36, 75, Math.max(1.8, Math.max(2.6, getElevation(-238, -1288)) + 0.3 - WATER_LEVEL), 0, 0], // Luna Park boardwalk
  ];
  const quayDeckY = (x, z) => {
    if (x >= -256 && x <= -12 && z <= 236 && z >= 164 + ((x + 256) * 14) / 244) return WATER_LEVEL + 2.1; // Circular Quay promenade
    for (const [cx, cz, turn, halfW, halfL, h, ox, oz] of QUAY_DECKS) {
      const dx = x - cx, dz = z - cz;
      const lx = dx * Math.cos(turn) - dz * Math.sin(turn) - ox;
      const lz = dx * Math.sin(turn) + dz * Math.cos(turn) - oz;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) return WATER_LEVEL + h;
    }
    return pierIndex?.isOnPier(x, z) ? WATER_LEVEL + 2.2 : null;
  };
  /** Height of the Harbour Bridge or Pyrmont Bridge deck here, or null. */
  const bridgeDeckY = (x, z) => {
    const l = worldToBridgeLocalXZ(x, z);
    if (l.lx >= -22.5 && l.lx <= 24 && Math.abs(l.lz) <= BRIDGE_MAIN_HALF_LEN) return BRIDGE_DECK_Y;
    if (pointToSegDist(x, z, -1300, 1214.3, -1279.6, 1224.1) <= 3.4 ||
        pointToSegDist(x, z, -1279.6, 1224.1, -911.3, 1299.8) <= 3.4) return WATER_LEVEL + 9.0;
    return null;
  };
  /** Height of the ground or quay here, or null over water. */
  const groundY = (x, z) => {
    const e = getElevation(x, z);
    const quay = quayDeckY(x, z);
    if (quay !== null) return Math.max(quay, e);
    return (isWater && isWater(x, z)) || e < 1.35 || isInBasin(x, z) ? null : e;
  };
  const CLIMB = 3.5; // metres between a bridge and the ground that a walker can step over at its ends
  /** Where a walker stands here, or null over water. `feet` is their height now: it keeps them on, or under, a bridge. */
  const standingY = (x, z, feet = null) => {
    const deck = bridgeDeckY(x, z);
    const ground = groundY(x, z);
    if (feet === null) return deck ?? ground;
    if (deck !== null && Math.abs(deck - feet) < CLIMB) return deck;
    return ground !== null && feet - ground > CLIMB && bridgeDeckY(camera.position.x, camera.position.z) !== null ? null : ground;
  };
  const hitBuilding = (x, z) => Boolean(buildingIndex?.isInsideBuilding(x, z, WALL_GAP));
  const blocked = (x, z) => standingY(x, z) === null || (bridgeDeckY(x, z) === null && hitBuilding(x, z));

  /** Nearest open dry spot, preferring a street, path, or quay so Walk never lands in water or a building. */
  function findStandingSpot(x, z) {
    const limX = WORLD_WIDTH * 0.45;
    const limZ = WORLD_DEPTH * 0.45;
    let open = null;
    for (let r = 0; r <= 750; r += (r < 160 ? 4 : 10)) {
      const steps = Math.max(1, Math.min(72, Math.round(r / 2.5)));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (Math.abs(px) > limX || Math.abs(pz) > limZ || blocked(px, pz)) continue;
        if ((roadIndex && roadIndex.isOnRoadAsphalt(px, pz, 2)) ||
            (pathIndex && pathIndex.isOnRoadAsphalt(px, pz, 2)) ||
            bridgeDeckY(px, pz) !== null || quayDeckY(px, pz) !== null) {
          return { x: px, z: pz };
        }
        open ??= { x: px, z: pz };
      }
    }
    return open ?? { x: -136, z: 205 }; // Circular Quay promenade guaranteed dry fallback
  }

  /** Heading with the longest building-free view, so a walk starts down a street or out over the harbour. */
  function openHeading(x, z) {
    let best = yaw;
    let bestReach = -1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      let reach = 0;
      while (reach < 240 && !hitBuilding(x - Math.sin(a) * reach, z - Math.cos(a) * reach)) reach += 6;
      if (reach > bestReach) {
        bestReach = reach;
        best = a;
      }
    }
    return best;
  }

  /** Moves a walker or flyer next to a place and turns to face it. */
  function teleportFP(x, z) {
    modeTransition = null;
    const jet = mode === 'jetpack';
    const spot = jet ? { x: x + 90, z: z + 90 } : findStandingSpot(x + 45, z + 45);
    const gy = jet ? Math.max(1.2, getElevation(spot.x, spot.z)) : standingY(spot.x, spot.z) ?? 1.35;
    camera.position.set(spot.x, gy + (jet ? 75 : EYE_HEIGHT), spot.z);
    yaw = Math.atan2(spot.x - x, spot.z - z);
    pitch = jet ? -0.3 : 0.12;
  }

  function resetNorth() {
    if (mode !== 'model') setMode('model');
    const dist = camera.position.distanceTo(orbit.target);
    const polar = Math.max(0.08, orbit.getPolarAngle());
    const endPos = new THREE.Vector3(
      orbit.target.x,
      orbit.target.y + Math.cos(polar) * dist,
      orbit.target.z + Math.sin(polar) * dist
    );
    flyTo(orbit.target.clone(), endPos, 0.65);
  }

  function resize() {
    overviewDist = fitToWindow();
    orbit.maxDistance = overviewDist * 1.35;
  }

  /** Opening move: drift down from high above until the whole slab fills the window. */
  function playIntro() {
    if (prefersCalm) return;
    const start = DEFAULT_CAM.clone().sub(DEFAULT_TARGET).multiplyScalar(1.3);
    start.applyAxisAngle(UP_AXIS, 0.35).add(DEFAULT_TARGET);
    camera.position.copy(start);
    flyTo(DEFAULT_TARGET.clone(), DEFAULT_CAM.clone(), 2.6);
  }

  function resetOverview() {
    is2DMode = false;
    if (on2DChangeCb) on2DChangeCb(false);
    flyTo(DEFAULT_TARGET.clone(), DEFAULT_CAM.clone(), 1.0);
  }

  /** Flies to a fixed view, leaving the flat map view if that is on. On narrow screens it backs off until `width` meters fit. */
  function showView(view) {
    const { target, position, width = 0 } = view.wide && camera.aspect >= 1.5 ? view.wide : view;
    is2DMode = false;
    if (on2DChangeCb) on2DChangeCb(false);
    const tgt = new THREE.Vector3(...target);
    const offset = new THREE.Vector3(...position).sub(tgt);
    const fits = width / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    offset.setLength(Math.max(offset.length(), fits));
    flyTo(tgt, tgt.clone().add(offset), 1.6);
  }

  function levelHorizon() {
    if (mode !== 'model') setMode('model');
    is2DMode = false;
    if (on2DChangeCb) on2DChangeCb(false);
    tmpOffset.copy(camera.position).sub(orbit.target);
    tmpSpherical.setFromVector3(tmpOffset);
    // 32° elevation above horizon => 58° polar angle (~1.012 rad)
    tmpSpherical.phi = THREE.MathUtils.degToRad(58);
    tmpOffset.setFromSpherical(tmpSpherical);
    flyTo(orbit.target.clone(), orbit.target.clone().add(tmpOffset), 0.55);
  }

  function toggle2D3D() {
    if (mode !== 'model') setMode('model');
    tmpOffset.copy(camera.position).sub(orbit.target);
    tmpSpherical.setFromVector3(tmpOffset);

    if (!is2DMode) {
      saved3DState = { polar: Math.max(0.45, tmpSpherical.phi), azimuth: tmpSpherical.theta };
      is2DMode = true;
      tmpSpherical.phi = 0.07; // ~86° overhead map view
      tmpSpherical.theta = 0;  // North-up
    } else {
      is2DMode = false;
      tmpSpherical.phi = saved3DState.polar;
      tmpSpherical.theta = saved3DState.azimuth;
    }

    tmpOffset.setFromSpherical(tmpSpherical);
    flyTo(orbit.target.clone(), orbit.target.clone().add(tmpOffset), 0.7);
    if (on2DChangeCb) on2DChangeCb(is2DMode);
    return is2DMode;
  }

  /** Switches between dragging to turn and dragging to slide. From a walk or ride it returns to the model first. */
  function toggleGrab() {
    const on = mode !== 'model' || !grab.isOn();
    if (mode !== 'model') setMode('model', { fromFP: true });
    grab.set(on);
    return on;
  }

  function toggleAutoOrbit() {
    if (mode !== 'model') setMode('model');
    flyState = null;
    autoOrbit = !autoOrbit;
    if (onAutoOrbitChangeCb) onAutoOrbitChangeCb(autoOrbit);
    return autoOrbit;
  }

  function applyRotate(deltaRad) {
    if (mode !== 'model') setMode('model');
    flyState = null;
    tmpOffset.copy(camera.position).sub(orbit.target);
    tmpOffset.applyAxisAngle(UP_AXIS, deltaRad);
    camera.position.copy(orbit.target).add(tmpOffset);
    orbit.update();
  }

  function applyTilt(deltaPolarRad) {
    if (mode !== 'model') setMode('model');
    flyState = null;
    tmpOffset.copy(camera.position).sub(orbit.target);
    tmpSpherical.setFromVector3(tmpOffset);
    tmpSpherical.phi = THREE.MathUtils.clamp(tmpSpherical.phi + deltaPolarRad, 0.07, Math.PI * 0.475);
    tmpOffset.setFromSpherical(tmpSpherical);
    camera.position.copy(orbit.target).add(tmpOffset);
    orbit.update();

    const now2D = tmpSpherical.phi < 0.14;
    if (now2D !== is2DMode) {
      is2DMode = now2D;
      if (on2DChangeCb) on2DChangeCb(is2DMode);
    }
  }

  function applyPan(forwardFactor, rightFactor) {
    if (mode !== 'model') setMode('model');
    flyState = null;
    const dist = Math.max(120, camera.position.distanceTo(orbit.target));
    const step = dist * 0.45;

    camera.getWorldDirection(tmpFwd);
    tmpFwd.y = 0;
    if (tmpFwd.lengthSq() < 1e-4) tmpFwd.set(0, 0, -1);
    tmpFwd.normalize();
    tmpRight.crossVectors(tmpFwd, UP_AXIS).normalize();

    const dx = (tmpFwd.x * forwardFactor + tmpRight.x * rightFactor) * step;
    const dz = (tmpFwd.z * forwardFactor + tmpRight.z * rightFactor) * step;

    const halfW = WORLD_WIDTH * 0.48;
    const halfD = WORLD_DEPTH * 0.48;
    const newTx = THREE.MathUtils.clamp(orbit.target.x + dx, -halfW, halfW);
    const newTz = THREE.MathUtils.clamp(orbit.target.z + dz, -halfD, halfD);
    const adx = newTx - orbit.target.x;
    const adz = newTz - orbit.target.z;

    orbit.target.x = newTx;
    orbit.target.z = newTz;
    camera.position.x += adx;
    camera.position.z += adz;
    orbit.update();
  }

  function setContinuousInput(action, active) {
    if (action in holdInputs) {
      holdInputs[action] = active;
      if (active) {
        stopAutoOrbit();
        flyState = null;
      }
    }
  }

  function nudgeCamera(action) {
    stopAutoOrbit();
    if (action === 'rotateLeft') applyRotate(0.18);
    else if (action === 'rotateRight') applyRotate(-0.18);
    else if (action === 'tiltUp') applyTilt(-0.12);
    else if (action === 'tiltDown') applyTilt(0.12);
    else if (action === 'panUp') applyPan(0.16, 0);
    else if (action === 'panDown') applyPan(-0.16, 0);
    else if (action === 'panLeft') applyPan(0, -0.16);
    else if (action === 'panRight') applyPan(0, 0.16);
  }

  function getCameraSnapshot() {
    const tgt = orbit.target.clone();
    if (mode !== 'model') {
      camera.getWorldDirection(tgt);
      tgt.multiplyScalar(60).add(camera.position);
    }
    return { pos: camera.position.toArray(), tgt: tgt.toArray() };
  }

  function restoreCameraSnapshot(snap, duration = 0.9) {
    if (!snap?.pos || !snap?.tgt) return;
    flyTo(new THREE.Vector3(...snap.tgt), new THREE.Vector3(...snap.pos), duration);
  }

  function zoomStep(factor) {
    if (mode !== 'model') return;
    const offset = camera.position.clone().sub(orbit.target);
    offset.multiplyScalar(factor);
    const len = THREE.MathUtils.clamp(offset.length(), orbit.minDistance, orbit.maxDistance);
    offset.setLength(len);
    camera.position.copy(orbit.target).add(offset);
    orbit.update();
  }

  // Double-click to focus in Model View
  domElement.addEventListener('dblclick', (e) => {
    if (mode !== 'model') return;
    const rect = domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(raycastTargets, true);
    if (hits.length > 0) {
      const p = hits[0].point;
      const dir = camera.position.clone().sub(orbit.target).normalize();
      const newDist = Math.min(camera.position.distanceTo(orbit.target) * 0.55, 360);
      const endPos = p.clone().addScaledVector(dir, Math.max(120, newDist));
      endPos.y = Math.max(endPos.y, p.y + 65);
      flyTo(p, endPos, 0.85);
    }
  });

  // Pointer look for Walk/Jetpack. Follows one finger, so the other can hold the move pad
  let lookPointerId = null;
  domElement.addEventListener('pointerdown', (e) => {
    if (mode === 'walk' || mode === 'jetpack') {
      isDraggingLook = true;
      lookPointerId = e.pointerId;
      lastPointer = { x: e.clientX, y: e.clientY };
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!isDraggingLook || e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    yaw -= dx * 0.0045;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.0038, -1.25, 1.25);
  });
  const endLook = (e) => {
    if (e.pointerId === lookPointerId) isDraggingLook = false;
  };
  window.addEventListener('pointerup', endLook);
  window.addEventListener('pointercancel', endLook);

  window.addEventListener('keydown', (e) => {
    if (isEditableTarget(e.target)) return;
    keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', clearTransientInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTransientInputs();
  });

  function bindTouchControls(zoneEl, knobEl, upBtn, downBtn) {
    let activeId = null;
    const maxR = 32;

    const updateStick = (clientX, clientY) => {
      const rect = zoneEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dy = (dy / d) * maxR;
      }
      knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      joyVec.x = dx / maxR;
      joyVec.y = dy / maxR;
    };

    zoneEl.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      zoneEl.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    zoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      updateStick(e.clientX, e.clientY);
    });
    const resetStick = () => {
      activeId = null;
      knobEl.style.transform = 'translate(0px, 0px)';
      joyVec.x = 0;
      joyVec.y = 0;
    };
    zoneEl.addEventListener('pointerup', resetStick);
    zoneEl.addEventListener('pointercancel', resetStick);

    const bindAlt = (btn, val) => {
      btn.addEventListener('pointerdown', () => (touchAlt = val));
      btn.addEventListener('pointerup', () => (touchAlt = 0));
      btn.addEventListener('pointerleave', () => (touchAlt = 0));
    };
    bindAlt(upBtn, 1);
    bindAlt(downBtn, -1);
  }

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function update(dt) {
    // High above the city or far from the target nothing is close, so push the near plane out to keep surfaces from flickering
    let near = (camera.position.y - 900) * 0.4;
    if (mode === 'model') {
      const byDistance = THREE.MathUtils.clamp(camera.position.distanceTo(orbit.target) * 0.02, 1.5, 5);
      near = Math.max(near, (camera.position.y - 355) * 0.15, byDistance);
    }
    near = THREE.MathUtils.clamp(near, 1.5, 1200);
    if (Math.abs(near - camera.near) > camera.near * 0.1) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }

    if (mode === 'model') {
      if (flyState) {
        flyState.elapsed += dt;
        const t = Math.min(1, flyState.elapsed / flyState.duration);
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        camera.position.lerpVectors(flyState.startPos, flyState.endPos, ease);
        orbit.target.lerpVectors(flyState.startTarget, flyState.endTarget, ease);
        if (t >= 1) flyState = null;
      }

      // Smooth press-and-hold UI controls
      const rotDir = (holdInputs.rotateLeft ? 1 : 0) - (holdInputs.rotateRight ? 1 : 0)
                   + (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0);
      if (rotDir !== 0) {
        applyRotate(rotDir * 0.95 * dt);
      } else if (autoOrbit && !flyState) {
        applyRotate(0.18 * dt);
      }

      const tiltDir = (holdInputs.tiltDown ? 1 : 0) - (holdInputs.tiltUp ? 1 : 0);
      if (tiltDir !== 0) {
        applyTilt(tiltDir * 0.72 * dt);
      }

      const panF = (holdInputs.panUp ? 1 : 0) - (holdInputs.panDown ? 1 : 0);
      const panR = (holdInputs.panRight ? 1 : 0) - (holdInputs.panLeft ? 1 : 0);
      if (panF !== 0 || panR !== 0) {
        applyPan(panF * dt, panR * dt);
      }

      orbit.update();
      keepAboveGround(dt);
    } else if (mode === 'walk' || mode === 'jetpack') {
      if (keys.ArrowLeft) yaw += 1.6 * dt;
      if (keys.ArrowRight) yaw -= 1.6 * dt;
      if (keys.ArrowUp) pitch = Math.min(1.25, pitch + 1.1 * dt);
      if (keys.ArrowDown) pitch = Math.max(-1.25, pitch - 1.1 * dt);

      const moveF = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joyVec.y;
      const moveR = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joyVec.x;
      const altDir = (keys.Space || keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0) + touchAlt;

      if (modeTransition) {
        // A walker must land first: let go early, they would hang over the water
        if (mode === 'jetpack' && (isDraggingLook || moveF !== 0 || moveR !== 0 || altDir !== 0)) {
          modeTransition = null;
        } else {
          modeTransition.elapsed += dt;
          const t = Math.min(1, modeTransition.elapsed / modeTransition.duration);
          const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          camera.position.lerpVectors(modeTransition.startPos, modeTransition.endPos, ease);
          pitch = THREE.MathUtils.lerp(modeTransition.startPitch, modeTransition.endPitch, ease);
          euler.set(pitch, yaw, 0, 'YXZ');
          camera.quaternion.setFromEuler(euler);
          if (t >= 1) modeTransition = null;
          return;
        }
      }

      euler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);

      const sprint = keys.ShiftLeft || keys.ShiftRight ? 2.4 : 1.0;
      fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));

      const halfW = WORLD_WIDTH * 0.46;
      const halfD = WORLD_DEPTH * 0.46;

      if (mode === 'walk') {
        // A brisk jog, or a bike with Shift. Slide along walls and shorelines instead of passing through them
        const speed = 7 * sprint * dt;
        const nx = camera.position.x + (fwd.x * moveF + right.x * moveR) * speed;
        const nz = camera.position.z + (fwd.z * moveF + right.z * moveR) * speed;
        const { x: ox, z: oz } = camera.position;
        const feet = camera.position.y - EYE_HEIGHT;
        const wasInBuilding = hitBuilding(ox, oz);
        const open = (x, z) => {
          const y = standingY(x, z, feet);
          return y !== null && (y === bridgeDeckY(x, z) || wasInBuilding || !hitBuilding(x, z));
        };
        if (open(nx, oz)) camera.position.x = nx;
        if (open(camera.position.x, nz)) camera.position.z = nz;
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -halfW, halfW);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -halfD, halfD);
        const standY = standingY(camera.position.x, camera.position.z, feet) ?? feet;
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, standY + EYE_HEIGHT, Math.min(1, dt * 10));
      } else {
        // Gentle scenic auto-cruise drift (~16 m/s) blended smoothly with manual WASD/altitude steering
        jetBobClock += dt;
        const userSteering = Math.abs(moveF) > 0.01 || Math.abs(moveR) > 0.01;
        const baseFwd = userSteering ? moveF * 110 * sprint : 16;
        const baseRight = moveR * 100 * sprint;
        const targetVx = fwd.x * baseFwd + right.x * baseRight;
        const targetVz = fwd.z * baseFwd + right.z * baseRight;
        const targetVy = altDir * 85 * sprint + (altDir === 0 ? Math.sin(jetBobClock * 0.55) * 1.4 : 0);

        const damp = Math.min(1, dt * 3.8);
        jetVel.x = THREE.MathUtils.lerp(jetVel.x, targetVx, damp);
        jetVel.y = THREE.MathUtils.lerp(jetVel.y, targetVy, damp);
        jetVel.z = THREE.MathUtils.lerp(jetVel.z, targetVz, damp);

        camera.position.addScaledVector(jetVel, dt);

        // Smoothly steer inward when auto-cruising near the diorama boundary
        if (!userSteering && (Math.abs(camera.position.x) > halfW * 0.84 || Math.abs(camera.position.z) > halfD * 0.84)) {
          const desiredYaw = Math.atan2(camera.position.x, camera.position.z);
          let diff = desiredYaw - yaw;
          diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          yaw += THREE.MathUtils.clamp(diff, -0.45 * dt, 0.45 * dt);
        }

        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -halfW, halfW);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -halfD, halfD);
        const landY = Math.max(1.2, getElevation(camera.position.x, camera.position.z));
        camera.position.y = THREE.MathUtils.clamp(camera.position.y, landY + 12.0, 900);
      }
    } else if (mode === 'follow' && followTarget) {
      if (followPoseFn) {
        followPoseFn(followTarget, tmpDesired, tmpLookAt);
      } else {
        tmpWorldOff.copy(followOffset).applyQuaternion(followTarget.quaternion);
        tmpDesired.copy(followTarget.position).add(tmpWorldOff);
        tmpLookAt.copy(followTarget.position);
        tmpLookAt.y += 6;
      }
      tmpDesired.y = Math.max(tmpDesired.y, getElevation(tmpDesired.x, tmpDesired.z) + 8);
      camera.position.lerp(tmpDesired, Math.min(1, dt * 4.2));
      camera.lookAt(tmpLookAt);
    }
  }

  /** Model view: the camera circles a point on the map and stays above the hills, so nobody sees the city from below. */
  let groundLift = 0; // how far the hills have raised the point the camera circles
  let settle = 0; // seconds left to catch up with the hills after a grab
  function keepAboveGround(dt) {
    const { target } = orbit;
    const pos = camera.position;
    if (flyState) {
      groundLift = 0;
    } else {
      const dx = THREE.MathUtils.clamp(target.x, -WORLD_WIDTH * 0.48, WORLD_WIDTH * 0.48) - target.x;
      const dz = THREE.MathUtils.clamp(target.z, -WORLD_DEPTH * 0.48, WORLD_DEPTH * 0.48) - target.z;
      // Up close the circled point rides over the hills. From far away that would only nudge the view
      const near = THREE.MathUtils.clamp((2600 - pos.distanceTo(target)) / 2000, 0, 1);
      const restY = target.y - groundLift;
      let lift = Math.max(0, getSmoothElevation(target.x + dx, target.z + dz) - restY) * near;
      // Rising during a grab would pull the land from under the pointer, so that waits until it is let go
      if (grab.isDragging()) {
        lift = groundLift;
        settle = 0.8;
      } else if (settle > 0) {
        settle -= dt;
        lift = THREE.MathUtils.lerp(groundLift, lift, 1 - Math.exp(-7 * dt));
      }
      tmpOffset.set(dx, lift - groundLift, dz);
      target.add(tmpOffset);
      pos.add(tmpOffset);
      groundLift = lift;
    }

    const lowest = Math.max(0, getSmoothElevation(pos.x, pos.z)) + MODEL_CLEARANCE;
    if (pos.y < lowest) {
      // Tip the camera up around the same point, so it keeps its distance
      tmpOffset.copy(pos).sub(target);
      tmpSpherical.setFromVector3(tmpOffset);
      tmpSpherical.phi = Math.acos(THREE.MathUtils.clamp((lowest - target.y) / tmpSpherical.radius, 0, 0.99));
      pos.copy(target).add(tmpOffset.setFromSpherical(tmpSpherical));
      pos.y = Math.max(pos.y, Math.max(0, getSmoothElevation(pos.x, pos.z)) + MODEL_CLEARANCE);
      camera.lookAt(target);
    }
  }

  function getAzimuthRad() {
    camera.getWorldDirection(tmpDir);
    return Math.atan2(tmpDir.x, -tmpDir.z);
  }

  function getApproxDistance() {
    if (mode === 'model') return camera.position.distanceTo(orbit.target);
    return Math.max(30, camera.position.y - getElevation(camera.position.x, camera.position.z));
  }

  function getFocusTarget(outVec) {
    if (mode === 'model') return outVec.copy(orbit.target);
    if (mode === 'follow' && followTarget) return outVec.copy(followTarget.position);
    return outVec.copy(camera.position);
  }

  return {
    orbit,
    getMode: () => mode,
    setMode,
    flyTo,
    showView,
    teleportFP,
    resetNorth,
    resetOverview,
    playIntro,
    resize,
    levelHorizon,
    toggle2D3D,
    toggleAutoOrbit,
    toggleGrab,
    holdGrab: grab.hold,
    setContinuousInput,
    nudgeCamera,
    getCameraSnapshot,
    restoreCameraSnapshot,
    zoomStep,
    bindTouchControls,
    update,
    getAzimuthRad,
    getApproxDistance,
    getFocusTarget,
    onModeChange: (cb) => (onModeChangeCb = cb),
    onAutoOrbitChange: (cb) => (onAutoOrbitChangeCb = cb),
    onGrabChange: grab.onChange,
    on2DChange: (cb) => (on2DChangeCb = cb),
  };
}
