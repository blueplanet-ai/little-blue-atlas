import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isLite } from './device.js';

/**
 * Shared city ground map, mapped water basins, planting and dynamic-LOD trees.
 * Same file in every city (like weather.js and people.js); each city passes its own box, colours and rules.
 */

export function polyArea(pts) {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) * 0.5;
}

export function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1, n = pts.length; i < n; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointToSegDistSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = x1 + t * dx;
  const qz = z1 + t * dz;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function closestPointOnSeg(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return [x1, z1, (px - x1) * (px - x1) + (pz - z1) * (pz - z1)];
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = x1 + t * dx;
  const qz = z1 + t * dz;
  return [qx, qz, (px - qx) * (px - qx) + (pz - qz) * (pz - qz)];
}

export function clipPolyToBox(pts, minX, maxX, minZ, maxZ) {
  let out = pts;
  for (const [axis, sign, limit] of [[0, 1, maxX], [0, -1, -minX], [1, 1, maxZ], [1, -1, -minZ]]) {
    const kept = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const inA = a[axis] * sign <= limit;
      const inB = b[axis] * sign <= limit;
      if (inA !== inB) {
        const t = (sign * limit - a[axis]) / (b[axis] - a[axis] || 1e-9);
        kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (inB) kept.push(b);
    }
    out = kept;
    if (out.length < 3) return [];
  }
  return out;
}

function unpackPairs(arr, unit) {
  if (!arr?.length) return [];
  if (Array.isArray(arr[0])) return arr;
  const out = new Array(arr.length >> 1);
  let x = 0;
  let z = 0;
  for (let i = 0, j = 0; i < arr.length; i += 2, j++) {
    x += arr[i];
    z += arr[i + 1];
    out[j] = [x * unit, z * unit];
  }
  return out;
}

/** Unpacks a ground JSON file (delta-encoded flat pairs in `unit` metres) into ready polygons, lines and points. */
export function unpackGround(raw) {
  const unit = raw?.unit || 0.5;
  const areas = (raw?.areas || []).map((a) => {
    const p = unpackPairs(a.p, unit);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < p.length; i++) {
      const px = p[i][0];
      const pz = p[i][1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      sx += px;
      sz += pz;
    }
    const inv = p.length ? 1 / p.length : 0;
    return {
      k: a.k,
      n: a.n || '',
      s: a.s || '',
      p,
      area: p.length > 2 ? polyArea(p) : 0,
      cx: sx * inv,
      cz: sz * inv,
      minX,
      maxX,
      minZ,
      maxZ,
    };
  });
  const lines = (raw?.lines || []).map((l) => ({
    k: l.k,
    s: l.s || '',
    p: unpackPairs(l.p, unit),
  }));
  return {
    unit,
    areas,
    lines,
    trees: unpackPairs(raw?.trees, unit),
    street: unpackPairs(raw?.street, unit),
    bench: unpackPairs(raw?.bench, unit),
  };
}

