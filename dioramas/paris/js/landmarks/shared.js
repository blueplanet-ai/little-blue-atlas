import * as THREE from 'three';

let _ashlarTex = null;
let _beauxArtsTex = null;
let _beauxArtsEmissiveTex = null;
let _scaledBeauxArts = null;

/**
 * Shared procedural Parisian Lutetian limestone ashlar texture for hero landmarks.
 */
export function getAshlarTexture() {
  if (_ashlarTex) return _ashlarTex;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe9dc';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const row = (y / 16) | 0;
    const off = (row % 2) * 16;
    for (let x = -16; x < s; x += 32) {
      const v = 228 + ((row * 19 + x * 11) & 15);
      ctx.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(105, 92, 74, 0.20)';
    ctx.fillRect(0, y, s, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  _ashlarTex = tex;
  return tex;
}

/**
 * Injects an architectural floodlight / uplight shader onto a MeshStandardMaterial.
 * Instead of washing stone landmarks into flat glowing slabs at night, uplight is strongest
 * from the base and cornices, suppressed on flat upward-facing roof tops, and sculpted by
 * face orientation so arches, buttresses, and carved reliefs keep crisp 3D depth.
 *
 * Modes:
 *   0 = Classic Parisian warm limestone architectural uplighting
 *   1 = Festive warm golden holiday shimmer (Christmas)
 *   2 = Subtle French Tricolore vertical wash (Bastille Day, along local X)
 *   3 = Winter icy-blue / snowy-white facade wash
 */
export function applyUplightShader(material, { height = 40.0, span = 45.0, baseBoost = 1.25, topKeep = 0.28, roofDamp = 0.78 } = {}) {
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
  material.customProgramCacheKey = () => `paris_uplight_v1_${Math.round(height)}`;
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
  // Ground-up architectural floodlight taper with subtle cornice-band accents
  float vertGrad = mix(uUplightBaseBoost, uUplightTopKeep, pow(hFrac, 0.72));
  float cornicePulse = 1.0 + 0.14 * smoothstep(0.65, 1.0, sin(hFrac * 18.8495));
  // Keep top horizontal roof faces dark so sculptural silhouettes read cleanly at night
  float topMask = smoothstep(0.45, 0.85, max(un.y, 0.0));
  float underBoost = 1.0 + max(-un.y, 0.0) * 0.35;
  // Subtle directional grazing variation across facades for 3D relief contrast
  float sideSculpt = 0.68 + 0.32 * abs(dot(normalize(vec2(un.x, un.z) + vec2(0.001)), vec2(0.76, 0.65)));
  float mask = vertGrad * cornicePulse * (1.0 - topMask * uUplightRoofDamp) * underBoost * sideSculpt;

  vec3 modeTint = vec3(1.0);
  if (uUplightMode == 1) {
    float wave = 0.90 + 0.18 * sin(uUplightTime * 1.8 + vUplightPos.x * 0.14 + vUplightPos.y * 0.12);
    modeTint = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.98, 0.90), 0.5 + 0.5 * sin(uUplightTime * 1.1 + vUplightPos.z * 0.08)) * wave;
  } else if (uUplightMode == 2) {
    float t = clamp((vUplightPos.x / max(uUplightSpan, 1.0)) + 0.5, 0.0, 1.0);
    vec3 cBlue = vec3(0.32, 0.56, 1.15);
    vec3 cWhite = vec3(1.05, 1.02, 0.98);
    vec3 cRed = vec3(1.15, 0.34, 0.34);
    modeTint = t < 0.36 ? mix(cBlue, cWhite, smoothstep(0.28, 0.38, t))
                        : mix(cWhite, cRed, smoothstep(0.62, 0.72, t));
  } else if (uUplightMode == 3) {
    float flake = 0.85 + 0.25 * sin(vUplightPos.y * 0.45 + uUplightTime * 1.6 + vUplightPos.x * 0.3);
    modeTint = vec3(0.62, 0.82, 1.22) * flake;
  }
  totalEmissiveRadiance *= mask * modeTint;
}`
      );
  };
  return uniforms;
}

/**
 * Shared classical Parisian palace facade texture (legacy fallback).
 */
export function getPalaceFacadeTextures() {
  if (_beauxArtsTex && _beauxArtsEmissiveTex) {
    return { map: _beauxArtsTex, emissiveMap: _beauxArtsEmissiveTex };
  }
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const ec = document.createElement('canvas');
  ec.width = w;
  ec.height = h;
  const ectx = ec.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#e7ddc9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(115, 100, 82, 0.14)';
  for (let y = 0; y < h; y += 12) ctx.fillRect(0, y, w, 1);

  ctx.fillStyle = '#cfc2aa';
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, 92, w, 8);
  ctx.fillRect(0, 174, w, 10);
  ctx.fillStyle = '#a89a82';
  ctx.fillRect(0, 14, w, 3);
  ctx.fillRect(0, 100, w, 3);
  ctx.fillRect(0, 184, w, 3);

  const cols = 4;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const bx = i * cw;
    ctx.fillStyle = '#efe7d6';
    ctx.fillRect(bx + 2, 17, 7, h - 20);
    ctx.fillRect(bx + cw - 9, 17, 7, h - 20);

    const wx = bx + 16;
    const ww = cw - 32;
    ctx.fillStyle = '#33404f';
    ctx.fillRect(wx, 28, ww, 52);
    ctx.strokeStyle = '#c8baa0';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx - 1, 27, ww + 2, 54);
    if ((i * 7 + 3) % 3 !== 0) {
      ectx.fillStyle = i % 2 === 0 ? '#ffd792' : '#ffbe68';
      ectx.fillRect(wx + 2, 30, ww - 4, 48);
    }

    ctx.fillStyle = '#2d3947';
    ctx.fillRect(wx, 114, ww, 52);
    ctx.beginPath();
    ctx.arc(wx + ww / 2, 118, ww / 2, Math.PI, 0);
    ctx.fill();
    ectx.fillStyle = '#ffd284';
    ectx.fillRect(wx + 2, 116, ww - 4, 48);

    ctx.fillStyle = '#2b3036';
    ctx.fillRect(wx - 2, 200, ww + 4, 56);
    ctx.beginPath();
    ctx.arc(wx + ww / 2, 204, (ww + 4) / 2, Math.PI, 0);
    ctx.fill();
    if (i % 2 === 1) {
      ectx.fillStyle = '#ffbd64';
      ectx.fillRect(wx, 204, ww, 46);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(4, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(4, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  _beauxArtsTex = map;
  _beauxArtsEmissiveTex = emissiveMap;
  return { map, emissiveMap };
}

/**
 * High-resolution 512x512 4-bay Beaux-Arts / Classical Parisian stone facade texture
 * designed to be paired with `applyBoxBayUVs(boxGeo, w, d, bayWidth)` so windows always
 * keep realistic Parisian proportions regardless of wing length (never stretched!).
 */
export function getScaledPalaceFacadeTextures() {
  if (_scaledBeauxArts) return _scaledBeauxArts;
  const W = 512;
  const H = 512;
  const day = document.createElement('canvas');
  const night = document.createElement('canvas');
  day.width = night.width = W;
  day.height = night.height = H;
  const d = day.getContext('2d');
  const n = night.getContext('2d');

  n.fillStyle = '#000000';
  n.fillRect(0, 0, W, H);
  d.fillStyle = '#e7ddc9';
  d.fillRect(0, 0, W, H);

  // Fine Lutetian limestone ashlar courses
  d.fillStyle = 'rgba(112, 98, 80, 0.13)';
  for (let y = 0; y < H; y += 16) d.fillRect(0, y, W, 1.5);

  const band = (y, bh) => {
    d.fillStyle = '#d2c5ad';
    d.fillRect(0, y, W, bh);
    d.fillStyle = '#9c8d75';
    d.fillRect(0, y + bh, W, 4);
  };
  band(0, 22);
  band(154, 14);
  band(324, 18);

  const bay = W / 4;
  const drawOpening = (ctx, x, y, w, h, arched) => {
    ctx.beginPath();
    if (arched) {
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + w * 0.5);
      ctx.arc(x + w * 0.5, y + w * 0.5, w * 0.5, Math.PI, 0);
      ctx.lineTo(x + w, y + h);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.closePath();
    ctx.fill();
  };

  for (let i = 0; i < 4; i++) {
    const x = i * bay;
    // Paired pilasters between bays
    d.fillStyle = '#f1e9d9';
    d.fillRect(x - 8, 26, 16, 128);
    d.fillRect(x - 8, 172, 16, 152);
    d.fillStyle = 'rgba(118, 102, 82, 0.32)';
    d.fillRect(x + 8, 26, 3, 128);
    d.fillRect(x + 8, 172, 3, 152);

    // 3 realistic storeys: upper frieze window, tall piano nobile, rusticated ground arcade
    for (const [y, wh, ww, arched] of [[52, 84, 42, false], [196, 112, 48, true], [368, 142, 56, true]]) {
      const wx = x + (bay - ww) * 0.5;
      d.fillStyle = '#c8baa0';
      drawOpening(d, wx - 6, y - 7, ww + 12, wh + 9, arched);
      d.fillStyle = '#2f3d4b';
      drawOpening(d, wx, y, ww, wh, arched);
      // Fine French window muntins
      d.strokeStyle = '#adb4b3';
      d.lineWidth = 2.5;
      d.beginPath();
      d.moveTo(x + bay * 0.5, y + (arched ? ww * 0.35 : 0));
      d.lineTo(x + bay * 0.5, y + wh);
      for (let k = 1; k < 4; k++) {
        const my = y + (wh * k) / 4;
        d.moveTo(wx, my);
        d.lineTo(wx + ww, my);
      }
      d.stroke();

      if ((i * 5 + y) % 3 !== 0) {
        n.fillStyle = i % 2 === 0 ? '#ffd894' : '#ffbf6e';
        drawOpening(n, wx + 2, y + 2, ww - 4, wh - 4, arched);
      }
    }
  }

  const finish = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  _scaledBeauxArts = { map: finish(day), emissiveMap: finish(night) };
  return _scaledBeauxArts;
}

/**
 * Scales BoxGeometry UVs so each horizontal face repeats a 4-bay palace facade texture
 * at true architectural bay spacing (`bayWidth` metres per window bay).
 */
export function applyBoxBayUVs(boxGeo, width, depth, bayWidth = 4.8) {
  const uv = boxGeo.attributes.uv;
  if (!uv || uv.count < 24) return boxGeo;
  const repX = Math.max(1, Math.round(width / bayWidth)) / 4;
  const repZ = Math.max(1, Math.round(depth / bayWidth)) / 4;
  // Three.js BoxGeometry face vertex order: 0..7 = ±X (length depth), 8..15 = ±Y, 16..23 = ±Z (length width)
  for (let i = 0; i < 24; i++) {
    if (i < 8) uv.setX(i, uv.getX(i) * repZ);
    else if (i >= 16) uv.setX(i, uv.getX(i) * repX);
  }
  uv.needsUpdate = true;
  return boxGeo;
}

/** Walls carried on down below the floor, so that no gap shows where the ground falls away a little. */
export function addFoundation(parent, material, w, d, x = 0, z = 0, depth = 4) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, depth, d - 0.1), material);
  wall.position.set(x, 0.05 - depth / 2, z);
  wall.receiveShadow = true;
  parent.add(wall);
  return wall;
}
