import * as THREE from 'three';
import { isOnBridge } from './bridges.js';
import { LANDMARK_EXCLUSIONS } from './buildings.js';
import { isLite } from './device.js';
import { WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';
import { shapeTrocaderoGround, toTrocadero, trocaderoSurface } from './trocadero_ground.js';

// The elevation data is a radar surface, so it has a hill of 5 to 13 m where a big building really stands on
// level ground. Hand-built landmarks have one floor, and on such a hill their edges hung in the air.
// Each entry is the outline of a landmark in its own axes, the level of its ground and how far that fades out.
const LANDMARK_GROUND = [
  { lat: 48.85994, lon: 2.32673, rot: -24.1, x: [-98, 86], z: [-34, 46], level: 9, fade: 60 }, // Musée d'Orsay
  { lat: 48.87196, lon: 2.33172, rot: 15, x: [-52, 52], z: [-86, 74], level: 21, fade: 35 }, // Palais Garnier
  { lat: 48.85502, lon: 2.31251, rot: -4.5, x: [-138, 138], z: [-238, 36], level: 9.5, fade: 60 }, // Les Invalides
  { lat: 48.86618, lon: 2.31255, rot: -4.5, x: [-160, 226], z: [-125, 125], level: 10, fade: 35 }, // Grand Palais & Petit Palais
  { lat: 48.86102, lon: 2.33585, rot: -18.8, x: [-386, 300], z: [-176, 146], level: 11, fade: 60 }, // The Louvre
  { lat: 48.85298, lon: 2.35003, rot: -26.2, x: [-70, 70], z: [-30, 48], level: 9, fade: 35 }, // Notre-Dame
];

/** Levels the ground under each landmark. The river banks (cells next to `known` = 0) keep their height. */
function levelLandmarkGround(landHeights, known, { grid_x, grid_z, width_m, depth_m }) {
  const MARGIN = 10; // one grid cell, so that every cell under a wall is level
  const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  const cellX = width_m / (grid_x - 1);
  const cellZ = depth_m / (grid_z - 1);
  const riverDistance = (ix, iz) => {
    let best = Infinity;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= grid_x || jz >= grid_z || known[jz * grid_x + jx]) continue;
        best = Math.min(best, Math.hypot(dx * cellX, dz * cellZ));
      }
    }
    return best;
  };
  for (const g of LANDMARK_GROUND) {
    const at = latLonToXZ(g.lat, g.lon);
    const cos = Math.cos((g.rot * Math.PI) / 180);
    const sin = Math.sin((g.rot * Math.PI) / 180);
    for (let iz = 0; iz < grid_z; iz++) {
      for (let ix = 0; ix < grid_x; ix++) {
        const dx = ix * cellX - width_m / 2 - at.x;
        const dz = iz * cellZ - depth_m / 2 - at.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const d = Math.hypot(Math.max(g.x[0] - lx, 0, lx - g.x[1]), Math.max(g.z[0] - lz, 0, lz - g.z[1]));
        if (d >= MARGIN + g.fade) continue;
        const w = smooth((MARGIN + g.fade - d) / g.fade) * smooth((riverDistance(ix, iz) - 6) / 20);
        const i = iz * grid_x + ix;
        landHeights[i] += (g.level - landHeights[i]) * w;
      }
    }
  }
}

/**
 * Watertight Paris architectural museum-diorama terrain:
 * - 10 m Mapzen/USGS SRTM Terrarium elevation offset by the Seine's surface level
 * - Ground cut along the OSM water polygons over a flat river bed; vertical limestone quay walls along every bank & island
 * - Contoured 4-edge Parisian limestone geological strata skirt + solid bottom cap
 * - Seine river water shader with ripples, sky Fresnel reflection, sun glint & gentle bank foam
 * - Ornamental park basins (Tuileries, Palais-Royal, Trocadéro) seated cleanly on local ground
 */
