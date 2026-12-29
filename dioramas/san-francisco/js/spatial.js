import { MAP, getRoadWidth } from './config.js';

/**
 * Shared spatial acceleration structures & lightweight polyline path sampling:
 * - O(1) road-asphalt clearance queries for pedestrians & trees
 * - O(1) building footprint exclusion queries for trees, palms & BART canopies
 * - Arc-length-parameterized polyline paths with clamped endpoint headings
 */

function pointToSegDistSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-4) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = x1 + t * dx;
  const projZ = z1 + t * dz;
  const ex = px - projX;
  const ez = pz - projZ;
  return ex * ex + ez * ez;
}

function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Cuts an outline off `margin` metres inside the slab edge. Moving the outer points onto the edge instead would bend its sides. */
export const clipToSlab = (pts, margin) => clipToBox(pts, MAP.minX + margin, MAP.maxX - margin, MAP.minZ + margin, MAP.maxZ - margin);

export function clipToBox(pts, minX, maxX, minZ, maxZ) {
  let out = pts;
  for (const [axis, sign, limit] of [[0, 1, maxX], [0, -1, -minX], [1, 1, maxZ], [1, -1, -minZ]]) {
    const kept = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const inA = a[axis] * sign <= limit;
      const inB = b[axis] * sign <= limit;
      if (inA !== inB) {
        const t = (sign * limit - a[axis]) / (b[axis] - a[axis]);
        kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (inB) kept.push(b);
    }
    out = kept;
  }
  return out;
}

export function createRoadIndex(roadsData, inBounds = null) {
  const cellSize = 25;
  const grid = new Map();
  const roads = roadsData?.roads || [];

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const halfW = getRoadWidth(r) * 0.5;
    const pad = halfW + 4.0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      if (inBounds && !inBounds(x1, z1) && !inBounds(x2, z2)) continue;
      const minGX = Math.floor((Math.min(x1, x2) - pad) / cellSize);
      const maxGX = Math.floor((Math.max(x1, x2) + pad) / cellSize);
      const minGZ = Math.floor((Math.min(z1, z2) - pad) / cellSize);
      const maxGZ = Math.floor((Math.max(z1, z2) + pad) / cellSize);
      const seg = { x1, z1, x2, z2, halfW };
      for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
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

  function isOnRoadAsphalt(x, z, extraBuffer = 0.55) {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const segs = grid.get(key);
    if (!segs) return false;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const r = s.halfW + extraBuffer;
      if (pointToSegDistSq(x, z, s.x1, s.z1, s.x2, s.z2) < r * r) return true;
    }
    return false;
  }

  return { isOnRoadAsphalt };
}

