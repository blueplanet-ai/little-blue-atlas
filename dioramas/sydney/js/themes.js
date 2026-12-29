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

      // 1. Harbour Bridge arch chord & vertical hanger shimmering projections
      const halfSpan = BRIDGE_ARCH_SPAN * 0.5;
      const archRise = BRIDGE_ARCH_SUMMIT - WATER_LEVEL - 18.0;
      for (let i = 0; i <= 32; i++) {
        const f = i / 32;
        const lz = -halfSpan + f * BRIDGE_ARCH_SPAN;
        const u = lz / halfSpan;
        const lowerY = 12.0 + WATER_LEVEL + (1 - u * u) * archRise;
        const upperY = lowerY + 18.0 + u * u * 34.0;
        for (const lx of [-14.2, 16.5]) {
          const wLow = bridgeLocalToWorld(lx, lowerY, lz);
          const wUp = bridgeLocalToWorld(lx, upperY, lz);
          const col = vividPalette[i % vividPalette.length];
          pts.push({ at: [wLow.x, wLow.y, wLow.z], color: col, size: 11.5, phase: i * 0.4, speed: 2.8, hueShift: 1.0 });
          pts.push({ at: [wUp.x, wUp.y, wUp.z], color: vividPalette[(i + 2) % vividPalette.length], size: 12.5, phase: i * 0.4 + 1.1, speed: 3.1, hueShift: 1.0 });
        }
        const wDeck = bridgeLocalToWorld(20.5, BRIDGE_DECK_Y + 2.0, lz);
        pts.push({ at: [wDeck.x, wDeck.y, wDeck.z], color: vividPalette[(i + 1) % vividPalette.length], size: 8.5, phase: i * 0.5, speed: 2.6, hueShift: 1.0 });
      }

      // 2. Sydney Opera House colourful shell projections sweeping across Bennelong Point
      for (let r = 0; r < 26; r++) {
        const a = (r / 26) * Math.PI * 2;
        const rad = 28 + (r % 3) * 14;
        const ox = 250 + Math.cos(a) * rad * 0.9;
        const oz = -255 + Math.sin(a) * rad * 1.4;
        const oy = 18 + (r % 4) * 12;
        pts.push({ at: [ox, oy, oz], color: vividPalette[r % vividPalette.length], size: 14.0, phase: r * 0.55, speed: 2.4, hueShift: 1.0 });
      }

      // 3. Circular Quay waterfront promenade & Customs House facade light show
      for (let x = -235; x <= -35; x += 14) {
        pts.push({ at: [x, 12.5, 162], color: vividPalette[Math.abs(x) % vividPalette.length], size: 9.0, phase: x * 0.08, speed: 3.2, hueShift: 1.0 });
      }
      for (let x = -175; x <= -125; x += 10) {
        pts.push({ at: [x, 18.0, 294], color: 0x38d6ff, size: 10.0, phase: x * 0.12, speed: 2.5, hueShift: 1.0 });
      }

      const lights = createFestiveLights(pts);
      props.add(lights.points);
      return {
        props,
        update(elapsed, nightFactor) {
          if (!isCalm()) lights.uniforms.uTime.value = elapsed;
          lights.uniforms.uOpacity.value = 0.25 + nightFactor * 0.90;
          return null;
        },
      };
    },

    boxingday() {
      const props = new THREE.Group();
      const yachtCount = isLite ? 8 : 12;
      const maxiColors = [0x142c54, 0xc8242c, 0x0f5c4c, 0xf2f4f7, 0x1e3858, 0xd8a822];
      const yachts = [];
      // Racing fleet heading EAST (+X) across open Port Jackson past Opera House & Fort Denison
      for (let i = 0; i < yachtCount; i++) {
        const laneZ = -580 + ((i % 4) - 1.5) * 62;
        const x0 = 40 + i * 78;
        const mesh = createMaxiYacht(maxiColors[i % maxiColors.length], i % 3 === 0 ? 0xf6f8fb : 0xffeed2, 1.05 + (i % 3) * 0.12);
        mesh.position.set(x0, WATER_LEVEL, laneZ);
        mesh.rotation.y = Math.PI / 2; // bow pointing EAST toward Sydney Heads!
        props.add(mesh);
        yachts.push({ mesh, x0, laneZ, speed: 12.0 + (i % 3) * 2.5 });
      }

      // Crowd of spectator boats flanking both sides of the race lane (verified open water)
      const specColors = [0xd63c32, 0x2268a8, 0x208568, 0xe8b230, 0x5c6b78, 0xf4f4f0];
      const specCount = isLite ? 16 : 24;
      for (let i = 0; i < specCount; i++) {
        const northFlank = i % 2 === 0;
        const bx = 120 + ((i * 53) % 920);
        const bz = northFlank ? (-690 + (i % 3) * 28) : (-410 - (i % 3) * 26);
        const boat = createSpectatorBoat(specColors[i % specColors.length], false);
        boat.position.set(bx, WATER_LEVEL, bz);
        boat.rotation.y = Math.PI / 2 + ((i % 5) - 2) * 0.18;
        props.add(boat);
      }

      return {
        props,
        update(elapsed) {
          if (isCalm()) return null;
          for (const y of yachts) {
            const x = ((y.x0 + elapsed * y.speed + 120) % 1180) - 80;
            y.mesh.position.set(x, WATER_LEVEL, y.laneZ + Math.sin(elapsed * 0.6 + y.x0) * 4.5);
          }
          return null;
        },
      };
    },

    nye() {
      const props = new THREE.Group();
      const palettes = [0xffcf54, 0xff4c88, 0x38d8ff, 0x72ff8e, 0xff7b38, 0xe688ff];

      // 3 verified-water harbour fireworks barges + Harbour Bridge arch & deck waterfall
      const barges = [
        [-340, -680],
        [140, -560],
        [480, -480],
      ];
      const bargeMeshes = [];
      for (const [bx, bz] of barges) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 11), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.78 }));
        b.position.set(bx, WATER_LEVEL + 0.5, bz);
        props.add(b);
        bargeMeshes.push(b);
      }

      // Glowing harbour flotilla gathered cleanly around Port Jackson (verified water)
      const flotillaColors = [0xffd088, 0x99d8ff, 0xff88b0, 0xfff0c8];
      for (let i = 0; i < (isLite ? 12 : 20); i++) {
        const bx = -80 + ((i * 71) % 980);
        const bz = i % 2 === 0 ? -510 - (i % 3) * 35 : -350 - (i % 3) * 40;
        const sb = createSpectatorBoat(flotillaColors[i % flotillaColors.length], true);
        sb.position.set(bx, WATER_LEVEL, bz);
        sb.rotation.y = Math.atan2(-168 - bx, -775 - bz);
        props.add(sb);
      }

      // Particle burst pool (spherical chrysanthemum shells + golden Harbour Bridge deck waterfall)
      const burstOrigins = [
        { cx: -168, cy: 205, cz: -775, period: 4.4, offset: 0.2, color: 0xffd252 }, // above Bridge arch summit
        { cx: -340, cy: 175, cz: -680, period: 4.6, offset: 0.9, color: 0xff4c92 }, // West barge
        { cx: 140, cy: 185, cz: -560, period: 4.8, offset: 0.6, color: 0x38dcff },  // Centre barge
        { cx: 480, cy: 170, cz: -480, period: 4.5, offset: 0.0, color: 0x7eff96 },  // East barge
      ];
      const sparksPerBurst = isLite ? 55 : 90;
      const waterfallCount = isLite ? 80 : 140;
      const total = burstOrigins.length * sparksPerBurst + waterfallCount;

      const posArr = new Float32Array(total * 3);
      const colArr = new Float32Array(total * 3);
      const velArr = new Float32Array(total * 3);
      const meta = []; // { kind, bIdx, seed }
      const tmpCol = new THREE.Color();

      for (let b = 0; b < burstOrigins.length; b++) {
        const bo = burstOrigins[b];
        tmpCol.setHex(bo.color);
        for (let k = 0; k < sparksPerBurst; k++) {
          const idx = b * sparksPerBurst + k;
          const phi = Math.acos(1 - 2 * ((k + 0.5) / sparksPerBurst));
          const theta = Math.PI * (1 + Math.sqrt(5)) * k;
          const speed = 36 + (k % 5) * 9.5;
          velArr[idx * 3] = Math.sin(phi) * Math.cos(theta) * speed;
          velArr[idx * 3 + 1] = Math.cos(phi) * speed * 0.92;
          velArr[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
          colArr[idx * 3] = tmpCol.r; colArr[idx * 3 + 1] = tmpCol.g; colArr[idx * 3 + 2] = tmpCol.b;
          meta.push({ kind: 0, bIdx: b, seed: (k * 17) % 100 });
        }
      }
      // Golden bridge deck waterfall cascading down toward harbour water
      const wfStart = burstOrigins.length * sparksPerBurst;
      tmpCol.setHex(0xffd06a);
      for (let k = 0; k < waterfallCount; k++) {
        const idx = wfStart + k;
        const f = k / waterfallCount;
        const w = bridgeLocalToWorld(22.0, BRIDGE_DECK_Y, -240 + f * 480);
        velArr[idx * 3] = w.x; velArr[idx * 3 + 1] = w.y; velArr[idx * 3 + 2] = w.z;
        colArr[idx * 3] = tmpCol.r; colArr[idx * 3 + 1] = tmpCol.g; colArr[idx * 3 + 2] = tmpCol.b;
        meta.push({ kind: 1, seed: f * 13.7 });
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posArr, 3);
      const colAttr = new THREE.BufferAttribute(colArr, 3);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', colAttr);

      const sparkTex = createSparkTexture();
      const mat = new THREE.PointsMaterial({
        size: 28,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      props.add(points);

      function evaluateAt(t) {
        let bestGlow = { intensity: 0, color: 0xffd252, cx: -168, cz: -775 };
        for (let b = 0; b < burstOrigins.length; b++) {
          const bo = burstOrigins[b];
          const localT = (t + bo.offset) % bo.period;
          const phase = Math.floor((t + bo.offset) / bo.period);
          const hex = palettes[(b + phase) % palettes.length];
          tmpCol.setHex(hex);
          const age = Math.max(0, localT - 0.5);
          const fade = localT < 0.5 ? 0.0 : Math.max(0, 1 - age / 3.4);
          if (fade > bestGlow.intensity) {
            bestGlow = { intensity: fade * 0.92, color: hex, cx: bo.cx, cz: bo.cz };
          }
          for (let k = 0; k < sparksPerBurst; k++) {
            const idx = b * sparksPerBurst + k;
            if (localT < 0.5) {
              // Rising rocket flare
              posArr[idx * 3] = bo.cx;
              posArr[idx * 3 + 1] = WATER_LEVEL + (localT / 0.5) * (bo.cy - WATER_LEVEL);
              posArr[idx * 3 + 2] = bo.cz;
              colArr[idx * 3] = 1.0; colArr[idx * 3 + 1] = 0.88; colArr[idx * 3 + 2] = 0.58;
            } else {
              const drag = 1 - Math.exp(-age * 0.85);
              posArr[idx * 3] = bo.cx + velArr[idx * 3] * drag * 1.6;
              posArr[idx * 3 + 1] = bo.cy + velArr[idx * 3 + 1] * drag * 1.5 - age * age * 9.0;
              posArr[idx * 3 + 2] = bo.cz + velArr[idx * 3 + 2] * drag * 1.6;
              colArr[idx * 3] = tmpCol.r * fade;
              colArr[idx * 3 + 1] = tmpCol.g * fade;
              colArr[idx * 3 + 2] = tmpCol.b * fade;
            }
          }
        }
        // Waterfall sparks
        for (let k = 0; k < waterfallCount; k++) {
          const idx = wfStart + k;
          const fall = (t * 0.42 + meta[idx].seed) % 1;
          const drop = fall * (BRIDGE_DECK_Y - WATER_LEVEL);
          const f = 1 - fall * 0.85;
          posArr[idx * 3] = velArr[idx * 3] + Math.sin(t * 2 + meta[idx].seed) * 2.2;
          posArr[idx * 3 + 1] = velArr[idx * 3 + 1] - drop;
          posArr[idx * 3 + 2] = velArr[idx * 3 + 2];
          colArr[idx * 3] = 1.0 * f;
          colArr[idx * 3 + 1] = 0.80 * f;
          colArr[idx * 3 + 2] = 0.36 * f;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        return bestGlow;
      }

      // Immediately place vivid mid-burst pose for Reduce Motion and first frame!
      evaluateAt(3.2);

      return {
        props,
        update(elapsed, nightFactor) {
          const t = isCalm() ? 3.2 : elapsed;
          const glow = evaluateAt(t);
          mat.opacity = Math.max(0.2, nightFactor);
          glow.intensity *= nightFactor;
          return glow;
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
    update(elapsed, nightFactor) {
      return active?.update?.(elapsed, nightFactor) || null;
    },
  };
}

function createSparkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.50, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
