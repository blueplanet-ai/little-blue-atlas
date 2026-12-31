import * as THREE from 'three';
import { isLite } from './device.js';
import { WATER_LEVEL } from './config.js';

/**
 * Watertight Sydney Harbour museum-diorama terrain:
 * - Geoscience Australia 5 m LiDAR bare-earth DEM sampled to ~10 m grid (CC BY 4.0)
 * - Ground cut strictly along the OSM Sydney Harbour / Port Jackson polygon over a -2.0 m bed
 * - Sandstone seawalls along the shoreline & Fort Denison keeping wharves clearly above y = 0.65
 * - Contoured 4-edge golden Hawkesbury sandstone strata skirt + solid bottom cap
 * - Sydney Harbour water shader with ripples, turquoise-navy depth, Fresnel sky reflection,
 *   night city shimmer, and NYE firework water reflection uniform
 * - Inland park basins (Botanic Garden ponds, Darling Harbour water features)
 */
export function buildTerrain(terrainData, context = {}) {
  const { width_m, depth_m, grid_x, grid_z, heights } = terrainData;
  const heightScale = terrainData.height_scale ?? 1.0;
  const { buildingsData = null } = context;
  const hw = width_m / 2;
  const hd = depth_m / 2;
  const plinthBottomY = -98.0;
  const waterY = WATER_LEVEL;
  const bedY = -2.0;

  // Unpack integer decimetres -> metres and lightly smooth micro-noise on land while keeping shore sharp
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
        const c = smoothHeights[row + ix];
        if (c <= 0.35) continue;
        const u = smoothHeights[row - grid_x + ix];
        const d = smoothHeights[row + grid_x + ix];
        if (u <= 0.35 || d <= 0.35) continue;
        smoothHeights[row + ix] = 0.25 * u + 0.5 * c + 0.25 * d;
      }
    }
  }

  for (let p = 0; p < 2; p++) gaussianLandPass();

  const group = new THREE.Group();
  group.name = 'SydneyTerrainGroup';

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

  // Keep foreshore and wharves cleanly above waterY = 0.65 (Circular Quay is ~2.6 m, Opera House ~3.3 m)
  const MIN_QUAY = 2.4;
  const landHeights = new Float32Array(smoothHeights.length);
  let known = new Uint8Array(smoothHeights.length);
  for (let i = 0; i < smoothHeights.length; i++) {
    const h = smoothHeights[i];
    if (h <= 0.35) continue;
    landHeights[i] = Math.max(MIN_QUAY, h);
    known[i] = 1;
  }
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
  gradeMotorways(landHeights, { grid_x, grid_z, width_m, depth_m });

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
  const getLandElevation = (x, z) => sampleGrid(landHeights, x, z);
  const getElevation = (x, z) => (waterMask.isWet(x, z) ? bedY : getLandElevation(x, z));
  const getSmoothElevation = (x, z) => sampleGrid(smoothHeights, x, z);

  // 1. Main Terrain Mesh (Sydney warm sandstone / urban ground palette)
  const geo = new THREE.PlaneGeometry(width_m, depth_m, grid_x - 1, grid_z - 1);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, landHeights[i]);
  }
  geo.computeVertexNormals();
  const normalAttr = geo.attributes.normal;

  const colors = new Float32Array(pos.count * 3);
  const cBed = new THREE.Color(0x0f3344);
  const cShoreStone = new THREE.Color(0xb9b6ae);
  const cUrban = new THREE.Color(0xc2bfb7);
  const cRidge = new THREE.Color(0xb9b5ab);
  const cCliff = new THREE.Color(0xa99b82);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = landHeights[i];
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    if (h < 4.5) {
      tmpColor.copy(cShoreStone).lerp(cUrban, Math.max(0, Math.min(1, (h - MIN_QUAY) / 2.1)));
    } else {
      const t = Math.min(1, (h - 4.5) / 38.0);
      tmpColor.copy(cUrban).lerp(cRidge, t);
    }
    const ny = Math.max(0, Math.min(1, normalAttr.getY(i)));
    const slope = 1 - ny;
    if (slope > 0.20) {
      tmpColor.lerp(cCliff, Math.min(0.58, (slope - 0.20) * 2.4));
    }
    const mottle = 1.0 + Math.sin(vx * 0.029 - vz * 0.023) * 0.024 + Math.cos(vx * 0.047 + vz * 0.039) * 0.015;
    tmpColor.multiplyScalar(mottle);

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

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
  const bedMesh = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ color: cBed, roughness: 0.95 }));
  bedMesh.position.y = bedY;
  bedMesh.name = 'HarbourBed';
  group.add(bedMesh);

  // 2. Sandstone Seawalls along Sydney Harbour foreshore & Fort Denison
  const quayChains = terrainData.quay_walls || [];
  if (quayChains.length > 0) {
    const qPos = [];
    const qUv = [];
    const qCol = [];
    const cCoping = new THREE.Color(0xdcc292);
    const cWallTop = new THREE.Color(0xc5a268);
    const cWallBot = new THREE.Color(0x6e593d);

    for (const chain of quayChains) {
      if (!chain || chain.length < 2) continue;
      let distAcc = 0;
      for (let i = 0; i < chain.length - 1; i++) {
        const [x1, z1] = chain[i];
        const [x2, z2] = chain[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const sideSign = isWater(mx + nx * 6, mz + nz * 6) ? -1 : 1;
        const lx = nx * sideSign;
        const lz = nz * sideSign;

        const y1Top = Math.max(MIN_QUAY + 0.15, getLandElevation(x1 + lx * 3.5, z1 + lz * 3.5));
        const y2Top = Math.max(MIN_QUAY + 0.15, getLandElevation(x2 + lx * 3.5, z2 + lz * 3.5));
        const u0 = distAcc * 0.08;
        distAcc += len;
        const u1 = distAcc * 0.08;

        // Vertical wall face
        qPos.push(
          x1, y1Top, z1, x1, bedY, z1, x2, bedY, z2,
          x1, y1Top, z1, x2, bedY, z2, x2, y2Top, z2
        );
        qUv.push(u0, 1, u0, 0, u1, 0, u0, 1, u1, 0, u1, 1);
        qCol.push(
          cWallTop.r, cWallTop.g, cWallTop.b,
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallTop.r, cWallTop.g, cWallTop.b,
          cWallBot.r, cWallBot.g, cWallBot.b,
          cWallTop.r, cWallTop.g, cWallTop.b
        );

        // Coping cap extending inland to prevent seam cracks
        const bx1 = x1 + lx * 1.4;
        const bz1 = z1 + lz * 1.4;
        const bx2 = x2 + lx * 1.4;
        const bz2 = z2 + lz * 1.4;
        qPos.push(
          x1, y1Top, z1, x2, y2Top, z2, bx2, y2Top, bz2,
          x1, y1Top, z1, bx2, y2Top, bz2, bx1, y1Top, bz1
        );
        qUv.push(u0, 1, u1, 1, u1, 0.85, u0, 1, u1, 0.85, u0, 0.85);
        for (let k = 0; k < 6; k++) qCol.push(cCoping.r, cCoping.g, cCoping.b);
      }
    }

    if (qPos.length > 0) {
      const qGeo = new THREE.BufferGeometry();
      qGeo.setAttribute('position', new THREE.Float32BufferAttribute(qPos, 3));
      qGeo.setAttribute('uv', new THREE.Float32BufferAttribute(qUv, 2));
      qGeo.setAttribute('color', new THREE.Float32BufferAttribute(qCol, 3));
      qGeo.computeVertexNormals();
      const qMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: createSandstoneWallTexture(),
        roughness: 0.90,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      const qMesh = new THREE.Mesh(qGeo, qMat);
      qMesh.castShadow = true;
      qMesh.receiveShadow = true;
      qMesh.name = 'SydneySeawalls';
      group.add(qMesh);
    }
  }

  // 3. Geological slab skirt: layers of golden Sydney Hawkesbury sandstone
  const skirtPositions = [];
  const skirtColors = [];
  const waterEdgePositions = [];

  const strataBands = [
    { t0: 0.0, t1: 0.22, color: new THREE.Color(0xd6b782) }, // pale golden Hawkesbury sandstone
    { t0: 0.22, t1: 0.44, color: new THREE.Color(0xc8a66e) }, // warm honey sandstone
    { t0: 0.44, t1: 0.66, color: new THREE.Color(0xb68e55) }, // ironstone-banded ochre sandstone
    { t0: 0.66, t1: 0.84, color: new THREE.Color(0x9b7440) }, // weathered amber sandstone
    { t0: 0.84, t1: 1.0, color: new THREE.Color(0x3a2e23) },  // deep plinth base shale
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
            a.x, ay0, a.z, a.x, ay1, a.z, b.x, by1, b.z,
            a.x, ay0, a.z, b.x, by1, b.z, b.x, by0, b.z
          );
        } else {
          skirtPositions.push(
            a.x, ay0, a.z, b.x, by1, b.z, a.x, ay1, a.z,
            a.x, ay0, a.z, b.x, by0, b.z, b.x, by1, b.z
          );
        }
        for (let k = 0; k < 6; k++) skirtColors.push(c.r, c.g, c.b);
      }

      if (a.y < waterY - 0.05 || b.y < waterY - 0.05) {
        const ayTop = Math.max(a.y, waterY);
        const byTop = Math.max(b.y, waterY);
        if (!flipWinding) {
          waterEdgePositions.push(
            a.x, ayTop, a.z, a.x, a.y, a.z, b.x, b.y, b.z,
            a.x, ayTop, a.z, b.x, b.y, b.z, b.x, byTop, b.z
          );
        } else {
          waterEdgePositions.push(
            a.x, ayTop, a.z, b.x, b.y, b.z, a.x, a.y, a.z,
            a.x, ayTop, a.z, b.x, byTop, b.z, b.x, b.y, b.z
          );
        }
      }
    }
  }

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
  addPerimeterEdge(edgeSamples(width_m, (t) => [t, -hd]), true);
  addPerimeterEdge(edgeSamples(width_m, (t) => [t, hd]), false);
  addPerimeterEdge(edgeSamples(depth_m, (t) => [-hw, t]), false);
  addPerimeterEdge(edgeSamples(depth_m, (t) => [hw, t]), true);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(
    skirtGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.03, side: THREE.DoubleSide })
  );
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  skirtMesh.name = 'EarthStrataSkirt';
  group.add(skirtMesh);

  const capGeo = new THREE.PlaneGeometry(width_m, depth_m);
  capGeo.rotateX(Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0x261e18, roughness: 0.95 }));
  capMesh.position.y = plinthBottomY;
  capMesh.name = 'PlinthCap';
  group.add(capMesh);

  const waterEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x155674,
    roughness: 0.20,
    metalness: 0.24,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  if (waterEdgePositions.length > 0) {
    const weGeo = new THREE.BufferGeometry();
    weGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterEdgePositions, 3));
    weGeo.computeVertexNormals();
    group.add(new THREE.Mesh(weGeo, waterEdgeMat));
  }

  // 4. Soft studio cyclorama floor beneath the slab
  const floorGeo = new THREE.PlaneGeometry(26000, 26000);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd4dde2,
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
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat fDist = length(vFloorXZ);\ndiffuseColor.a *= 1.0 - smoothstep(3000.0, 8200.0, fDist);`);
  };
  const studioFloor = new THREE.Mesh(floorGeo, floorMat);
  studioFloor.position.y = plinthBottomY - 0.4;
  studioFloor.receiveShadow = true;
  studioFloor.renderOrder = -1;
  studioFloor.name = 'StudioFloor';
  group.add(studioFloor);

  // 5. Sydney Harbour Water Surface (clear turquoise-navy coastal water + firework reflections)
  const waterGeo = new THREE.PlaneGeometry(width_m, depth_m, 72, 72);
  waterGeo.rotateX(-Math.PI / 2);
  const shoreDistTex = createShoreDistanceTexture(width_m, depth_m, getElevation);
  const rippleNormalTex = createWaterRippleNormalMap();
  const cShallowDay = new THREE.Color(0x28849a);
  const cShallowGray = new THREE.Color(0x5d727c);
  const cShallowNight = new THREE.Color(0x133e5c);
  const cDeepDay = new THREE.Color(0x0f4d70);
  const cDeepGray = new THREE.Color(0x3a4a55);
  const cDeepNight = new THREE.Color(0x071d36);
  const cFloorDay = new THREE.Color(0xd4dde2);
  const cFloorNight = new THREE.Color(0x0d1522);

  const waterUniforms = {
    uTime: { value: 0 },
    uHalfSize: { value: new THREE.Vector2(hw, hd) },
    uShoreMap: { value: shoreDistTex },
    uRippleMap: { value: rippleNormalTex },
    uDeepColor: { value: cDeepDay.clone() },
    uShallowColor: { value: cShallowDay.clone() },
    uSkyColor: { value: new THREE.Color(0xb2d8ee) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4df) },
    uDayFactor: { value: 1.0 },
    uBlow: { value: 0.0 },
    uBridgeTint: { value: new THREE.Color(1.0, 0.78, 0.46) },
    uFwC0: { value: new THREE.Vector2(-150, -680) },
    uFwC1: { value: new THREE.Vector2(180, -550) },
    uFwC2: { value: new THREE.Vector2(-340, -680) },
    uFwCol0: { value: new THREE.Color(0xffb858) },
    uFwCol1: { value: new THREE.Color(0x36dcff) },
    uFwCol2: { value: new THREE.Color(0xff458a) },
    uFwG: { value: new THREE.Vector3(0, 0, 0) },
  };
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.18,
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
float wPh1 = position.x * 0.028 + uTime * 0.95;
float wPh2 = position.z * 0.032 + uTime * 0.78;
float dhdx = cos(wPh1) * 0.11 * 0.028 * wFade;
float dhdz = -sin(wPh2) * 0.10 * 0.032 * wFade;
objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed.y += (sin(wPh1) * 0.11 + cos(wPh2) * 0.10) * wFade;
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
uniform float uBlow;
uniform vec3 uBridgeTint;
uniform vec2 uFwC0;
uniform vec2 uFwC1;
uniform vec2 uFwC2;
uniform vec3 uFwCol0;
uniform vec3 uFwCol1;
uniform vec3 uFwCol2;
uniform vec3 uFwG;
varying vec3 vWaterWorldPos;
varying vec2 vWaterMapUV;
float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec4 wShore = texture2D(uShoreMap, clamp(vWaterMapUV, 0.0, 1.0));
float wBathT = wShore.r;
float wFoamD = wShore.g * 22.0;
vec2 wUv1 = vWaterWorldPos.xz * 0.017 + vec2(-uTime * 0.022, uTime * 0.009);
vec2 wRotXZ = mat2(0.8, -0.6, 0.6, 0.8) * vWaterWorldPos.xz;
vec2 wUv2 = wRotXZ * 0.025 + vec2(-uTime * 0.015, -uTime * 0.017);
vec3 wRN1 = texture2D(uRippleMap, wUv1).rgb * 2.0 - 1.0;
vec3 wRN2 = texture2D(uRippleMap, wUv2).rgb * 2.0 - 1.0;
float wCamDist = length(cameraPosition - vWaterWorldPos);
float wRipFade = smoothstep(2400.0, 260.0, wCamDist);
float wRipAmp = mix(0.04, 0.16, wRipFade);
vec3 wN = normalize(vec3((wRN1.x + wRN2.x) * wRipAmp, 1.0, (wRN1.y + wRN2.y) * wRipAmp));
vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
float wFres = pow(1.0 - clamp(dot(wN, wViewDir), 0.0, 1.0), 2.8);
vec3 wBase = mix(uShallowColor, uDeepColor, smoothstep(0.0, 0.72, wBathT));
wBase = mix(wBase, uSkyColor, wFres * (0.28 + 0.24 * uDayFactor));
float wFoamNoise = texture2D(uRippleMap, vWaterWorldPos.xz * 0.05 + vec2(uTime * 0.01, -uTime * 0.008)).r;
float wFoamMask = (1.0 - smoothstep(0.2, 5.5, wFoamD)) * (0.45 + 0.55 * wFoamNoise);
wBase = mix(wBase, vec3(0.88, 0.94, 0.96) * (0.35 + 0.65 * uDayFactor), wFoamMask * 0.36);
if (uBlow > 0.01) {
  // Short crests that drift downwind and break up in strong wind
  vec2 wCapUv = wRotXZ * vec2(0.09, 0.26) + vec2(-uTime * 0.12, uTime * 0.05);
  float wCap = wNoise(wCapUv) * 0.6 + wNoise(wCapUv * 2.7 + uTime * 0.1) * 0.25 + wNoise(wRotXZ * 0.006) * 0.15;
  wCap = smoothstep(0.69, 0.82, wCap) * smoothstep(0.05, 0.3, wBathT) * smoothstep(3200.0, 500.0, wCamDist);
  wBase = mix(wBase, vec3(0.88, 0.93, 0.95) * (0.3 + 0.7 * uDayFactor), wCap * uBlow * 0.75);
}
vec3 wHalfV = normalize(normalize(uSunDir) + wViewDir);
float wSpec = pow(max(dot(wN, wHalfV), 0.0), 120.0) * 0.72 + pow(max(dot(wN, wHalfV), 0.0), 24.0) * 0.10;
wBase += uSunColor * wSpec * (0.04 + 0.96 * uDayFactor);
float wNight = 1.0 - uDayFactor;
if (wNight > 0.01) {
  vec2 wp = vWaterWorldPos.xz;
  float nA = texture2D(uRippleMap, wp * 0.011 + vec2(uTime * 0.008, -uTime * 0.012)).r;
  float nB = texture2D(uRippleMap, wRotXZ * 0.029 + vec2(-uTime * 0.015, uTime * 0.010)).g;
  float nC = texture2D(uRippleMap, vec2(wp.x * 0.045, wp.y * 0.014) + vec2(0.0, uTime * 0.018)).b;
  float wStreak = 0.28 + 0.95 * pow(clamp(nA * 0.45 + nB * 0.35 + nC * 0.45, 0.0, 1.0), 2.1);
  // 1. Shore & quay shimmer across harbour rim
  float wShoreRim = (1.0 - smoothstep(0.0, 21.5, wFoamD)) * (0.45 + 0.55 * smoothstep(-0.1, 0.25, wBathT));
  vec3 wShoreCol = mix(vec3(1.0, 0.72, 0.36), vec3(0.95, 0.90, 0.78), smoothstep(0.45, 0.95, wFoamNoise));
  wBase += wShoreCol * wShoreRim * wStreak * wNight * (0.42 + 0.26 * wFres);
  // 2. Sydney Cove (Circular Quay), Opera House, The Rocks & Barangaroo warm city reflection pools
  float pCove = exp(-dot(wp - vec2(-135.0, 45.0), wp - vec2(-135.0, 45.0)) / (240.0 * 240.0));
  float pOpera = exp(-dot(wp - vec2(235.0, -310.0), wp - vec2(235.0, -310.0)) / (170.0 * 170.0));
  float pRocks = exp(-dot(wp - vec2(-325.0, -160.0), wp - vec2(-325.0, -160.0)) / (180.0 * 180.0));
  float pBar = exp(-dot(wp - vec2(-1120.0, 390.0), wp - vec2(-1120.0, 390.0)) / (210.0 * 210.0));
  float pNorth = exp(-dot(wp - vec2(-190.0, -1180.0), wp - vec2(-190.0, -1180.0)) / (185.0 * 185.0));
  float pCity = clamp(pCove * 0.95 + pOpera * 0.75 + pRocks * 0.55 + pBar * 0.55 + pNorth * 0.45, 0.0, 1.2);
  wBase += mix(vec3(1.0, 0.72, 0.36), vec3(0.96, 0.88, 0.72), pOpera * 0.55) * pCity * wStreak * wNight * 0.2;
  // 3. Harbour Bridge reflection ribbon beneath the 503 m steel arch & pylons
  vec2 bRel = wp - vec2(-168.725, -775.15);
  float blx = bRel.x * cos(-0.47856) - bRel.y * sin(-0.47856);
  float blz = bRel.x * sin(-0.47856) + bRel.y * cos(-0.47856);
  float bSpan = 1.0 - smoothstep(235.0, 315.0, abs(blz));
  float bCross = exp(-(blx * blx) / (90.0 * 90.0));
  float bArch = 0.55 + 0.45 * (1.0 - abs(blz) / 260.0);
  wBase += uBridgeTint * bSpan * bCross * bArch * wStreak * wNight * 0.52;
  // 4. Soft multi-center firework reflections modulated by ripples (zero hard edge)
  float fwR = 0.35 + 0.90 * wStreak;
  float d0 = length(wp - uFwC0);
  float d1 = length(wp - uFwC1);
  float d2 = length(wp - uFwC2);
  wBase += uFwCol0 * exp(-(d0 * d0) / (560.0 * 560.0)) * uFwG.x * fwR * wNight * 0.44;
  wBase += uFwCol1 * exp(-(d1 * d1) / (520.0 * 520.0)) * uFwG.y * fwR * wNight * 0.38;
  wBase += uFwCol2 * exp(-(d2 * d2) / (520.0 * 520.0)) * uFwG.z * fwR * wNight * 0.38;
  // Subtle moon/sky ambient ripple so open harbour reads deep navy, never flat black
  wBase += vec3(0.04, 0.10, 0.19) * (0.35 + 0.65 * wFres) * wNight * (0.72 + 0.28 * wStreak);
}
diffuseColor.rgb = wBase;
diffuseColor.a = mix(0.85, 0.96, smoothstep(0.0, 0.35, wBathT));`
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = waterY;
  waterMesh.receiveShadow = true;
  waterMesh.name = 'SydneyHarbourWater';
  group.add(waterMesh);

  // 6. Inland park ponds & basins (Royal Botanic Garden, Hyde Park, Darling Harbour)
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
      const by = getElevation(cx, cz);
      if (by < 1.6) continue;
      let sa = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        sa += x1 * z2 - x2 * z1;
      }
      const ordered = sa > 0 ? pts.slice().reverse() : pts;
      const c2d = ordered.map(([px, pz]) => new THREE.Vector2(px, -pz));
      const tris = THREE.ShapeUtils.triangulateShape(c2d, []);
      const wy = by + 0.32;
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
        color: 0x267992,
        roughness: 0.14,
        metalness: 0.28,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.receiveShadow = true;
      bMesh.name = 'ParkBasinWater';
      group.add(bMesh);
    }
  }

  /** `gray` 0 to 1 takes the blue out of the harbour under a closed cloud cover. */
  function updateWater(elapsed, dayFactor, horizonColor = null, sunDir = null, sunColor = null, gray = 0, blow = 0) {
    const calm = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    waterUniforms.uTime.value = calm ? 0.0 : elapsed;
    waterUniforms.uBlow.value = blow;
    waterUniforms.uDayFactor.value = dayFactor;
    waterMat.roughness = THREE.MathUtils.lerp(0.58, 0.22, dayFactor);
    waterMat.metalness = THREE.MathUtils.lerp(0.04, 0.14, dayFactor);
    waterUniforms.uShallowColor.value.copy(cShallowDay).lerp(cShallowGray, gray).lerp(cShallowNight, 1 - dayFactor);
    waterUniforms.uDeepColor.value.copy(cDeepDay).lerp(cDeepGray, gray).lerp(cDeepNight, 1 - dayFactor);
    if (horizonColor) waterUniforms.uSkyColor.value.copy(horizonColor);
    if (sunDir) waterUniforms.uSunDir.value.copy(sunDir);
    if (sunColor) waterUniforms.uSunColor.value.copy(sunColor).multiplyScalar(1 - gray * 0.85);
    waterEdgeMat.color.copy(waterUniforms.uDeepColor.value).multiplyScalar(0.9);
    floorMat.color.copy(cFloorNight).lerp(cFloorDay, dayFactor);
    if (horizonColor) floorMat.color.lerp(horizonColor, 0.45);
  }

  function setFireworkGlow(glow) {
    if (!glow) {
      waterUniforms.uFwG.value.set(0, 0, 0);
      waterUniforms.uBridgeTint.value.setHex(0xffc675);
      return;
    }
    waterUniforms.uBridgeTint.value.setHex(glow.bridgeTint ?? 0xffc675);
    const pools = glow.pools || [];
    const cs = [waterUniforms.uFwC0, waterUniforms.uFwC1, waterUniforms.uFwC2];
    const cols = [waterUniforms.uFwCol0, waterUniforms.uFwCol1, waterUniforms.uFwCol2];
    const g = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (pools[i]) {
        cs[i].value.set(pools[i].cx, pools[i].cz);
        cols[i].value.setHex(pools[i].color);
        g[i] = pools[i].intensity;
      }
    }
    waterUniforms.uFwG.value.set(g[0], g[1], g[2]);
  }

  return {
    group,
    terrainMesh,
    waterMesh,
    studioFloor,
    getElevation,
    getLandElevation,
    getSmoothElevation,
    isWater,
    updateWater,
    setFireworkGlow,
  };
}