export function createBuildingIndex(buildingsData, inBounds = null) {
  const cellSize = 35;
  const grid = new Map();
  const list = buildingsData?.buildings || [];

  for (let i = 0; i < list.length; i++) {
    const pts = list[i].p;
    if (!pts || pts.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const px = pts[j][0];
      const pz = pts[j][1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    if (inBounds && !inBounds(minX, minZ) && !inBounds(maxX, maxZ)) continue;

    const entry = { minX, maxX, minZ, maxZ, pts };
    const pad = 4.0;
    const minGX = Math.floor((minX - pad) / cellSize);
    const maxGX = Math.floor((maxX + pad) / cellSize);
    const minGZ = Math.floor((minZ - pad) / cellSize);
    const maxGZ = Math.floor((maxZ + pad) / cellSize);
    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const key = `${gx},${gz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(entry);
      }
    }
  }

  function isInsideBuilding(x, z, pad = 0) {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const entries = grid.get(key);
    if (!entries) return false;
    const pad2 = pad * pad;
    for (let i = 0; i < entries.length; i++) {
      const b = entries[i];
      if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) continue;
      if (pointInPoly(x, z, b.pts)) return true;
      if (pad > 0) {
        const pts = b.pts;
        for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) {
          if (pointToSegDistSq(x, z, pts[k][0], pts[k][1], pts[j][0], pts[j][1]) < pad2) {
            return true;
          }
        }
      }
    }
    return false;
  }

  return { isInsideBuilding };
}

export function createPierIndex(roadsData, inBounds = null) {
  const cellSize = 40;
  const grid = new Map();
  const piers = roadsData?.piers || [];

  for (let i = 0; i < piers.length; i++) {
    const p = piers[i];
    const pts = p.p;
    if (!pts || pts.length < 3) continue;
    let sa = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const [x1, z1] = pts[j];
      const [x2, z2] = pts[(j + 1) % pts.length];
      sa += x1 * z2 - x2 * z1;
      if (x1 < minX) minX = x1;
      if (x1 > maxX) maxX = x1;
      if (z1 < minZ) minZ = z1;
      if (z1 > maxZ) maxZ = z1;
    }
    const area = Math.abs(sa) * 0.5;
    if (area < 12.0 && !(p.n && area >= 4.0)) continue;
    if (inBounds && !inBounds(minX, minZ) && !inBounds(maxX, maxZ)) continue;

    const entry = { minX, maxX, minZ, maxZ, pts };
    const minGX = Math.floor(minX / cellSize);
    const maxGX = Math.floor(maxX / cellSize);
    const minGZ = Math.floor(minZ / cellSize);
    const maxGZ = Math.floor(maxZ / cellSize);
    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const key = `${gx},${gz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(entry);
      }
    }
  }

  function isOnPier(x, z) {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const entries = grid.get(key);
    if (!entries) return false;
    for (let i = 0; i < entries.length; i++) {
      const pr = entries[i];
      if (x < pr.minX || x > pr.maxX || z < pr.minZ || z > pr.maxZ) continue;
      if (pointInPoly(x, z, pr.pts)) return true;
    }
    return false;
  }

  return { isOnPier };
}

export function createPolylinePath(points3D) {
  const clean = [];
  for (let i = 0; i < points3D.length; i++) {
    const p = points3D[i];
    if (clean.length === 0) {
      clean.push({ x: p.x, y: p.y, z: p.z });
    } else {
      const prev = clean[clean.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) >= 0.5) {
        clean.push({ x: p.x, y: p.y, z: p.z });
      }
    }
  }

  const n = clean.length;
  const cumLen = new Float32Array(Math.max(1, n));
  let total = 0;
  for (let i = 1; i < n; i++) {
    const a = clean[i - 1];
    const b = clean[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    cumLen[i] = total;
  }
  const safeTotal = Math.max(0.001, total);

  function getPointAt(t, outVec) {
    if (n === 0) return outVec.set(0, 0, 0);
    if (n === 1) return outVec.set(clean[0].x, clean[0].y, clean[0].z);
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const dist = tc * safeTotal;

    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= dist) lo = mid;
      else hi = mid;
    }

    const segLen = cumLen[hi] - cumLen[lo];
    const frac = segLen > 1e-6 ? (dist - cumLen[lo]) / segLen : 0;
    const a = clean[lo];
    const b = clean[hi];
    return outVec.set(
      a.x + (b.x - a.x) * frac,
      a.y + (b.y - a.y) * frac,
      a.z + (b.z - a.z) * frac
    );
  }

  function getSegmentHeadingAt(t, dir, outPos, outNext) {
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    getPointAt(tc, outPos);

    if (n < 2) {
      outNext.copy(outPos).add({ x: 0, y: 0, z: 1 });
      return outPos;
    }

    const step = 0.004;
    if (dir >= 0) {
      if (tc >= 1 - step * 0.5) {
        getPointAt(Math.max(0, tc - step), outNext);
        outNext.set(
          outPos.x + (outPos.x - outNext.x),
          outPos.y + (outPos.y - outNext.y),
          outPos.z + (outPos.z - outNext.z)
        );
      } else {
        getPointAt(Math.min(1, tc + step), outNext);
      }
    } else if (tc <= step * 0.5) {
      getPointAt(Math.min(1, tc + step), outNext);
      outNext.set(
        outPos.x + (outPos.x - outNext.x),
        outPos.y + (outPos.y - outNext.y),
        outPos.z + (outPos.z - outNext.z)
      );
    } else {
      getPointAt(Math.max(0, tc - step), outNext);
    }
    return outPos;
  }

  return {
    points: clean,
    length: total,
    getLength: () => total,
    getPointAt,
    getSegmentHeadingAt,
  };
}
