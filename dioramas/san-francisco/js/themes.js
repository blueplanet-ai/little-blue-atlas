import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER39_DECK, LANDMARKS, latLonToXZ } from './config.js';
import { createAirShow } from './airshow.js';
import { isLite } from './device.js';

/**
 * Lazy-built theme dressing for San Francisco:
 * - Pride: Market Street rainbow flags, Civic Center Plaza flag, parade floats, long carried flag, marchers & crowd.
 * - Fleet Week: an air show (airshow.js), two lines of ships and fireboats, visiting ships at Piers 27 and 35, spectator
 *   sailboats, and Embarcadero US/signal flags with waterfront spectators.
 * Each theme is built the first time it is picked, so Everyday pays nothing for it.
 */

const WATER_Y = 0.65;
const PIER_DECK_Y = 2.4;
const CIVIC_ROT_Y = 0.156;
const RAINBOW = [0xe40303, 0xff8c00, 0xffed00, 0x008026, 0x004dff, 0x750787];
const SIGNAL_PALETTE = [0xd92b2b, 0xf2c824, 0x1c4da8, 0xf4f4f0, 0x1e252c];
const MARKET_START = [866, 146];
const MARKET_END = [-699, 1705];
const PARADE_LINE_LEN = Math.hypot(MARKET_END[0] - MARKET_START[0], MARKET_END[1] - MARKET_START[1]);

const line = ({ from, to }) => {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [dx, dz] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
  return { len, dx, dz, angle: Math.atan2(dx, dz), at: (d, side = 0) => [from[0] + dx * d - dz * side, from[1] + dz * d + dx * side] };
};
const noise = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function paint(geo, hex) {
  const color = new THREE.Color(hex);
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const count = flat.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  flat.deleteAttribute('uv');
  return flat;
}

function scatter(geo, material, spots) {
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, spots.length));
  const dummy = new THREE.Object3D();
  if (spots.length === 0) {
    mesh.count = 0;
    return mesh;
  }
  spots.forEach(({ x, y, z, turn = 0, scale = 1, color }, i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, turn, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (color !== undefined) mesh.setColorAt(i, new THREE.Color(color));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/** Distance-attenuated shimmering bulb points so night outlines stay crisp without turning into glare. */
function createOutlineLights(points) {
  const count = points.length;
  const posArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);
  const metaArr = new Float32Array(count * 3); // [size, phase, speed]
  const tmpCol = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const p = points[i];
    posArr[i * 3] = p.at[0];
    posArr[i * 3 + 1] = p.at[1];
    posArr[i * 3 + 2] = p.at[2];
    tmpCol.setHex(p.color ?? 0xffdc92);
    colArr[i * 3] = tmpCol.r;
    colArr[i * 3 + 1] = tmpCol.g;
    colArr[i * 3 + 2] = tmpCol.b;
    metaArr[i * 3] = p.size ?? 4.6;
    metaArr[i * 3 + 1] = p.phase ?? (i * 1.13);
    metaArr[i * 3 + 2] = p.speed ?? 2.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 3));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uHalfHeight: { value: 400 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
attribute vec3 aColor;
attribute vec3 aMeta;
uniform float uTime;
uniform float uOpacity;
uniform float uHalfHeight;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 1.0);
  float tw = 0.84 + 0.16 * sin(uTime * aMeta.z + aMeta.y);
  vColor = aColor * uOpacity * tw;
  vColor *= min(1.0, 1500.0 / dist);
  float sz = aMeta.x * (0.92 + 0.1 * tw);
  gl_PointSize = clamp(sz * projectionMatrix[1][1] * uHalfHeight / dist, 3.2, 16.0);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(1.0 - d, 0.0), 3.4);
  float halo = pow(max(1.0 - d, 0.0), 1.6) * 0.42;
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