// Ground levelled for the motorways: [x, z, height] along the middle, level for `half` metres, eased out over `ease`
const EARTHWORKS = [
  // Bradfield Highway between the bridge and the city. The elevation data dips and climbs 6 m across its lanes
  { line: [[-553, -21, 38.0], [-583, 40, 38.0], [-608, 100, 37.9], [-621, 150, 37.3], [-631, 200, 36.1]], half: 28, ease: 14 },
  // Under the northern approach the hill came up through the roadway
  { line: [[2.5, -1347, 43.2], [-13, -1404, 41.8], [-27.8, -1454, 40.2], [-44, -1510, 39.2]], half: 26, ease: 16, onlyCut: true },
];

function gradeMotorways(heights, { grid_x, grid_z, width_m, depth_m }) {
  for (const { line, half, ease, onlyCut } of EARTHWORKS) {
    for (let iz = 0; iz < grid_z; iz++) {
      const z = (iz / (grid_z - 1) - 0.5) * depth_m;
      if (!line.some((p) => Math.abs(p[1] - z) < 120)) continue;
      for (let ix = 0; ix < grid_x; ix++) {
        const x = (ix / (grid_x - 1) - 0.5) * width_m;
        let near = Infinity;
        let level = 0;
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]];
          const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
          const f = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
          const beyond = (i === 1 && f === 0) || (i === line.length - 1 && f === 1);
          const d = Math.hypot(a[0] + dx * f - x, a[1] + dz * f - z);
          // Past either end the level eases out at once
          const along = beyond ? Math.abs((x - (f ? b[0] : a[0])) * dx + (z - (f ? b[1] : a[1])) * dz) / Math.hypot(dx, dz) : 0;
          const reach = Math.max(d - half, along);
          if (reach < near) { near = reach; level = a[2] + (b[2] - a[2]) * f; }
        }
        if (near >= ease) continue;
        const i = iz * grid_x + ix;
        if (onlyCut && heights[i] <= level) continue;
        const t = Math.min(1, Math.max(0, 1 - near / ease));
        heights[i] += (level - heights[i]) * t * t * (3 - 2 * t);
      }
    }
  }
}