export function buildTerrain(terrainData, context = {}) {
  const { width_m, depth_m, grid_x, grid_z, heights } = terrainData;
  const heightScale = terrainData.height_scale ?? 1.0;
  const { buildingsData = null } = context;
  const hw = width_m / 2;
  const hd = depth_m / 2;
  const plinthBottomY = -98.0;
  const waterY = 0.65;
  const riverbedY = -2.2;

  // Unpack integer decimetres -> metres and lightly smooth SRTM noise on land while keeping river banks sharp
  const smoothHeights = new Float32Array(heights.length);
  for (let i = 0; i < heights.length; i++) {
    smoothHeights[i] = heights[i] * heightScale;
  }
  const scratchHeights = new Float32Array(heights.length);

  function gaussianLandPass() {
    scratchHeights.set(smoothHeights);
    for (let iz = 0; iz < grid_z; iz++) {
      const row = iz * grid_x;
      for (let ix = 1; ix < grid_x - 1; ix++) {
        const c = smoothHeights[row + ix];
        if (c <= 0.35) continue;
        const l = smoothHeights[row + ix - 1];
        const r = smoothHeights[row + ix + 1];
        if (l <= 0.35 || r <= 0.35) continue;
        scratchHeights[row + ix] = 0.25 * l + 0.5 * c + 0.25 * r;
      }
    }
    smoothHeights.set(scratchHeights);
    for (let iz = 1; iz < grid_z - 1; iz++) {
      const row = iz * grid_x;
      for (let ix = 0; ix < grid_x; ix++) {
        const c = scratchHeights[row + ix];
        if (c <= 0.35) continue;
        const u = smoothHeights[row - grid_x + ix];
        const d = smoothHeights[row + grid_x + ix];
        if (u <= 0.35 || d <= 0.35) continue;
        smoothHeights[row + ix] = 0.25 * u + 0.5 * c + 0.25 * d;
      }
    }
  }

  for (let p = 0; p < 4; p++) gaussianLandPass();

  const group = new THREE.Group();
  group.name = 'TerrainGroup';

  // Exact river test using OSM water polygons for crisp bank checks
  const waterPolys = terrainData.water_polys || [];
  function isPointInRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }
  function isWater(x, z) {
    for (let k = 0; k < waterPolys.length; k++) {
      const wp = waterPolys[k];
      if (isPointInRing(x, z, wp.o)) {
        let onIsland = false;
        for (let m = 0; m < (wp.i?.length || 0); m++) {
          if (isPointInRing(x, z, wp.i[m])) {
            onIsland = true;
            break;
          }
        }
        if (!onIsland) return true;
      }
    }
    return false;
  }

  // The 10 m grid is too coarse to follow the river. So the ground carries on level past the bank,
  // and a finer picture of the water outline cuts it off just behind the quay wall.
  const MIN_QUAY = 4.8;
  const landHeights = new Float32Array(smoothHeights.length);
  let known = new Uint8Array(smoothHeights.length);
  for (let i = 0; i < smoothHeights.length; i++) {
    const h = smoothHeights[i];
    if (h <= 0.35) continue;
    // Upper quays and bridge ends stand clear of the river; higher ground is unchanged
    landHeights[i] = h < MIN_QUAY + 2 ? MIN_QUAY + Math.max(0, h) ** 2 / (4 * (MIN_QUAY + 2)) * 1.1 : h;
    landHeights[i] = Math.max(landHeights[i], h);
    known[i] = 1;
  }
  const known0 = known;
  for (let pass = 0; pass < 6; pass++) {
    const next = known.slice();
    for (let iz = 0; iz < grid_z; iz++) {
      for (let ix = 0; ix < grid_x; ix++) {
        const i = iz * grid_x + ix;
        if (known[i]) continue;
        let sum = 0, count = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const jx = ix + dx, jz = iz + dz;
            if (jx < 0 || jz < 0 || jx >= grid_x || jz >= grid_z || !known[jz * grid_x + jx]) continue;
            sum += landHeights[jz * grid_x + jx];
            count++;
          }
        }
        if (count) { landHeights[i] = sum / count; next[i] = 1; }
      }
    }
    known = next;
  }
  for (let i = 0; i < known.length; i++) if (!known[i]) landHeights[i] = MIN_QUAY;

  levelLandmarkGround(landHeights, known0, { grid_x, grid_z, width_m, depth_m });

  // Level the ground under and around each park basin. On sloping ground half of the water was buried.
  // Basins on a steep hillside (the Trocadéro cascades) keep their slope, and landmarks build their own.
  const LEVEL_MARGIN = 15; // covers every cell of the 10 m grid that the basin touches
  const LEVEL_FADE = 18;
  for (const { o } of terrainData.basins || []) {
    if (!o || o.length < 3) continue;
    const mx = o.reduce((s, p) => s + p[0], 0) / o.length;
    const mz = o.reduce((s, p) => s + p[1], 0) / o.length;
    if (Math.hypot(mx - 174.3, mz + 330.6) < 80 || Math.hypot(mx - 1252, mz - 165) < 70) continue; // Concorde, Louvre
    const heights = o.map(([x, z]) => sampleGrid(landHeights, x, z));
    if (Math.max(...heights) - Math.min(...heights) > 2.6) continue;
    const level = sampleGrid(landHeights, mx, mz);
    const reach = LEVEL_MARGIN + LEVEL_FADE;
    const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]);
    const col = (x) => Math.max(0, Math.min(grid_x - 1, Math.round(((x + hw) / width_m) * (grid_x - 1))));
    const row = (z) => Math.max(0, Math.min(grid_z - 1, Math.round(((z + hd) / depth_m) * (grid_z - 1))));
    for (let iz = row(Math.min(...zs) - reach); iz <= row(Math.max(...zs) + reach); iz++) {
      for (let ix = col(Math.min(...xs) - reach); ix <= col(Math.max(...xs) + reach); ix++) {
        const x = (ix / (grid_x - 1)) * width_m - hw;
        const z = (iz / (grid_z - 1)) * depth_m - hd;
        let d = 0;
        if (!isPointInRing(x, z, o)) {
          d = Infinity;
          for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
            const ex = o[i][0] - o[j][0], ez = o[i][1] - o[j][1];
            const t = Math.max(0, Math.min(1, ((x - o[j][0]) * ex + (z - o[j][1]) * ez) / (ex * ex + ez * ez || 1)));
            d = Math.min(d, Math.hypot(x - o[j][0] - t * ex, z - o[j][1] - t * ez));
          }
        }
        const w = Math.max(0, Math.min(1, (reach - d) / LEVEL_FADE));
        const i = iz * grid_x + ix;
        landHeights[i] += (level - landHeights[i]) * w;
      }
    }
  }

  shapeTrocaderoGround(landHeights, { grid_x, grid_z, width_m, depth_m });

  function sampleGrid(grid, x, z) {
    const u = (x + hw) / width_m;
    const v = (z + hd) / depth_m;
    if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
    const fx = u * (grid_x - 1);
    const fz = v * (grid_z - 1);
    const ix = Math.min(grid_x - 2, Math.floor(fx));
    const iz = Math.min(grid_z - 2, Math.floor(fz));
    const tx = fx - ix;
    const tz = fz - iz;
    const row = iz * grid_x + ix;
    const h0 = grid[row] + (grid[row + 1] - grid[row]) * tx;
    const h1 = grid[row + grid_x] + (grid[row + grid_x + 1] - grid[row + grid_x]) * tx;
    return h0 + (h1 - h0) * tz;
  }

  const waterMask = createWaterMask(width_m, depth_m, waterPolys);
  /** Street level, carried on level across the river. */
  const getLandElevation = (x, z) => sampleGrid(landHeights, x, z);
  /** Ground height, dropping straight to the river bed at the quay walls. On the Trocadéro, the height of its paving. */
  const getElevation = (x, z) => trocaderoSurface(x, z) ?? (waterMask.isWet(x, z) ? riverbedY : getLandElevation(x, z));
  /** Rounded banks, for cameras that glide over them. */
  const getSmoothElevation = (x, z) => sampleGrid(smoothHeights, x, z);

  // The drawn ground is a mesh of 10 m triangles, up to half a metre off the smooth height between its points
  const drawnHeight = (x, z) => {
    const fx = Math.max(0, Math.min(grid_x - 1.001, ((x + hw) / width_m) * (grid_x - 1)));
    const fz = Math.max(0, Math.min(grid_z - 1.001, ((z + hd) / depth_m) * (grid_z - 1)));
    const [ix, iz] = [Math.floor(fx), Math.floor(fz)];
    const [u, v] = [fx - ix, fz - iz];
    const i = iz * grid_x + ix;
    const [a, d, b, c] = [landHeights[i], landHeights[i + 1], landHeights[i + grid_x], landHeights[i + grid_x + 1]];
    return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
  };

  // 1. Main Terrain Mesh (Paris urban limestone/paving palette)
  const geo = new THREE.PlaneGeometry(width_m, depth_m, grid_x - 1, grid_z - 1);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const surfaceY = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    surfaceY[i] = landHeights[i];
    pos.setY(i, landHeights[i]);
  }
  geo.computeVertexNormals();
  const normalAttr = geo.attributes.normal;

  const colors = new Float32Array(pos.count * 3);
  const cRiverBed = new THREE.Color(0x163844);
  const cQuayStone = new THREE.Color(0xa89f90);
  const cParisPave = new THREE.Color(0xc5bdb0);
  const cHighStone = new THREE.Color(0xbcb5a6);
  const cSlopeShade = new THREE.Color(0x9b9485);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = landHeights[i];
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    if (h < 6.0) {
      tmpColor.copy(cQuayStone).lerp(cParisPave, Math.max(0, Math.min(1, (h - MIN_QUAY) / 1.2)) * 0.5 + 0.5);
    } else {
      const t = Math.min(1, (h - 4.5) / 36.0);
      tmpColor.copy(cParisPave).lerp(cHighStone, t);
    }

    if (h > 2.0) {
      const ny = Math.max(0, Math.min(1, normalAttr.getY(i)));
      const slope = 1 - ny;
      if (slope > 0.14) {
        tmpColor.lerp(cSlopeShade, Math.min(0.35, (slope - 0.14) * 1.4));
      }
      const mottle = 1.0 + Math.sin(vx * 0.031 - vz * 0.025) * 0.022 + Math.cos(vx * 0.053 + vz * 0.041) * 0.014;
      tmpColor.multiplyScalar(mottle);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  cullHiddenTerrainTriangles(geo, { width_m, depth_m, waterMask, buildingsData, getElevation });

  const groundPBR = createGroundPBRTextures();
  const groundAOTex = createGroundAOTexture(width_m, depth_m, buildingsData);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundPBR.diffuseMap,
    normalMap: groundPBR.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.94,
    metalness: 0.02,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGroundAO = { value: groundAOTex };
    shader.uniforms.uWaterMask = { value: waterMask.texture };
    shader.uniforms.uTerrainHalf = { value: new THREE.Vector2(hw, hd) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec2 uTerrainHalf;\nvarying vec2 vTerrainUV;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTerrainUV = (position.xz + uTerrainHalf) / (uTerrainHalf * 2.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uGroundAO;\nuniform sampler2D uWaterMask;\nvarying vec2 vTerrainUV;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (texture2D(uWaterMask, vTerrainUV).r > 0.5) discard;\nfloat gAO = texture2D(uGroundAO, clamp(vTerrainUV, 0.0, 1.0)).r;\ndiffuseColor.rgb *= mix(0.76, 1.0, gAO);`);
  };
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'TerrainMesh';
  group.add(terrainMesh);

  const bedGeo = new THREE.PlaneGeometry(width_m, depth_m);
  bedGeo.rotateX(-Math.PI / 2);
  const bedMesh = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ color: cRiverBed, roughness: 0.95 }));
  bedMesh.position.y = riverbedY;
  bedMesh.name = 'SeineBed';
  group.add(bedMesh);

  // 2. Vertical Stone Quay Walls along every Seine riverbank & island perimeter
  const quayChains = terrainData.quay_walls || [];
  if (quayChains.length > 0) {
    const qPos = [];
    const qUv = [];
    const qCol = [];
    const cCoping = new THREE.Color(0xd2cab9);
    const cWallTop = new THREE.Color(0xb6ad9d);
    const cWallBot = new THREE.Color(0x6e695e);

    const STEP = 5; // short pieces, so the wall follows the ground behind it
    const quayTop = (x, z, lx, lz) => Math.max(
      getLandElevation(x + lx, z + lz) + 0.3,
      ...[0.2, 1.2, 2.3].map((d) => drawnHeight(x + lx * d, z + lz * d) + 0.12)
    );

    for (const mapped of quayChains) {
      if (!mapped || mapped.length < 2) continue;
      const chain = [mapped[0]];
      for (let i = 1; i < mapped.length; i++) {
        const [[xa, za], [xb, zb]] = [mapped[i - 1], mapped[i]];
        const n = Math.max(1, Math.ceil(Math.hypot(xb - xa, zb - za) / STEP));
        for (let k = 1; k <= n; k++) chain.push([xa + ((xb - xa) * k) / n, za + ((zb - za) * k) / n]);
      }
      // Inland direction of each piece, then the height of the wall at each point: never below the ground, and even
      const inland = chain.slice(1).map((q, i) => {
        const p = chain[i];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const [nx, nz] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
        const e = isWater((p[0] + q[0]) / 2 + nx * 6, (p[1] + q[1]) / 2 + nz * 6) ? -1 : 1;
        return [nx * e, nz * e];
      });
      const own = chain.map(([x, z], i) => Math.max(...[inland[i - 1], inland[i]].filter(Boolean).map(([lx, lz]) => quayTop(x, z, lx, lz))));
      const nearby = (list, i) => list.slice(Math.max(0, i - 3), i + 4);
      const level = own.map((_, i) => Math.max(...nearby(own, i)));
      const tops = chain.map(([x, z], i) => {
        // Under a bridge the wall stays below the road
        if (isOnBridge(x, z, 0, 8)) return getLandElevation(x, z) + 0.1;
        const list = nearby(level, i);
        return list.reduce((sum, h) => sum + h, 0) / list.length;
      });
      // Width of the stone top: 2.2 m, more where the drawn water reaches further in than the mapped bank
      const reach = chain.map(([x, z], i) => Math.max(...[inland[i - 1], inland[i]].filter(Boolean).map(([lx, lz]) => {
        let d = 0.6;
        while (d < 4 && isWater(x + lx * d, z + lz * d)) d += 0.4;
        return d + 2.1;
      })));
      const widths = reach.map((_, i) => Math.max(2.2, ...reach.slice(Math.max(0, i - 1), i + 2)));
      // Join straight pieces again where the top is as good as straight
      const joined = (from, to) => {
        const [lx, lz] = inland[from];
        const [ax, az] = chain[from];
        const whole = Math.hypot(chain[to][0] - ax, chain[to][1] - az) || 1;
        for (let j = from + 1; j < to; j++) {
          if (inland[j][0] * lx + inland[j][1] * lz < 0.9999) return false;
          const t = Math.hypot(chain[j][0] - ax, chain[j][1] - az) / whole;
          if (Math.abs(tops[from] + (tops[to] - tops[from]) * t - tops[j]) > 0.05) return false;
          if (widths[from] + (widths[to] - widths[from]) * t < widths[j] - 0.1) return false;
        }
        return true;
      };
      let corner = null;
      let distAcc = 0;
      for (let i = 0, next; i < chain.length - 1; i = next) {
        next = i + 1;
        while (next < chain.length - 1 && joined(i, next + 1)) next++;
        const [x1, z1] = chain[i];
        const [x2, z2] = chain[next];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const [lx, lz] = inland[i];
        const [e1, e2] = [tops[i], tops[next]];
        const yBot = riverbedY;
        const u0 = distAcc * 0.12;
        const u1 = (distAcc + len) * 0.12;
        distAcc += len;

        // Vertical stone face
        qPos.push(
          x1, yBot, z1,  x2, yBot, z2,  x2, e2, z2,
          x1, yBot, z1,  x2, e2, z2,    x1, e1, z1
        );
        qUv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
        qCol.push(
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallTop.r, cWallTop.g, cWallTop.b,
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallTop.r, cWallTop.g, cWallTop.b,
          cWallTop.r, cWallTop.g, cWallTop.b
        );

        // Horizontal stone coping top strip
        const [w1, w2] = [widths[i], widths[next]];
        const x1i = x1 + lx * w1, z1i = z1 + lz * w1;
        const x2i = x2 + lx * w2, z2i = z2 + lz * w2;
        qPos.push(
          x1, e1, z1,  x2, e2, z2,  x2i, e2, z2i,
          x1, e1, z1,  x2i, e2, z2i, x1i, e1, z1i
        );
        qUv.push(u0, 0, u1, 0, u1, 0.3, u0, 0, u1, 0.3, u0, 0.3);
        // Closes the wedge that opens at an outer corner
        if (corner && Math.hypot(corner[0] - x1i, corner[1] - z1i) > 0.05) {
          qPos.push(x1, e1, z1, corner[0], e1, corner[1], x1i, e1, z1i);
          qUv.push(u0, 0, u0, 0.3, u0, 0.3);
          for (let k = 0; k < 3; k++) qCol.push(cCoping.r, cCoping.g, cCoping.b);
        }
        corner = [x2i, z2i];
        // Its back edge, down into the ground
        qPos.push(
          x1i, e1, z1i,  x2i, e2, z2i,  x2i, e2 - 1, z2i,
          x1i, e1, z1i,  x2i, e2 - 1, z2i,  x1i, e1 - 1, z1i
        );
        qUv.push(u0, 0.3, u1, 0.3, u1, 0.4, u0, 0.3, u1, 0.4, u0, 0.4);
        for (let k = 0; k < 12; k++) qCol.push(cCoping.r, cCoping.g, cCoping.b);
      }
    }

    if (qPos.length > 0) {
      const qGeo = new THREE.BufferGeometry();
      qGeo.setAttribute('position', new THREE.Float32BufferAttribute(qPos, 3));
      qGeo.setAttribute('uv', new THREE.Float32BufferAttribute(qUv, 2));
      qGeo.setAttribute('color', new THREE.Float32BufferAttribute(qCol, 3));
      qGeo.computeVertexNormals();
      const quayTex = createQuayMasonryTexture();
      const qMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: quayTex,
        roughness: 0.88,
        metalness: 0.03,
        side: THREE.DoubleSide,
      });
      const qMesh = new THREE.Mesh(qGeo, qMat);
      qMesh.castShadow = true;
      qMesh.receiveShadow = true;
      qMesh.name = 'SeineQuayWalls';
      group.add(qMesh);
    }
  }

  // 3. Watertight Contoured Geological Earth-Strata Skirt Walls (Paris Basin Lutetian limestone strata)
  const skirtPositions = [];
  const skirtColors = [];
  const waterEdgePositions = [];

  const strataBands = [
    { t0: 0.0, t1: 0.26, color: new THREE.Color(0xc2b093) }, // Parisian pale limestone
    { t0: 0.26, t1: 0.54, color: new THREE.Color(0x9a8568) }, // warm Lutetian marl
    { t0: 0.54, t1: 0.78, color: new THREE.Color(0x635241) }, // deep ochre-clay
    { t0: 0.78, t1: 1.0, color: new THREE.Color(0x2d2724) },  // charcoal plinth base
  ];

  function addPerimeterEdge(samples, flipWinding) {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];

      for (const band of strataBands) {
        const ay0 = a.y + (plinthBottomY - a.y) * band.t0;
        const ay1 = a.y + (plinthBottomY - a.y) * band.t1;
        const by0 = b.y + (plinthBottomY - b.y) * band.t0;
        const by1 = b.y + (plinthBottomY - b.y) * band.t1;
        const c = band.color;
        if (!flipWinding) {
          skirtPositions.push(
            a.x, ay0, a.z,  a.x, ay1, a.z,  b.x, by1, b.z,
            a.x, ay0, a.z,  b.x, by1, b.z,  b.x, by0, b.z
          );
        } else {
          skirtPositions.push(
            a.x, ay0, a.z,  b.x, by1, b.z,  a.x, ay1, a.z,
            a.x, ay0, a.z,  b.x, by0, b.z,  b.x, by1, b.z
          );
        }
        for (let k = 0; k < 6; k++) skirtColors.push(c.r, c.g, c.b);
      }

      if (a.y < waterY - 0.05 || b.y < waterY - 0.05) {
        const ayTop = Math.max(a.y, waterY);
        const byTop = Math.max(b.y, waterY);
        if (!flipWinding) {
          waterEdgePositions.push(
            a.x, ayTop, a.z,  a.x, a.y, a.z,  b.x, b.y, b.z,
            a.x, ayTop, a.z,  b.x, b.y, b.z,  b.x, byTop, b.z
          );
        } else {
          waterEdgePositions.push(
            a.x, ayTop, a.z,  b.x, b.y, b.z,  a.x, a.y, a.z,
            a.x, ayTop, a.z,  b.x, byTop, b.z,  b.x, b.y, b.z
          );
        }
      }
    }
  }

  // The slab's cut edges, sampled finely enough to show the quay walls in section
  const edgeSamples = (along, place) => {
    const count = Math.ceil(along / 2);
    const out = [];
    for (let i = 0; i <= count; i++) {
      const [x, z] = place(-along / 2 + (along * i) / count);
      const inX = Math.max(-hw + 0.5, Math.min(hw - 0.5, x));
      const inZ = Math.max(-hd + 0.5, Math.min(hd - 0.5, z));
      const y = getElevation(inX, inZ);
      const last = out[out.length - 1];
      if (last && Math.abs(last.y - y) > 2) out.push({ x, y: last.y, z });
      const keep = i === 0 || i === count || i % 5 === 0 || (last && Math.abs(last.y - y) > 2);
      if (keep) out.push({ x, y, z });
    }
    return out;
  };
  const northEdge = edgeSamples(width_m, (t) => [t, -hd]);
  const southEdge = edgeSamples(width_m, (t) => [t, hd]);
  const westEdge = edgeSamples(depth_m, (t) => [-hw, t]);
  const eastEdge = edgeSamples(depth_m, (t) => [hw, t]);

  addPerimeterEdge(northEdge, true);
  addPerimeterEdge(southEdge, false);
  addPerimeterEdge(westEdge, false);
  addPerimeterEdge(eastEdge, true);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(
    skirtGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.04, side: THREE.DoubleSide })
  );
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  skirtMesh.name = 'EarthStrataSkirt';
  group.add(skirtMesh);

  const capGeo = new THREE.PlaneGeometry(width_m, depth_m);
  capGeo.rotateX(Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0x221d1b, roughness: 0.95 }));
  capMesh.position.y = plinthBottomY;
  capMesh.name = 'PlinthCap';
  group.add(capMesh);

  const waterEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x255e6e,
    roughness: 0.22,
    metalness: 0.22,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  if (waterEdgePositions.length > 0) {
    const weGeo = new THREE.BufferGeometry();
    weGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterEdgePositions, 3));
    weGeo.computeVertexNormals();
    group.add(new THREE.Mesh(weGeo, waterEdgeMat));
  }

  // 4. Soft Studio Cyclorama Floor beneath the slab
  const floorGeo = new THREE.PlaneGeometry(26000, 26000);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd4dad8,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    depthWrite: false,
  });
  floorMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFloorXZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFloorXZ = position.xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFloorXZ;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat fDist = length(vFloorXZ);\ndiffuseColor.a *= 1.0 - smoothstep(3200.0, 8200.0, fDist);`);
  };
  const studioFloor = new THREE.Mesh(floorGeo, floorMat);
  studioFloor.position.y = plinthBottomY - 0.4;
  studioFloor.receiveShadow = true;
  studioFloor.renderOrder = -1;
  studioFloor.name = 'StudioFloor';
  group.add(studioFloor);

  // 5. Seine Water Surface (blue-green river water with ripples, Fresnel & subtle bank foam)
  const waterGeo = new THREE.PlaneGeometry(width_m, depth_m, 96, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const shoreDistTex = createShoreDistanceTexture(width_m, depth_m, getElevation);
  const rippleNormalTex = createWaterRippleNormalMap();
  const cShallowDay = new THREE.Color(0x418287);
  const cShallowNight = new THREE.Color(0x183844);
  const cDeepDay = new THREE.Color(0x1f5369);
  const cDeepNight = new THREE.Color(0x0c1e30);
  const cShallowGray = new THREE.Color(0x5f6a5c);
  const cDeepGray = new THREE.Color(0x2f3b38);
  const cFloorDay = new THREE.Color(0xd4dad8);
  const cFloorNight = new THREE.Color(0x101824);

  const waterUniforms = {
    uTime: { value: 0 },
    uHalfSize: { value: new THREE.Vector2(hw, hd) },
    uShoreMap: { value: shoreDistTex },
    uRippleMap: { value: rippleNormalTex },
    uDeepColor: { value: cDeepDay.clone() },
    uShallowColor: { value: cShallowDay.clone() },
    uSkyColor: { value: new THREE.Color(0xb8d4e8) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4df) },
    uDayFactor: { value: 1.0 },
  };
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.24,
    transparent: true,
    opacity: 0.94,
  });
  waterMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waterUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform vec2 uHalfSize;\nvarying vec3 vWaterWorldPos;\nvarying vec2 vWaterMapUV;`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
float wFadeX = clamp((uHalfSize.x - abs(position.x)) / 30.0, 0.0, 1.0);
float wFadeZ = clamp((uHalfSize.y - abs(position.z)) / 30.0, 0.0, 1.0);
float wDistFade = smoothstep(2600.0, 500.0, length(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz));
float wFade = min(wFadeX, wFadeZ) * wDistFade;
float wPh1 = position.x * 0.032 + uTime * 0.9;
float wPh2 = position.z * 0.036 + uTime * 0.75;
float dhdx = cos(wPh1) * 0.09 * 0.032 * wFade;
float dhdz = -sin(wPh2) * 0.08 * 0.036 * wFade;
objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed.y += (sin(wPh1) * 0.09 + cos(wPh2) * 0.08) * wFade;
vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWaterMapUV = (position.xz + uHalfSize) / (uHalfSize * 2.0);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform sampler2D uShoreMap;
uniform sampler2D uRippleMap;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uSkyColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uDayFactor;
varying vec3 vWaterWorldPos;
varying vec2 vWaterMapUV;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec4 wShore = texture2D(uShoreMap, clamp(vWaterMapUV, 0.0, 1.0));
float wBathT = wShore.r;
float wFoamD = wShore.g * 22.0;
vec2 wUv1 = vWaterWorldPos.xz * 0.018 + vec2(-uTime * 0.020, uTime * 0.008);
vec2 wRotXZ = mat2(0.8, -0.6, 0.6, 0.8) * vWaterWorldPos.xz;
vec2 wUv2 = wRotXZ * 0.026 + vec2(-uTime * 0.014, -uTime * 0.016);
vec3 wRN1 = texture2D(uRippleMap, wUv1).rgb * 2.0 - 1.0;
vec3 wRN2 = texture2D(uRippleMap, wUv2).rgb * 2.0 - 1.0;
float wCamDist = length(cameraPosition - vWaterWorldPos);
float wRipFade = smoothstep(1800.0, 260.0, wCamDist);
float wRipAmp = mix(0.02, 0.14, wRipFade);
vec3 wN = normalize(vec3((wRN1.x + wRN2.x) * wRipAmp, 1.0, (wRN1.y + wRN2.y) * wRipAmp));
vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
float wFres = pow(1.0 - clamp(dot(wN, wViewDir), 0.0, 1.0), 3.0);
vec3 wBase = mix(uShallowColor, uDeepColor, smoothstep(0.0, 0.75, wBathT));
wBase = mix(wBase, uSkyColor, wFres * (0.28 + 0.24 * uDayFactor));
float wFoamNoise = texture2D(uRippleMap, vWaterWorldPos.xz * 0.05 + vec2(uTime * 0.01, -uTime * 0.008)).r;
float wFoamMask = (1.0 - smoothstep(0.2, 5.2, wFoamD)) * (0.45 + 0.55 * wFoamNoise);
wBase = mix(wBase, vec3(0.85, 0.91, 0.94) * (0.35 + 0.65 * uDayFactor), wFoamMask * 0.34);
vec3 wHalfV = normalize(normalize(uSunDir) + wViewDir);
float wSpec = pow(max(dot(wN, wHalfV), 0.0), 110.0) * 0.62 + pow(max(dot(wN, wHalfV), 0.0), 22.0) * 0.08;
wBase += uSunColor * wSpec * (0.22 + 0.78 * uDayFactor);
// Subtle warm golden city-light shimmer reflecting along the Seine quays & bridges at night
float wNight = 1.0 - uDayFactor;
float wQuayGlow = (1.0 - smoothstep(2.0, 34.0, wFoamD)) * wNight;
float wGlint = pow(clamp(0.5 + 0.5 * (wRN1.x * 0.7 + wRN2.y * 0.7), 0.0, 1.0), 3.0);
wBase += vec3(1.0, 0.76, 0.42) * wQuayGlow * (0.10 + 0.28 * wGlint);
diffuseColor.rgb = wBase;
diffuseColor.a = mix(0.84, 0.95, smoothstep(0.0, 0.35, wBathT));`
      )
      // The river boat's lamps are for the quays. On this smooth water they left a hard bright streak beside the bow
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_SPOT_LIGHTS > 0 )', '( 0 > 1 )'));
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = waterY;
  waterMesh.receiveShadow = true;
  waterMesh.name = 'SeineWater';
  group.add(waterMesh);

  // 6. Ornamental park basins (Tuileries, Trocadéro, Palais-Royal)
  const basins = terrainData.basins || [];
  if (basins.length > 0) {
    const bPos = [];
    for (const bs of basins) {
      const pts = bs.o;
      if (!pts || pts.length < 3) continue;
      let cx = 0, cz = 0;
      for (const [x, z] of pts) { cx += x; cz += z; }
      cx /= pts.length;
      cz /= pts.length;
      // Place de la Concorde's twin fountains are modelled in 3D in concorde.js
      if (Math.hypot(cx - 174.3, cz + 330.6) < 80) continue;
      // So is the Fontaine de Varsovie, in trocadero.js
      const [tx, tz] = toTrocadero(cx, cz);
      if (Math.abs(tx) < 40 && tz > 90 && tz < 240) continue;
      const by = getElevation(cx, cz);
      if (by < 1.5) continue;
      let sa = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        sa += x1 * z2 - x2 * z1;
      }
      const ordered = sa > 0 ? pts.slice().reverse() : pts;
      const c2d = ordered.map(([px, pz]) => new THREE.Vector2(px, -pz));
      const tris = THREE.ShapeUtils.triangulateShape(c2d, []);
      const wy = by + 0.36;
      for (const [ia, ib, ic] of tris) {
        const [ax, az] = ordered[ia];
        const [bx, bz] = ordered[ib];
        const [cxp, czp] = ordered[ic];
        const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
        if (ny >= 0) bPos.push(ax, wy, az, bx, wy, bz, cxp, wy, czp);
        else bPos.push(ax, wy, az, cxp, wy, czp, bx, wy, bz);
      }
    }
    if (bPos.length > 0) {
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
      bGeo.computeVertexNormals();
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x3b7d8e,
        roughness: 0.14,
        metalness: 0.28,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.receiveShadow = true;
      bMesh.name = 'ParkBasins';
      group.add(bMesh);
    }
  }

  /** `gray` 0 to 1 takes the blue out of the Seine under a closed cloud cover. */
  function updateWater(elapsed, dayFactor, horizonColor = null, sunDir = null, sunColor = null, gray = 0) {
    waterUniforms.uTime.value = elapsed;
    waterUniforms.uDayFactor.value = dayFactor;
    waterUniforms.uShallowColor.value.copy(cShallowDay).lerp(cShallowGray, gray).lerp(cShallowNight, 1 - dayFactor);
    waterUniforms.uDeepColor.value.copy(cDeepDay).lerp(cDeepGray, gray).lerp(cDeepNight, 1 - dayFactor);
    if (horizonColor) waterUniforms.uSkyColor.value.copy(horizonColor);
    if (sunDir) waterUniforms.uSunDir.value.copy(sunDir);
    if (sunColor) waterUniforms.uSunColor.value.copy(sunColor).multiplyScalar(1 - gray * 0.85);
    waterEdgeMat.color.copy(waterUniforms.uDeepColor.value).multiplyScalar(0.9);
    floorMat.color.copy(cFloorNight).lerp(cFloorDay, dayFactor);
    if (horizonColor) floorMat.color.lerp(horizonColor, 0.45);
  }

  return {
    group,
    terrainMesh,
    waterMesh,
    studioFloor,
    getElevation,
    getLandElevation,
    drawnHeight,
    getSmoothElevation,
    isWater,
    updateWater,
  };
}

