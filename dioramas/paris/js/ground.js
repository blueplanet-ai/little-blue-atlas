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

  const detailKinds = []; // [area, kind], largest first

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
    if (!kind) continue;
    queueFill(a.p, kind);
    detailKinds.push([a, kind]);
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

  // Footpaths mapped across a brick square are only walking lines on the same brick: paint the brick,
  // and whatever lies inside it, over them again.
  detailKinds.forEach(([brick, kind], i) => {
    if (kind !== 'brick') return;
    queueFill(brick.p, 'brick');
    for (let j = i + 1; j < detailKinds.length; j++) {
      const [a, k] = detailKinds[j];
      if (k !== 'brick' && pointInPoly(a.cx, a.cz, brick.p)) queueFill(a.p, k);
    }
  });
  flushFill();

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
  // One canvas pixel is about a metre, so up close every edge would be a wide blur. Tighten the edge
  // to about one screen pixel there; far away, where the map is smaller than the screen, leave it alone.
  float gTexel = length(fwidth(gUV * vec2(textureSize(uGMap, 0))));
  float gEdge = clamp(0.5 * gTexel, ${isLite ? '0.3' : '0.1'}, 0.5);
  gc = clamp((gc - 0.5) / (2.0 * gEdge) + 0.5, 0.0, 1.0);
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

  // The daytime colours, which setMidday() darkens while the sun is high
  const day = {};
  for (const key of ['uSlabColor', 'uDefaultGround', 'uParkColor', 'uGravelColor']) day[key] = uniforms[key].value.clone();
  const tint = new THREE.Color();
  let midday = 0;
  let shades = null;

  function setMidday(amount, colours) {
    midday = amount;
    shades = colours;
    for (const [key, shade] of [['uSlabColor', 'ground'], ['uDefaultGround', 'ground'], ['uParkColor', 'green'], ['uGravelColor', 'path']]) {
      tint.setRGB(...colours[shade]).multiply(day[key]);
      uniforms[key].value.lerpColors(day[key], tint, midday);
    }
  }

  function setParkColor(hex) {
    day.uParkColor.setHex(hex);
    uniforms.uParkColor.value.copy(day.uParkColor);
    if (shades) setMidday(midday, shades);
  }

  const paintMs = performance.now() - t0;
  return {
    texture,
    canvas,
    at,
    patchMaterial,
    setParkColor,
    setMidday,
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

// ---- Shared spatial obstacle index for pedestrians & placement ----

/** Fast 2D spatial index of circles (trees, benches, hedges, fixtures) and polygons (beds, water, playgrounds). */
export function createObstacleIndex(cellSize = 20) {
  const circleGrid = new Map();
  const polyGrid = new Map();

  function addCircle(x, z, r) {
    const entry = [x, z, r];
    const gx0 = Math.floor((x - r - 1) / cellSize);
    const gx1 = Math.floor((x + r + 1) / cellSize);
    const gz0 = Math.floor((z - r - 1) / cellSize);
    const gz1 = Math.floor((z + r + 1) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let arr = circleGrid.get(key);
        if (!arr) { arr = []; circleGrid.set(key, arr); }
        arr.push(entry);
      }
    }
  }

  function addPolygon(area, pad = 0.5) {
    if (!area?.p || area.p.length < 3) return;
    const entry = { p: area.p, minX: area.minX - pad, maxX: area.maxX + pad, minZ: area.minZ - pad, maxZ: area.maxZ + pad, pad };
    const gx0 = Math.floor(entry.minX / cellSize);
    const gx1 = Math.floor(entry.maxX / cellSize);
    const gz0 = Math.floor(entry.minZ / cellSize);
    const gz1 = Math.floor(entry.maxZ / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let arr = polyGrid.get(key);
        if (!arr) { arr = []; polyGrid.set(key, arr); }
        arr.push(entry);
      }
    }
  }

  function isBlocked(x, z, extraPad = 0) {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const circles = circleGrid.get(key);
    if (circles) {
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const r = c[2] + extraPad;
        const dx = x - c[0];
        const dz = z - c[1];
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
    const polys = polyGrid.get(key);
    if (polys) {
      for (let i = 0; i < polys.length; i++) {
        const a = polys[i];
        if (x < a.minX - extraPad || x > a.maxX + extraPad || z < a.minZ - extraPad || z > a.maxZ + extraPad) continue;
        if (pointInPoly(x, z, a.p)) return true;
      }
    }
    return false;
  }

  return { addCircle, addPolygon, isBlocked };
}