function createWaterMask(width_m, depth_m, waterPolys) {
  const cols = isLite ? 1536 : 3072;
  const rows = Math.round((cols * depth_m) / width_m);
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const px = cols / width_m;
  ctx.setTransform(px, 0, 0, px, cols / 2, rows / 2);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.6;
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

function createSandstoneWallTexture() {
  const w = 256, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e6d3b0';
  ctx.fillRect(0, 0, w, h);
  const rows = 8;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const cols = 6;
    const cw = w / cols;
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const shade = 216 + (((r * 19 + k * 23) & 15) - 8);
      ctx.fillStyle = `rgb(${shade},${Math.round(shade * 0.89)},${Math.round(shade * 0.72)})`;
      ctx.fillRect(k * cw + off + 1, y + 1, cw - 2, rh - 2);
    }
    ctx.fillStyle = 'rgba(84, 62, 34, 0.28)';
    ctx.fillRect(0, y, w, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createGroundPBRTextures() {
  const size = 256;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size; dCanvas.height = size;
  const dCtx = dCanvas.getContext('2d');
  dCtx.fillStyle = '#e2e1dd';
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
      const w2 = Math.cos(tx * 3 - ty * 5) * 0.5 + 0.5;
      const grain = hash2(x, y);
      const hVal = w1 * 0.35 + w2 * 0.30 + grain * 0.35;
      const idx = y * size + x;
      heightField[idx] = hVal;
      const lum = 0.93 + (w1 - 0.5) * 0.06 + (grain - 0.5) * 0.05;
      const o = idx * 4;
      px[o] = Math.max(0, Math.min(255, Math.round(228 * lum)));
      px[o + 1] = Math.max(0, Math.min(255, Math.round(227 * lum)));
      px[o + 2] = Math.max(0, Math.min(255, Math.round(223 * lum)));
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
      const dx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * 2.2;
      const dy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * 2.2;
      const inv = 1.0 / Math.hypot(dx, dy, 1.0);
      const o = (y * size + x) * 4;
      npx[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      npx[o + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      npx[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      npx[o + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const diffuseMap = new THREE.CanvasTexture(dCanvas);
  diffuseMap.wrapS = diffuseMap.wrapT = THREE.RepeatWrapping;
  diffuseMap.repeat.set(22, 24);
  diffuseMap.colorSpace = THREE.SRGBColorSpace;
  diffuseMap.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(22, 24);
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
    ctx.shadowColor = 'rgba(24, 24, 30, 0.28)';
    ctx.shadowBlur = 4.0;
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
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createShoreDistanceTexture(width_m, depth_m, getElevation) {
  const cols = 384;
  const rows = 428;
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
    const o = i * 4;
    data[o] = Math.round(Math.min(1, dm / 65.0) * 255);
    data[o + 1] = Math.round(Math.min(1, dm / 22.0) * 255);
    data[o + 2] = 0;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
  tex.flipY = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createWaterRippleNormalMap() {
  const size = 256;
  const hf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      hf[y * size + x] =
        Math.sin(tx * 2 + ty * 3) * 0.32 +
        Math.cos(tx * 5 - ty * 2) * 0.24 +
        Math.sin(tx * 7 + ty * 6) * 0.16 +
        Math.cos(tx * 11 - ty * 9) * 0.10 +
        Math.sin(tx * 15 + ty * 13) * 0.06;
    }
  }
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const sample = (x, y) => hf[((y + size) % size) * size + ((x + size) % size)];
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
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
