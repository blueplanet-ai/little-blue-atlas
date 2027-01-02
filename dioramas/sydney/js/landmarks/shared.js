import * as THREE from 'three';

let _sandstoneTex = null;
let _graniteTex = null;
let _tileTex = null;

/**
 * Shared procedural Hawkesbury golden Sydney sandstone ashlar texture for hero landmarks.
 */
export function getSandstoneTexture() {
  if (_sandstoneTex) return _sandstoneTex;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4b884';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const row = (y / 16) | 0;
    const off = (row % 2) * 16;
    for (let x = -16; x < s; x += 32) {
      const n = ((row * 23 + x * 13) & 15) - 7;
      const r = Math.min(255, Math.max(0, 212 + n));
      const g = Math.min(255, Math.max(0, 181 + Math.round(n * 0.85)));
      const b = Math.min(255, Math.max(0, 130 + Math.round(n * 0.65)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(110, 82, 46, 0.22)';
    ctx.fillRect(0, y, s, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sandstoneTex = tex;
  return tex;
}

/**
 * Shared dressed pink-grey / Moruya granite texture (Harbour Bridge pylons & Opera House podium).
 */
export function getGraniteTexture() {
  if (_graniteTex) return _graniteTex;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a89f94';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const row = (y / 16) | 0;
    const off = (row % 2) * 16;
    for (let x = -16; x < s; x += 32) {
      const n = ((row * 17 + x * 11) & 15) - 8;
      ctx.fillStyle = `rgb(${164 + n},${156 + n},${146 + n})`;
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(60,55,50,0.22)';
    ctx.fillRect(0, y, s, 1);
  }
  for (let i = 0; i < 600; i++) {
    const h = Math.sin(i * 12.9898) * 43758.5453;
    const h2 = Math.sin(i * 78.233) * 23421.631;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(40,35,32,0.10)';
    ctx.fillRect((h - Math.floor(h)) * s, (h2 - Math.floor(h2)) * s, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  _graniteTex = tex;
  return tex;
}

/**
 * Shared procedural chevron-tile texture for glossy white & matte cream Sydney Opera House shells.
 */
export function getOperaTileTexture() {
  if (_tileTex) return _tileTex;
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f3eee4';
  ctx.fillRect(0, 0, s, s);
  const step = 32;
  for (let row = -1; row <= s / step + 1; row++) {
    for (let col = -1; col <= s / step + 1; col++) {
      const x = col * step;
      const y = row * step;
      const isMatte = ((row + col) & 1) === 0;
      ctx.fillStyle = isMatte ? '#e5dcc8' : '#f7f4ed';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + step * 0.5, y + step * 0.5);
      ctx.lineTo(x + step, y);
      ctx.lineTo(x + step, y + step);
      ctx.lineTo(x + step * 0.5, y + step * 1.5);
      ctx.lineTo(x, y + step);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 120, 102, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _tileTex = tex;
  return tex;
}

/**
 * Injects an architectural floodlight / Winter Lights projection shader onto a MeshStandardMaterial.
 * Modes:
 *   0 = Warm golden architectural uplighting (Everyday / Boxing Day)
 *   1 = Winter Lights animated colourful projection patterns (inspired by Vivid Sydney)
 *   2 = New Year's Eve warm gold & champagne shimmer
 */
export function applyUplightShader(material, { height = 45.0, span = 60.0, baseBoost = 1.2, topKeep = 0.26, roofDamp = 0.72 } = {}) {
  const uniforms = {
    uUplightHeight: { value: height },
    uUplightSpan: { value: span },
    uUplightTime: { value: 0.0 },
    uUplightMode: { value: 0 },
    uUplightBaseBoost: { value: baseBoost },
    uUplightTopKeep: { value: topKeep },
    uUplightRoofDamp: { value: roofDamp },
  };
  material.userData.uplightUniforms = uniforms;
  material.customProgramCacheKey = () => `sydney_uplight_v1_${Math.round(height)}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vUplightPos;
varying vec3 vUplightNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vUplightPos = position;
vUplightNorm = normalize(normal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uUplightHeight;
uniform float uUplightSpan;
uniform float uUplightTime;
uniform int uUplightMode;
uniform float uUplightBaseBoost;
uniform float uUplightTopKeep;
uniform float uUplightRoofDamp;
varying vec3 vUplightPos;
varying vec3 vUplightNorm;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 un = normalize(vUplightNorm);
  float hFrac = clamp(vUplightPos.y / max(uUplightHeight, 1.0), 0.0, 1.0);
  float vertGrad = mix(uUplightBaseBoost, uUplightTopKeep, pow(hFrac, 0.72));
  float cornicePulse = 1.0 + 0.12 * smoothstep(0.65, 1.0, sin(hFrac * 18.8495));
  float topMask = smoothstep(0.45, 0.85, max(un.y, 0.0));
  float underBoost = 1.0 + max(-un.y, 0.0) * 0.35;
  float sideSculpt = 0.72 + 0.28 * abs(dot(normalize(vec2(un.x, un.z) + vec2(0.001)), vec2(0.76, -0.65)));
  float mask = vertGrad * cornicePulse * (1.0 - topMask * uUplightRoofDamp) * underBoost * sideSculpt;

  vec3 modeTint = vec3(1.0);
  if (uUplightMode == 1) {
    float p = (vUplightPos.x + vUplightPos.z) / max(uUplightSpan, 1.0);
    float w1 = 0.5 + 0.5 * sin(uUplightTime * 0.9 + p * 6.2 + hFrac * 4.5);
    float w2 = 0.5 + 0.5 * cos(uUplightTime * 0.65 - p * 4.4 + hFrac * 8.0);
    vec3 cMag = vec3(0.95, 0.26, 0.72);
    vec3 cCyan = vec3(0.16, 0.78, 1.0);
    vec3 cGold = vec3(1.0, 0.74, 0.22);
    modeTint = mix(mix(cCyan, cMag, w1), cGold, smoothstep(0.55, 0.92, w2)) * 1.15;
    mask = mix(mask, 1.0, 0.55);
  } else if (uUplightMode == 2) {
    float shimmer = 0.92 + 0.16 * sin(uUplightTime * 2.2 + vUplightPos.x * 0.16 + vUplightPos.y * 0.14);
    modeTint = vec3(1.05, 0.88, 0.62) * shimmer;
  }
  totalEmissiveRadiance *= mask * modeTint;
}`
      );
  };
  return uniforms;
}

/** A stone block that a railway runs into: open face at `from`, solid down to the ground all the way to `to`. */
export function buildTunnelPortal({ from, to, width, floorY, height, getElevation, stoneMat }) {
  const group = new THREE.Group();
  group.name = 'RailTunnelPortal';
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dz);
  const base = Math.min(getElevation(...from), getElevation(...to)) - 1.5;
  group.position.set(from[0], 0, from[1]);
  group.rotation.y = Math.atan2(dx, dz); // local +Z runs into the tunnel
  const block = (w, y0, y1, d, x, z, mat = stoneMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, d), mat);
    m.position.set(x, (y0 + y1) / 2, z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const wall = 0.7;
  const top = floorY + height;
  block(width, base, floorY - 0.35, length, 0, length / 2);
  for (const side of [-1, 1]) block(wall, floorY - 0.35, top, length, side * (width - wall) / 2, length / 2);
  block(width, top, top + 1.1, length, 0, length / 2);
  block(width + 0.8, top + 1.1, top + 1.7, 1.2, 0, 0.4);
  block(width - wall * 2, floorY - 0.35, top, 0.6, 0, length - 0.3);
  const dark = new THREE.MeshBasicMaterial({ color: 0x0d0f12 });
  block(width - wall * 2, floorY + 0.4, top, 0.3, 0, length * 0.8, dark);
  return group;
}