/**
 * Marks where hand-built models (landmarks) stand, from their finished triangles. Their footprints are not in
 * the building data, so without this trees and hedges end up inside them. Plinths, lawns and paving lower than
 * `minHeight` above the ground don't count.
 */
export function createSolidIndex(roots, getElevation, { cell = 1.5, minHeight = 1.0 } = {}) {
  const cells = new Set();
  const key = (x, z) => Math.floor(x / cell) * 100003 + Math.floor(z / cell);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const world = new THREE.Matrix4();
  const inst = new THREE.Matrix4();
  const markMesh = (geo) => {
    const pos = geo.attributes.position;
    const idx = geo.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(world);
      b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(world);
      c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(world);
      if (Math.max(a.y, b.y, c.y) < getElevation((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3) + minHeight) continue;
      const span = Math.max(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - a.x, c.z - a.z), Math.hypot(c.x - b.x, c.z - b.z));
      const steps = Math.min(400, Math.ceil(span / cell));
      if (steps <= 1) {
        cells.add(key((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3));
        continue;
      }
      for (let u = 0; u <= steps; u++) {
        for (let v = 0; v <= steps - u; v++) {
          const s = u / steps;
          const t = v / steps;
          cells.add(key(a.x + (b.x - a.x) * s + (c.x - a.x) * t, a.z + (b.z - a.z) * s + (c.z - a.z) * t));
        }
      }
    }
  };
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes.position || o.userData.isGround) return;
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, inst);
          world.multiplyMatrices(o.matrixWorld, inst);
          markMesh(o.geometry);
        }
      } else {
        world.copy(o.matrixWorld);
        markMesh(o.geometry);
      }
    });
  }
  const isSolid = (x, z, pad = 1.5) =>
    cells.has(key(x, z)) || cells.has(key(x + pad, z)) || cells.has(key(x - pad, z)) || cells.has(key(x, z + pad)) || cells.has(key(x, z - pad));
  return { isSolid, cellCount: cells.size };
}

// ---- Trees (dynamic camera-driven near/far LOD), shrubs, flowers, hedges and benches ----

