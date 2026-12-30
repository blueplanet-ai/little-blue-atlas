import * as THREE from 'three';
import { WATER_LEVEL } from './config.js';
import { bridgeLocalToWorld, BRIDGE_DECK_Y, BRIDGE_ARCH_SPAN, BRIDGE_ARCH_SUMMIT } from './landmarks/harbour_bridge.js';
import { isLite } from './device.js';

const isCalm = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/**
 * Sydney Harbour seasonal/event theme props (lazy-built on first selection; Everyday pays zero cost):
 * - vivid: Winter lights (late May–mid June) — glare-safe shader projections across Opera House shells,
 *   Harbour Bridge arch & hangers, and Circular Quay / Customs House.
 * - boxingday: Boxing Day sails (26 Dec, 1 pm) — 12 tall white-sailed Sydney to Hobart racing maxi yachts
 *   and spectator launches in bright summer harbour sun (zero snow, zero bare trees).
 * - nye: New Year's Eve (31 Dec, 9 pm) — Harbour Bridge arch & deck waterfall fireworks plus 3 barge
 *   fireworks reflected on the water surface via terrain.setFireworkGlow(), with glowing harbour flotilla.
 */

function createFestiveLights(points) {
  const count = points.length;
  const posArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);
  const metaArr = new Float32Array(count * 4); // [size, phase, speed, mode]
  const tmpCol = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const p = points[i];
    posArr[i * 3] = p.at[0]; posArr[i * 3 + 1] = p.at[1]; posArr[i * 3 + 2] = p.at[2];
    tmpCol.setHex(p.color);
    colArr[i * 3] = tmpCol.r; colArr[i * 3 + 1] = tmpCol.g; colArr[i * 3 + 2] = tmpCol.b;
    metaArr[i * 4] = p.size ?? 8.0;
    metaArr[i * 4 + 1] = p.phase ?? (i * 1.13);
    metaArr[i * 4 + 2] = p.speed ?? 2.8;
    metaArr[i * 4 + 3] = p.hueShift ?? 0.0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 4));
  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.8 },
    uHalfHeight: { value: 400 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
attribute vec3 aColor;
attribute vec4 aMeta;
uniform float uTime;
uniform float uOpacity;
uniform float uHalfHeight;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 1.0);
  float wave = 0.62 + 0.38 * sin(uTime * aMeta.z + aMeta.y);
  vec3 tint = aColor;
  if (aMeta.w > 0.5) {
    float ph = uTime * 0.9 + aMeta.y * 0.25;
    tint = mix(aColor, vec3(0.5 + 0.5 * sin(ph), 0.5 + 0.5 * sin(ph + 2.1), 0.5 + 0.5 * sin(ph + 4.2)), 0.55);
  }
  // Distance attenuation prevents far clusters merging into a white glare
  vColor = tint * uOpacity * wave * min(1.0, 440.0 / dist);
  gl_PointSize = clamp(aMeta.x * projectionMatrix[1][1] * uHalfHeight / dist, 1.8, 28.0);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(1.0 - d, 0.0), 3.4);
  float halo = pow(max(1.0 - d, 0.0), 1.6) * 0.45;
  gl_FragColor = vec4(vColor * (core + halo), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.raycast = () => {};
  const sz = new THREE.Vector2();
  pts.onBeforeRender = (renderer) => {
    uniforms.uHalfHeight.value = renderer.getDrawingBufferSize(sz).y * 0.5;
  };
  return { points: pts, uniforms };
}

