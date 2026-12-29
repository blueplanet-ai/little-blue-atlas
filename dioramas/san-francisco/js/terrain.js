import * as THREE from 'three';
import { MAP } from './config.js';

/**
 * Watertight architectural museum-diorama terrain:
 * - Real Mapzen/USGS SRTM elevation mesh with lush grassy hills & crisp urban stone ground
 * - Contoured 4-edge vertical geological earth-strata skirt walls stitched directly to every
 *   perimeter terrain vertex (zero gap on Nob/Russian/Telegraph/Rincon Hill edges!)
 * - Translucent vertical Bay water cross-section walls flush with the slab perimeter
 * - Soft studio cyclorama floor flush beneath the slab base
 */
export function buildTerrain(terrainData, context = {}) {
  const { grid_x, grid_z, heights } = terrainData;
  const { width: width_m, depth: depth_m, minX, minZ, midX, midZ } = MAP;
  const { buildingsData = null, roadsData = null } = context;
  const plinthBottomY = -98.0;
  const waterY = 0.65;
  const seabedY = -2.2; // the north-west corner is open water, see the seabed blocks below

  // Smooth raw SRTM radar noise on land while keeping shoreline razor-sharp
  const smoothHeights = new Float32Array(heights);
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

  function lowlandLevelPass() {
    scratchHeights.set(smoothHeights);
    for (let iz = 1; iz < grid_z - 1; iz++) {
      const row = iz * grid_x;
      for (let ix = 1; ix < grid_x - 1; ix++) {
        const c = smoothHeights[row + ix];
        if (c <= 0.4 || c >= 26.0) continue;
        const l = smoothHeights[row + ix - 1];
        const r = smoothHeights[row + ix + 1];
        const u = smoothHeights[row - grid_x + ix];
        const d = smoothHeights[row + grid_x + ix];
        if (l <= 0.35 || r <= 0.35 || u <= 0.35 || d <= 0.35) continue;
        if (l >= 32.0 || r >= 32.0 || u >= 32.0 || d >= 32.0) continue;
        scratchHeights[row + ix] = c * 0.4 + 0.15 * (l + r + u + d);
      }
    }
    smoothHeights.set(scratchHeights);
  }

  function sampleSmoothGrid(x, z) {
    const u = (x - minX) / width_m;
    const v = (z - minZ) / depth_m;
    const fx = Math.min(grid_x - 1, Math.max(0, u * (grid_x - 1)));
    const fz = Math.min(grid_z - 1, Math.max(0, v * (grid_z - 1)));
    const ix = Math.min(grid_x - 2, Math.max(0, Math.floor(fx)));
    const iz = Math.min(grid_z - 2, Math.max(0, Math.floor(fz)));
    const tx = fx - ix;
    const tz = fz - iz;
    const h00 = smoothHeights[iz * grid_x + ix];
    const h10 = smoothHeights[iz * grid_x + (ix + 1)];
    const h01 = smoothHeights[(iz + 1) * grid_x + ix];
    const h11 = smoothHeights[(iz + 1) * grid_x + (ix + 1)];
    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  // Smooth planar ramp across Lombard Street's steep 1-block corridor (Hyde St -> Leavenworth St)
  function planarizeLombardRamp() {
    const ax = -1133.0, az = -878.9;
    const bx = -991.5, bz = -903.7;
    const dx = bx - ax, dz = bz - az;
    const L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L;
    const nx = -uz, nz = ux;
    const eA = sampleSmoothGrid(ax, az);
    const eB = sampleSmoothGrid(bx, bz);
    for (let iz = 0; iz < grid_z; iz++) {
      const z = (iz / (grid_z - 1)) * depth_m + minZ;
      const row = iz * grid_x;
      for (let ix = 0; ix < grid_x; ix++) {
        const x = (ix / (grid_x - 1)) * width_m + minX;
        const c = smoothHeights[row + ix];
        if (c <= 0.35) continue;
        const rx = x - ax, rz = z - az;
        const t = rx * ux + rz * uz;
        const off = Math.abs(rx * nx + rz * nz);
        if (t < -18.0 || t > L + 18.0 || off > 26.0) continue;
        let wt = 1.0;
        if (t < 0.0) wt = 0.5 * (1.0 + Math.cos(Math.PI * (-t / 18.0)));
        else if (t > L) wt = 0.5 * (1.0 + Math.cos(Math.PI * ((t - L) / 18.0)));
        let wn = 1.0;
        if (off > 12.0) wn = 0.5 * (1.0 + Math.cos(Math.PI * ((off - 12.0) / 14.0)));
        const w = 0.85 * wt * wn;
        const tc = Math.min(1.0, Math.max(0.0, t / L));
        const eRamp = eA + (eB - eA) * tc;
        smoothHeights[row + ix] = c * (1.0 - w) + eRamp * w;
      }
    }
  }

  for (let p = 0; p < 6; p++) gaussianLandPass();
  for (let p = 0; p < 3; p++) lowlandLevelPass();
  planarizeLombardRamp();

  const group = new THREE.Group();
  group.name = 'TerrainGroup';

  function getElevation(x, z) {
    const u = (x - minX) / width_m;
    const v = (z - minZ) / depth_m;
    if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
    const fx = u * (grid_x - 1);
    const fz = v * (grid_z - 1);
    const ix = Math.min(grid_x - 2, Math.max(0, Math.floor(fx)));
    const iz = Math.min(grid_z - 2, Math.max(0, Math.floor(fz)));
    const tx = fx - ix;
    const tz = fz - iz;
    const h00 = smoothHeights[iz * grid_x + ix];
    const h10 = smoothHeights[iz * grid_x + (ix + 1)];
    const h01 = smoothHeights[(iz + 1) * grid_x + ix];
    const h11 = smoothHeights[(iz + 1) * grid_x + (ix + 1)];
    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  // 1. Main Terrain Mesh
  const geo = new THREE.PlaneGeometry(width_m, depth_m, grid_x - 1, grid_z - 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(midX, 0, midZ);

  const pos = geo.attributes.position;
  const surfaceY = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const h = smoothHeights[i];
    const y = h <= 0.35 ? seabedY : h;
    surfaceY[i] = y;
    pos.setY(i, y);
  }

  // Compute vertex normals first so we can read slope for natural hillside relief shading
  geo.computeVertexNormals();
  const normalAttr = geo.attributes.normal;

  const colors = new Float32Array(pos.count * 3);
  const cWaterBed = new THREE.Color(0x163c52);
  const cSeawall = new THREE.Color(0x827d73);
  const cUrbanStone = new THREE.Color(0xb2aa9b);
  const cMidSlope = new THREE.Color(0x91957a);
  const cHillGrass = new THREE.Color(0x678c47);
  const cHillLush = new THREE.Color(0x456b36);
  const cSteepRock = new THREE.Color(0x746f63);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = smoothHeights[i];
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    // Gentle organic spatial mottling so elevation bands blend naturally across SF hills
    const nBand = Math.sin(vx * 0.011 + vz * 0.008) * 3.5 + Math.cos(vx * 0.023 - vz * 0.019) * 2.0;
    const hOrganic = h + nBand;
    if (h <= 0.35) {
      tmpColor.copy(cWaterBed);
    } else if (h < 2.2) {
      tmpColor.copy(cSeawall).lerp(cUrbanStone, (h - 0.35) / 1.85);
    } else if (hOrganic < 26) {
      tmpColor.copy(cUrbanStone).lerp(cMidSlope, Math.max(0, (hOrganic - 2.2) / 23.8));
    } else if (hOrganic < 58) {
      tmpColor.copy(cMidSlope).lerp(cHillGrass, Math.max(0, (hOrganic - 26) / 32.0));
    } else {
      const t = Math.min(1, Math.max(0, (hOrganic - 58) / 48));
      tmpColor.copy(cHillGrass).lerp(cHillLush, t);
    }

    if (h > 2.2) {
      const ny = Math.max(0, Math.min(1, normalAttr.getY(i)));
      const slope = 1 - ny;
      if (slope > 0.12) {
        tmpColor.lerp(cSteepRock, Math.min(0.42, (slope - 0.12) * 1.4));
      }
      const mottle = 1.0 + Math.sin(vx * 0.037 - vz * 0.029) * 0.032 + Math.cos(vx * 0.061 + vz * 0.047) * 0.018;
      tmpColor.multiplyScalar(mottle);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // The seabed is flat, so blocks of it need only two triangles each
  const BLOCK = 8;
  const faces = [];
  const quad = (x0, z0, x1, z1) => {
    const [a, b, c, d] = [z0 * grid_x + x0, z1 * grid_x + x0, z1 * grid_x + x1, z0 * grid_x + x1];
    faces.push(a, b, d, b, c, d);
  };
  for (let bz = 0; bz < grid_z - 1; bz += BLOCK) {
    for (let bx = 0; bx < grid_x - 1; bx += BLOCK) {
      const ex = Math.min(grid_x - 1, bx + BLOCK);
      const ez = Math.min(grid_z - 1, bz + BLOCK);
      let sea = true;
      for (let iz = bz; iz <= ez && sea; iz++) {
        for (let ix = bx; ix <= ex && sea; ix++) sea = surfaceY[iz * grid_x + ix] === surfaceY[0];
      }
      if (sea) quad(bx, bz, ex, ez);
      else for (let iz = bz; iz < ez; iz++) for (let ix = bx; ix < ex; ix++) quad(ix, iz, ix + 1, iz + 1);
    }
  }
  geo.setIndex(faces);

  const groundPBR = createGroundPBRTextures();
  const groundAOTex = createGroundAOTexture(buildingsData);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundPBR.diffuseMap,
    normalMap: groundPBR.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.94,
    metalness: 0.02,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGroundAO = { value: groundAOTex };
    shader.uniforms.uTerrainMid = { value: new THREE.Vector2(midX, midZ) };
    shader.uniforms.uTerrainHalf = { value: new THREE.Vector2(width_m / 2, depth_m / 2) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uTerrainHalf;
uniform vec2 uTerrainMid;
varying vec2 vTerrainUV;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTerrainUV = (position.xz - uTerrainMid + uTerrainHalf) / (uTerrainHalf * 2.0);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uGroundAO;
varying vec2 vTerrainUV;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float gAO = texture2D(uGroundAO, clamp(vTerrainUV, 0.0, 1.0)).r;
diffuseColor.rgb *= mix(0.76, 1.0, gAO);`
      );
  };
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'TerrainMesh';
  group.add(terrainMesh);

  // 2. Watertight Contoured Geological Earth-Strata Skirt Walls (all 4 perimeter sides!)
  // Stitches every terrain perimeter vertex directly down to plinthBottomY with 4 strata bands.
  const skirtPositions = [];
  const skirtColors = [];
  const waterEdgePositions = [];

  // Geological bands (from top terrainY down to plinthBottomY)
  const strataBands = [
    { t0: 0.0, t1: 0.28, color: new THREE.Color(0xa68362) }, // sandy topsoil
    { t0: 0.28, t1: 0.54, color: new THREE.Color(0x825d40) }, // terracotta clay
    { t0: 0.54, t1: 0.78, color: new THREE.Color(0x573d2b) }, // deep umber
    { t0: 0.78, t1: 1.0, color: new THREE.Color(0x2b2422) },  // charcoal base
  ];

  function addPerimeterEdge(samples, flipWinding) {
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];

      // Add 4 geological strata quads from surfaceY down to plinthBottomY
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
        for (let k = 0; k < 6; k++) {
          skirtColors.push(c.r, c.g, c.b);
        }
      }

      // If either vertex is underwater, seal the vertical acrylic-like Bay water edge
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

  // Extract exact perimeter vertex chains directly from the terrain PlaneGeometry
  const northEdge = [];
  const southEdge = [];
  for (let ix = 0; ix < grid_x; ix++) {
    const iN = ix;
    const iS = (grid_z - 1) * grid_x + ix;
    northEdge.push({ x: pos.getX(iN), y: surfaceY[iN], z: pos.getZ(iN) });
    southEdge.push({ x: pos.getX(iS), y: surfaceY[iS], z: pos.getZ(iS) });
  }
  const westEdge = [];
  const eastEdge = [];
  for (let iz = 0; iz < grid_z; iz++) {
    const iW = iz * grid_x;
    const iE = iz * grid_x + (grid_x - 1);
    westEdge.push({ x: pos.getX(iW), y: surfaceY[iW], z: pos.getZ(iW) });
    eastEdge.push({ x: pos.getX(iE), y: surfaceY[iE], z: pos.getZ(iE) });
  }

  addPerimeterEdge(northEdge, true);
  addPerimeterEdge(southEdge, false);
  addPerimeterEdge(westEdge, false);
  addPerimeterEdge(eastEdge, true);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
  skirtGeo.computeVertexNormals();

  const skirtMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  skirtMesh.name = 'EarthStrataSkirt';
  group.add(skirtMesh);

  // Solid bottom cap so the slab is 100% enclosed from every angle
  const capGeo = new THREE.PlaneGeometry(width_m, depth_m);
  capGeo.rotateX(Math.PI / 2);
  const capMesh = new THREE.Mesh(
    capGeo,
    new THREE.MeshStandardMaterial({ color: 0x221d1b, roughness: 0.95 })
  );
  capMesh.name = 'PlinthCap';
  capMesh.position.set(midX, plinthBottomY, midZ);
  group.add(capMesh);

  // Translucent Bay water vertical cross-section wall along water edges
  const waterEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x2b6e8d,
    roughness: 0.22,
    metalness: 0.25,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  if (waterEdgePositions.length > 0) {
    const weGeo = new THREE.BufferGeometry();
    weGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterEdgePositions, 3));
    weGeo.computeVertexNormals();
    const weMesh = new THREE.Mesh(weGeo, waterEdgeMat);
    group.add(weMesh);
  }

  // 3. Soft Studio Cyclorama Floor seated flush beneath the slab, fading seamlessly into sky horizon
  const floorGeo = new THREE.PlaneGeometry(24000, 24000);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd2dad7,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    depthWrite: false,
  });
  floorMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vFloorXZ;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFloorXZ = position.xz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vFloorXZ;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float fDist = length(vFloorXZ);
diffuseColor.a *= 1.0 - smoothstep(3300.0, 8200.0, fDist);`
      );
  };
  const studioFloor = new THREE.Mesh(floorGeo, floorMat);
  studioFloor.position.set(midX, plinthBottomY - 0.4, midZ);
  studioFloor.name = 'StudioFloor';
  studioFloor.receiveShadow = true;
  studioFloor.renderOrder = -1;
  group.add(studioFloor);

  // 4. Natural San Francisco Bay Water surface
  //    (Bathymetry depth gradient, shoreline & pier foam, wind ripples, Fresnel sky reflection & sun glint)
  const waterGeo = new THREE.PlaneGeometry(width_m, depth_m, 120, 118);
  waterGeo.rotateX(-Math.PI / 2);
  const shoreDistTex = createShoreDistanceTexture(getElevation, roadsData);
  const rippleNormalTex = createWaterRippleNormalMap();
  const cShallowDay = new THREE.Color(0x4ca1ad);
  const cShallowNight = new THREE.Color(0x1b4558);
  const cDeepDay = new THREE.Color(0x1d5b7f);
  const cDeepNight = new THREE.Color(0x0c2136);
  const cShallowGray = new THREE.Color(0x5c6a5a);
  const cDeepGray = new THREE.Color(0x2b3a38);
  const cFloorDay = new THREE.Color(0xd2dad7);
  const cFloorNight = new THREE.Color(0x101824);

  const waterUniforms = {
    uTime: { value: 0 },
    uHalfSize: { value: new THREE.Vector2(width_m / 2, depth_m / 2) },
    uShoreMap: { value: shoreDistTex },
    uRippleMap: { value: rippleNormalTex },
    uDeepColor: { value: cDeepDay.clone() },
    uShallowColor: { value: cShallowDay.clone() },
    uSkyColor: { value: new THREE.Color(0xb8d4e8) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4df) },
    uDayFactor: { value: 1.0 },
    uBlow: { value: 0 }, // whitecaps in strong wind
  };
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.26,
    transparent: true,
    opacity: 0.92,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uHalfSize = waterUniforms.uHalfSize;
    shader.uniforms.uShoreMap = waterUniforms.uShoreMap;
    shader.uniforms.uRippleMap = waterUniforms.uRippleMap;
    shader.uniforms.uDeepColor = waterUniforms.uDeepColor;
    shader.uniforms.uShallowColor = waterUniforms.uShallowColor;
    shader.uniforms.uSkyColor = waterUniforms.uSkyColor;
    shader.uniforms.uSunDir = waterUniforms.uSunDir;
    shader.uniforms.uSunColor = waterUniforms.uSunColor;
    shader.uniforms.uDayFactor = waterUniforms.uDayFactor;
    shader.uniforms.uBlow = waterUniforms.uBlow;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform vec2 uHalfSize;
varying vec3 vWaterWorldPos;
varying vec2 vWaterMapUV;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
float wFadeX = clamp((uHalfSize.x - abs(position.x)) / 40.0, 0.0, 1.0);
float wFadeZ = clamp((uHalfSize.y - abs(position.z)) / 40.0, 0.0, 1.0);
float wDistFade = smoothstep(2600.0, 550.0, length(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz));
float wFade = min(wFadeX, wFadeZ) * wDistFade;
float wPh1 = position.x * 0.024 + uTime * 1.05;
float wPh2 = position.z * 0.028 + uTime * 0.82;
float wPh3 = position.x * 0.019 + position.z * 0.014 + uTime * 1.15;
float dhdx = (cos(wPh1) * 0.16 * 0.024 + cos(wPh3) * 0.035 * 0.019) * wFade;
float dhdz = (-sin(wPh2) * 0.13 * 0.028 + cos(wPh3) * 0.035 * 0.014) * wFade;
objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float wH = (sin(wPh1) * 0.16 + cos(wPh2) * 0.13 + sin(wPh3) * 0.035) * wFade;
transformed.y += wH;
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
float wFoamD = wShore.g * 28.0;
vec2 wUv1 = vWaterWorldPos.xz * 0.014 + vec2(uTime * 0.018, uTime * 0.012);
vec2 wRotXZ = mat2(0.8, -0.6, 0.6, 0.8) * vWaterWorldPos.xz;
vec2 wUv2 = wRotXZ * 0.023 + vec2(-uTime * 0.014, uTime * 0.020);
vec3 wRN1 = texture2D(uRippleMap, wUv1).rgb * 2.0 - 1.0;
vec3 wRN2 = texture2D(uRippleMap, wUv2).rgb * 2.0 - 1.0;
float wCamDist = length(cameraPosition - vWaterWorldPos);
float wRipFade = smoothstep(1600.0, 280.0, wCamDist);
float wRipAmp = mix(0.015, 0.15, wRipFade);
vec3 wN = normalize(vec3((wRN1.x + wRN2.x) * wRipAmp, 1.0, (wRN1.y + wRN2.y) * wRipAmp));
vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
float wFres = pow(1.0 - clamp(dot(wN, wViewDir), 0.0, 1.0), 3.0);
vec3 wBase = mix(uShallowColor, uDeepColor, smoothstep(0.0, 0.85, wBathT));
wBase = mix(wBase, uSkyColor, wFres * (0.28 + 0.24 * uDayFactor));
float wFoamNoise = texture2D(uRippleMap, vWaterWorldPos.xz * 0.045 + vec2(uTime * 0.012, -uTime * 0.010)).r;
float wWaveLap = 0.5 + 0.5 * sin(wFoamD * 1.15 - uTime * 2.1 + wFoamNoise * 4.5);
float wFoamMask = (1.0 - smoothstep(0.5, 9.5, wFoamD)) * (0.35 + 0.65 * wWaveLap) * (0.55 + 0.45 * wFoamNoise);
wBase = mix(wBase, vec3(0.86, 0.93, 0.96) * (0.35 + 0.65 * uDayFactor), wFoamMask * 0.50);
if (uBlow > 0.01) {
  // Short crests that drift downwind and break up
  vec2 wCapUv = wRotXZ * vec2(0.09, 0.26) + vec2(-uTime * 0.12, uTime * 0.05);
  float wCap = wNoise(wCapUv) * 0.6 + wNoise(wCapUv * 2.7 + uTime * 0.1) * 0.25 + wNoise(wRotXZ * 0.006) * 0.15;
  wCap = smoothstep(0.69, 0.82, wCap) * smoothstep(0.05, 0.3, wBathT) * smoothstep(3200.0, 500.0, wCamDist);
  wBase = mix(wBase, vec3(0.88, 0.93, 0.95) * (0.3 + 0.7 * uDayFactor), wCap * uBlow * 0.75);
}
float wNight = 1.0 - uDayFactor;
float wShoreGlowBand = (1.0 - smoothstep(2.0, 26.0, wFoamD)) * smoothstep(0.0, 0.08, wBathT + 0.02);
float wRipSparkle = 0.55 + 0.45 * sin(vWaterWorldPos.x * 0.22 + wN.x * 16.0 + uTime * 2.2) * cos(vWaterWorldPos.z * 0.22 + wN.z * 16.0 - uTime * 1.8);
vec3 wCityRefl = mix(vec3(1.0, 0.76, 0.42), vec3(0.95, 0.58, 0.32), wFoamNoise);
wBase += wCityRefl * wShoreGlowBand * wRipSparkle * wNight * (0.24 + 0.22 * wFres);
vec3 wHalfV = normalize(normalize(uSunDir) + wViewDir);
float wSpec = pow(max(dot(wN, wHalfV), 0.0), 110.0) * 0.62 + pow(max(dot(wN, wHalfV), 0.0), 22.0) * 0.09;
wBase += uSunColor * wSpec * (0.22 + 0.78 * uDayFactor);
diffuseColor.rgb = wBase;
diffuseColor.a = mix(0.76, 0.94, smoothstep(0.0, 0.35, wBathT));`
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(midX, waterY, midZ);
  waterMesh.receiveShadow = true;
  waterMesh.name = 'BayWater';
  group.add(waterMesh);

  /** `gray` 0 to 1 takes the blue out of the bay under a closed cloud cover. */
  function updateWater(elapsed, dayFactor, horizonColor = null, sunDir = null, sunColor = null, gray = 0, blow = 0) {
    waterUniforms.uBlow.value = blow;
    waterUniforms.uTime.value = elapsed;
    waterUniforms.uDayFactor.value = dayFactor;
    waterUniforms.uShallowColor.value.copy(cShallowDay).lerp(cShallowGray, gray).lerp(cShallowNight, 1 - dayFactor);
    waterUniforms.uDeepColor.value.copy(cDeepDay).lerp(cDeepGray, gray).lerp(cDeepNight, 1 - dayFactor);
    if (horizonColor) {
      waterUniforms.uSkyColor.value.copy(horizonColor);
    }
    if (sunDir) {
      waterUniforms.uSunDir.value.copy(sunDir);
    }
    if (sunColor) {
      waterUniforms.uSunColor.value.copy(sunColor).multiplyScalar(1 - gray * 0.85);
    }
    waterEdgeMat.color.copy(waterUniforms.uDeepColor.value).multiplyScalar(0.9);
    floorMat.color.copy(cFloorNight).lerp(cFloorDay, dayFactor);
    if (horizonColor) {
      floorMat.color.lerp(horizonColor, 0.45);
    }
  }

  return {
    group,
    terrainMesh,
    waterMesh,
    getElevation,
    updateWater,
  };
}

function createGroundPBRTextures() {
  const size = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size;
  dCanvas.height = size;
  const dCtx = dCanvas.getContext('2d');

  // High-luminance neutral base (~#e6e4de) multiplied by vertex colors
  dCtx.fillStyle = '#e6e4de';
  dCtx.fillRect(0, 0, size, size);

  const heightField = new Float32Array(size * size);
  const img = dCtx.getImageData(0, 0, size, size);
  const px = img.data;

  const hash2 = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  // Seamless periodic multi-octave organic noise (zero artificial square grid lines!)
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      const w1 = Math.sin(tx * 2 + Math.cos(ty * 2) * 0.8) * 0.5 + 0.5;
      const w2 = Math.cos(tx * 3 - ty * 5 + Math.sin(ty * 2) * 0.5) * 0.5 + 0.5;
      const w3 = Math.sin(tx * 7 + ty * 4) * 0.5 + 0.5;
      const w4 = Math.cos(tx * 13 - ty * 11) * 0.5 + 0.5;
      const w5 = Math.sin(tx * 23 + ty * 19) * 0.5 + 0.5;
      const grain = hash2(x, y);

      const hVal = w1 * 0.24 + w2 * 0.18 + w3 * 0.14 + w4 * 0.10 + w5 * 0.06 + grain * 0.28;
      const idx = y * size + x;
      heightField[idx] = hVal;

      const lum = 0.90 + (w1 - 0.5) * 0.09 + (w2 - 0.5) * 0.06 + (w3 - 0.5) * 0.04 + (w4 - 0.5) * 0.025 + (grain - 0.5) * 0.065;
      const o = idx * 4;
      px[o] = Math.max(0, Math.min(255, Math.round(234 * lum)));
      px[o + 1] = Math.max(0, Math.min(255, Math.round(231 * lum)));
      px[o + 2] = Math.max(0, Math.min(255, Math.round(224 * lum)));
      px[o + 3] = 255;
    }
  }
  dCtx.putImageData(img, 0, 0);

  // 3x3 Sobel tangent-space normal map (Linear)
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const npx = nImg.data;
  const sampleH = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];
  const strength = 2.0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1), t = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y), r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), b = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
      const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength;
      const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, nz);
      const o = (y * size + x) * 4;
      npx[o] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      npx[o + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      npx[o + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      npx[o + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const diffuseMap = new THREE.CanvasTexture(dCanvas);
  diffuseMap.wrapS = THREE.RepeatWrapping;
  diffuseMap.wrapT = THREE.RepeatWrapping;
  diffuseMap.repeat.set(27.5, 29.2);
  diffuseMap.anisotropy = 4;
  diffuseMap.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(27.5, 29.2);
  normalMap.anisotropy = 4;

  return { diffuseMap, normalMap };
}

function createGroundAOTexture(buildingsData) {
  const { width: width_m, depth: depth_m, minX, minZ } = MAP;
  const size = 1280;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const list = buildingsData?.buildings;
  if (list && list.length > 0) {
    const sx = size / width_m;
    const sz = size / depth_m;
    ctx.fillStyle = 'rgba(26, 29, 36, 0.24)';
    ctx.shadowColor = 'rgba(22, 26, 34, 0.34)';
    ctx.shadowBlur = 5.5;
    for (let i = 0; i < list.length; i++) {
      const pts = list[i].p;
      if (!pts || pts.length < 3) continue;
      ctx.beginPath();
      for (const ring of [pts, ...(list[i].i || [])]) {
        ctx.moveTo((ring[0][0] - minX) * sx, (ring[0][1] - minZ) * sz);
        for (let j = 1; j < ring.length; j++) {
          ctx.lineTo((ring[j][0] - minX) * sx, (ring[j][1] - minZ) * sz);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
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

function createShoreDistanceTexture(getElevation, roadsData) {
  const { width: width_m, depth: depth_m, minX, minZ } = MAP;
  const cols = 480;
  const rows = 546;
  const stepX = width_m / cols;
  const stepZ = depth_m / rows;
  const meterPerPx = 0.5 * (stepX + stepZ);

  // Rasterize land & pier polygons fast via offscreen 2D canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = cols;
  maskCanvas.height = rows;
  const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, cols, rows);

  // Land pixels from smoothed elevation
  const img = mctx.getImageData(0, 0, cols, rows);
  const mpx = img.data;
  for (let r = 0; r < rows; r++) {
    const z = ((r + 0.5) / rows) * depth_m + minZ;
    for (let c = 0; c < cols; c++) {
      const x = ((c + 0.5) / cols) * width_m + minX;
      if (getElevation(x, z) > 0.35) {
        const o = (r * cols + c) * 4;
        mpx[o] = 255;
        mpx[o + 1] = 255;
        mpx[o + 2] = 255;
      }
    }
  }
  mctx.putImageData(img, 0, 0);

  // Stamp all wooden pier polygons so foam hugs pier edges naturally
  mctx.fillStyle = '#ffffff';
  const sx = cols / width_m;
  const sz = rows / depth_m;
  for (const pier of roadsData?.piers || []) {
    const pts = pier.p;
    if (!pts || pts.length < 3) continue;
    mctx.beginPath();
    mctx.moveTo((pts[0][0] - minX) * sx, (pts[0][1] - minZ) * sz);
    for (let i = 1; i < pts.length; i++) {
      mctx.lineTo((pts[i][0] - minX) * sx, (pts[i][1] - minZ) * sz);
    }
    mctx.closePath();
    mctx.fill();
  }

  const finalMask = mctx.getImageData(0, 0, cols, rows).data;
  const dist = new Float32Array(cols * rows);
  const INF = 1e6;
  for (let i = 0; i < cols * rows; i++) {
    dist[i] = finalMask[i * 4] > 127 ? 0 : INF;
  }

  // 2-pass Chamfer Euclidean-approx distance transform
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

  const rgba = new Uint8Array(cols * rows * 4);
  for (let i = 0; i < cols * rows; i++) {
    const dm = dist[i] * meterPerPx;
    const o = i * 4;
    rgba[o] = Math.min(255, Math.max(0, Math.round((dm / 280.0) * 255)));
    rgba[o + 1] = Math.min(255, Math.max(0, Math.round((dm / 28.0) * 255)));
    rgba[o + 2] = 0;
    rgba[o + 3] = 255;
  }

  const tex = new THREE.DataTexture(rgba, cols, rows, THREE.RGBAFormat);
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
  const h = new Float32Array(size * size);
  const hash2 = (ix, iy, seed) => {
    const s = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const periodicNoise = (u, v, period, seed) => {
    const fx = u * period;
    const fy = v * period;
    const ix0 = Math.floor(fx);
    const iy0 = Math.floor(fy);
    const tx = fx - ix0;
    const ty = fy - iy0;
    const sx = tx * tx * (3.0 - 2.0 * tx);
    const sy = ty * ty * (3.0 - 2.0 * ty);
    const x0 = ((ix0 % period) + period) % period;
    const y0 = ((iy0 % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const n00 = hash2(x0, y0, seed);
    const n10 = hash2(x1, y0, seed);
    const n01 = hash2(x0, y1, seed);
    const n11 = hash2(x1, y1, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      h[y * size + x] =
        periodicNoise(u, v, 4, 11.3) * 0.42 +
        periodicNoise(u, v, 8, 29.7) * 0.28 +
        periodicNoise(u, v, 16, 47.1) * 0.18 +
        periodicNoise(u, v, 32, 71.9) * 0.12;
    }
  }
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const sAt = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const k = 2.8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sAt(x + 1, y) - sAt(x - 1, y)) * k;
      const dy = (sAt(x, y + 1) - sAt(x, y - 1)) * k;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, nz);
      const o = (y * size + x) * 4;
      px[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      px[o + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      px[o + 2] = Math.round(((nz * inv) * 0.5 + 0.5) * 255);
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