function detHash(i, k) {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function buildSoftCrownGeometry(lobes, centerY, shadeLow, shadeHigh, wobble = 0) {
  const parts = [];
  const tmpN = new THREE.Vector3();
  for (const [px, py, pz, r, sy, ws, hs] of lobes) {
    let g = new THREE.SphereGeometry(r, ws, hs);
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    const pos = g.attributes.position;
    const nor = new Float32Array(pos.count * 3);
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      if (wobble > 0) {
        const phi = Math.atan2(z, x);
        const lenXZ = Math.hypot(x, z);
        const theta = Math.atan2(lenXZ, y);
        const mod = 1 + wobble * (0.65 * Math.sin(3 * phi) * Math.sin(theta) + 0.35 * Math.cos(2 * phi + 1.1) * Math.sin(2 * theta));
        x *= mod;
        y *= mod;
        z *= mod;
      }
      y *= sy;
      const wx = x + px;
      const wy = y + py;
      const wz = z + pz;
      pos.setXYZ(i, wx, wy, wz);
      // Soft outward radial normal from the canopy core blends lobes smoothly like a painted tree
      tmpN.set(wx * 0.85, (wy - centerY) * 0.95 + 0.9, wz * 0.85).normalize();
      nor[i * 3] = tmpN.x;
      nor[i * 3 + 1] = tmpN.y;
      nor[i * 3 + 2] = tmpN.z;
      const v = shadeLow + (shadeHigh - shadeLow) * Math.min(1, Math.max(0, (wy - (centerY - r)) / (r * 2.1)));
      col[i * 3] = v;
      col[i * 3 + 1] = v;
      col[i * 3 + 2] = v;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildHedgeGeometry() {
  // Tapered clipped hedge segment with soft top-lit vertex colors
  const g = new THREE.CylinderGeometry(0.46, 0.56, 1.25, 4, 1, false);
  g.rotateY(Math.PI / 4);
  g.scale(1.0, 1.0, 1.65);
  g.translate(0, 0.625, 0);
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  const pos = ng.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = 0.72 + 0.30 * Math.min(1, Math.max(0, pos.getY(i) / 1.25));
    col[i * 3] = v;
    col[i * 3 + 1] = v;
    col[i * 3 + 2] = v;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ng.computeVertexNormals();
  return ng;
}

function buildBenchGeometry() {
  // Park bench facing +Z: warm wooden slats + angled backrest + dark cast-iron side legs/armrests
  const wood = new THREE.Color(0x8e5c3a);
  const iron = new THREE.Color(0x2c333a);
  const paint = (geo, c) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  };
  const seat = new THREE.BoxGeometry(1.85, 0.09, 0.50);
  seat.translate(0, 0.46, 0.04);
  const back = new THREE.BoxGeometry(1.85, 0.40, 0.08);
  back.rotateX(-0.20);
  back.translate(0, 0.76, -0.22);
  const legL = new THREE.BoxGeometry(0.10, 0.56, 0.56);
  legL.translate(-0.78, 0.28, 0.0);
  const legR = new THREE.BoxGeometry(0.10, 0.56, 0.56);
  legR.translate(0.78, 0.28, 0.0);
  const parts = [paint(seat, wood), paint(back, wood), paint(legL, iron), paint(legR, iron)];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds city trees (with dynamic camera-driven near/far LOD when `replaceTrees` is true),
 * plus shrubs, flowers, hedges and benches (hidden beyond ~900 m desktop / ~550 m lite).
 */
export function buildPlanting(groundData, options) {
  const t0 = performance.now();
  const {
    box,
    getElevation,
    ground,
    pathIndex,
    replaceTrees = true,
    isClearForTree,
    isClearForPlanting,
    skipParkFill = null,
    treePalette = [0x589b44, 0x6db04d, 0x3d7d43, 0x7cb856, 0xeca0ba],
    initialCamera = [0, 800, 0],
    nearDist = isLite ? 240 : 380,
    smallDist = isLite ? 550 : 900,
    obstacleIndex = null,
  } = options;

  const group = new THREE.Group();
  group.name = 'GroundPlantingGroup';

  const inBox = (x, z) => x > box.minX + 4 && x < box.minX + box.width - 4 && z > box.minZ + 4 && z < box.minZ + box.depth - 4;

  // 1. Collect trees (OSM mapped + tree rows + city street trees + hillside woods + sparse park fill)
  const treeList = []; // [x, y, z, scale, sx, sy, sz, rot, species, shade]
  const treeCoords = []; // [x, y, z] for themes.js clearance
  if (replaceTrees) {
    const seen = new Set();
    const addTree = (x, z, baseScale, isWoodland = false) => {
      if (!inBox(x, z)) return;
      const cellKey = `${Math.round(x / 4)},${Math.round(z / 4)}`;
      if (seen.has(cellKey)) return;
      const y = getElevation(x, z);
      if (y <= 1.0) return;
      if (isClearForTree && !isClearForTree(x, z)) return;
      seen.add(cellKey);
      const i = treeList.length;
      const r1 = detHash(i, 1);
      const r2 = detHash(i, 2);
      const r3 = detHash(i, 3);
      const r4 = detHash(i, 4);
      const r5 = detHash(i, 5);
      const sc = baseScale * (0.82 + 0.36 * r1);
      const sx = sc * (0.88 + 0.24 * r4);
      const sy = sc * (isWoodland ? 0.96 + 0.32 * r5 : 0.85 + 0.30 * r5);
      const sz = sc * (0.88 + 0.24 * detHash(i, 6));
      const rot = r3 * Math.PI * 2;
      const isBlossom = !isWoodland && r2 > 0.91;
      const species = isBlossom ? 4 : Math.floor(detHash(i, 7) * 4);
      const shade = 0.90 + 0.20 * detHash(i, 8);
      treeList.push([x, y, z, sc, sx, sy, sz, rot, species, shade]);
      treeCoords.push([x, y, z]);
      if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.8);
    };

    for (const [x, z] of groundData.trees) addTree(x, z, 1.06, false);
    for (const l of groundData.lines) {
      if (l.k !== 'row' || l.p.length < 2) continue;
      for (let i = 0; i < l.p.length - 1; i++) {
        const [ax, az] = l.p[i];
        const [bx, bz] = l.p[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 2; s < len; s += 9.5) {
          addTree(ax + ((bx - ax) * s) / len, az + ((bz - az) * s) / len, 0.98, false);
        }
      }
    }
    for (const [x, z] of groundData.street) addTree(x, z, 0.78, false);

    // Scatter woods inside large mapped `bed` areas (e.g. Telegraph Hill slopes & Fort Mason bluffs)
    // and sparse trees inside mapped `park` areas that have few mapped OSM trees
    const scatterInPoly = (a, areaPerTree, cb) => {
      const w = a.maxX - a.minX;
      const d = a.maxZ - a.minZ;
      const n = Math.min(900, Math.floor((w * d) / areaPerTree));
      const seed = Math.round(a.area) * 13;
      for (let i = 0; i < n; i++) {
        const x = a.minX + detHash(i + seed, 11) * w;
        const z = a.minZ + detHash(i + seed, 12) * d;
        if (pointInPoly(x, z, a.p)) cb(x, z, i);
      }
    };

    // Quick count of existing OSM trees per park using a coarse hash
    for (const a of groundData.areas) {
      if (a.k === 'bed' && a.area >= 1800) {
        scatterInPoly(a, 185, (x, z) => addTree(x, z, 1.05, true));
      } else if (a.k === 'park' && a.area >= 600 && !(skipParkFill && skipParkFill(a))) {
        let existing = 0;
        for (let i = 0; i < groundData.trees.length; i++) {
          const [tx, tz] = groundData.trees[i];
          if (tx >= a.minX && tx <= a.maxX && tz >= a.minZ && tz <= a.maxZ && pointInPoly(tx, tz, a.p)) {
            existing++;
          }
        }
        if (existing < a.area / 900) {
          scatterInPoly(a, 420, (x, z) => {
            if (!ground || ground.at(x, z) === 2) addTree(x, z, 1.08, false);
          });
        }
      }
    }
  }

  // 2. Collect shrubs, flowers, hedges, and benches
  const bushes = []; // [x, y, z, scale, rot, colorIdx]
  const flowers = []; // [x, y, z, scale, rot, colorIdx]
  const hedges = []; // [x, y, z, scale, rot, colorIdx]
  const benches = []; // [x, y, z, scale, rot, colorIdx]

  const okPlant = (x, z, pad = 0.6) => {
    if (!inBox(x, z)) return false;
    if (getElevation(x, z) <= 1.0) return false;
    if (isClearForPlanting && !isClearForPlanting(x, z, pad)) return false;
    return true;
  };

  const bushStepMul = isLite ? 1.8 : 1.0;
  for (const a of groundData.areas) {
    if (a.k === 'bed' && a.p.length >= 3) {
      if (obstacleIndex) obstacleIndex.addPolygon(a, 0.4);
      const w = a.maxX - a.minX;
      const d = a.maxZ - a.minZ;
      const per = (a.area > 1200 ? 75 : 14) * bushStepMul;
      const n = Math.min(isLite ? 450 : 900, Math.floor((w * d) / per));
      const seed = Math.round(a.area) * 17;
      for (let i = 0; i < n; i++) {
        const x = a.minX + detHash(i + seed, 21) * w;
        const z = a.minZ + detHash(i + seed, 22) * d;
        if (!pointInPoly(x, z, a.p) || !okPlant(x, z, 0.4)) continue;
        const y = getElevation(x, z);
        const rot = detHash(i + seed, 23) * Math.PI * 2;
        if (a.area < 1200 && i % 3 === 0) {
          flowers.push([x, y, z, 0.72 + 0.35 * detHash(i + seed, 24), rot, i % 6]);
        } else {
          bushes.push([x, y, z, 0.80 + 0.45 * detHash(i + seed, 24), rot, i % 4]);
        }
      }
    } else if ((a.k === 'park' || a.k === 'grass') && a.p.length >= 3 && a.area >= 120) {
      let run = 0;
      const step = (a.k === 'grass' ? 7.5 : 6.0) * bushStepMul;
      for (let i = 0; i < a.p.length; i++) {
        const [ax, az] = a.p[i];
        const [bx, bz] = a.p[(i + 1) % a.p.length];
        const L = Math.hypot(bx - ax, bz - az);
        for (; run < L; run += step) {
          const ex = ax + ((bx - ax) * run) / L;
          const ez = az + ((bz - az) * run) / L;
          const q = Math.hypot(a.cx - ex, a.cz - ez) || 1;
          const px = ex + ((a.cx - ex) / q) * 2.1;
          const pz = ez + ((a.cz - ez) / q) * 2.1;
          const k = ground ? ground.at(px, pz) : 2;
          if ((k === 2 || k === 3) && okPlant(px, pz, 0.6) && detHash(run + i * 31, 9) > 0.42) {
            const y = getElevation(px, pz);
            const rot = detHash(run + i * 17, 10) * Math.PI * 2;
            if (detHash(run + i * 13, 8) > 0.78) {
              flowers.push([px, y, pz, 0.65 + 0.3 * detHash(i + run, 14), rot, Math.floor(detHash(i + run, 15) * 6)]);
            } else {
              bushes.push([px, y, pz, 0.70 + 0.35 * detHash(i + run, 14), rot, Math.floor(detHash(i + run, 15) * 4)]);
            }
          }
        }
        run -= L;
      }
    }
  }

  // Hedges along mapped barrier=hedge polylines
  for (const l of groundData.lines) {
    if (l.k !== 'hedge' || l.p.length < 2) continue;
    for (let i = 0; i < l.p.length - 1; i++) {
      const [ax, az] = l.p[i];
      const [bx, bz] = l.p[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      for (let s = 0.8; s < L; s += 1.65) {
        const x = ax + ((bx - ax) * s) / L;
        const z = az + ((bz - az) * s) / L;
        if (!okPlant(x, z, 0.25)) continue;
        hedges.push([x, getElevation(x, z) - 0.14, z, 1.0, yaw, Math.floor(detHash(hedges.length, 31) * 2)]);
        if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.3);
      }
    }
  }

  // Mapped benches, turned towards the nearest path
  for (let i = 0; i < groundData.bench.length; i++) {
    const [x, z] = groundData.bench[i];
    if (!okPlant(x, z, 0.3)) continue;
    const near = pathIndex ? pathIndex.nearestPathPoint(x, z, 18) : null;
    const yaw = near ? Math.atan2(near[0] - x, near[1] - z) : detHash(i, 41) * Math.PI * 2;
    benches.push([x, getElevation(x, z) + 0.05, z, 1.0, yaw, 0]);
    if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.5);
  }

  // 3. Build tree InstancedMeshes with precomputed matrices for fast dynamic LOD partitioning
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  const nTrees = treeList.length;
  const treeMatrices = new Float32Array(nTrees * 16);
  const trunkMatrices = new Float32Array(nTrees * 16);
  const treeColors = new Float32Array(nTrees * 3);
  const treeNearFlag = new Uint8Array(nTrees);
  const treePosXZ = new Float32Array(nTrees * 2);
  const treePosY = new Float32Array(nTrees);

  for (let i = 0; i < nTrees; i++) {
    const [x, y, z, sc, sx, sy, sz, rot] = treeList[i];
    treePosXZ[i * 2] = x;
    treePosXZ[i * 2 + 1] = z;
    treePosY[i] = y;

    dummy.position.set(x, y - 0.15, z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    treeMatrices.set(dummy.matrix.elements, i * 16);

    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkMatrices.set(dummy.matrix.elements, i * 16);
  }

  // Round, soft crowns: 2-lobe gently-undulated near crown (258 tris, 148 lite) + smooth 7-sided far dome (14 tris desktop / 12 lite)
  const nearCrownGeo = buildSoftCrownGeometry(
    [
      [0, 6.7, 0, 3.05, 0.90, isLite ? 9 : 12, isLite ? 6 : 8],
      [1.45, 5.5, 0.70, 2.15, 0.86, isLite ? 7 : 9, isLite ? 5 : 6],
    ],
    6.1,
    0.66,
    1.04,
    0.08
  );
  const farCrownGeo = buildSoftCrownGeometry(
    [[0, 6.2, 0, 3.30, 0.86, isLite ? 6 : 7, 2]],
    5.6,
    0.68,
    1.04,
    0
  );
  const trunkGeo = new THREE.CylinderGeometry(0.20, 0.40, 4.6, 5, 1, true);
  trunkGeo.translate(0, 2.3, 0);

  const nearCap = Math.min(nTrees, isLite ? 1800 : 3200);
  let nearCrowns = null;
  let farCrowns = null;
  let nearTrunks = null;

  if (nTrees > 0) {
    const nearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 });
    const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.02 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 0.95 });

    nearCrowns = new THREE.InstancedMesh(nearCrownGeo, nearMat, Math.max(1, nearCap));
    nearCrowns.name = 'NearTreeCrowns'; // ends in TreeCrowns for weather.js snow/ice/sway
    nearCrowns.castShadow = true;
    nearCrowns.receiveShadow = true;
    nearCrowns.frustumCulled = false;
    nearCrowns.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, nearCap) * 3), 3);

    farCrowns = new THREE.InstancedMesh(farCrownGeo, farMat, nTrees);
    farCrowns.name = 'FarTreeCrowns'; // ends in TreeCrowns for weather.js snow/ice/sway
    farCrowns.castShadow = true;
    farCrowns.receiveShadow = true;
    farCrowns.frustumCulled = false;
    farCrowns.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(nTrees * 3), 3);

    nearTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, nearCap));
    nearTrunks.name = 'NearTreeTrunks';
    nearTrunks.castShadow = !isLite;
    nearTrunks.receiveShadow = true;
    nearTrunks.frustumCulled = false;

    group.add(nearCrowns, farCrowns, nearTrunks);
  }

  // 4. Build distance-culled small-planting layers (bushes, flowers, hedges, benches)
  function makeCulledLayer(name, geo, items, palette, castShadow = true, useInstanceColor = true) {
    const n = items.length;
    if (!n) return null;
    const cap = Math.min(n, isLite ? 2500 : 6000);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: Boolean(geo.attributes.color),
      roughness: 0.90,
      metalness: 0.02,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = name;
    mesh.castShadow = castShadow && !isLite;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (useInstanceColor) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    }
    mesh.count = 0;
    mesh.visible = false;
    group.add(mesh);

    const mats = new Float32Array(n * 16);
    const cols = useInstanceColor ? new Float32Array(n * 3) : null;
    const xz = new Float32Array(n * 2);
    const ys = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, sc, rot, cIdx] = items[i];
      xz[i * 2] = x;
      xz[i * 2 + 1] = z;
      ys[i] = y;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      mats.set(dummy.matrix.elements, i * 16);
      if (cols) {
        tmpCol.setHex(palette[cIdx % palette.length]);
        cols[i * 3] = tmpCol.r;
        cols[i * 3 + 1] = tmpCol.g;
        cols[i * 3 + 2] = tmpCol.b;
      }
    }
    return { mesh, n, cap, mats, cols, xz, ys, palette, items };
  }

  // Lush multi-tuft shrub geometry (4 irregular leafy tufts, never looks like a stone!)
  const bushGeo = buildSoftCrownGeometry(
    [
      [0.0, 0.55, 0.0, 0.72, 0.72, 7, 4],
      [0.48, 0.44, 0.30, 0.54, 0.68, 6, 4],
      [-0.44, 0.46, 0.25, 0.50, 0.70, 6, 4],
      [0.10, 0.42, -0.45, 0.52, 0.68, 6, 4],
    ],
    0.40,
    0.58,
    1.04,
    0.06
  );
  // Multi-blossom flower cluster geometry (low clustered tufts nestled along beds & park borders)
  const flowerGeo = buildSoftCrownGeometry(
    [
      [0.0, 0.36, 0.0, 0.34, 0.65, 5, 2],
      [0.36, 0.30, 0.24, 0.28, 0.65, 5, 2],
      [-0.34, 0.32, 0.22, 0.28, 0.65, 5, 2],
      [0.18, 0.28, -0.34, 0.26, 0.65, 5, 2],
      [-0.24, 0.29, -0.28, 0.26, 0.65, 5, 2],
    ],
    0.25,
    0.72,
    1.06,
    0
  );
  const hedgeGeo = buildHedgeGeometry();
  const benchGeo = buildBenchGeometry();

  const bushLayer = makeCulledLayer('GroundBushes', bushGeo, bushes, [0x4c7c36, 0x5c8c3f, 0x3b6832, 0x6c9848], true, true);
  const flowerLayer = makeCulledLayer('GroundFlowers', flowerGeo, flowers, [0xd97d96, 0xe8b948, 0xd4624c, 0xf2eadc, 0x9c82c4, 0x7ca2d6], false, true);
  const hedgeLayer = makeCulledLayer('GroundHedges', hedgeGeo, hedges, [0x3d6b34, 0x47763c], true, true);
  const benchLayer = makeCulledLayer('GroundBenches', benchGeo, benches, [0xffffff], true, false);
  const smallLayers = [bushLayer, flowerLayer, hedgeLayer, benchLayer].filter(Boolean);

  function setTreePalette(palette) {
    if (!palette || palette.length < 5) return;
    for (let i = 0; i < nTrees; i++) {
      const species = treeList[i][8];
      const shade = treeList[i][9];
      tmpCol.setHex(palette[species]).multiplyScalar(shade);
      treeColors[i * 3] = tmpCol.r;
      treeColors[i * 3 + 1] = tmpCol.g;
      treeColors[i * 3 + 2] = tmpCol.b;
    }
    // Also tint shrubs harmonically with theme greens
    if (bushLayer) {
      for (let i = 0; i < bushLayer.n; i++) {
        const cIdx = bushLayer.items[i][5] % 4;
        tmpCol.setHex(palette[cIdx]).multiplyScalar(0.86);
        bushLayer.cols[i * 3] = tmpCol.r;
        bushLayer.cols[i * 3 + 1] = tmpCol.g;
        bushLayer.cols[i * 3 + 2] = tmpCol.b;
      }
    }
    update(lastValidCam, true);
  }

  let lastCamX = Infinity;
  let lastCamY = Infinity;
  let lastCamZ = Infinity;
  let lastValidCam = [initialCamera[0] ?? initialCamera.x ?? 0, initialCamera[1] ?? initialCamera.y ?? 800, initialCamera[2] ?? initialCamera.z ?? 0];
  const nearIn2 = nearDist * nearDist;
  const nearOut2 = (nearDist * 1.08) ** 2;
  const smallMax2 = smallDist * smallDist;

  function update(camPos, force = false) {
    if (!camPos) return;
    const cx = camPos.x ?? camPos[0];
    const cy = camPos.y ?? camPos[1];
    const cz = camPos.z ?? camPos[2];
    if (!force) {
      const moved2 = (cx - lastCamX) ** 2 + (cy - lastCamY) ** 2 + (cz - lastCamZ) ** 2;
      if (moved2 < 400) return; // 20 m threshold avoids redundant buffer uploads
    }
    lastCamX = cx;
    lastCamY = cy;
    lastCamZ = cz;
    lastValidCam = [cx, cy, cz];

    // 1. Update tree near/far LOD
    if (nTrees > 0) {
      let nNear = 0;
      let nFar = 0;
      const nearM = nearCrowns.instanceMatrix.array;
      const nearC = nearCrowns.instanceColor.array;
      const trunkM = nearTrunks.instanceMatrix.array;
      const farM = farCrowns.instanceMatrix.array;
      const farC = farCrowns.instanceColor.array;
      for (let i = 0; i < nTrees; i++) {
        const dx = treePosXZ[i * 2] - cx;
        const dz = treePosXZ[i * 2 + 1] - cz;
        const dy = cy - treePosY[i];
        const d2 = dx * dx + dz * dz + dy * dy;
        const lim = treeNearFlag[i] ? nearOut2 : nearIn2;
        const isNear = d2 < lim && nNear < nearCap;
        treeNearFlag[i] = isNear ? 1 : 0;
        const mOff = i * 16;
        const cOff = i * 3;
        if (isNear) {
          nearM.set(treeMatrices.subarray(mOff, mOff + 16), nNear * 16);
          trunkM.set(trunkMatrices.subarray(mOff, mOff + 16), nNear * 16);
          nearC[nNear * 3] = treeColors[cOff];
          nearC[nNear * 3 + 1] = treeColors[cOff + 1];
          nearC[nNear * 3 + 2] = treeColors[cOff + 2];
          nNear++;
        } else {
          farM.set(treeMatrices.subarray(mOff, mOff + 16), nFar * 16);
          farC[nFar * 3] = treeColors[cOff];
          farC[nFar * 3 + 1] = treeColors[cOff + 1];
          farC[nFar * 3 + 2] = treeColors[cOff + 2];
          nFar++;
        }
      }
      nearCrowns.count = nNear;
      nearCrowns.visible = nNear > 0;
      nearCrowns.instanceMatrix.needsUpdate = true;
      nearCrowns.instanceColor.needsUpdate = true;

      nearTrunks.count = nNear;
      nearTrunks.visible = nNear > 0;
      nearTrunks.instanceMatrix.needsUpdate = true;

      farCrowns.count = nFar;
      farCrowns.visible = nFar > 0;
      farCrowns.instanceMatrix.needsUpdate = true;
      farCrowns.instanceColor.needsUpdate = true;
    }

    // 2. Distance-cull small planting (hidden beyond ~900 m desktop / ~550 m lite)
    for (let s = 0; s < smallLayers.length; s++) {
      const L = smallLayers[s];
      if (cy > smallDist + 135) {
        if (L.mesh.visible) { L.mesh.count = 0; L.mesh.visible = false; }
        continue;
      }
      let used = 0;
      const dstM = L.mesh.instanceMatrix.array;
      const dstC = L.cols ? L.mesh.instanceColor.array : null;
      for (let i = 0; i < L.n && used < L.cap; i++) {
        const dx = L.xz[i * 2] - cx;
        const dz = L.xz[i * 2 + 1] - cz;
        const dy = cy - L.ys[i];
        if (dx * dx + dz * dz + dy * dy < smallMax2) {
          dstM.set(L.mats.subarray(i * 16, i * 16 + 16), used * 16);
          if (dstC) {
            dstC[used * 3] = L.cols[i * 3];
            dstC[used * 3 + 1] = L.cols[i * 3 + 1];
            dstC[used * 3 + 2] = L.cols[i * 3 + 2];
          }
          used++;
        }
      }
      L.mesh.count = used;
      L.mesh.visible = used > 0;
      if (used > 0) {
        L.mesh.instanceMatrix.needsUpdate = true;
        if (dstC) L.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  setTreePalette(treePalette);

  const placeMs = performance.now() - t0;
  return {
    group,
    treeCoords,
    counts: { trees: nTrees, bushes: bushes.length, flowers: flowers.length, hedges: hedges.length, benches: benches.length },
    setTreePalette,
    update,
    placeMs,
  };
}