function createMaxiYacht(hullHex, sailStripeHex, scale = 1.0) {
  const g = new THREE.Group();
  const hShape = new THREE.Shape();
  hShape.moveTo(-1.8, -8.5);
  hShape.lineTo(1.8, -8.5);
  hShape.lineTo(2.0, 3.5);
  hShape.quadraticCurveTo(1.2, 8.8, 0, 10.6);
  hShape.quadraticCurveTo(-1.2, 8.8, -2.0, 3.5);
  hShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hShape, { depth: 1.6, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.rotateY(Math.PI);
  const hull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.30 }));
  hull.castShadow = true;

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 26.5, 6), new THREE.MeshStandardMaterial({ color: 0xe6ebef, roughness: 0.35, metalness: 0.6 }));
  mast.position.set(0, 14.0, 1.0);

  // Tall racing mainsail + headsail spinnaker/jib
  const mainGeo = new THREE.BufferGeometry();
  mainGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 2.8, 0.8,
    0, 27.2, 0.8,
    1.1, 3.4, -7.8,
  ], 3));
  mainGeo.computeVertexNormals();
  const mainSail = new THREE.Mesh(mainGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }));

  const jibGeo = new THREE.BufferGeometry();
  jibGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 2.4, 9.6,
    0, 24.5, 1.2,
    -1.2, 3.2, 1.2,
  ], 3));
  jibGeo.computeVertexNormals();
  const jib = new THREE.Mesh(jibGeo, new THREE.MeshStandardMaterial({ color: sailStripeHex, roughness: 0.52, side: THREE.DoubleSide }));
  g.add(hull, mast, mainSail, jib);
  g.scale.setScalar(scale);
  return g;
}

function createSpectatorBoat(colorHex, litNight = false) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 9.2), new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.38 }));
  hull.position.y = 0.6;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.6, 5.2), new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    emissive: litNight ? new THREE.Color(0xffd288) : new THREE.Color(0x000000),
    emissiveIntensity: litNight ? 0.65 : 0.0,
  }));
  cabin.position.set(0, 1.9, -0.5);
  g.add(hull, cabin);
  return g;
}