/** A fine picture of the river outline: a texture for the shader and a quick lookup for everything else. */
function createWaterMask(width_m, depth_m, waterPolys) {
  const cols = isLite ? 2048 : 4096;
  const rows = Math.round((cols * depth_m) / width_m);
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const px = cols / width_m;
  ctx.setTransform(px, 0, 0, px, cols / 2, rows / 2);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.6; // reaches under the coping of the quay walls
  for (const poly of waterPolys) {
    ctx.beginPath();
    for (const ring of [poly.o, ...(poly.i || [])]) {
      ring.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
      ctx.closePath();
    }
    ctx.fill('evenodd');
    ctx.stroke();
  }
  const rgba = ctx.getImageData(0, 0, cols, rows).data;
  const data = new Uint8Array(cols * rows);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
  canvas.width = canvas.height = 1;
  const texture = new THREE.DataTexture(data, cols, rows, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return {
    texture,
    isWet(x, z) {
      const c = Math.floor((x + width_m / 2) * px);
      const r = Math.floor((z + depth_m / 2) * px);
      return c >= 0 && r >= 0 && c < cols && r < rows && data[r * cols + c] > 127;
    },
  };
}

/**
 * Drops terrain triangles wholly under the Seine (with bank margin) or wholly inside drawn
 * buildings (preserving courtyards, landmark exclusions and small buildings skipped in lite).
 */
function cullHiddenTerrainTriangles(geo, { width_m, depth_m, waterMask, buildingsData, getElevation }) {
  const index = geo.index;
  if (!index) return;
  const pos = geo.attributes.position;
  const hw = width_m * 0.5;
  const hd = depth_m * 0.5;

  // Rasterize only buildings that buildOSMBuildings actually draws, preserving open courtyards.
  // One pixel per metre: with coarser ones the Seine shows through light wells and gaps between houses.
  const cols = Math.ceil(width_m);
  const rows = Math.round((cols * depth_m) / width_m);
  const pxX = cols / width_m;
  const pxZ = rows / depth_m;
  const mask = new Uint8Array(cols * rows);

  const list = buildingsData?.buildings;
  if (list && list.length > 0) {
    const resolvedExclusions = LANDMARK_EXCLUSIONS.map((ex) => {
      const pt = latLonToXZ(ex.lat, ex.lon);
      if (ex.r !== undefined) return { x: pt.x, z: pt.z, r2: ex.r * ex.r };
      const rot = ex.rot || 0;
      return { x: pt.x, z: pt.z, hw: ex.hw, hd: ex.hd, cos: Math.cos(rot), sin: Math.sin(rot) };
    });
    const isExcluded = (cx, cz) => {
      for (let i = 0; i < resolvedExclusions.length; i++) {
        const ex = resolvedExclusions[i];
        const dx = cx - ex.x, dz = cz - ex.z;
        if (ex.r2 !== undefined) {
          if (dx * dx + dz * dz < ex.r2) return true;
        } else {
          const lx = dx * ex.cos - dz * ex.sin;
          const lz = dx * ex.sin + dz * ex.cos;
          if (Math.abs(lx) <= ex.hw && Math.abs(lz) <= ex.hd) return true;
        }
      }
      return false;
    };
    const signedArea = (pts) => {
      let sa = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        sa += x1 * z2 - x2 * z1;
      }
      return sa * 0.5;
    };

    const drawn = [];

    const maxBoundX = WORLD_WIDTH * 0.5 - 2.5;
    const maxBoundZ = WORLD_DEPTH * 0.5 - 2.5;
    const minArea = isLite ? 62.0 : 14.0;

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const pts = b.p;
      if (!pts || pts.length < 3) continue;
      let cx = 0, cz = 0;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let j = 0; j < pts.length; j++) {
        const x = pts[j][0], z = pts[j][1];
        cx += x; cz += z;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      cx /= pts.length;
      cz /= pts.length;
      if (minX < -maxBoundX || maxX > maxBoundX || minZ < -maxBoundZ || maxZ > maxBoundZ) continue;
      if (isExcluded(cx, cz)) continue;
      if (Math.abs(signedArea(pts)) < minArea) continue;
      const baseElev = getElevation(cx, cz);
      if (baseElev < 0.65) continue;
      let minElev = baseElev, maxElev = baseElev;
      for (let j = 0; j < pts.length; j++) {
        const pe = getElevation(pts[j][0], pts[j][1]);
        if (pe < minElev) minElev = pe;
        if (pe > maxElev) maxElev = pe;
      }
      if (minElev < 0.25 && maxElev < 1.2) continue;

      const rings = [pts];
      for (const hole of b.i || []) {
        if (hole && hole.length >= 3 && Math.abs(signedArea(hole)) >= 4.0) rings.push(hole);
      }
      drawn.push({ rings, minZ, maxZ });
    }

    // Painted in bands to keep the canvas small. 'lighter' adds the two half-covered sides of a shared wall up to a
    // full pixel, so only pixels that houses cover completely count as built.
    const BAND = 512;
    const canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = BAND;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    for (let top = 0; top < rows; top += BAND) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cols, BAND);
      ctx.setTransform(pxX, 0, 0, pxZ, cols * 0.5, rows * 0.5 - top);
      ctx.globalCompositeOperation = 'lighter';
      const z0 = top / pxZ - hd;
      const z1 = (top + BAND) / pxZ - hd;
      for (const { rings, minZ, maxZ } of drawn) {
        if (maxZ < z0 || minZ > z1) continue;
        ctx.beginPath();
        for (const ring of rings) {
          ctx.moveTo(ring[0][0], ring[0][1]);
          for (let j = 1; j < ring.length; j++) ctx.lineTo(ring[j][0], ring[j][1]);
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
      const count = Math.min(BAND, rows - top);
      const rgba = ctx.getImageData(0, 0, cols, count).data;
      for (let i = 0; i < cols * count; i++) mask[top * cols + i] = rgba[i * 4 + 3] >= 250 ? 1 : 0;
    }
    canvas.width = canvas.height = 1;
  }

  const isBuiltAt = (x, z) => {
    const c = Math.floor((x + hw) * pxX);
    const r = Math.floor((z + hd) * pxZ);
    return c >= 0 && r >= 0 && c < cols && r < rows && mask[r * cols + c] === 1;
  };

  const BANK_PAD = 4.5;
  const BANK_DIAG = BANK_PAD * 0.7071;
  const isDeepWater = (x, z) => (
    waterMask.isWet(x, z) &&
    waterMask.isWet(x + BANK_PAD, z) && waterMask.isWet(x - BANK_PAD, z) &&
    waterMask.isWet(x, z + BANK_PAD) && waterMask.isWet(x, z - BANK_PAD) &&
    waterMask.isWet(x + BANK_DIAG, z + BANK_DIAG) && waterMask.isWet(x - BANK_DIAG, z - BANK_DIAG) &&
    waterMask.isWet(x + BANK_DIAG, z - BANK_DIAG) && waterMask.isWet(x - BANK_DIAG, z + BANK_DIAG)
  );

  const WALL_PAD = 0.75; // half a pixel diagonal: no pixel the triangle touches is missed
  const triInsideBuilding = (x0, z0, x1, z1, x2, z2) => {
    if (!isBuiltAt(x0, z0) || !isBuiltAt(x1, z1) || !isBuiltAt(x2, z2)) return false;
    // Outward edge normals (ensure CCW orientation in XZ so dot(p - v, n) <= WALL_PAD means inside)
    const cross = (x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0);
    const s = cross >= 0 ? 1 : -1;
    const e0x = x1 - x0, e0z = z1 - z0, l0 = Math.hypot(e0x, e0z) || 1;
    const e1x = x2 - x1, e1z = z2 - z1, l1 = Math.hypot(e1x, e1z) || 1;
    const e2x = x0 - x2, e2z = z0 - z2, l2 = Math.hypot(e2x, e2z) || 1;
    const n0x = (e0z / l0) * s, n0z = (-e0x / l0) * s;
    const n1x = (e1z / l1) * s, n1z = (-e1x / l1) * s;
    const n2x = (e2z / l2) * s, n2z = (-e2x / l2) * s;

    const minX = Math.min(x0, x1, x2) - WALL_PAD;
    const maxX = Math.max(x0, x1, x2) + WALL_PAD;
    const minZ = Math.min(z0, z1, z2) - WALL_PAD;
    const maxZ = Math.max(z0, z1, z2) + WALL_PAD;
    const c0 = Math.max(0, Math.floor((minX + hw) * pxX));
    const c1 = Math.min(cols - 1, Math.floor((maxX + hw) * pxX));
    const r0 = Math.max(0, Math.floor((minZ + hd) * pxZ));
    const r1 = Math.min(rows - 1, Math.floor((maxZ + hd) * pxZ));

    for (let r = r0; r <= r1; r++) {
      const pz = (r + 0.5) / pxZ - hd;
      const row = r * cols;
      for (let c = c0; c <= c1; c++) {
        if (mask[row + c] === 1) continue;
        const px = (c + 0.5) / pxX - hw;
        if (
          (px - x0) * n0x + (pz - z0) * n0z <= WALL_PAD &&
          (px - x1) * n1x + (pz - z1) * n1z <= WALL_PAD &&
          (px - x2) * n2x + (pz - z2) * n2z <= WALL_PAD
        ) {
          return false;
        }
      }
    }
    return true;
  };

  const src = index.array;
  const kept = [];
  for (let i = 0; i < src.length; i += 3) {
    const a = src[i], b = src[i + 1], c = src[i + 2];
    const x0 = pos.getX(a), z0 = pos.getZ(a);
    const x1 = pos.getX(b), z1 = pos.getZ(b);
    const x2 = pos.getX(c), z2 = pos.getZ(c);

    if (
      waterMask.isWet(x0, z0) && waterMask.isWet(x1, z1) && waterMask.isWet(x2, z2) &&
      isDeepWater(x0, z0) && isDeepWater(x1, z1) && isDeepWater(x2, z2) &&
      isDeepWater((x0 + x1) * 0.5, (z0 + z1) * 0.5) &&
      isDeepWater((x1 + x2) * 0.5, (z1 + z2) * 0.5) &&
      isDeepWater((x2 + x0) * 0.5, (z2 + z0) * 0.5) &&
      isDeepWater((x0 + x1 + x2) / 3, (z0 + z1 + z2) / 3)
    ) {
      continue;
    }

    if (triInsideBuilding(x0, z0, x1, z1, x2, z2)) {
      continue;
    }

    kept.push(a, b, c);
  }
  geo.setIndex(kept);
}

