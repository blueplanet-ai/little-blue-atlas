import * as THREE from 'three';

let _ashlarTex = null;
let _beauxArtsTex = null;
let _beauxArtsEmissiveTex = null;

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
 * Shared classical Parisian palace facade texture (rusticated base, tall arched windows,
 * cornice stringcourses & pilasters) plus matching night emissive window mask.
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

  // Cream Lutetian limestone base
  ctx.fillStyle = '#e7ddc9';
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal stone courses
  ctx.fillStyle = 'rgba(115, 100, 82, 0.14)';
  for (let y = 0; y < h; y += 12) ctx.fillRect(0, y, w, 1);

  // Entablature & cornice bands
  ctx.fillStyle = '#cfc2aa';
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, 92, w, 8);
  ctx.fillRect(0, 174, w, 10);
  ctx.fillStyle = '#a89a82';
  ctx.fillRect(0, 14, w, 3);
  ctx.fillRect(0, 100, w, 3);
  ctx.fillRect(0, 184, w, 3);

  // 4 tall classical bays with arched ground-floor arcades & pedimented upper windows
  const cols = 4;
  const cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const bx = i * cw;
    // Pilaster ribs
    ctx.fillStyle = '#efe7d6';
    ctx.fillRect(bx + 2, 17, 7, h - 20);
    ctx.fillRect(bx + cw - 9, 17, 7, h - 20);

    // Upper floor window
    const wx = bx + 16;
    const ww = cw - 32;
    ctx.fillStyle = '#33404f';
    ctx.fillRect(wx, 28, ww, 52);
    ctx.strokeStyle = '#c8baa0';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx - 1, 27, ww + 2, 54);
    // Warm night glow on selected windows
    if ((i * 7 + 3) % 3 !== 0) {
      ectx.fillStyle = i % 2 === 0 ? '#ffd792' : '#ffbe68';
      ectx.fillRect(wx + 2, 30, ww - 4, 48);
    }

    // Piano nobile tall arched window
    ctx.fillStyle = '#2d3947';
    ctx.fillRect(wx, 114, ww, 52);
    ctx.beginPath();
    ctx.arc(wx + ww / 2, 118, ww / 2, Math.PI, 0);
    ctx.fill();
    ectx.fillStyle = '#ffd284';
    ectx.fillRect(wx + 2, 116, ww - 4, 48);

    // Ground floor arcade arch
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