function createWakeTexture() {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1); // 0 = stern, 1 = far behind
    const alpha = Math.pow(1 - v, 1.45) * 0.58;
    const spread = 0.14 + v * 0.36;
    const lx = w * (0.5 - spread);
    const rx = w * (0.5 + spread);
    const grad = ctx.createLinearGradient(0, y, w, y);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(Math.max(0.01, lx / w), `rgba(244,250,255,${alpha.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(232,244,252,${(alpha * 0.45).toFixed(3)})`);
    grad.addColorStop(Math.min(0.99, rx / w), `rgba(244,250,255,${alpha.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, w, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUSFlagTexture() {
  const w = 128;
  const h = 68;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const sh = h / 13;
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b22234' : '#f5f5f5';
    ctx.fillRect(0, i * sh, w, sh + 0.5);
  }
  const cw = w * 0.42;
  const ch = sh * 7;
  ctx.fillStyle = '#1b3668';
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = '#ffffff';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const sx = 4.5 + col * 8.2 + (row % 2 ? 2.0 : 0);
      const sy = 3.8 + row * 6.8;
      if (sx < cw - 2) ctx.fillRect(sx, sy, 2.2, 2.2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMarketRoute(roadsData) {
  const [x0, z0] = MARKET_START;
  const [x1, z1] = MARKET_END;
  const ux = (x1 - x0) / PARADE_LINE_LEN;
  const uz = (z1 - z0) / PARADE_LINE_LEN;
  const nx = -uz; // NW perpendicular
  const nz = ux;

  const mktSegs = [];
  for (const r of roadsData?.roads || []) {
    if ((r.n || '').toLowerCase() !== 'market street' || !r.p || r.p.length < 2) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      mktSegs.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]]);
    }
  }

  const samples = [];
  for (let d = 0; d <= 2200; d += 20) {
    const perps = [];
    for (const [ax, az, bx, bz] of mktSegs) {
      const da = (ax - x0) * ux + (az - z0) * uz;
      const db = (bx - x0) * ux + (bz - z0) * uz;
      if ((da <= d && d <= db) || (db <= d && d <= da)) {
        if (Math.abs(db - da) > 1e-3) {
          const t = (d - da) / (db - da);
          const cx = ax + (bx - ax) * t;
          const cz = az + (bz - az) * t;
          perps.push((cx - x0) * nx + (cz - z0) * nz);
        }
      }
    }
    if (perps.length === 0) continue;
    perps.sort((a, b) => a - b);
    let midP;
    let halfW;
    if (d >= 1665 && perps[perps.length - 1] - perps[0] >= 6.5) {
      midP = 0.5 * (perps[0] + perps[perps.length - 1]);
      halfW = 0.5 * (perps[perps.length - 1] - perps[0]) + 6.75;
    } else {
      const trend = 3.5 - (d / 1665) * 2.9;
      midP = perps.reduce((best, p) => (Math.abs(p - trend) < Math.abs(best - trend) ? p : best), perps[0]);
      halfW = 6.75;
    }
    samples.push({ d, x: x0 + ux * d + nx * midP, z: z0 + uz * d + nz * midP, halfW });
  }

  const maxD = samples.length ? samples[samples.length - 1].d : 2200;
  function sampleAt(rawD) {
    const d = THREE.MathUtils.clamp(rawD, 0, maxD);
    let i = 0;
    while (i < samples.length - 2 && samples[i + 1].d < d) i++;
    const a = samples[i];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const span = Math.max(1e-4, b.d - a.d);
    const f = THREE.MathUtils.clamp((d - a.d) / span, 0, 1);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segL = Math.hypot(dx, dz) || 1;
    const fx = dx / segL;
    const fz = dz / segL;
    return {
      x: a.x + dx * f,
      z: a.z + dz * f,
      halfW: a.halfW + (b.halfW - a.halfW) * f,
      fx,
      fz,
      rx: -fz, // NW side (+1)
      rz: fx,
    };
  }
  return { maxD, sampleAt };
}

function buildRainbowBannerGeos(width, height, xOffset, yBottom, thickness = 0.08) {
  const stripeH = height / 6;
  const geos = [];
  for (let i = 0; i < 6; i++) {
    // Red (index 0) at the top, violet (index 5) at the bottom
    const sy = yBottom + height - (i + 0.5) * stripeH;
    geos.push(paint(new THREE.BoxGeometry(width, stripeH + 0.005, thickness).translate(xOffset, sy, 0), RAINBOW[i]));
  }
  return geos;
}

function buildFloatGeometry(variant) {
  const parts = [];
  const deckColors = [0xff3b6b, 0xff5a8f, 0xff9f1c, 0x16b8b2, 0x2ca84f, 0x1e64e8, 0x8a30cc, 0xd82848];
  const deckCol = deckColors[variant % deckColors.length];

  // Low flatbed chassis + front cab (local +Z is forward, width <= 3.1 m to clear boarding islands)
  parts.push(paint(new THREE.BoxGeometry(3.0, 0.72, 13.8).translate(0, 0.92, -0.4), deckCol));
  parts.push(paint(new THREE.BoxGeometry(2.9, 0.35, 13.9).translate(0, 0.56, -0.4), 0xf6f6f6));
  parts.push(paint(new THREE.BoxGeometry(2.45, 1.45, 2.7).translate(0, 1.38, 6.2), variant % 2 === 0 ? 0xf6f7f9 : deckCol));
  parts.push(paint(new THREE.BoxGeometry(2.2, 0.65, 1.35).translate(0, 1.65, 6.7), 0x253240));
  for (const wx of [-1.42, 1.42]) {
    for (const wz of [5.8, -1.8, -5.2]) {
      parts.push(paint(new THREE.CylinderGeometry(0.55, 0.55, 0.34, 8).rotateZ(Math.PI / 2).translate(wx, 0.55, wz), 0x20262c));
    }
  }
  // Six-stripe rainbow skirt banner along both sides of the float
  const sh = 0.14;
  for (const sx of [-1.53, 1.53]) {
    for (let s = 0; s < 6; s++) {
      parts.push(paint(new THREE.BoxGeometry(0.06, sh + 0.005, 11.4).translate(sx, 1.24 - (s + 0.5) * sh, -1.0), RAINBOW[s]));
    }
  }

  // Distinct sculptural Pride centerpiece per float (strictly generic, no logos or text)
  const v = variant % 8;
  if (v === 0 || v === 7) {
    // Sweeping rainbow arch(es)
    const archOffsets = v === 7 ? [-1.8, -4.6] : [-1.8];
    for (const az of archOffsets) {
      for (let s = 0; s < 6; s++) {
        const r = 1.45 - s * 0.16;
        const tube = new THREE.TorusGeometry(r, 0.095, 5, 18, Math.PI);
        if (v === 7 && az < -3) tube.rotateY(0.45);
        parts.push(paint(tube.translate(0, 1.35, az), RAINBOW[s]));
      }
    }
    if (v === 7) parts.push(paint(new THREE.OctahedronGeometry(0.75, 0).translate(0, 4.15, -3.2), 0xffd633));
  } else if (v === 1) {
    // Bright balloon cluster rising over stage
    const bSpots = [
      [0, 3.85, -1.8, 0.85], [-0.82, 3.35, -0.8, 0.62], [0.82, 3.35, -0.8, 0.62],
      [-0.78, 3.45, -3.0, 0.66], [0.78, 3.45, -3.0, 0.66], [0, 3.25, -4.4, 0.72],
    ];
    bSpots.forEach(([bx, by, bz, br], k) => {
      parts.push(paint(new THREE.SphereGeometry(br, 9, 7).translate(bx, by, bz), RAINBOW[k % 6]));
    });
  } else if (v === 2) {
    // Sunburst fanned rays
    parts.push(paint(new THREE.SphereGeometry(0.95, 9, 7).translate(0, 2.35, -2.5), 0xffed00));
    for (let k = 0; k < 7; k++) {
      const ang = (k / 6 - 0.5) * 1.9;
      parts.push(paint(new THREE.BoxGeometry(0.24, 2.7, 0.24).translate(0, 1.35, 0).rotateZ(ang).translate(0, 2.25, -2.5), RAINBOW[k % 6]));
    }
  } else if (v === 3) {
    // Stepped geometric prism towers
    for (let k = 0; k < 6; k++) {
      const h = 1.1 + (k % 3) * 0.95;
      const px = (k % 2 === 0 ? -0.68 : 0.68);
      const pz = 0.6 - k * 1.15;
      parts.push(paint(new THREE.BoxGeometry(0.95, h, 0.95).translate(px, 1.28 + h * 0.5, pz), RAINBOW[k]));
    }
  } else if (v === 4) {
    // Stylized garden canopy with giant colorful blooms
    for (const [fx, fy, fz, col] of [
      [-0.7, 2.9, 0.1, 0xe40303], [0.7, 3.1, -0.8, 0xff8c00], [0, 3.7, -2.2, 0xffed00],
      [-0.75, 3.0, -3.6, 0x008026], [0.75, 3.2, -4.4, 0x004dff], [0, 2.95, -5.6, 0x750787],
    ]) {
      parts.push(paint(new THREE.CylinderGeometry(0.08, 0.1, fy - 1.2, 5).translate(fx, 1.2 + (fy - 1.2) * 0.5, fz), 0x1e7a34));
      parts.push(paint(new THREE.DodecahedronGeometry(0.72, 0).scale(1, 0.65, 1).translate(fx, fy, fz), col));
    }
  } else if (v === 5) {
    // Twin wave ribbons arcing down the stage
    for (let s = 0; s < 6; s++) {
      const h = 2.0 + Math.sin(s * 0.9) * 1.05;
      parts.push(paint(new THREE.BoxGeometry(0.32, h, 1.65).translate(-0.8 + (s % 2) * 1.6, 1.28 + h * 0.5, 1.6 - s * 1.35), RAINBOW[s]));
    }
  } else {
    // Floating tilted diamond discs
    for (let k = 0; k < 6; k++) {
      const y = 2.6 + (k % 2) * 0.95;
      const z = 1.4 - k * 1.35;
      const disc = new THREE.OctahedronGeometry(0.68, 0).scale(0.32, 1.25, 1.25).rotateY(k * 0.55);
      parts.push(paint(disc.translate(k % 2 === 0 ? -0.5 : 0.5, y, z), RAINBOW[k]));
    }
  }

  // Cheerful bright figures standing on the float deck
  for (let p = 0; p < 4; p++) {
    const px = p % 2 === 0 ? -0.95 : 0.95;
    const pz = 2.8 - p * 2.1;
    parts.push(paint(new THREE.CylinderGeometry(0.2, 0.24, 1.05, 5).translate(px, 1.82, pz), RAINBOW[(p + variant) % 6]));
    parts.push(paint(new THREE.SphereGeometry(0.22, 6, 5).translate(px, 2.55, pz), 0xf0c6a4));
  }

  return mergeGeometries(parts);
}

/** Generic sleek naval-grey ship (no ship names, hull numbers, seals, or weapons firing). */
function buildNavalShip({ length, beam, height, style = 'frigate' }) {
  const hullMatGrey = 0x74808b;
  const deckGrey = 0x46505a;
  const upperGrey = 0x8b96a0;
  const darkGrey = 0x2f3842;
  const halfL = length * 0.5;
  const halfB = beam * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(0, -halfL);
  shape.quadraticCurveTo(halfB * 0.96, -halfL + 6, halfB, -halfL * 0.72);
  shape.lineTo(halfB, halfL * 0.42);
  shape.quadraticCurveTo(halfB * 0.88, halfL * 0.84, 0, halfL);
  shape.quadraticCurveTo(-halfB * 0.88, halfL * 0.84, -halfB, halfL * 0.42);
  shape.lineTo(-halfB, -halfL * 0.72);
  shape.quadraticCurveTo(-halfB * 0.96, -halfL + 6, 0, -halfL);

  const parts = [];
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  parts.push(paint(hullGeo, hullMatGrey));

  // Dark waterline boot stripe
  const bootGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false });
  bootGeo.rotateX(-Math.PI / 2);
  bootGeo.scale(1.015, 1, 1.008);
  parts.push(paint(bootGeo, darkGrey));

  // Flat dark-grey upper weather deck
  const deckGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false });
  deckGeo.rotateX(-Math.PI / 2);
  deckGeo.scale(0.95, 1, 0.97);
  deckGeo.translate(0, height - 0.1, 0);
  parts.push(paint(deckGeo, deckGrey));

  const lightPts = [];
  // Hull sheer-line warm outline lights along port and starboard rails
  const lightStep = isLite ? 18 : 12;
  for (let z = -halfL * 0.88; z <= halfL * 0.88; z += lightStep) {
    const f = 1 - Math.pow(Math.max(0, Math.abs(z) - halfL * 0.42) / (halfL * 0.58), 1.8);
    const bx = halfB * THREE.MathUtils.clamp(f, 0.18, 1.0);
    lightPts.push({ at: [bx, height + 0.8, z], size: 4.4 });
    lightPts.push({ at: [-bx, height + 0.8, z], size: 4.4 });
  }

  let mastTopA = [0, height + 18, halfL * 0.14];
  let mastTopB = [0, height + 14, -halfL * 0.18];

  if (style === 'large') {
    // Large flat-deck amphibious / transport ship with offset island superstructure
    const islandX = -halfB * 0.46;
    parts.push(paint(new THREE.BoxGeometry(beam * 0.36, 9.5, length * 0.32).translate(islandX, height + 4.75, -length * 0.02), upperGrey));
    parts.push(paint(new THREE.BoxGeometry(beam * 0.32, 4.6, length * 0.16).translate(islandX, height + 11.4, length * 0.04), hullMatGrey));
    parts.push(paint(new THREE.BoxGeometry(beam * 0.34, 1.4, 3.2).translate(islandX, height + 12.2, length * 0.115), darkGrey));
    // Subtle flight-deck centerline dashes
    for (let z = -halfL * 0.8; z <= halfL * 0.72; z += 16) {
      parts.push(paint(new THREE.BoxGeometry(0.45, 0.14, 7.2).translate(halfB * 0.25, height + 0.28, z), 0xdce1e6));
    }
    const mastH = 19;
    parts.push(paint(new THREE.CylinderGeometry(0.35, 0.9, mastH, 6).translate(islandX, height + 12.5 + mastH * 0.5, length * 0.03), upperGrey));
    parts.push(paint(new THREE.BoxGeometry(5.6, 0.5, 0.6).translate(islandX, height + 24, length * 0.03), darkGrey));
    parts.push(paint(new THREE.CylinderGeometry(0.3, 0.75, 13, 6).translate(islandX, height + 12.5 + 6.5, -length * 0.12), upperGrey));
    mastTopA = [islandX, height + 30.5, length * 0.03];
    mastTopB = [islandX, height + 25.0, -length * 0.12];
  } else {
    // Sleek frigate / visiting / patrol vessel with stepped central superstructure
    const supW = beam * 0.72;
    const supL = length * 0.34;
    const supH = style === 'visiting' ? 7.8 : style === 'patrol' ? 5.6 : 6.8;
    parts.push(paint(new THREE.BoxGeometry(supW, supH, supL).translate(0, height + supH * 0.5, -length * 0.02), upperGrey));
    parts.push(paint(new THREE.BoxGeometry(supW * 0.84, supH * 0.58, supL * 0.48).translate(0, height + supH + supH * 0.28, length * 0.06), hullMatGrey));
    // Bridge window strip
    parts.push(paint(new THREE.BoxGeometry(supW * 0.88, 1.15, 2.2).translate(0, height + supH + supH * 0.36, length * 0.135), darkGrey));
    // Aft hangar block & funnel
    parts.push(paint(new THREE.BoxGeometry(supW * 0.76, supH * 0.68, supL * 0.32).translate(0, height + supH * 0.34, -length * 0.22), upperGrey));
    parts.push(paint(new THREE.BoxGeometry(supW * 0.42, 4.8, 4.4).translate(0, height + supH + 2.4, -length * 0.09), darkGrey));
    // Twin radar masts
    const mA = style === 'visiting' ? 19 : style === 'patrol' ? 11 : 16;
    const mB = style === 'visiting' ? 14 : style === 'patrol' ? 9 : 12;
    const zA = length * 0.06;
    const zB = -length * 0.12;
    parts.push(paint(new THREE.CylinderGeometry(0.28, 0.75, mA, 6).translate(0, height + supH + 1.5 + mA * 0.5, zA), upperGrey));
    parts.push(paint(new THREE.BoxGeometry(5.0, 0.42, 0.55).translate(0, height + supH + 1.5 + mA * 0.72, zA), darkGrey));
    parts.push(paint(new THREE.CylinderGeometry(0.24, 0.6, mB, 6).translate(0, height + supH + mB * 0.5, zB), upperGrey));
    mastTopA = [0, height + supH + 1.5 + mA - 0.5, zA];
    mastTopB = [0, height + supH + mB - 0.5, zB];

    // Aft deck helipad circle (generic marking, no letters/numbers)
    parts.push(paint(new THREE.RingGeometry(halfB * 0.42, halfB * 0.54, 16).rotateX(-Math.PI / 2).translate(0, height + 0.3, -halfL * 0.72), 0xdce1e6));
  }

  // Bow & stern flagstaffs
  const bowStaff = [0, height + 4.0, halfL - 3.0];
  const sternStaff = [0, height + 3.8, -halfL + 3.0];
  parts.push(paint(new THREE.CylinderGeometry(0.12, 0.16, 4.5, 5).translate(0, height + 2.0, halfL - 3.0), 0xcfd6dc));
  parts.push(paint(new THREE.CylinderGeometry(0.12, 0.16, 4.2, 5).translate(0, height + 1.9, -halfL + 3.0), 0xcfd6dc));

  // Dress-line warm light points from bow -> foremast -> mainmast -> stern
  const dressNodes = [bowStaff, mastTopA, mastTopB, sternStaff];
  for (let s = 0; s < dressNodes.length - 1; s++) {
    const a = dressNodes[s];
    const b = dressNodes[s + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(4, Math.floor(segLen / (isLite ? 10 : 7)));
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const sag = Math.sin(f * Math.PI) * 1.1;
      lightPts.push({
        at: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag, a[2] + (b[2] - a[2]) * f],
        size: 4.1,
      });
    }
  }

  return { geometry: mergeGeometries(parts), lightPts, dressNodes };
}

function buildSignalFlagString(dressNodes) {
  const parts = [];
  let flagIdx = 0;
  for (let s = 0; s < dressNodes.length - 1; s++) {
    const a = dressNodes[s];
    const b = dressNodes[s + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const count = Math.max(4, Math.floor(segLen / 4.2));
    for (let k = 1; k < count; k++) {
      const f = k / count;
      const sag = Math.sin(f * Math.PI) * 1.1;
      const fx = a[0] + (b[0] - a[0]) * f;
      const fy = a[1] + (b[1] - a[1]) * f - sag;
      const fz = a[2] + (b[2] - a[2]) * f;
      const col = SIGNAL_PALETTE[flagIdx % SIGNAL_PALETTE.length];
      parts.push(paint(new THREE.BoxGeometry(0.14, 1.45, 1.25).translate(fx, fy - 0.85, fz), col));
      flagIdx++;
    }
    // Thin taut dress cable
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const cable = new THREE.CylinderGeometry(0.06, 0.06, segLen, 4);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    cable.applyQuaternion(q);
    cable.translate((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 - 0.55, (a[2] + b[2]) * 0.5);
    parts.push(paint(cable, 0x2a3138));
  }
  return mergeGeometries(parts);
}

/** Three-masted sailing ship with white square sails on a dark hull. Bow towards +z. */
function buildTallShip() {
  const halfL = 26;
  const halfB = 4.6;
  const shape = new THREE.Shape();
  shape.moveTo(0, -halfL);
  shape.quadraticCurveTo(halfB, -halfL * 0.5, halfB, 0);
  shape.quadraticCurveTo(halfB, halfL * 0.6, 1.6, halfL);
  shape.lineTo(-1.6, halfL);
  shape.quadraticCurveTo(-halfB, halfL * 0.6, -halfB, 0);
  shape.quadraticCurveTo(-halfB, -halfL * 0.5, 0, -halfL);
  // The shape's y becomes -z when it is laid flat
  const layer = (depth, y, hex, k = 1) => paint(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2).scale(k, 1, k).translate(0, y, 0), hex);
  const parts = [layer(4.6, 0, 0x22303c), layer(0.7, 3.2, 0xf2efe6, 1.012), layer(0.3, 4.6, 0xa77f55, 0.97)];
  parts.push(paint(new THREE.BoxGeometry(4.4, 2, 7).translate(0, 5.8, -16), 0xf2efe6));
  parts.push(paint(new THREE.CylinderGeometry(0.16, 0.36, 17, 5).rotateX(1.25).translate(0, 7.6, halfL + 6), 0x8a5e39));
  const lightPts = [];
  for (const [z, h] of [[13, 36], [-1, 40], [-15, 33]]) {
    parts.push(paint(new THREE.CylinderGeometry(0.22, 0.46, h, 6).translate(0, 4.6 + h / 2, z), 0x8a5e39));
    let y = 9;
    for (const [w, sailH] of [[17, 0.3], [14.5, 0.25], [11.5, 0.2], [8, 0.13]]) {
      const tall = h * sailH;
      // Sails belly forward: a slice of a cylinder standing on the yard
      const sail = new THREE.CylinderGeometry(w * 0.72, w * 0.78, tall, 7, 1, true, -0.76, 1.52);
      parts.push(paint(sail.translate(0, y + tall / 2, z - w * 0.42), 0xfaf6ea));
      parts.push(paint(new THREE.BoxGeometry(w * 1.12, 0.3, 0.3).translate(0, y + tall + 0.2, z + 0.7), 0x8a5e39));
      y += tall + 0.9;
    }
    for (let k = 1; k <= 5; k++) lightPts.push({ at: [0, 4.6 + (h * k) / 5, z], size: 4.2 });
  }
  for (const [z0, y0, y1] of [[14, 9, 31], [16, 9, 23]]) {
    const jib = new THREE.BufferGeometry();
    jib.setAttribute('position', new THREE.Float32BufferAttribute([0, y1, z0, 0.6, y0, z0 + 1, 0, y0 + 1, halfL + 26 - z0], 3));
    jib.computeVertexNormals();
    parts.push(paint(jib, 0xf4efe0));
  }
  for (let z = -22; z <= 22; z += 11) lightPts.push({ at: [halfB, 5.4, z], size: 4 }, { at: [-halfB, 5.4, z], size: 4 });
  return { geometry: mergeGeometries(parts), lightPts };
}

function buildWatcherSailboat() {
  const sail = (pts, hex) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.computeVertexNormals();
    return paint(geo, hex);
  };
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(1.7, 0.7, 1.5, 8, 1).scale(1, 1, 3.2).translate(0, 0.6, 0), 0xf6f6f2),
    paint(new THREE.CylinderGeometry(0.08, 0.12, 14, 4).translate(0, 8, 0.6), 0xd8dde2),
    sail([0, 14.6, 0.4, 0.5, 2.2, 0.3, 0.9, 2.2, -5], 0xffffff),
    sail([0, 12.6, 0.8, 0, 1.8, 5.2, 0.7, 2, 0.6], 0xf3ece0),
  ]);
}

/** Lead red fireboat with 3 arching white water-spray plumes. */
function buildFireboat() {
  const halfL = 18;
  const halfB = 4.6;
  const shape = new THREE.Shape();
  shape.moveTo(0, -halfL);
  shape.quadraticCurveTo(halfB, -halfL + 4, halfB, -halfL * 0.55);
  shape.lineTo(halfB, halfL * 0.38);
  shape.quadraticCurveTo(halfB * 0.85, halfL * 0.82, 0, halfL);
  shape.quadraticCurveTo(-halfB * 0.85, halfL * 0.82, -halfB, halfL * 0.38);
  shape.lineTo(-halfB, -halfL * 0.55);
  shape.quadraticCurveTo(-halfB, -halfL + 4, 0, -halfL);

  const parts = [];
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false });
  hull.rotateX(-Math.PI / 2);
  parts.push(paint(hull, 0xb82924));
  parts.push(paint(new THREE.BoxGeometry(6.2, 3.8, 12.5).translate(0, 5.2, -1.5), 0xf2f4f6));
  parts.push(paint(new THREE.BoxGeometry(6.4, 1.0, 2.0).translate(0, 5.9, 3.9), 0x243442));
  parts.push(paint(new THREE.BoxGeometry(6.5, 0.4, 12.8).translate(0, 3.6, -1.5), 0xb82924));
  parts.push(paint(new THREE.CylinderGeometry(0.18, 0.28, 7.2, 5).translate(0, 10.6, 1.0), 0xdce2e8));

  const lightPts = [];
  for (let z = -14; z <= 14; z += 7) {
    lightPts.push({ at: [halfB, 3.9, z], size: 4.2 });
    lightPts.push({ at: [-halfB, 3.9, z], size: 4.2 });
  }
  lightPts.push({ at: [0, 14.4, 1.0], size: 5.0 });

  // 3 graceful arched water spray plumes (port, starboard, bow)
  const sprayParts = [];
  const nozzleArcs = [
    { from: [2.8, 4.4, 1.2], dir: [1, 0.25], dist: 22, peak: 17 },
    { from: [-2.8, 4.4, 1.2], dir: [-1, 0.25], dist: 22, peak: 17 },
    { from: [0, 4.6, 11.5], dir: [0, 1], dist: 26, peak: 19 },
  ];
  for (const arc of nozzleArcs) {
    const dl = Math.hypot(arc.dir[0], arc.dir[1]);
    const [ux, uz] = [arc.dir[0] / dl, arc.dir[1] / dl];
    // Four thin streams per nozzle that spread apart and fade out as they fall to the water
    for (let k = 0; k < 4; k++) {
      const spread = (k - 1.5) * 1.7;
      const reach = arc.dist * (1 - k * 0.07);
      const peak = arc.peak * (1 - (k % 2) * 0.12);
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const f = i / 12;
        pts.push(new THREE.Vector3(
          arc.from[0] + ux * reach * f - uz * spread * f,
          arc.from[1] * (1 - f) + Math.sin(f * Math.PI) * peak,
          arc.from[2] + uz * reach * f + ux * spread * f,
        ));
      }
      const stream = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.3, 5, false);
      const count = stream.attributes.position.count;
      const fade = new Float32Array(count * 4).fill(1);
      for (let i = 0; i < count; i++) fade[i * 4 + 3] = 0.85 * (1 - 0.8 * stream.attributes.uv.getX(i));
      stream.setAttribute('color', new THREE.BufferAttribute(fade, 4));
      sprayParts.push(stream);
    }
  }
  return {
    geometry: mergeGeometries(parts),
    sprayGeo: mergeGeometries(sprayParts),
    lightPts,
  };
}

export function buildThemes({
  trees,
  roadsData,
  heightAt,
  isOnRoad,
  isBuilding,
  isOnPier = () => false,
  obstacles = [],
  dotTexture,
}) {
  const group = new THREE.Group();
  group.name = 'SFThemes';
  const painted = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
  const isNearPointList = (list, x, z, pad = 0) => list.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + pad);
  const isNearTree = (x, z, gap) => trees.some(([tx, , tz]) => Math.abs(tx - x) < gap && Math.abs(tz - z) < gap);

  const wakeTex = createWakeTexture();
  const wakeMat = new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.65, depthWrite: false });
  const p39Center = LANDMARKS.find((l) => l.id === 'pier-39');
  const p39Origin = p39Center ? latLonToXZ(p39Center.lat, p39Center.lon) : { x: -307, z: -1747 };
  const p39Cos = Math.cos(PIER39_DECK.bearing);
  const p39Sin = Math.sin(PIER39_DECK.bearing);
  const p39ToWorld = (lx, lz) => [p39Origin.x + lx * p39Cos + lz * p39Sin, p39Origin.z - lx * p39Sin + lz * p39Cos];
  const worldToP39 = (wx, wz) => {
    const dx = wx - p39Origin.x;
    const dz = wz - p39Origin.z;
    return [dx * p39Cos - dz * p39Sin, dx * p39Sin + dz * p39Cos];
  };
  const isOnPier39Deck = (x, z) => {
    const [lx, lz] = worldToP39(x, z);
    if (lz >= PIER39_DECK.south || lz <= PIER39_DECK.north) return false;
    if (lz > 90) return Math.abs(lx) < 23;
    if (lz > -76) return Math.abs(lx) < PIER39_DECK.halfWidth;
    return lx > -48 && lx < 44;
  };
  const isClearOfPier39Shops = (x, z) => {
    const [lx, lz] = worldToP39(x, z);
    // Keep off the two long mid-pier shop strips, entrance fixtures, Aquarium, and Skybridge
    if (lz > -82 && lz < 95 && Math.abs(lx) > 6.5 && Math.abs(lx) < 30) return false;
    if (lz > 60 && lz < 140 && lx > 18 && lx < 62) return false;
    if (lz > 118 && lz < 214 && Math.abs(lx + 22.5) < 5.5) return false;
    return true;
  };

  const builders = {
    pride() {
      const props = new THREE.Group();
      const route = buildMarketRoute(roadsData);
      const flagMat = painted();
      const personMat = new THREE.MeshStandardMaterial({ roughness: 0.78 });
      const headLegGeo = mergeGeometries([
        paint(new THREE.BoxGeometry(0.42, 0.9, 0.34).translate(0, 0.45, 0), 0x2c3742),
        paint(new THREE.SphereGeometry(0.36, 4, 3).translate(0, 2.08, 0), 0xf0c7a5),
      ]);
      const torsoGeo = new THREE.CylinderGeometry(0.3, 0.39, 1.08, 4).translate(0, 1.32, 0);

      // 1. Kerbside rainbow flags every ~25 m along both kerbs of Market Street (Beale -> 8th)
      const flagSpots = [];
      const flagPoles = [];
      for (let d = 20; d <= Math.min(2195, route.maxD - 4); d += 25) {
        const pt = route.sampleAt(d);
        for (const side of [-1, 1]) {
          let chosen = null;
          for (let off = pt.halfW + 0.9; off <= pt.halfW + 4.8; off += 0.6) {
            const x = pt.x + pt.rx * side * off;
            const z = pt.z + pt.rz * side * off;
            if (isOnRoad(x, z, 0.65) || isBuilding(x, z, 1.5)) continue;
            if (isNearTree(x, z, 3.2) || isNearPointList(obstacles, x, z, 4.2)) continue;
            chosen = [x, z];
            break;
          }
          if (!chosen) continue;
          const [x, z] = chosen;
          flagPoles.push({ x, z, r: 1.5 });
          // Turn banner inward over the kerb so it presents broadside to the NE opening camera
          const inwardYaw = Math.atan2(side * pt.rz, -side * pt.rx);
          flagSpots.push({ x, y: Math.max(0.85, heightAt(x, z)) + 0.42, z, turn: inwardYaw });
        }
      }
      const poleGeo = paint(new THREE.CylinderGeometry(0.11, 0.14, 13.0, 5).translate(0, 6.0, 0), 0xdce2e6);
      const finialGeo = paint(new THREE.SphereGeometry(0.2, 6, 5).translate(0, 12.6, 0), 0xe6c34d);
      const bannerGeos = buildRainbowBannerGeos(4.8, 3.6, 2.54, 8.8, 0.08);
      props.add(scatter(mergeGeometries([poleGeo, finialGeo, ...bannerGeos]), flagMat, flagSpots));

      // 2. Large rainbow flag at Civic Center Plaza (City Hall axis, clear of reflecting pool & walkers)
      const ccpPt = latLonToXZ(37.77939, -122.41763);
      const civicCos = Math.cos(CIVIC_ROT_Y);
      const civicSin = Math.sin(CIVIC_ROT_Y);
      const bigX = ccpPt.x + -42 * civicCos;
      const bigZ = ccpPt.z - -42 * civicSin;
      const bigY = Math.max(0.85, heightAt(bigX, bigZ)) + 0.28;
      const bigGroup = new THREE.Group();
      bigGroup.position.set(bigX, bigY, bigZ);
      bigGroup.rotation.y = CIVIC_ROT_Y - 0.18;
      const bigBase = mergeGeometries([
        paint(new THREE.CylinderGeometry(2.6, 3.1, 1.5, 12).translate(0, 0.1, 0), 0xcbc4b4),
        paint(new THREE.CylinderGeometry(0.28, 0.4, 36.0, 8).translate(0, 18.0, 0), 0xe4e9ed),
        paint(new THREE.SphereGeometry(0.65, 8, 6).translate(0, 36.3, 0), 0xf0c846),
      ]);
      bigGroup.add(new THREE.Mesh(bigBase, flagMat));
      // Large 22 m x 13.2 m waving 6-stripe rainbow flag (red top -> violet bottom)
      const waveFlagParts = [];
      const cols = 10;
      const segW = 22.0 / cols;
      for (let c = 0; c < cols; c++) {
        const waveZ = Math.sin((c / cols) * Math.PI * 2.2) * 0.55;
        const stripeGeos = buildRainbowBannerGeos(segW + 0.04, 13.2, 0.4 + (c + 0.5) * segW, 21.8, 0.14);
        for (const sg of stripeGeos) {
          sg.translate(0, 0, waveZ);
          waveFlagParts.push(sg);
        }
      }
      const bigFlagMesh = new THREE.Mesh(mergeGeometries(waveFlagParts), flagMat);
      bigGroup.add(bigFlagMesh);
      props.add(bigGroup);

      // 3. Eight bright generic floats along Market Street
      const FADE = 52;
      const ROUTE_LEN = route.maxD;
      const SPEED = 2.0; // gentle walking pace (m/s)
      const floatBaseD = [120, 395, 670, 945, 1365, 1625, 1875, 2110];
      const floats = floatBaseD.map((d0, idx) => {
        const mesh = new THREE.Mesh(buildFloatGeometry(idx), flagMat);
        props.add(mesh);
        return { mesh, d0 };
      });

      // 4. One very long rainbow flag (52 m x 3.1 m) carried flat by 26 marchers
      const LONG_FLAG_D0 = 1155;
      const LONG_SEGS = 13;
      const LONG_SEG_LEN = 4.0;
      const longSegParts = [];
      const stripeW = 3.1 / 6;
      for (let s = 0; s < 6; s++) {
        const ox = -1.55 + (s + 0.5) * stripeW;
        longSegParts.push(paint(new THREE.BoxGeometry(stripeW + 0.008, 0.09, LONG_SEG_LEN + 0.08).translate(ox, 0, 0), RAINBOW[s]));
      }
      const longFlagInst = new THREE.InstancedMesh(mergeGeometries(longSegParts), flagMat, LONG_SEGS);
      props.add(longFlagInst);

      // 5. Marching contingents in the open gaps between floats and the long flag
      const contingentCenters = [45, 215, 300, 490, 575, 765, 850, 1045, 1265, 1460, 1535, 1715, 1790, 1960, 2030, 2180];
      const perContingent = isLite ? 6 : 10;
      const marchers = [];
      // 26 flag carriers flanking the long rainbow flag (at +-1.48 m, clear of boarding islands at +-1.87 m)
      for (let k = 0; k < 26; k++) {
        const row = Math.floor(k / 2);
        const side = k % 2 === 0 ? -1 : 1;
        marchers.push({
          d0: LONG_FLAG_D0 + (row - 6.0) * 3.8,
          lat: side * 1.48,
          color: RAINBOW[(row + (side > 0 ? 1 : 0)) % 6],
          phase: k * 0.7,
          hasFlag: false,
        });
      }
      // Marching groups with small flags
      contingentCenters.forEach((cd, ci) => {
        for (let k = 0; k < perContingent; k++) {
          const row = Math.floor(k / 2);
          const col = k % 2 === 0 ? -1 : 1;
          marchers.push({
            d0: (cd + (row - (perContingent * 0.25 - 0.5)) * 3.2 + ROUTE_LEN) % ROUTE_LEN,
            lat: col * (0.72 + noise(ci * 17 + k) * 0.22),
            color: RAINBOW[(ci + k) % 6],
            phase: ci * 1.3 + k * 0.85,
            hasFlag: k % 2 === 0,
          });
        }
      });

      // Walkers in both outer lanes, between the boarding islands and the kerb, in loose groups
      const laneStep = isLite ? 12 : 6;
      for (const side of [-1, 1]) {
        for (let d = 0; d < ROUTE_LEN; d += laneStep) {
          if (noise(Math.floor(d / 42) + side * 31) < 0.25) continue;
          for (const lat of [4.5, 5.4]) {
            const n = noise(d * 0.37 + lat * 5 + side);
            marchers.push({ d0: d + n * laneStep * 0.6, lat: side * lat, color: RAINBOW[Math.floor(n * 6) % 6], phase: n * 6.3, hasFlag: n > 0.6 });
          }
        }
      }

      const marchHeadInst = new THREE.InstancedMesh(headLegGeo, flagMat, marchers.length);
      const marchTorsoInst = new THREE.InstancedMesh(torsoGeo, personMat, marchers.length);
      const smallFlagGeo = mergeGeometries([
        paint(new THREE.CylinderGeometry(0.03, 0.04, 1.85, 4).translate(0, 0.92, 0), 0xd8dee2),
        ...buildRainbowBannerGeos(1.05, 0.68, 0.54, 1.25, 0.04),
      ]);
      const handFlagMarchers = marchers.filter((m) => m.hasFlag);
      const marchFlagInst = new THREE.InstancedMesh(smallFlagGeo, flagMat, handFlagMarchers.length);
      const tmpCol = new THREE.Color();
      marchers.forEach((m, i) => marchTorsoInst.setColorAt(i, tmpCol.setHex(m.color)));
      if (marchTorsoInst.instanceColor) marchTorsoInst.instanceColor.needsUpdate = true;
      props.add(marchHeadInst, marchTorsoInst, marchFlagInst);

      // 6. Sidewalk crowd behind both kerbs, thickest near Powell St & Civic Center
      const crowdSpots = [];
      const crowdFlagSpots = [];
      for (let d = 12; d <= ROUTE_LEN - 10; ) {
        const dense = (d >= 1210 && d <= 1470) || (d >= 1840 && d <= 2200);
        const step = dense ? (isLite ? 7.5 : 4.2) : (isLite ? 15.0 : 9.0);
        const pt = route.sampleAt(d);
        for (const side of [-1, 1]) {
          const rows = dense && !isLite ? [0, 1.3] : [0];
          for (const extra of rows) {
            let spot = null;
            for (let off = pt.halfW + 1.15 + extra; off <= pt.halfW + 3.8 + extra; off += 0.55) {
              const x = pt.x + pt.rx * side * off + pt.fx * (noise(d + side * 9 + extra) - 0.5) * 1.4;
              const z = pt.z + pt.rz * side * off + pt.fz * (noise(d * 2 + side + extra) - 0.5) * 1.4;
              if (isOnRoad(x, z, 0.55) || isBuilding(x, z, 0.85)) continue;
              if (isNearTree(x, z, 2.6) || isNearPointList(obstacles, x, z, 0.6) || isNearPointList(flagPoles, x, z, 0.4)) continue;
              spot = [x, z];
              break;
            }
            if (!spot) continue;
            const [sx, sz] = spot;
            const sy = Math.max(0.85, heightAt(sx, sz)) + 0.42;
            const turn = Math.atan2(-side * pt.rx, -side * pt.rz);
            const scale = 0.92 + noise(sx * 0.3 + sz * 0.7) * 0.16;
            const col = RAINBOW[Math.floor(noise(d * 0.41 + side * 5 + extra) * 6) % 6];
            crowdSpots.push({ x: sx, y: sy, z: sz, turn, scale, color: col });
            if (crowdSpots.length % 4 === 0) {
              crowdFlagSpots.push({ x: sx, y: sy + 1.4 * scale, z: sz, turn: turn + 0.5, scale: 0.78 });
            }
          }
        }
        d += step;
      }
      props.add(
        scatter(headLegGeo, flagMat, crowdSpots.map(({ color, ...s }) => s)),
        scatter(torsoGeo, personMat, crowdSpots),
        scatter(smallFlagGeo, flagMat, crowdFlagSpots),
      );

      const dummy = new THREE.Object3D();
      const targetVec = new THREE.Vector3();
      const endFade = (d) => THREE.MathUtils.clamp(Math.min(d, ROUTE_LEN - d) / FADE, 0, 1);

      return {
        props,
        update(elapsed) {
          bigFlagMesh.rotation.y = elapsed > 0 ? Math.sin(elapsed * 1.3) * 0.06 : 0;

          // Move floats southwest from Beale to 8th with fade at both ends
          for (const fl of floats) {
            const d = (fl.d0 + elapsed * SPEED) % ROUTE_LEN;
            const p = route.sampleAt(d);
            const y = Math.max(0.85, heightAt(p.x, p.z)) + 0.55;
            if (d + 6 <= ROUTE_LEN) {
              const pAhead = route.sampleAt(d + 6);
              const yAhead = Math.max(0.85, heightAt(pAhead.x, pAhead.z)) + 0.55;
              targetVec.set(pAhead.x, yAhead, pAhead.z);
            } else {
              targetVec.set(p.x + p.fx * 6, y, p.z + p.fz * 6);
            }
            const fade = endFade(d);
            fl.mesh.visible = fade > 0.01;
            fl.mesh.position.set(p.x, y, p.z);
            fl.mesh.lookAt(targetVec);
            fl.mesh.scale.setScalar(fade);
          }

          // Long carried flat rainbow flag
          const flagCenter = (LONG_FLAG_D0 + elapsed * SPEED) % ROUTE_LEN;
          for (let i = 0; i < LONG_SEGS; i++) {
            const sd = (flagCenter + (i - (LONG_SEGS - 1) * 0.5) * LONG_SEG_LEN + ROUTE_LEN) % ROUTE_LEN;
            const p = route.sampleAt(sd);
            const y = Math.max(0.85, heightAt(p.x, p.z)) + 2.05;
            dummy.position.set(p.x, y, p.z);
            if (sd + 4 <= ROUTE_LEN) {
              const pAhead = route.sampleAt(sd + 4);
              const yAhead = Math.max(0.85, heightAt(pAhead.x, pAhead.z)) + 2.05;
              dummy.lookAt(pAhead.x, yAhead, pAhead.z);
            } else {
              dummy.lookAt(p.x + p.fx * 4, y, p.z + p.fz * 4);
            }
            const fade = endFade(sd);
            dummy.scale.set(fade, fade, fade);
            dummy.updateMatrix();
            longFlagInst.setMatrixAt(i, dummy.matrix);
          }
          longFlagInst.instanceMatrix.needsUpdate = true;

          // Marchers & hand-held small flags
          let hfIdx = 0;
          for (let i = 0; i < marchers.length; i++) {
            const m = marchers[i];
            const d = (m.d0 + elapsed * SPEED) % ROUTE_LEN;
            const p = route.sampleAt(d);
            const mx = p.x + p.rx * m.lat;
            const mz = p.z + p.rz * m.lat;
            const my = Math.max(0.85, heightAt(mx, mz)) + 0.55;
            const bob = elapsed > 0 ? Math.abs(Math.sin(elapsed * 5.2 + m.phase)) * 0.14 : 0;
            const fade = endFade(d);
            dummy.position.set(mx, my + bob, mz);
            dummy.rotation.set(0, Math.atan2(p.fx, p.fz), 0);
            dummy.scale.setScalar(1.08 * fade);
            dummy.updateMatrix();
            marchHeadInst.setMatrixAt(i, dummy.matrix);
            marchTorsoInst.setMatrixAt(i, dummy.matrix);
            if (m.hasFlag) {
              dummy.position.set(mx + p.rx * 0.36, my + 1.5 + bob, mz + p.rz * 0.36);
              dummy.rotation.set(0, Math.atan2(p.rz, -p.rx), elapsed > 0 ? Math.sin(elapsed * 3.0 + m.phase) * 0.1 : 0);
              dummy.scale.setScalar(fade);
              dummy.updateMatrix();
              marchFlagInst.setMatrixAt(hfIdx++, dummy.matrix);
            }
          }
          marchHeadInst.instanceMatrix.needsUpdate = true;
          marchTorsoInst.instanceMatrix.needsUpdate = true;
          marchFlagInst.instanceMatrix.needsUpdate = true;
        },
      };
    },

    fleetweek() {
      const props = new THREE.Group();
      const paintedMat = painted();
      const usFlagTex = createUSFlagTexture();
      const usFlagMat = new THREE.MeshStandardMaterial({ map: usFlagTex, roughness: 0.78, side: THREE.DoubleSide });
      const headLegGeo = mergeGeometries([
        paint(new THREE.BoxGeometry(0.42, 0.9, 0.34).translate(0, 0.45, 0), 0x2c3742),
        paint(new THREE.SphereGeometry(0.36, 4, 3).translate(0, 2.08, 0), 0xf0c7a5),
      ]);
      const torsoGeo = new THREE.CylinderGeometry(0.3, 0.39, 1.08, 4).translate(0, 1.32, 0);

      // 1. Air show: six plain grey jets with white smoke (no emblems, lettering, or team paint)
      const airShow = createAirShow(paint, paintedMat);
      props.add(airShow.group);

      // 2. Parade of ships, west to east in two lines. x0 is where each one is when the theme opens
      const NEAR_LINE = -2130;
      const FAR_LINE = -2520;
      const paradeSpecs = [
        { kind: 'fireboat', length: 36, beam: 9, x0: 1150, z: NEAR_LINE },
        { length: 172, beam: 24, height: 11.5, x0: 720, z: NEAR_LINE, style: 'large' },
        { length: 120, beam: 15, height: 7.6, x0: 250, z: NEAR_LINE, style: 'frigate' },
        { kind: 'tall', length: 62, beam: 11, x0: -160, z: NEAR_LINE },
        { length: 92, beam: 12, height: 6.4, x0: -560, z: NEAR_LINE, style: 'patrol' },
        { length: 118, beam: 15, height: 7.4, x0: -1050, z: NEAR_LINE, style: 'frigate' },
        { kind: 'fireboat', length: 36, beam: 9, x0: 760, z: FAR_LINE },
        { length: 132, beam: 17, height: 8.2, x0: 380, z: FAR_LINE, style: 'visiting' },
        { length: 160, beam: 22, height: 10.8, x0: -120, z: FAR_LINE, style: 'large' },
        { length: 92, beam: 12, height: 6.4, x0: -620, z: FAR_LINE, style: 'patrol' },
      ];
      const sprayMat = new THREE.MeshBasicMaterial({ color: 0xf4faff, vertexColors: true, transparent: true, depthWrite: false });
      const paradeShips = paradeSpecs.map((spec) => {
        const vessel = new THREE.Group();
        const built = spec.kind === 'fireboat' ? buildFireboat() : spec.kind === 'tall' ? buildTallShip() : buildNavalShip(spec);
        const hullMesh = new THREE.Mesh(built.geometry, paintedMat);
        hullMesh.castShadow = true;
        vessel.add(hullMesh);
        if (built.sprayGeo) vessel.add(new THREE.Mesh(built.sprayGeo, sprayMat));

        const wakeW = spec.beam * 1.9;
        const wakeL = spec.length * 0.9;
        const wake = new THREE.Mesh(new THREE.PlaneGeometry(wakeW, wakeL).rotateX(-Math.PI / 2), wakeMat.clone());
        wake.position.set(0, 0.08, -(spec.length * 0.5 + wakeL * 0.45));
        vessel.add(wake);

        const outline = createOutlineLights(built.lightPts);
        vessel.add(outline.points);
        vessel.rotation.y = Math.PI / 2; // bow (+Z) points east (+X)
        props.add(vessel);
        return { vessel, wake, outline, halfLen: spec.length * 0.5, x0: spec.x0, z: spec.z };
      });

      // 3. Visiting grey naval ships tied up along the east sides of Pier 27 and Pier 35, bow to the bay.
      // `north` is the direction of the pier's edge, which runs 17.5 m from the ship's centre line
      const pier27North = [0.1175, -0.9931];
      const mooredShips = [
        { x: 553, z: -1323, north: pier27North, length: 132 },
        { x: 75, z: -1692, north: [-0.0655, -0.9979], length: 116 },
      ].map(({ x, z, north, length }) => {
        const visitingBuilt = buildNavalShip({ length, beam: 18, height: 8.4, style: 'visiting' });
        const visiting = new THREE.Group();
        const visitYaw = Math.atan2(north[0], north[1]);
        visiting.position.set(x, WATER_Y, z);
        visiting.rotation.y = visitYaw;
        const vMesh = new THREE.Mesh(visitingBuilt.geometry, paintedMat);
        vMesh.castShadow = true;
        visiting.add(vMesh);
        visiting.add(new THREE.Mesh(buildSignalFlagString(visitingBuilt.dressNodes), paintedMat));

        // Covered trussed gangway & mooring lines from ship's west quarterdeck (+X local) flush onto the pier deck
        const gwParts = [];
        const sx0 = 8.6;
        const sy0 = 6.2;
        const px1 = 17.5;
        const py1 = PIER_DECK_Y - WATER_Y; // 1.75 m above water = world 2.40 m flush with the pier
        const gwDx = px1 - sx0;
        const gwDy = py1 - sy0;
        const gwLen = Math.hypot(gwDx, gwDy);
        const gwTilt = Math.atan2(gwDy, gwDx);
        const gwMidX = (sx0 + px1) * 0.5;
        const gwMidY = (sy0 + py1) * 0.5;
        const placeGW = (geo, oy = 0, oz = 0) => {
          const g = geo.clone();
          g.translate(0, oy, oz);
          g.rotateZ(gwTilt);
          g.translate(gwMidX, gwMidY, -14);
          return g;
        };
        gwParts.push(paint(placeGW(new THREE.BoxGeometry(gwLen, 0.25, 2.3)), 0xdce2e8));
        gwParts.push(paint(placeGW(new THREE.BoxGeometry(gwLen, 0.95, 0.14), 0.55, 1.12), 0xeef2f5));
        gwParts.push(paint(placeGW(new THREE.BoxGeometry(gwLen, 0.95, 0.14), 0.55, -1.12), 0xeef2f5));
        // Pier-side landing brow plate flush with the pier deck
        gwParts.push(paint(new THREE.BoxGeometry(3.2, 0.18, 2.8).translate(px1 + 0.8, py1 + 0.09, -14), 0xcfd6dc));
        // 4 taut dark mooring lines to the pier
        for (const [sz, pz, sy] of [[42, 48, 8.2], [18, 22, 8.0], [-22, -26, 7.8], [-46, -52, 7.6]]) {
          const a = new THREE.Vector3(8.6, sy, sz);
          const b = new THREE.Vector3(14.8, py1 + 0.45, pz);
          const len = a.distanceTo(b);
          const rope = new THREE.CylinderGeometry(0.11, 0.11, len, 4);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
          rope.applyQuaternion(q);
          const mid = a.add(b).multiplyScalar(0.5);
          rope.translate(mid.x, mid.y, mid.z);
          gwParts.push(paint(rope, 0x262c32));
        }
        const gangwayGroup = new THREE.Group();
        gangwayGroup.position.set(x, WATER_Y, z);
        gangwayGroup.rotation.y = visitYaw;
        gangwayGroup.add(new THREE.Mesh(mergeGeometries(gwParts), paintedMat));
        const visitingLights = createOutlineLights(visitingBuilt.lightPts);
        visiting.add(visitingLights.points);
        props.add(visiting, gangwayGroup);
        return { visiting, lights: visitingLights };
      });

      // Sailboats that came to watch, in the open water beside the parade and east of the ferries
      const watchers = [];
      const zones = [[-40, 2300, -2010, -1890], [-1250, 2250, -2380, -2280], [-900, 2250, -2800, -2660], [1880, 2480, -1750, -900]];
      for (let i = 0; i < 48; i++) {
        const [x0, x1, z0, z1] = zones[i % zones.length];
        const x = x0 + ((Math.floor(i / 4) + 0.15 + noise(i + 3) * 0.7) / 12) * (x1 - x0);
        const z = z0 + noise(i * 1.7 + 9) * (z1 - z0);
        watchers.push({ x, y: 0, z, turn: 0.9 + (noise(i * 2.3) - 0.5) * 1.6, scale: 1.25 + noise(i * 3.1) * 0.7 });
      }
      const watcherBoats = scatter(buildWatcherSailboat(), paintedMat, watchers);
      watcherBoats.position.y = WATER_Y;
      props.add(watcherBoats);

      // 4. Embarcadero US flags, signal flags, and waterfront spectators (Pier 27 to Pier 39)
      const inlandPt = latLonToXZ(37.795356, -122.407979);
      const tramSegs = [];
      for (const tr of roadsData?.trams || []) {
        const pts = tr.p || [];
        for (let i = 0; i < pts.length - 1; i++) tramSegs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
      }
      const distToTrams = (px, pz) => {
        let best = 999;
        for (const [ax, az, bx, bz] of tramSegs) {
          const dx = bx - ax;
          const dz = bz - az;
          const l2 = dx * dx + dz * dz;
          const t = l2 < 1e-4 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
          best = Math.min(best, Math.hypot(px - (ax + dx * t), pz - (az + dz * t)));
        }
        return best;
      };

      const embSegs = [];
      for (const r of roadsData?.roads || []) {
        if ((r.n || '').toLowerCase() !== 'the embarcadero' || !r.p || r.p.length < 2) continue;
        for (let i = 0; i < r.p.length - 1; i++) {
          const [ax, az] = r.p[i];
          const [bx, bz] = r.p[i + 1];
          const mx = (ax + bx) * 0.5;
          const mz = (az + bz) * 0.5;
          if (mx < -365 || mx > 495 || mz < -1605 || mz > -1045) continue;
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 2) continue;
          let seaX = -(bz - az) / len;
          let seaZ = (bx - ax) / len;
          if (seaX * (mx - inlandPt.x) + seaZ * (mz - inlandPt.z) < 0) { seaX = -seaX; seaZ = -seaZ; }
          // Skip inland carriageway when another road sits 16 m seaward
          if (isOnRoad(mx + seaX * 16, mz + seaZ * 16, 1.0)) continue;
          embSegs.push({ ax, az, bx, bz, len, seaX, seaZ });
        }
      }
      embSegs.sort((a, b) => (b.ax + b.bx) - (a.ax + a.bx));

      const usFlagSpots = [];
      const sigFlagSpots = [];
      const specSpots = [];
      const placedFlags = [];
      let accumFlag = 0;
      let accumSpec = 0;

      const surfaceY = (x, z) => (isOnPier39Deck(x, z) ? PIER39_DECK.baseY + PIER39_DECK.top : isOnPier(x, z) ? PIER_DECK_Y : Math.max(2.32, heightAt(x, z) + 0.35));

      for (const seg of embSegs) {
        const flagStep = 24;
        const specStep = isLite ? 16 : 9;
        for (let d = 0; d < seg.len; d += 4) {
          const f = d / seg.len;
          const bx = seg.ax + (seg.bx - seg.ax) * f;
          const bz = seg.az + (seg.bz - seg.az) * f;
          accumFlag += 4;
          accumSpec += 4;

          if (accumFlag >= flagStep) {
            let spot = null;
            for (const off of [8.2, 9.6, 11.2, 12.8, 14.4]) {
              const x = bx + seg.seaX * off;
              const z = bz + seg.seaZ * off;
              if (isOnRoad(x, z, 0.9) || distToTrams(x, z) < 3.2 || isBuilding(x, z, 2.2)) continue;
              if (isNearTree(x, z, 3.0) || isNearPointList(obstacles, x, z, 0.8) || !isClearOfPier39Shops(x, z)) continue;
              if (isNearPointList(placedFlags, x, z, 14)) continue;
              spot = [x, z];
              break;
            }
            if (spot) {
              accumFlag = 0;
              const [fx, fz] = spot;
              placedFlags.push({ x: fx, z: fz, r: 1.5 });
              const fy = surfaceY(fx, fz);
              const turn = Math.atan2(seg.seaX, seg.seaZ);
              if (placedFlags.length % 2 === 1) usFlagSpots.push({ x: fx, y: fy, z: fz, turn });
              else sigFlagSpots.push({ x: fx, y: fy, z: fz, turn });
            }
          }

          if (accumSpec >= specStep) {
            let spot = null;
            for (const off of [10.8, 12.4, 14.0]) {
              const x = bx + seg.seaX * off + (noise(bx + d) - 0.5) * 1.4;
              const z = bz + seg.seaZ * off + (noise(bz + d) - 0.5) * 1.4;
              if (isOnRoad(x, z, 0.7) || distToTrams(x, z) < 2.8 || isBuilding(x, z, 1.8)) continue;
              if (isNearTree(x, z, 2.4) || isNearPointList(obstacles, x, z, 0.6) || !isClearOfPier39Shops(x, z)) continue;
              spot = [x, z];
              break;
            }
            if (spot) {
              accumSpec = 0;
              const [sx, sz] = spot;
              specSpots.push({
                x: sx,
                y: surfaceY(sx, sz),
                z: sz,
                turn: Math.atan2(seg.seaX, seg.seaZ),
                scale: 0.92 + noise(sx * 0.2 + sz * 0.5) * 0.16,
                color: [0x264b73, 0xd1493e, 0xe8e4da, 0x3b6e52, 0xc99636][specSpots.length % 5],
              });
            }
          }
        }
      }

      // Spectators on Pier 27 east apron looking at the visiting ship
      const p27Base = [506.8, -1053.9];
      const p27East = [0.9931, 0.1175];
      for (let t = 185; t <= 355; t += (isLite ? 14 : 8)) {
        const x = p27Base[0] + pier27North[0] * t - p27East[0] * 3.0;
        const z = p27Base[1] + pier27North[1] * t - p27East[1] * 3.0;
        if (isBuilding(x, z, 1.5)) continue;
        specSpots.push({
          x,
          y: PIER_DECK_Y,
          z,
          turn: Math.atan2(p27East[0], p27East[1]),
          scale: 0.95 + noise(t) * 0.12,
          color: [0x264b73, 0xf2ede4, 0xc94236, 0x455a6a][specSpots.length % 4],
        });
      }
      // Spectators along Pier 39's northern Bay End overlook (clear of pergola posts)
      for (let lx = -22; lx <= 18; lx += (isLite ? 4.4 : 2.6)) {
        const [x, z] = p39ToWorld(lx, -164.4);
        specSpots.push({
          x,
          y: PIER39_DECK.baseY + PIER39_DECK.top,
          z,
          turn: Math.atan2(-p39Sin, -p39Cos),
          scale: 0.94 + noise(lx * 3.1) * 0.14,
          color: [0x2c5680, 0xd8b454, 0xe8e4da, 0x3b6e52][specSpots.length % 4],
        });
      }

      const poleGeo = paint(new THREE.CylinderGeometry(0.1, 0.13, 10.6, 5).translate(0, 4.9, 0), 0xdce2e6);
      const usClothGeo = new THREE.BoxGeometry(3.8, 2.0, 0.08).translate(2.02, 8.9, 0);
      props.add(
        scatter(poleGeo, paintedMat, [...usFlagSpots, ...sigFlagSpots]),
        scatter(usClothGeo, usFlagMat, usFlagSpots),
        scatter(mergeGeometries([
          paint(new THREE.BoxGeometry(2.8, 0.85, 0.08).translate(1.52, 9.4, 0), 0xd92b2b),
          paint(new THREE.BoxGeometry(2.8, 0.85, 0.08).translate(1.52, 8.5, 0), 0xf4f4f0),
          paint(new THREE.BoxGeometry(2.8, 0.85, 0.08).translate(1.52, 7.6, 0), 0x1b3668),
        ]), paintedMat, sigFlagSpots),
        scatter(headLegGeo, paintedMat, specSpots.map(({ color, ...s }) => s)),
        scatter(torsoGeo, new THREE.MeshStandardMaterial({ roughness: 0.78 }), specSpots),
      );

      const SHIP_SPEED = 12;
      const [SHIP_WEST, SHIP_EAST] = [-1700, 2560];
      const SHIP_SPAN = SHIP_EAST - SHIP_WEST;
      let opened = null;

      return {
        props,
        sounds: { flights: airShow.flights, ships: paradeShips.map((s) => s.vessel) },
        /** Starts the show from the top, each time the theme is picked. */
        open() { opened = null; },
        update(elapsed, night) {
          opened ??= elapsed;
          // With Reduce Motion the clock stands still, on the six-jet pass
          airShow.update(elapsed > 0 ? elapsed - opened : 6.4, 1 - night);
          const sail = elapsed > 0 ? elapsed - opened : 0;

          // Parade ships sail west to east and shrink away at both ends of the bay
          for (const s of paradeShips) {
            const x = SHIP_WEST + ((s.x0 - SHIP_WEST + sail * SHIP_SPEED) % SHIP_SPAN);
            const margin = Math.min(x - s.halfLen - SHIP_WEST, SHIP_EAST - (x + s.halfLen));
            const fade = THREE.MathUtils.clamp(margin / 140, 0, 1);
            s.vessel.visible = fade > 0.001;
            const bob = elapsed > 0 ? Math.sin(elapsed * 0.75 + s.x0 * 0.01) * 0.08 : 0;
            s.vessel.position.set(x, WATER_Y + bob, s.z);
            const sc = THREE.MathUtils.smoothstep(fade, 0, 1);
            s.vessel.scale.setScalar(Math.max(sc, 0.001));
            s.wake.material.opacity = 0.62 * fade;
            s.outline.points.visible = night > 0.08 && fade > 0.05;
            s.outline.uniforms.uTime.value = elapsed;
            s.outline.uniforms.uOpacity.value = night * 0.92 * fade;
          }
          watcherBoats.position.y = WATER_Y + (elapsed > 0 ? Math.sin(elapsed * 0.9) * 0.1 : 0);

          mooredShips.forEach(({ visiting, lights }, i) => {
            visiting.position.y = WATER_Y + (elapsed > 0 ? Math.sin(elapsed * 0.8 + 1.2 + i) * 0.06 : 0);
            lights.points.visible = night > 0.08;
            lights.uniforms.uTime.value = elapsed;
            lights.uniforms.uOpacity.value = night * 0.92;
          });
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
        built[id].props.traverse((o) => {
          if (o.isInstancedMesh || o.isPoints) o.frustumCulled = false;
        });
        group.add(built[id].props);
        built[id].update?.(0, 0);
      }
      active = built[id];
      active.open?.();
      active.props.visible = true;
    },
    /** Moving things that can be heard, for shared/sound.js. */
    getSounds: () => active?.sounds,
    update(elapsed, nightFactor) {
      active?.update?.(elapsed, nightFactor);
    },
  };
}