export function buildThemes() {
  const group = new THREE.Group();
  group.name = 'SydneyThemesGroup';

  const builders = {
    vivid() {
      const props = new THREE.Group();
      const pts = [];
      const vividPalette = [0xff2e97, 0x26d0ff, 0x8f4bff, 0x2cffb4, 0xffc824];

      // 1. Harbour Bridge arch chord, vertical hangers, deck edges, and granite pylons
      const halfSpan = BRIDGE_ARCH_SPAN * 0.5;
      const archRise = BRIDGE_ARCH_SUMMIT - WATER_LEVEL - 18.0;
      for (let i = 0; i <= 36; i++) {
        const f = i / 36;
        const lz = -halfSpan + f * BRIDGE_ARCH_SPAN;
        const u = lz / halfSpan;
        const lowerY = 12.0 + WATER_LEVEL + (1 - u * u) * archRise;
        const upperY = lowerY + 18.0 + u * u * 34.0;
        for (const lx of [-14.2, 16.5]) {
          const wLow = bridgeLocalToWorld(lx, lowerY, lz);
          const wUp = bridgeLocalToWorld(lx, upperY, lz);
          pts.push({ at: [wLow.x, wLow.y, wLow.z], color: vividPalette[i % vividPalette.length], size: 12.5, phase: i * 0.35, speed: 2.8, hueShift: 1.0 });
          pts.push({ at: [wUp.x, wUp.y, wUp.z], color: vividPalette[(i + 2) % vividPalette.length], size: 13.5, phase: i * 0.35 + 1.1, speed: 3.1, hueShift: 1.0 });
        }
        const wDeck = bridgeLocalToWorld(20.5, BRIDGE_DECK_Y + 2.0, lz);
        pts.push({ at: [wDeck.x, wDeck.y, wDeck.z], color: vividPalette[(i + 1) % vividPalette.length], size: 9.0, phase: i * 0.45, speed: 2.6, hueShift: 1.0 });
      }
      // Pylon projection wash
      for (const lz of [-258, 258]) {
        for (const lx of [-18, 18]) {
          for (const py of [30, 56, 80]) {
            const wp = bridgeLocalToWorld(lx, py, lz);
            pts.push({ at: [wp.x, wp.y, wp.z], color: py === 56 ? 0x26d0ff : 0xff2e97, size: 15.0, phase: lz * 0.02 + py * 0.1, speed: 2.2, hueShift: 1.0 });
          }
        }
      }

      // 2. Sydney Opera House colourful shell projections wrapping Bennelong Point (relation 9596872)
      for (let r = 0; r < 48; r++) {
        const a = (r / 48) * Math.PI * 2;
        const rad = 20 + (r % 4) * 14;
        const ox = 246 + Math.cos(a) * rad * 0.92;
        const oz = -236 + Math.sin(a) * rad * 1.48;
        const oy = 18 + (r % 5) * 11;
        pts.push({ at: [ox, oy, oz], color: vividPalette[r % vividPalette.length], size: 15.5, phase: r * 0.42, speed: 2.4, hueShift: 1.0 });
      }

      // 3. Circular Quay Wharves 2–6 canopies, station facade & waterfront promenade
      for (const wx of [-41, -91, -136, -181, -229]) {
        for (let wz = 122; wz <= 162; wz += 13) {
          pts.push({ at: [wx, 10.5, wz], color: vividPalette[Math.abs(wx + wz) % vividPalette.length], size: 9.5, phase: (wx + wz) * 0.06, speed: 2.9, hueShift: 1.0 });
        }
      }
      for (let x = -245; x <= -28; x += 14) {
        pts.push({ at: [x, 14.5, 224], color: vividPalette[Math.abs(x) % vividPalette.length], size: 10.5, phase: x * 0.08, speed: 3.1, hueShift: 1.0 });
      }

      // 4. Customs House animated facade projections
      for (let x = -174; x <= -128; x += 9) {
        for (const y of [10, 17, 23]) {
          pts.push({ at: [x, y, 294], color: y === 17 ? 0xff2e97 : 0x38d6ff, size: 10.5, phase: x * 0.14 + y * 0.2, speed: 2.6, hueShift: 1.0 });
        }
      }

      // 5. Museum of Contemporary Art (MCA) east Sydney Cove facade projections (b[137, 138, 139, 483])
      for (let z = 18; z <= 130; z += 14) {
        for (const y of [10, 18, 26]) {
          pts.push({ at: [-304, y, z], color: vividPalette[(z + y) % vividPalette.length], size: 14.0, phase: z * 0.09 + y * 0.18, speed: 2.5, hueShift: 1.0 });
        }
      }

      const lights = createFestiveLights(pts);
      props.add(lights.points);
      return {
        props,
        update(elapsed, nightFactor) {
          if (!isCalm()) lights.uniforms.uTime.value = elapsed;
          lights.uniforms.uOpacity.value = 0.28 + nightFactor * 0.94;
          return { bridgeTint: 0x32b8ff, pools: [] };
        },
      };
    },

    boxingday() {
      const props = new THREE.Group();
      const yachtCount = isLite ? 10 : 16;
      const maxiColors = [0x10284c, 0xc8242c, 0x0f5c4c, 0xf4f6f9, 0x1a3456, 0xd8a822];
      const yachts = [];
      const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
      const wakeGeo = new THREE.BufferGeometry();
      wakeGeo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0.18, -8, -4.8, 0.18, -34, 4.8, 0.18, -34,
      ], 3));

      // Tight staggered fleet heading EAST (+X) across verified open harbour water (x in [150, 880], z in [-590, -455])
      for (let i = 0; i < yachtCount; i++) {
        const col = Math.floor(i / 4);
        const row = i % 4;
        const laneZ = -575 + row * 38 + (col % 2) * 14;
        const x0 = 200 + col * 118 + row * 22;
        const mesh = createMaxiYacht(maxiColors[i % maxiColors.length], i % 3 === 0 ? 0xffffff : 0xf6f0e2, 1.18 + (i % 3) * 0.10);
        const wake = new THREE.Mesh(wakeGeo, wakeMat);
        mesh.add(wake);
        mesh.position.set(x0, WATER_LEVEL, laneZ);
        mesh.rotation.y = Math.PI / 2; // bow pointing EAST toward Sydney Heads
        props.add(mesh);
        yachts.push({ mesh, x0, laneZ, speed: 12.5 + (i % 3) * 2.2 });
      }

      // Denser crowd of spectator boats flanking both sides of the race lane (verified open water)
      const specColors = [0xd63c32, 0x2268a8, 0x208568, 0xe8b230, 0x5c6b78, 0xf4f4f0];
      const spectators = []; // where their horns are heard from
      const specCount = isLite ? 18 : 32;
      for (let i = 0; i < specCount; i++) {
        const northFlank = i % 2 === 0;
        const idx = Math.floor(i / 2);
        const bx = 185 + ((idx * 44) % 690);
        const bz = northFlank ? (-662 + (idx % 3) * 16) : (-405 + (idx % 3) * 16);
        const boat = createSpectatorBoat(specColors[i % specColors.length], false);
        boat.position.set(bx, WATER_LEVEL, bz);
        boat.rotation.y = Math.PI / 2 + ((i % 5) - 2) * 0.22;
        props.add(boat);
        spectators.push(boat.position);
      }

      return {
        props,
        sounds: { spectators },
        update(elapsed) {
          if (isCalm()) return null;
          for (const y of yachts) {
            const x = 160 + (((y.x0 - 160) + elapsed * y.speed) % 720);
            y.mesh.position.set(x, WATER_LEVEL, y.laneZ + Math.sin(elapsed * 0.65 + y.x0) * 3.2);
          }
          return null;
        },
      };
    },

    nye() {
      const props = new THREE.Group();
      const palettes = [0xffd04a, 0xff458a, 0x36dcff, 0x72ff8e, 0xff7b34, 0xe480ff, 0xfff2a6];

      // 5 verified-water harbour fireworks barges
      const barges = [
        [-640, -760],
        [-340, -680],
        [-40, -640],
        [180, -550],
        [480, -480],
      ];
      for (const [bx, bz] of barges) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(24, 2.4, 12), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.78 }));
        b.position.set(bx, WATER_LEVEL + 0.5, bz);
        props.add(b);
      }

      // Glowing harbour flotilla gathered cleanly around Port Jackson
      const flotillaColors = [0xffd088, 0x99d8ff, 0xff88b0, 0xfff0c8];
      for (let i = 0; i < (isLite ? 14 : 24); i++) {
        const bx = -60 + ((i * 58) % 920);
        const bz = i % 2 === 0 ? -490 - (i % 3) * 30 : -345 - (i % 3) * 32;
        const sb = createSpectatorBoat(flotillaColors[i % flotillaColors.length], true);
        sb.position.set(bx, WATER_LEVEL, bz);
        sb.rotation.y = Math.atan2(-168 - bx, -775 - bz);
        props.add(sb);
      }

      // 16 large high-altitude multi-ring bursts (10 in lite) across Bridge arch, deck, and 5 barges
      const wDeckW = bridgeLocalToWorld(0, 175, -135);
      const wDeckE = bridgeLocalToWorld(0, 185, 135);
      const wArchTop = bridgeLocalToWorld(0, 265, 0);
      const wArchN = bridgeLocalToWorld(0, 232, -210);
      const wArchS = bridgeLocalToWorld(0, 238, 210);
      const allBursts = [
        { cx: wArchTop.x, cy: wArchTop.y, cz: wArchTop.z, period: 3.8, offset: 0.4, radius: 132, color: 0xffd04a },
        { cx: wArchN.x, cy: wArchN.y, cz: wArchN.z, period: 4.1, offset: 1.5, radius: 108, color: 0xff458a },
        { cx: wArchS.x, cy: wArchS.y, cz: wArchS.z, period: 4.0, offset: 2.3, radius: 112, color: 0x36dcff },
        { cx: wDeckW.x, cy: wDeckW.y, cz: wDeckW.z, period: 4.4, offset: 0.9, radius: 92, color: 0x72ff8e },
        { cx: wDeckE.x, cy: wDeckE.y, cz: wDeckE.z, period: 4.3, offset: 2.8, radius: 96, color: 0xe480ff },
        { cx: -640, cy: 210, cz: -760, period: 4.6, offset: 1.2, radius: 112, color: 0xff7b34 },
        { cx: -340, cy: 235, cz: -680, period: 4.2, offset: 0.1, radius: 122, color: 0xff458a },
        { cx: -40, cy: 255, cz: -640, period: 3.9, offset: 1.8, radius: 128, color: 0xffd04a },
        { cx: 180, cy: 225, cz: -550, period: 4.5, offset: 0.6, radius: 118, color: 0x36dcff },
        { cx: 480, cy: 215, cz: -480, period: 4.3, offset: 2.1, radius: 116, color: 0x72ff8e },
        { cx: -120, cy: 280, cz: -720, period: 4.7, offset: 3.0, radius: 135, color: 0xfff2a6 },
        { cx: -460, cy: 195, cz: -600, period: 4.8, offset: 0.5, radius: 98, color: 0xe480ff },
        { cx: 310, cy: 205, cz: -510, period: 4.4, offset: 3.3, radius: 102, color: 0xff7b34 },
        { cx: 80, cy: 168, cz: -680, period: 4.0, offset: 1.1, radius: 88, color: 0xff458a },
        { cx: -240, cy: 185, cz: -840, period: 4.5, offset: 2.5, radius: 94, color: 0x36dcff },
        { cx: 560, cy: 175, cz: -540, period: 4.6, offset: 1.4, radius: 90, color: 0xffd04a },
      ];
      const burstOrigins = isLite ? allBursts.slice(0, 10) : allBursts;
      const sparksPerBurst = isLite ? 54 : 88;
      const waterfallCount = isLite ? 120 : 220;
      const total = burstOrigins.length * sparksPerBurst + waterfallCount;

      const posArr = new Float32Array(total * 3);
      const colArr = new Float32Array(total * 3);
      const sizeArr = new Float32Array(total);
      const velArr = new Float32Array(total * 3);
      const meta = [];
      const tmpCol = new THREE.Color();

      for (let b = 0; b < burstOrigins.length; b++) {
        const bo = burstOrigins[b];
        for (let k = 0; k < sparksPerBurst; k++) {
          const idx = b * sparksPerBurst + k;
          const phi = Math.acos(1 - 2 * ((k + 0.5) / sparksPerBurst));
          const theta = Math.PI * (1 + Math.sqrt(5)) * k;
          // Outer shell + bright inner core ring so bursts read richly from far & near
          const ring = k % 5 === 0 ? 0.52 : (0.78 + (k % 3) * 0.14);
          const speed = bo.radius * 0.62 * ring;
          velArr[idx * 3] = Math.sin(phi) * Math.cos(theta) * speed;
          velArr[idx * 3 + 1] = Math.cos(phi) * speed * 0.94;
          velArr[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
          sizeArr[idx] = k % 5 === 0 ? 22.0 : 16.5;
          meta.push({ kind: 0, bIdx: b });
        }
      }
      const wfStart = burstOrigins.length * sparksPerBurst;
      for (let k = 0; k < waterfallCount; k++) {
        const idx = wfStart + k;
        const f = k / waterfallCount;
        const w = bridgeLocalToWorld(k % 2 === 0 ? 22.5 : -22.5, BRIDGE_DECK_Y, -250 + f * 500);
        velArr[idx * 3] = w.x; velArr[idx * 3 + 1] = w.y; velArr[idx * 3 + 2] = w.z;
        sizeArr[idx] = 13.0;
        meta.push({ kind: 1, seed: f * 17.3 + (k % 7) * 0.4 });
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posArr, 3);
      const colAttr = new THREE.BufferAttribute(colArr, 3);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('aColor', colAttr);
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));

      const fwUniforms = { uHalfHeight: { value: 450 }, uOpacity: { value: 1.0 } };
      const mat = new THREE.ShaderMaterial({
        uniforms: fwUniforms,
        vertexShader: `
attribute vec3 aColor;
attribute float aSize;
uniform float uHalfHeight;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 1.0);
  vColor = aColor;
  // Keeps bursts clearly visible from the 3.5 km overview without blowing out up close
  gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uHalfHeight / dist, 3.2, 34.0);
  gl_Position = projectionMatrix * mv;
}`,
        fragmentShader: `
uniform float uOpacity;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(1.0 - d, 0.0), 2.8);
  float halo = pow(max(1.0 - d, 0.0), 1.4) * 0.55;
  gl_FragColor = vec4(vColor * (core + halo) * uOpacity, 1.0);
}`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.raycast = () => {};
      const sz = new THREE.Vector2();
      points.onBeforeRender = (renderer) => {
        fwUniforms.uHalfHeight.value = renderer.getDrawingBufferSize(sz).y * 0.5;
      };
      props.add(points);

      // For the sound: the ages stand still with Reduce Motion, which keeps the show silent
      const bursts = burstOrigins.map(({ cx, cy, cz }) => ({ age: 0, originX: cx, originY: cy, originZ: cz }));
      const sounds = { bursts: [] };

      function evaluateAt(t) {
        const pools = [];
        for (let b = 0; b < burstOrigins.length; b++) {
          const bo = burstOrigins[b];
          const localT = (t + bo.offset) % bo.period;
          const phase = Math.floor((t + bo.offset) / bo.period);
          const hex = palettes[(b + phase) % palettes.length];
          tmpCol.setHex(hex);
          const age = Math.max(0, localT - 0.45);
          bursts[b].age = localT;
          const fade = localT < 0.45 ? 0.0 : Math.pow(Math.max(0, 1 - age / 3.4), 1.15);
          if (fade > 0.15) {
            pools.push({ intensity: fade * 0.85, color: hex, cx: bo.cx, cz: bo.cz });
          }
          for (let k = 0; k < sparksPerBurst; k++) {
            const idx = b * sparksPerBurst + k;
            if (localT < 0.45) {
              const rise = localT / 0.45;
              if (k < 5) {
                const tail = Math.max(0, rise - k * 0.045);
                const trailFade = (1 - k / 5) * 0.42;
                posArr[idx * 3] = bo.cx;
                posArr[idx * 3 + 1] = WATER_LEVEL + tail * (bo.cy - WATER_LEVEL);
                posArr[idx * 3 + 2] = bo.cz;
                colArr[idx * 3] = 1.0 * trailFade;
                colArr[idx * 3 + 1] = 0.78 * trailFade;
                colArr[idx * 3 + 2] = 0.42 * trailFade;
              } else {
                posArr[idx * 3] = bo.cx;
                posArr[idx * 3 + 1] = -999;
                posArr[idx * 3 + 2] = bo.cz;
                colArr[idx * 3] = 0; colArr[idx * 3 + 1] = 0; colArr[idx * 3 + 2] = 0;
              }
            } else {
              const drag = 1 - Math.exp(-age * 0.92);
              posArr[idx * 3] = bo.cx + velArr[idx * 3] * drag * 1.55;
              posArr[idx * 3 + 1] = bo.cy + velArr[idx * 3 + 1] * drag * 1.45 - age * age * 8.2;
              posArr[idx * 3 + 2] = bo.cz + velArr[idx * 3 + 2] * drag * 1.55;
              const flash = age < 0.25 ? 1.45 : 1.0;
              colArr[idx * 3] = tmpCol.r * fade * flash;
              colArr[idx * 3 + 1] = tmpCol.g * fade * flash;
              colArr[idx * 3 + 2] = tmpCol.b * fade * flash;
            }
          }
        }
        for (let k = 0; k < waterfallCount; k++) {
          const idx = wfStart + k;
          const fall = (t * 0.45 + meta[idx].seed) % 1;
          const drop = fall * (BRIDGE_DECK_Y - WATER_LEVEL);
          const f = 1 - fall * 0.78;
          posArr[idx * 3] = velArr[idx * 3] + Math.sin(t * 2.2 + meta[idx].seed) * 2.5;
          posArr[idx * 3 + 1] = velArr[idx * 3 + 1] - drop;
          posArr[idx * 3 + 2] = velArr[idx * 3 + 2];
          colArr[idx * 3] = 1.0 * f;
          colArr[idx * 3 + 1] = 0.78 * f;
          colArr[idx * 3 + 2] = 0.34 * f;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        pools.sort((a, b) => b.intensity - a.intensity);
        return pools.slice(0, 3);
      }

      // Freeze on a dramatic multi-burst showcase pose under Reduce Motion and frame 0
      evaluateAt(2.4);

      return {
        props,
        sounds,
        update(elapsed, nightFactor) {
          const t = isCalm() ? 2.4 : elapsed;
          sounds.bursts = nightFactor > 0.3 ? bursts : [];
          const pools = evaluateAt(t);
          fwUniforms.uOpacity.value = Math.max(0.25, nightFactor);
          for (const p of pools) p.intensity *= nightFactor;
          return { bridgeTint: 0xffc068, pools };
        },
      };
    },
  };

  const built = {};
  let active = null;
  return {
    group,
    set(id) {
      if (active) active.props.visible = false;
      active = null;
      if (!builders[id]) return;
      if (!built[id]) {
        built[id] = builders[id]();
        built[id].props.name = `Theme_${id}`;
        group.add(built[id].props);
      }
      active = built[id];
      active.props.visible = true;
    },
    getSounds: () => active?.sounds,
    update(elapsed, nightFactor) {
      return active?.update?.(elapsed, nightFactor) || null;
    },
  };
}