/** Spatial index over mapped footpaths (footway, path, pedestrian, steps). */
export function createPathIndex(groundData, cellSize = 22) {
  const grid = new Map();
  for (const l of groundData.lines) {
    if (l.k === 'row' || l.k === 'hedge' || l.p.length < 2) continue;
    const halfW = l.k === 'pedestrian' ? 2.6 : 1.5;
    const pad = halfW + 20;
    for (let i = 0; i < l.p.length - 1; i++) {
      const [x1, z1] = l.p[i];
      const [x2, z2] = l.p[i + 1];
      const seg = { x1, z1, x2, z2, halfW };
      const gx0 = Math.floor((Math.min(x1, x2) - pad) / cellSize);
      const gx1 = Math.floor((Math.max(x1, x2) + pad) / cellSize);
      const gz0 = Math.floor((Math.min(z1, z2) - pad) / cellSize);
      const gz1 = Math.floor((Math.max(z1, z2) + pad) / cellSize);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = `${gx},${gz}`;
          let arr = grid.get(key);
          if (!arr) {
            arr = [];
            grid.set(key, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  function isOnPath(x, z, extraPad = 0.6) {
    const segs = grid.get(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
    if (!segs) return false;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const r = s.halfW + extraPad;
      if (pointToSegDistSq(x, z, s.x1, s.z1, s.x2, s.z2) < r * r) return true;
    }
    return false;
  }

  function nearestPathPoint(x, z, maxDist = 18) {
    const segs = grid.get(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
    if (!segs) return null;
    let bestD2 = maxDist * maxDist;
    let bestX = 0;
    let bestZ = 0;
    let found = false;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const [qx, qz, d2] = closestPointOnSeg(x, z, s.x1, s.z1, s.x2, s.z2);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = qx;
        bestZ = qz;
        found = true;
      }
    }
    return found ? [bestX, bestZ, Math.sqrt(bestD2)] : null;
  }

  return { isOnPath, nearestPathPoint };
}

/** Spatial polygon index for fast area containment & buffered clearance tests. */
export function createAreaIndex(areas, cellSize = 35) {
  const grid = new Map();
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i];
    if (!a.p || a.p.length < 3) continue;
    const pad = 4;
    const gx0 = Math.floor((a.minX - pad) / cellSize);
    const gx1 = Math.floor((a.maxX + pad) / cellSize);
    const gz0 = Math.floor((a.minZ - pad) / cellSize);
    const gz1 = Math.floor((a.maxZ + pad) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(a);
      }
    }
  }

  function contains(x, z, pad = 0) {
    const list = grid.get(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`);
    if (!list) return false;
    const pad2 = pad * pad;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (x < a.minX - pad || x > a.maxX + pad || z < a.minZ - pad || z > a.maxZ + pad) continue;
      if (pointInPoly(x, z, a.p)) return true;
      if (pad > 0) {
        const pts = a.p;
        for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) {
          if (pointToSegDistSq(x, z, pts[k][0], pts[k][1], pts[j][0], pts[j][1]) < pad2) return true;
        }
      }
    }
    return false;
  }

  return { contains };
}

// Channel encoding on the ground map canvas:
//   none:   (0,0,0)   slab:  (1,0,0)   grass: (0,1,0)   gravel: (0,0,1)
//   brick:  (1,0,1)   bed:   (0,1,1)   court: (1,1,0)
const KIND_FILL = {
  slab: '#ff0000',
  grass: '#00ff00',
  gravel: '#0000ff',
  brick: '#ff00ff',
  bed: '#00ffff',
  court: '#ffff00',
};

/**
 * Paints the city ground map canvas (4096 px desktop, 2048 px lite) and exposes `patchMaterial(mesh, isLawn)`
 * and `setParkColor(hex)`. Patch `TerrainMesh` and `OSMParkLawns` BEFORE `createWetGround()` runs so rain,
 * snow, hail and ice layer cleanly on top.
 */
export function buildGround(groundData, options) {
  const t0 = performance.now();
  const {
    box,
    roads = [],
    getRoadWidth = (r) => (r?.t === 1 ? 11.2 : r?.t === 2 ? 8.2 : 5.4),
    size = isLite ? 2048 : 4096,
    colors = {},
    gravelThreshold = 0.12,
    defaultLineKind = 'slab',
    classifyArea = null,
    classifyLine = null,
    hillBlend = { minElev: 18, range: 42, strength: 0 },
    waterLevel = 0.65,
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.setTransform(
    size / box.width,
    0,
    0,
    size / box.depth,
    (-box.minX * size) / box.width,
    (-box.minZ * size) / box.depth
  );
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const addPath = (pts, close = false) => {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close) ctx.closePath();
  };

  // Batch fills for consecutive areas of the same kind (preserves exact painter's order while cutting Skia flushes)
  let fillKind = null;
  const flushFill = () => {
    if (!fillKind) return;
    ctx.fillStyle = KIND_FILL[fillKind];
    ctx.fill();
    fillKind = null;
  };
  const queueFill = (pts, kind) => {
    if (!KIND_FILL[kind] || pts.length < 3) return;
    if (fillKind !== kind) {
      flushFill();
      fillKind = kind;
      ctx.beginPath();
    }
    addPath(pts, true);
  };

  // 1. Sidewalk strip beside every surface street (batched by rounded width -> ~6 stroke calls instead of thousands)
  const roadBuckets = new Map();
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.p || r.p.length < 2) continue;
    const stripW = Math.round(getRoadWidth(r) + (r.t === 1 ? 14 : r.t === 2 ? 11 : 8));
    let list = roadBuckets.get(stripW);
    if (!list) { list = []; roadBuckets.set(stripW, list); }
    list.push(r.p);
  }
  ctx.strokeStyle = KIND_FILL.slab;
  for (const [w, list] of roadBuckets) {
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i < list.length; i++) addPath(list[i], false);
    ctx.stroke();
  }

  // Precompute inner grass/bed areas for the park gravel-vs-grass rule
  const greens = groundData.areas.filter((a) => a.k === 'grass' || a.k === 'bed');

  const baseParks = groundData.areas
    .filter((a) => a.k === 'park' && a.p.length >= 3)
    .sort((a, b) => b.area - a.area);
  const detailAreas = groundData.areas
    .filter((a) => a.k !== 'park' && a.k !== 'water' && a.p.length >= 3)
    .sort((a, b) => b.area - a.area);

  // 2. Pass 1: Parks (largest to smallest)
  for (let i = 0; i < baseParks.length; i++) {
    const a = baseParks[i];
    let inner = 0;
    for (let j = 0; j < greens.length; j++) {
      const q = greens[j];
      if (q.cx < a.minX || q.cx > a.maxX || q.cz < a.minZ || q.cz > a.maxZ) continue;
      if (pointInPoly(q.cx, q.cz, a.p)) inner += q.area;
    }
    let kind = inner > a.area * gravelThreshold || /gravel|compacted/.test(a.s) ? 'gravel' : 'grass';
    if (classifyArea) kind = classifyArea(a, kind);
    if (kind) queueFill(a.p, kind);
  }
  flushFill();

  // 3. Pass 2: Plazas, mapped lawns, planting beds, playgrounds and courts (largest to smallest)
  for (let i = 0; i < detailAreas.length; i++) {
    const a = detailAreas[i];
    let kind = null;
    if (a.k === 'grass') kind = 'grass';
    else if (a.k === 'bed') kind = 'bed';
    else if (a.k === 'play' || a.k === 'pitch') kind = 'court';
    else if (a.k === 'plaza') {
      if (/brick/.test(a.s)) kind = 'brick';
      else if (/gravel|compacted|dirt|ground|sand/.test(a.s)) kind = 'gravel';
      else kind = 'slab';
    }
    if (classifyArea) kind = classifyArea(a, kind);
    if (kind) queueFill(a.p, kind);
  }
  flushFill();

  // 4. Pass 3: Mapped paths on top of areas (batched by kind + width)
  const lineBuckets = new Map();
  for (let i = 0; i < groundData.lines.length; i++) {
    const l = groundData.lines[i];
    if (l.k === 'row' || l.k === 'hedge' || l.p.length < 2) continue;
    let kind = /gravel|compacted|dirt|ground|fine_gravel|sand/.test(l.s)
      ? 'gravel'
      : /asphalt|paving|concrete|stone|brick/.test(l.s)
        ? 'slab'
        : defaultLineKind;
    let width = l.k === 'pedestrian' ? 5.0 : l.k === 'steps' ? 3.2 : 2.8;
    if (classifyLine) {
      const res = classifyLine(l, { kind, width });
      if (!res) continue;
      kind = res.kind;
      width = res.width;
    }
    if (!KIND_FILL[kind]) continue;
    const key = `${kind}:${Math.round(width * 2) / 2}`;
    let bucket = lineBuckets.get(key);
    if (!bucket) { bucket = { kind, width: Math.round(width * 2) / 2, list: [] }; lineBuckets.set(key, bucket); }
    bucket.list.push(l.p);
  }
  for (const { kind, width, list } of lineBuckets.values()) {
    ctx.strokeStyle = KIND_FILL[kind];
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < list.length; i++) addPath(list[i], false);
    ctx.stroke();
  }

  // Fast 1024x1024 lookup copy for CPU queries (~4 ms vs ~150 ms for 4096x4096 getImageData)
  const sampleSize = 1024;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  sCtx.imageSmoothingEnabled = false;
  sCtx.drawImage(canvas, 0, 0, sampleSize, sampleSize);
  const px = sCtx.getImageData(0, 0, sampleSize, sampleSize).data;

  // Returns bitmask: 0=none, 4=slab, 2=grass, 1=gravel, 5=brick, 3=bed, 6=court
  function at(x, z) {
    const ix = Math.floor(((x - box.minX) / box.width) * sampleSize);
    const iz = Math.floor(((z - box.minZ) / box.depth) * sampleSize);
    if (ix < 0 || ix >= sampleSize || iz < 0 || iz >= sampleSize) return 0;
    const o = (iz * sampleSize + ix) * 4;
    return (px[o] > 127 ? 4 : 0) + (px[o + 1] > 127 ? 2 : 0) + (px[o + 2] > 127 ? 1 : 0);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = isLite ? 4 : 8;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const uniforms = {
    uGMap: { value: texture },
    uGBox: { value: new THREE.Vector4(box.minX, box.minZ, box.width, box.depth) },
    uSlabColor: { value: new THREE.Color(colors.slab ?? 0xbdb6a9) },
    uDefaultGround: { value: new THREE.Color(colors.defaultGround ?? 0xb8b2a5) },
    uParkColor: { value: new THREE.Color(colors.grass ?? 0x6ba654) },
    uGravelColor: { value: new THREE.Color(colors.gravel ?? 0xc4b090) },
    uBrickColor: { value: new THREE.Color(colors.brick ?? 0xa85842) },
    uCourtA: { value: new THREE.Color(colors.courtA ?? 0x4b7f6e) },
    uCourtB: { value: new THREE.Color(colors.courtB ?? 0xa15a40) },
    uHillBlend: { value: new THREE.Vector3(hillBlend.minElev ?? 18, hillBlend.range ?? 42, hillBlend.strength ?? 0) },
    uWaterLevel: { value: waterLevel },
  };

  function patchMaterial(mesh, isLawn = false) {
    if (!mesh?.material) return;
    const m = mesh.material;
    const prevCompile = m.onBeforeCompile;
    const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.call(m) : '';
    const cacheKey = `ground-${isLawn ? 'lawn' : 'terr'}-${prevKey}`;
    m.customProgramCacheKey = () => cacheKey;
    m.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(m, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
uniform sampler2D uGMap;
uniform vec4 uGBox;
uniform vec3 uSlabColor, uDefaultGround, uParkColor, uGravelColor, uBrickColor, uCourtA, uCourtB, uHillBlend;
uniform float uWaterLevel;
varying vec3 vGW;
float gHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
    mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float gNyquist(vec2 p) {
  vec2 fw = fwidth(p);
  return 1.0 - smoothstep(0.14, 0.55, max(fw.x, fw.y));
}
float gJoint(vec2 p, float w) {
  vec2 a = fwidth(p);
  vec2 f = abs(fract(p - 0.5) - 0.5);
  vec2 line = 1.0 - smoothstep(vec2(w), vec2(w) + a * 1.35, f);
  return max(line.x, line.y) * (1.0 - smoothstep(0.08, 0.36, max(a.x, a.y)));
}`
        )
        // Hook #include <map_fragment> so ground colour is computed BEFORE #include <color_fragment>,
        // letting weather.js (which hooks #include <color_fragment>) layer rain, snow, hail and ice on top!
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#include <map_fragment>
if (vGW.y > uWaterLevel) {
  vec2 gUV = clamp((vGW.xz - uGBox.xy) / uGBox.zw, 0.0, 1.0);
  vec3 gc = texture2D(uGMap, gUV).rgb;
  // Secondary kinds only activate when two channels sum above 1.0, preventing edge/mipmap halos
  float wBrick  = smoothstep(0.08, 0.72, gc.r + gc.b - 1.0) * (1.0 - smoothstep(0.35, 0.75, gc.g));
  float wBed    = smoothstep(0.08, 0.72, gc.g + gc.b - 1.0) * (1.0 - smoothstep(0.35, 0.75, gc.r));
  float wCourt  = smoothstep(0.08, 0.72, gc.r + gc.g - 1.0) * (1.0 - smoothstep(0.35, 0.75, gc.b));
  float wSlab   = max(0.0, gc.r - wBrick - wCourt);
  float wGrass  = max(0.0, gc.g - wBed   - wCourt);
  float wGravel = max(0.0, gc.b - wBrick - wBed);
  float wSum    = wSlab + wGrass + wGravel + wBrick + wBed + wCourt;
  float wNone   = max(0.0, 1.0 - wSum);
  float invW    = 1.0 / max(1.0, wSum + wNone);

  float gDist = distance(cameraPosition, vGW);
  vec2 gq = mat2(0.97, 0.24, -0.24, 0.97) * vGW.xz;
  float n1 = mix(0.5, gNoise(gq / 28.0), gNyquist(gq / 28.0));
  float n2 = mix(0.5, gNoise(gq / 7.5),  gNyquist(gq / 7.5));
  float n3 = mix(0.5, gNoise(gq / 1.5),  gNyquist(gq / 1.5));

  // Slabs: calm mid-distance paving with gentle joints that fade smoothly before aliasing
  float slabTile = mix(0.5, gHash(floor(gq / 3.0)), gNyquist(gq / 3.0));
  float slabLine = gJoint(gq / 3.0, 0.018) * (1.0 - smoothstep(55.0, 195.0, gDist));
  vec3 cSlab = uSlabColor * (0.94 + 0.09 * (slabTile - 0.5) + 0.05 * (n1 - 0.5)) * (1.0 - 0.11 * slabLine);

  // Grass: follows the active theme's parkColor with gentle mowing/organic variation
  vec3 cGrass = uParkColor * mix(0.62, 0.96, clamp(0.26 + 0.44 * n1 + 0.30 * n2, 0.0, 1.0)) * (0.94 + 0.12 * n3);

  // Gravel: warm decomposed granite/gravel with analytical speckle fade
  vec3 cGravel = uGravelColor * (0.91 + 0.08 * n1 + 0.06 * n2 + 0.07 * n3);

  // Red brick: warm plaza terracotta with soft running-bond scale & faded mortar joints
  vec2 bq = gq / vec2(2.4, 2.4);
  float brickTile = mix(0.5, gHash(floor(bq)), gNyquist(bq));
  float brickLine = gJoint(bq, 0.022) * (1.0 - smoothstep(50.0, 185.0, gDist));
  vec3 cBrick = uBrickColor * (0.90 + 0.14 * (brickTile - 0.5) + 0.07 * (n2 - 0.5) + 0.06 * (n3 - 0.5)) * (1.0 - 0.15 * brickLine);

  // Planting beds & hillside woods: deeper organic foliage tone linked to theme parkColor
  vec3 cBed = mix(uParkColor * vec3(0.42, 0.56, 0.40), uParkColor * vec3(0.68, 0.80, 0.56), clamp(0.25 + 0.50 * n2 + 0.25 * n3, 0.0, 1.0));

  // Sports courts & playgrounds
  float courtPick = step(0.55, gHash(floor(vGW.xz / 95.0)));
  vec3 cCourt = mix(uCourtA, uCourtB, courtPick) * (0.95 + 0.08 * (n1 - 0.5));

  // Unmapped interior blocks: quiet paving, gently blending to hillside garden green when hillBlend.z > 0
  vec3 cQuiet = uDefaultGround * (0.95 + 0.07 * (n1 - 0.5) + 0.04 * (n2 - 0.5));
  float hillFactor = smoothstep(uHillBlend.x, uHillBlend.x + uHillBlend.y, vGW.y) * uHillBlend.z;
  float hillPatch = smoothstep(0.30, 0.68, 0.55 * n1 + 0.45 * n2);
  vec3 cNone = ${isLawn ? 'cGrass' : 'mix(cQuiet, cGrass * 0.90, hillFactor * hillPatch)'};

  vec3 gCol = (cNone * wNone + cSlab * wSlab + cGrass * wGrass + cGravel * wGravel + cBrick * wBrick + cBed * wBed + cCourt * wCourt) * invW;
  #ifdef USE_COLOR
    diffuseColor.rgb = gCol / max(vColor.rgb, vec3(0.002));
  #else
    diffuseColor.rgb = gCol;
  #endif
}`
        );
    };
    m.needsUpdate = true;
  }

  function setParkColor(hex) {
    uniforms.uParkColor.value.setHex(hex);
  }

  const paintMs = performance.now() - t0;
  return {
    texture,
    canvas,
    at,
    patchMaterial,
    setParkColor,
    paintMs,
  };
}

/**
 * Builds 3D grounded stone rims and water surfaces for mapped `water` polygons that lack a basin yet.
 * Skips polygons outside the map, underwater, inside buildings, covered reservoirs (containing pitches/play),
 * or filtered out by `skipWater(area)`.
 */
export function buildWaterBasins(groundData, options) {
  const {
    box,
    getElevation,
    buildingIndex = null,
    skipWater = null,
    rimColor = 0xa9a398,
    waterColor = 0x2a6d82,
    createMeshes = true,
  } = options;

  const pitchesAndPlay = groundData.areas.filter((a) => a.k === 'pitch' || a.k === 'play');
  const rimGeoms = [];
  const waterGeoms = [];
  const activeWaterAreas = [];

  const rimCol = new THREE.Color(rimColor);

  const colorize = (geo, col) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  };

  for (const a of groundData.areas) {
    if (a.k !== 'water' || a.p.length < 3 || a.area < 18) continue;
    if (a.cx < box.minX + 4 || a.cx > box.minX + box.width - 4 || a.cz < box.minZ + 4 || a.cz > box.minZ + box.depth - 4) continue;
    const ce = getElevation(a.cx, a.cz);
    if (ce < 0.85) continue;
    if (buildingIndex && buildingIndex.isInsideBuilding(a.cx, a.cz, 0)) continue;
    // Skip covered reservoirs that have sports courts or playgrounds built on top of them
    if (pitchesAndPlay.some((p) => pointInPoly(p.cx, p.cz, a.p))) continue;
    if (skipWater && skipWater(a)) continue;

    const pts = clipPolyToBox(a.p, box.minX + 3, box.minX + box.width - 3, box.minZ + 3, box.minZ + box.depth - 3);
    if (pts.length < 3) continue;

    let maxE = ce;
    for (let i = 0; i < pts.length; i++) {
      const e = getElevation(pts[i][0], pts[i][1]);
      if (e > maxE) maxE = e;
    }
    // Enforce signed area so ShapeUtils triangulates reliably
    let sa = 0;
    for (let i = 0; i < pts.length; i++) {
      const b = pts[(i + 1) % pts.length];
      sa += pts[i][0] * b[1] - b[0] * pts[i][1];
    }
    const ordered = sa > 0 ? pts.slice().reverse() : pts;
    const tris = THREE.ShapeUtils.triangulateShape(ordered.map(([x, z]) => new THREE.Vector2(x, -z)), []);
    if (!tris.length) continue;

    const waterY = maxE + 0.30;
    const wPos = [];
    for (let t = 0; t < tris.length; t++) {
      const [ia, ib, ic] = tris[t];
      const [ax, az] = ordered[ia];
      const [bx, bz] = ordered[ib];
      const [cx, cz] = ordered[ic];
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny >= 0) wPos.push(ax, waterY, az, bx, waterY, bz, cx, waterY, cz);
      else wPos.push(ax, waterY, az, cx, waterY, cz, bx, waterY, bz);
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wGeo.computeVertexNormals();
    waterGeoms.push(wGeo);

    // Grounded perimeter granite coping rim (extends 1.2 m down so it never floats on sloped terrain)
    const rimTop = maxE + 0.44;
    const rimBot = maxE - 1.2;
    const rimW = 0.55;
    for (let i = 0; i < ordered.length; i++) {
      const [ax, az] = ordered[i];
      const [bx, bz] = ordered[(i + 1) % ordered.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3) continue;
      const seg = new THREE.BoxGeometry(rimW, rimTop - rimBot, len + rimW * 0.6);
      seg.rotateY(Math.atan2(bx - ax, bz - az));
      seg.translate((ax + bx) * 0.5, (rimTop + rimBot) * 0.5, (az + bz) * 0.5);
      rimGeoms.push(colorize(seg, rimCol));
    }

    activeWaterAreas.push(a);
  }

  const group = new THREE.Group();
  group.name = 'MappedWaterBasins';
  let rimsMesh = null;
  let waterMesh = null;
  if (createMeshes) {
    if (rimGeoms.length) {
      const mRim = mergeGeometries(rimGeoms, false);
      rimGeoms.forEach((g) => g.dispose());
      rimsMesh = new THREE.Mesh(mRim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }));
      rimsMesh.name = 'ParkBasinRims';
      rimsMesh.receiveShadow = true;
      group.add(rimsMesh);
    }
    if (waterGeoms.length) {
      const mWater = mergeGeometries(waterGeoms, false);
      waterGeoms.forEach((g) => g.dispose());
      // Name contains "Water" so weather.js NO_SNOW leaves water clear of snow
      waterMesh = new THREE.Mesh(
        mWater,
        new THREE.MeshStandardMaterial({ color: waterColor, roughness: 0.14, metalness: 0.32 })
      );
      waterMesh.name = 'ParkWaterBasins';
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }
  }

  return { group, rimGeoms, waterGeoms, rimsMesh, waterMesh, activeWaterAreas };
}