function createQuayMasonryTexture() {
  const w = 256, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ddd7ca';
  ctx.fillRect(0, 0, w, h);
  const rows = 8;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const cols = 6;
    const cw = w / cols;
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const shade = 212 + (((r * 17 + k * 29) & 15) - 8);
      ctx.fillStyle = `rgb(${shade},${shade - 5},${shade - 13})`;
      ctx.fillRect(k * cw + off + 1, y + 1, cw - 2, rh - 2);
    }
    ctx.fillStyle = 'rgba(65,58,48,0.28)';
    ctx.fillRect(0, y, w, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createGroundPBRTextures() {
  const size = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size; dCanvas.height = size;
  const dCtx = dCanvas.getContext('2d');
  dCtx.fillStyle = '#e8e5de';
  dCtx.fillRect(0, 0, size, size);

  const heightField = new Float32Array(size * size);
  const img = dCtx.getImageData(0, 0, size, size);
  const px = img.data;
  const hash2 = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      const w1 = Math.sin(tx * 2 + Math.cos(ty * 2) * 0.8) * 0.5 + 0.5;
      const w2 = Math.cos(tx * 3 - ty * 5 + Math.sin(ty * 2) * 0.5) * 0.5 + 0.5;
      const w3 = Math.sin(tx * 7 + ty * 4) * 0.5 + 0.5;
      const grain = hash2(x, y);
      const hVal = w1 * 0.30 + w2 * 0.22 + w3 * 0.18 + grain * 0.30;
      const idx = y * size + x;
      heightField[idx] = hVal;
      const lum = 0.92 + (w1 - 0.5) * 0.07 + (w2 - 0.5) * 0.05 + (grain - 0.5) * 0.055;
      const o = idx * 4;
      px[o] = Math.max(0, Math.min(255, Math.round(236 * lum)));
      px[o + 1] = Math.max(0, Math.min(255, Math.round(233 * lum)));
      px[o + 2] = Math.max(0, Math.min(255, Math.round(226 * lum)));
      px[o + 3] = 255;
    }
  }
  dCtx.putImageData(img, 0, 0);

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size; nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const npx = nImg.data;
  const sampleH = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1), t = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y), r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), b = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
      const dx = (tr + 2 * r + br - tl - 2 * l - bl) * 1.8;
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) * 1.8;
      const invLen = 1.0 / Math.hypot(dx, dy, 1.0);
      const o = (y * size + x) * 4;
      npx[o] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      npx[o + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      npx[o + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      npx[o + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const diffuseMap = new THREE.CanvasTexture(dCanvas);
  diffuseMap.wrapS = THREE.RepeatWrapping;
  diffuseMap.wrapT = THREE.RepeatWrapping;
  diffuseMap.repeat.set(28, 18);
  diffuseMap.anisotropy = 4;
  diffuseMap.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(28, 18);
  normalMap.anisotropy = 4;

  return { diffuseMap, normalMap };
}

function createGroundAOTexture(width_m, depth_m, buildingsData) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const list = buildingsData?.buildings;
  if (list && list.length > 0) {
    const hw = width_m * 0.5;
    const hd = depth_m * 0.5;
    const sx = size / width_m;
    const sz = size / depth_m;
    ctx.fillStyle = 'rgba(28, 28, 32, 0.24)';
    ctx.shadowColor = 'rgba(24, 24, 30, 0.30)';
    ctx.shadowBlur = 4.5;
    for (let i = 0; i < list.length; i++) {
      const pts = list[i].p;
      if (!pts || pts.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo((pts[0][0] + hw) * sx, (pts[0][1] + hd) * sz);
      for (let j = 1; j < pts.length; j++) ctx.lineTo((pts[j][0] + hw) * sx, (pts[j][1] + hd) * sz);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createShoreDistanceTexture(width_m, depth_m, getElevation) {
  const cols = 512;
  const rows = 304;
  const hw = width_m * 0.5;
  const hd = depth_m * 0.5;
  const meterPerPx = 0.5 * (width_m / cols + depth_m / rows);

  const dist = new Float32Array(cols * rows);
  const INF = 1e6;
  for (let r = 0; r < rows; r++) {
    const z = ((r + 0.5) / rows) * depth_m - hd;
    for (let c = 0; c < cols; c++) {
      const x = ((c + 0.5) / cols) * width_m - hw;
      dist[r * cols + c] = getElevation(x, z) > 0.35 ? 0 : INF;
    }
  }

  const diag = 1.41421356;
  for (let r = 0; r < rows; r++) {
    const row = r * cols;
    for (let c = 0; c < cols; c++) {
      let d = dist[row + c];
      if (d === 0) continue;
      if (c > 0) d = Math.min(d, dist[row + c - 1] + 1.0);
      if (r > 0) {
        d = Math.min(d, dist[row - cols + c] + 1.0);
        if (c > 0) d = Math.min(d, dist[row - cols + c - 1] + diag);
        if (c < cols - 1) d = Math.min(d, dist[row - cols + c + 1] + diag);
      }
      dist[row + c] = d;
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    const row = r * cols;
    for (let c = cols - 1; c >= 0; c--) {
      let d = dist[row + c];
      if (d === 0) continue;
      if (c < cols - 1) d = Math.min(d, dist[row + c + 1] + 1.0);
      if (r < rows - 1) {
        d = Math.min(d, dist[row + cols + c] + 1.0);
        if (c < cols - 1) d = Math.min(d, dist[row + cols + c + 1] + diag);
        if (c > 0) d = Math.min(d, dist[row + cols + c - 1] + diag);
      }
      dist[row + c] = d;
    }
  }

  const data = new Uint8Array(cols * rows * 4);
  for (let i = 0; i < cols * rows; i++) {
    const dm = dist[i] * meterPerPx;
    const bath = Math.min(1, dm / 55.0);
    const foam = Math.min(1, dm / 22.0);
    const o = i * 4;
    data[o] = Math.round(bath * 255);
    data[o + 1] = Math.round(foam * 255);
    data[o + 2] = 0;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createWaterRippleNormalMap() {
  const size = 256;
  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      const v =
        Math.sin(tx * 2 + ty * 3) * 0.32 +
        Math.cos(tx * 5 - ty * 2) * 0.24 +
        Math.sin(tx * 7 + ty * 6) * 0.16 +
        Math.cos(tx * 11 - ty * 9) * 0.10 +
        Math.sin(tx * 15 + ty * 13) * 0.06;
      heightField[y * size + x] = v;
    }
  }
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const sample = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.4;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.4;
      const inv = 1.0 / Math.hypot(dx, dy, 1.0);
      const o = (y * size + x) * 4;
      px[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      px[o + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      px[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      px[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
