import * as THREE from 'three';
import { QUALITY, prefersCalm } from './device.js';
import { createFogBank, morningFog } from './fog.js';
import { mergeStatic } from './batch.js';
import { SEASONS, APPEARANCES, inMap, latLonToXZ } from './config.js';
import { clipToSlab } from './spatial.js';
import { buildThemes } from './themes.js';
import { createLightning, createPrecipitation, createWetGround } from './weather.js';

// How strongly each surface takes the rain: [how much darker, how much it mirrors the sky]
const SOAKS = [
  [/^OSM(RoadsTier|JunctionHubs|BendPads|Crosswalks)|^FreewayDeck|^Lot/, 0.42, 1],
  [/^OSM(Sidewalks|Piers)|^AutoPierAprons|^FMarketIslandDecks/, 0.34, 0.75],
  [/^BuildingRoofs/, 0.26, 0.45],
  [/^TerrainMesh/, 0.26, 0.3],
  [/^OSMParkLawns/, 0.34, 0],
];

/**
 * Bright architectural daylight rig, OSM park lawns,
 * multi-clustered lush botanical trees (filtered clear of roads & buildings),
 * Karl the Fog cloud deck, live weather, dynamic shadows & attenuated night reflections.
 */
export function buildEnvironment(scene, renderer, parksData, getElevation, spatial = {}) {
  const { roadIndex = null, buildingIndex = null, ground = null, terrainMesh = null } = spatial;
  const group = new THREE.Group();
  group.name = 'EnvironmentGroup';

  // 1. Bright, airy museum-diorama lighting rig
  const hemiLight = new THREE.HemisphereLight(0xf2f8ff, 0x8f8a7c, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 2.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(QUALITY.shadowMap, QUALITY.shadowMap);
  const d = 1750;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 180;
  sunLight.shadow.camera.far = 6500;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0xaad0f0, 0.48);
  fillLight.position.set(-900, 600, -800);
  scene.add(fillLight);

  // Clean soft studio/atmospheric fog (synced dynamically with GLSL sky dome horizon)
  const fog = new THREE.FogExp2(0xd6e5ec, 0.00011);
  scene.fog = fog;
  scene.background = new THREE.Color(0xd6e5ec);

  const lightningDir = new THREE.Vector3(0, 0.2, -1);

  // Camera-locked Custom GLSL Atmospheric Sky Dome
  // (Zenith->horizon Rayleigh gradient, Mie sun halo, lunar glow, painterly FBM clouds, twinkling stars)
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(0x3d82c8) },
    uHorizonColor: { value: new THREE.Color(0xc8dfee) },
    uNadirColor: { value: new THREE.Color(0xbcd3e2) },
    uCloudLightColor: { value: new THREE.Color(0xfbfdff) },
    uCloudShadowColor: { value: new THREE.Color(0xcfdce8) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uTwilight: { value: 0.0 },
    uNight: { value: 0.0 },
    uCloudDensity: { value: 0.42 },
    uOvercast: { value: 0.0 },
    uFlash: { value: 0.0 },
    uFlashDir: { value: lightningDir },
    uTime: { value: 0.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
varying vec3 vSkyDir;
void main() {
  vSkyDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uNadirColor;
uniform vec3 uCloudLightColor;
uniform vec3 uCloudShadowColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTwilight;
uniform float uNight;
uniform float uCloudDensity;
uniform float uOvercast;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform float uTime;
varying vec3 vSkyDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vNoise(p);
    p = rot * p * 2.04 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vSkyDir);
  // Diorama-tuned horizon shift so elevated downward camera pitch still frames sky gradient & clouds
  float skyH = clamp((d.y + 0.14) / 0.72, 0.0, 1.0);

  // 1. Vertical zenith->horizon gradient + soft nadir mist
  vec3 col = mix(uHorizonColor, uZenithColor, pow(skyH, 0.62));
  if (d.y < -0.14) {
    col = mix(uHorizonColor, uNadirColor, smoothstep(-0.14, -0.45, d.y));
  }

  // 2. Solar Mie halo + crisp Sun Disc + warm twilight horizon glow
  vec3 sunDir = normalize(uSunDir);
  float sunCos = max(dot(d, sunDir), 0.0);
  float clearSky = 1.0 - uOvercast; // no sun, moon or stars through a closed cloud cover
  float dayVis = (1.0 - smoothstep(0.65, 0.96, uNight)) * clearSky;
  float horizonBand = pow(1.0 - skyH, 2.6);
  float mieGlow = pow(sunCos, 5.0) * (0.3 + uTwilight * 0.62) * (0.45 + 0.55 * horizonBand);
  float sunDisc = smoothstep(0.9968, 0.9988, sunCos);
  col += uSunColor * (mieGlow * dayVis + sunDisc * 1.15 * dayVis);
  col = mix(col, vec3(0.95, 0.56, 0.34), uTwilight * horizonBand * (0.32 + 0.68 * pow(sunCos, 2.0)) * 0.45);

  // 3. Soft Moon Disc + lunar glow opposite sun at night
  vec3 moonDir = normalize(vec3(-sunDir.x, max(0.24, -sunDir.y + 0.52), -sunDir.z));
  float moonCos = max(dot(d, moonDir), 0.0);
  float moonHalo = pow(moonCos, 16.0) * 0.16;
  float moonDisc = smoothstep(0.9978, 0.9991, moonCos);
  col += vec3(0.76, 0.85, 1.0) * (moonHalo + moonDisc * 0.85) * smoothstep(0.25, 0.85, uNight) * clearSky;

  // 4. Dual-sample painterly FBM clouds visible even from elevated diorama camera angles
  if (d.y > -0.10) {
    float cElev = max(0.03, d.y + 0.14);
    vec2 cloudUv = d.xz / (cElev + 0.18) * 1.55 + vec2(uTime * 0.012, uTime * 0.005);
    float n = fbm(cloudUv);
    float nShadow = fbm(cloudUv + vec2(0.08, -0.05));
    float thresh = mix(0.62, 0.30, clamp(uCloudDensity, 0.0, 1.0));
    float cloudMask = smoothstep(thresh, thresh + 0.22, n);
    cloudMask = mix(cloudMask, 0.6 + 0.4 * cloudMask, uOvercast);
    cloudMask *= smoothstep(-0.10, 0.04, d.y) * (1.0 - smoothstep(0.88, 1.0, d.y) * 0.2);

    float lightMix = clamp(0.55 + (n - nShadow) * 2.4, 0.0, 1.0);
    vec3 cloudBase = mix(uCloudShadowColor, uCloudLightColor, lightMix);
    vec3 cloudSunset = vec3(1.0, 0.74, 0.54);
    vec3 cloudNight = vec3(0.11, 0.16, 0.24);
    vec3 cloudCol = mix(cloudBase, cloudSunset, clamp(uTwilight * 0.55 + pow(sunCos, 3.0) * 0.18 * uTwilight, 0.0, 0.75));
    cloudCol = mix(cloudCol, cloudNight, uNight * 0.88);
    col = mix(col, cloudCol, cloudMask * mix(0.78, 0.26, uNight));
  }

  // 5. Subtle twinkling night starfield visible across the upper sky frame
  if (uNight > 0.15 && d.y > -0.04 && clearSky > 0.01) {
    vec2 starCell = floor((d.xz / (max(0.05, d.y + 0.22) + 0.25)) * 185.0);
    float r = hash21(starCell);
    if (r > 0.992) {
      float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + fract(r * 91.7) * 3.0) + r * 40.0);
      float elevFade = smoothstep(-0.04, 0.22, d.y);
      col += vec3(0.9, 0.94, 1.0) * twinkle * elevFade * smoothstep(0.15, 0.85, uNight) * 0.8 * clearSky;
    }
  }

  // 6. Lightning glows inside the clouds
  if (uFlash > 0.0) col += vec3(0.72, 0.8, 1.0) * uFlash * (0.1 + 0.5 * pow(max(dot(d, uFlashDir), 0.0), 4.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(12500, 36, 24), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  skyDome.name = 'AtmosphericSkyDome';
  scene.add(skyDome);

  // Sculpted 3D high-altitude stylized cumulus cloud clusters drifting slowly above the diorama
  const cumulusMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf8,
    roughness: 0.92,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });
  const cumulusPuffGeo = new THREE.IcosahedronGeometry(1, 1);
  const cumulusClusters = [];
  for (let i = 0; i < 10; i++) {
    const cluster = new THREE.Group();
    const puffs = 4 + (i % 2);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cumulusPuffGeo, cumulusMat);
      const px = (p - (puffs - 1) * 0.5) * 44;
      const py = Math.sin(p * 1.4 + i) * 14 + (p === 1 || p === 2 ? 12 : -4);
      const pz = Math.cos(p * 2.1 + i) * 20;
      const sx = 46 + ((i * 19 + p * 31) % 24);
      m.position.set(px, py, pz);
      m.scale.set(sx, sx * 0.48, sx * 0.68);
      cluster.add(m);
    }
    const cx = ((i * 733) % 4400) - 2200;
    const cz = ((i * 1091) % 3800) - 1900;
    const cy = 540 + (i % 5) * 34;
    cluster.position.set(cx, cy, cz);
    cluster.rotation.y = (i * 0.7) % Math.PI;
    mergeStatic(cluster);
    group.add(cluster);
    cumulusClusters.push({ cluster, speed: 9 + (i % 4) * 3.5 });
  }

  // Subtle PMREM environment reflection for glass skyscrapers
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xcde2f2);
  const envLight = new THREE.HemisphereLight(0xffffff, 0x6c8ca3, 1.4);
  envScene.add(envLight);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();

  // 2. OSM Parks as crisp draped green lawn patches + Lush Multi-Clustered Organic Trees
  const parkPos = [];
  const parkUV = [];
  const treeCoords = [];
  const hpFtnPt = latLonToXZ(37.792174, -122.412176);
  const usqPt = latLonToXZ(37.78793, -122.40751);
  const chPt = latLonToXZ(37.77919, -122.41924);
  const ghirPt = latLonToXZ(37.80587, -122.42290);
  const bathPt = latLonToXZ(37.80641, -122.42395);
  const fairmontPt = latLonToXZ(37.79240, -122.41012);
  const ccpCos = Math.cos(0.156);
  const ccpSin = Math.sin(0.156);
  const toCivicLocal = (x, z) => {
    const dx = x - chPt.x;
    const dz = z - chPt.z;
    return [dx * ccpCos - dz * ccpSin, dx * ccpSin + dz * ccpCos];
  };
  const isInsideCivicCustomPlaza = (x, z) => {
    const [lx, lz] = toCivicLocal(x, z);
    // Exact Civic Center Plaza (Goodlett..Larkin, McAllister..Grove)
    if (lx >= 75 && lx <= 212 && lz >= -98 && lz <= 98) return true;
    // Exact War Memorial Court (between Opera House & Veterans Bldg)
    if (lx >= -205 && lx <= -102 && lz >= -26 && lz <= 26) return true;
    // Exact Fulton Street Mall (Larkin..Hyde between Asian Art & Main Library)
    if (lx >= 222 && lx <= 365 && lz >= -28 && lz <= 38) return true;
    return false;
  };
  const isClearForTree = (x, z) => {
    if (roadIndex && roadIndex.isOnRoadAsphalt(x, z, 1.5)) return false;
    if (buildingIndex && buildingIndex.isInsideBuilding(x, z, 2.0)) return false;
    // Keep Huntington Park fountain, Union Square plaza, Fairmont block, SF City Hall, Civic Center Plaza, War Memorial Court, Fulton Mall, Ghirardelli & Bathhouse unobstructed
    if (Math.hypot(x - hpFtnPt.x, z - hpFtnPt.z) < 15.5) return false;
    if (Math.hypot(x - usqPt.x, z - usqPt.z) < 64.0) return false;
    if (Math.hypot(x - fairmontPt.x, z - fairmontPt.z) < 66.0) return false;
    if (Math.hypot(x - chPt.x, z - chPt.z) < 76.0) return false;
    if (isInsideCivicCustomPlaza(x, z)) return false;
    if (Math.hypot(x - ghirPt.x, z - ghirPt.z) < 54.0) return false;
    if (Math.hypot(x - bathPt.x, z - bathPt.z) < 34.0) return false;
    return true;
  };

  const SKIP_LAWN_NAMES = /Salesforce Park|Rooftop Park|Embarcadero Plaza|United Nations Plaza|Hallidie Plaza|Union Square|Civic Center Plaza|War Memorial Court|Fulton Plaza/i;
  const emitSubdividedTri = (ax, az, bx, bz, cxp, czp, isLandwardPark, depth) => {
    const ab = (bx - ax) ** 2 + (bz - az) ** 2;
    const bc = (cxp - bx) ** 2 + (czp - bz) ** 2;
    const ca = (ax - cxp) ** 2 + (az - czp) ** 2;
    // Subdivide long triangles on hills so OSMParkLawns conforms cleanly to TerrainMesh without flicker
    if (depth < 3 && Math.max(ab, bc, ca) > 26 * 26) {
      const mabx = (ax + bx) * 0.5, mabz = (az + bz) * 0.5;
      const mbcx = (bx + cxp) * 0.5, mbcz = (bz + czp) * 0.5;
      const mcax = (cxp + ax) * 0.5, mcaz = (czp + az) * 0.5;
      emitSubdividedTri(ax, az, mabx, mabz, mcax, mcaz, isLandwardPark, depth + 1);
      emitSubdividedTri(mabx, mabz, bx, bz, mbcx, mbcz, isLandwardPark, depth + 1);
      emitSubdividedTri(mcax, mcaz, mbcx, mbcz, cxp, czp, isLandwardPark, depth + 1);
      emitSubdividedTri(mabx, mabz, mbcx, mbcz, mcax, mcaz, isLandwardPark, depth + 1);
      return;
    }
    const triElev = getElevation((ax + bx + cxp) / 3, (az + bz + czp) / 3);
    if (triElev < 0.45) return;
    const ay = (isLandwardPark ? Math.max(1.2, getElevation(ax, az)) : getElevation(ax, az)) + 0.26;
    const by = (isLandwardPark ? Math.max(1.2, getElevation(bx, bz)) : getElevation(bx, bz)) + 0.26;
    const cyv = (isLandwardPark ? Math.max(1.2, getElevation(cxp, czp)) : getElevation(cxp, czp)) + 0.26;
    if (!isLandwardPark && (ay < 0.76 || by < 0.76 || cyv < 0.76)) return;
    const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
    if (ny >= 0) {
      parkPos.push(ax, ay, az, bx, by, bz, cxp, cyv, czp);
      parkUV.push(ax * 0.04, az * 0.04, bx * 0.04, bz * 0.04, cxp * 0.04, czp * 0.04);
    } else {
      parkPos.push(ax, ay, az, cxp, cyv, czp, bx, by, bz);
      parkUV.push(ax * 0.04, az * 0.04, cxp * 0.04, czp * 0.04, bx * 0.04, bz * 0.04);
    }
  };

  for (const park of parksData?.parks || []) {
    const rawPts = park.p;
    if (!rawPts || rawPts.length < 3) continue;
    if (park.n && SKIP_LAWN_NAMES.test(park.n)) continue;
    // Clip parks that reach the slab edge (Fort Mason, Lafayette Park, etc.) instead of dropping them
    const pts = clipToSlab(rawPts, 2);
    if (pts.length < 3) continue;
    let cx = 0;
    let cz = 0;
    let waterVerts = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
      if (getElevation(px, pz) < 0.5) waterVerts++;
    }
    cx /= pts.length;
    cz /= pts.length;
    const cy = getElevation(cx, cz);
    if (cy < 0.7 && waterVerts > pts.length * 0.5) continue;
    // Skip raw duplicate OSM park polygons underneath custom-draped Civic Center Plaza, War Memorial Court, Fulton Mall & Union Square
    if (isInsideCivicCustomPlaza(cx, cz)) continue;
    if (Math.hypot(cx - usqPt.x, cz - usqPt.z) < 30.0) continue;

    // Draped park lawn polygon (clipped cleanly at slab edge)
    if (waterVerts <= pts.length * 0.45) {
      let signedArea = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        signedArea += x1 * z2 - x2 * z1;
      }
      const ordered = signedArea > 0 ? pts.slice().reverse() : pts;
      const contour2D = ordered.map(([px, pz]) => new THREE.Vector2(px, -pz));
      const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
      const isLandwardPark = cy >= 1.2;
      for (let t = 0; t < tris.length; t++) {
        const [ia, ib, ic] = tris[t];
        emitSubdividedTri(
          ordered[ia][0], ordered[ia][1],
          ordered[ib][0], ordered[ib][1],
          ordered[ic][0], ordered[ic][1],
          isLandwardPark,
          0
        );
      }
    }

    // Dense organic clusters inside parks (filtered clear of roads & buildings)
    if (isClearForTree(cx, cz)) treeCoords.push([cx, cy, cz]);
    for (let i = 0; i < pts.length; i++) {
      const tx = pts[i][0] * 0.65 + cx * 0.35;
      const tz = pts[i][1] * 0.65 + cz * 0.35;
      const ty = getElevation(tx, tz);
      if (ty > 0.7 && isClearForTree(tx, tz)) treeCoords.push([tx, ty, tz]);
    }
  }

  let parkMat = null;
  let parkMesh = null;
  if (parkPos.length > 0) {
    const parkGeo = new THREE.BufferGeometry();
    parkGeo.setAttribute('position', new THREE.Float32BufferAttribute(parkPos, 3));
    parkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(parkUV, 2));
    parkGeo.computeVertexNormals();
    const parkLawnTex = createParkLawnTexture();
    parkMat = new THREE.MeshStandardMaterial({
      color: ground ? 0xffffff : SEASONS.spring.parkColor,
      map: parkLawnTex,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    parkMesh = new THREE.Mesh(parkGeo, parkMat);
    parkMesh.receiveShadow = true;
    parkMesh.name = 'OSMParkLawns';
    group.add(parkMesh);
  }

  // Lush hillside groves on Telegraph Hill, Russian Hill, Nob Hill (> 36 m, clear of roads/buildings)
  for (let i = 0; i < 650; i++) {
    const h1 = Math.sin(i * 78.233 + 1.7) * 43758.5453;
    const h2 = Math.sin(i * 19.193 + 9.3) * 23421.631;
    const u = h1 - Math.floor(h1);
    const v = h2 - Math.floor(h2);
    const x = (u - 0.5) * 3278;
    const z = (v - 0.5) * 3830;
    const y = getElevation(x, z);
    if (y > 36 && isClearForTree(x, z)) treeCoords.push([x, y, z]);
  }

  // Build multi-clustered organic tree geometry (3 overlapping puffs per tree!)
  const treeCount = Math.min(1800, treeCoords.length);
  const puffGeo = new THREE.DodecahedronGeometry(4.4, QUALITY.treeDetail);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });
  // 3 puffs per tree -> treeCount * 3 instances
  const canopyInst = new THREE.InstancedMesh(puffGeo, canopyMat, Math.max(1, treeCount * 3));
  canopyInst.name = 'ParkTreeCrowns'; // weather.js finds it by this name
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;

  const trunkGeo = new THREE.CylinderGeometry(0.55, 0.95, 4.4, 5);
  trunkGeo.translate(0, 2.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 0.95 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));

  const dummy = new THREE.Object3D();
  const treeSpecies = []; // 0..3 greens, 4 = flowering cherry/magnolia accent

  for (let i = 0; i < treeCount; i++) {
    const [tx, ty, tz] = treeCoords[i];
    const sc = 0.72 + ((i * 37) % 11) * 0.065;
    const rot = (i * 2.1) % (Math.PI * 2);

    dummy.position.set(tx, ty - 0.3, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const isBlossom = i % 9 === 0;
    const species = isBlossom ? 4 : i % 4;
    treeSpecies.push(species);

    // 3 organic crown clusters per tree
    const offsets = [
      [0, 7.2, 0, 1.05],
      [Math.cos(rot) * 2.4, 5.8, Math.sin(rot) * 2.4, 0.78],
      [-Math.cos(rot + 1.1) * 2.1, 6.2, -Math.sin(rot + 1.1) * 2.1, 0.72],
    ];
    for (let p = 0; p < 3; p++) {
      const [ox, oy, oz, ps] = offsets[p];
      dummy.position.set(tx + ox * sc, ty + oy * sc, tz + oz * sc);
      dummy.scale.set(sc * ps, sc * ps * 0.92, sc * ps);
      dummy.rotation.set(p * 0.6, rot + p, p * 0.4);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i * 3 + p, dummy.matrix);
    }
  }

  if (treeCount > 0) {
    group.add(canopyInst, trunkInst);
  }

  const tmpTreeCol = new THREE.Color();
  const tmpPuffCol = new THREE.Color();

  function applyTreePalette(themeObj) {
    const pal = themeObj.treePalette;
    for (let i = 0; i < treeCount; i++) {
      const sp = treeSpecies[i];
      tmpTreeCol.setHex(pal[sp]);
      for (let p = 0; p < 3; p++) {
        // Subtle brightness variation across canopy puffs
        tmpPuffCol.copy(tmpTreeCol).multiplyScalar(p === 0 ? 1.05 : p === 1 ? 0.94 : 0.88);
        canopyInst.setColorAt(i * 3 + p, tmpPuffCol);
      }
    }
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    if (ground) ground.setParkColor(themeObj.parkColor);
    else if (parkMat) parkMat.color.setHex(themeObj.parkColor);
  }
  applyTreePalette(APPEARANCES.normal);

  // 3. The fog bank that rolls in from the west
  const fogBank = createFogBank();
  group.add(fogBank.mesh);

  // Shared soft radial glow sprite texture for rain & glowing July 4th fireworks
  const softDotTex = createSoftDotTexture();

  // 4. Rain and snow around the camera, wet ground and lightning (weather.js)
  const precipitation = createPrecipitation();
  group.add(precipitation.mesh);
  const lightning = createLightning();

  // 5. Fireworks: six staggered bursts from two barges
  const fireworkShows = [];
  const NO_BURSTS = [];
  const bargeMat = new THREE.MeshStandardMaterial({ color: 0x2c343c, roughness: 0.75 });
  const bargeLightMat = new THREE.MeshBasicMaterial({ color: 0xffc842 });
  function addFireworks(name, barges, palette) {
    const show = new THREE.Group();
    show.name = name;
    show.visible = false;
    const bargeCoords = barges.map(([lat, lon]) => latLonToXZ(lat, lon)).map(({ x, z }) => [x, z]);
    for (const [bx, bz] of bargeCoords) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(34, 4.5, 16), bargeMat);
      hull.position.set(bx, 1.8, bz);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 6), bargeLightMat);
      beacon.position.set(bx, 5.2, bz);
      show.add(hull, beacon);
    }
    const fwBursts = [];
    for (let b = 0; b < 6; b++) {
      const pCount = 110;
      const basePos = new Float32Array(pCount * 3);
      const dirs = new Float32Array(pCount * 3);
      for (let k = 0; k < pCount; k++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = 75 + Math.random() * 55;
        dirs[k * 3] = Math.sin(ph) * Math.cos(th) * spd;
        dirs[k * 3 + 1] = Math.cos(ph) * spd;
        dirs[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
      const mat = new THREE.PointsMaterial({
        color: new THREE.Color(palette[b % palette.length]).multiplyScalar(1.6),
        map: softDotTex,
        size: 26.0,
        toneMapped: false, // light sources: the night exposure would dull them
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      show.add(pts);
      const [bx, bz] = bargeCoords[b % 2];
      fwBursts.push({
        pts,
        geo,
        mat,
        dirs,
        originX: bx + (Math.random() - 0.5) * 140,
        originY: 95 + (b % 3) * 32,
        originZ: bz + (Math.random() - 0.5) * 90,
        phase: b * 0.58,
        period: 3.5,
      });
    }
    group.add(show);
    fireworkShows.push({ show, fwBursts });
    return show;
  }
  // July 4: off Pier 39 and Aquatic Park. New Year: off the Ferry Building, at midnight in the Christmas theme
  const fireworksGroup = addFireworks('July4Fireworks', [[37.8114, -122.4099], [37.8111, -122.4185]], [0xff3b3b, 0xffffff, 0x3b8eff, 0xffd24c]);
  const newYearFireworks = addFireworks('NewYearFireworks', [[37.7988, -122.3903], [37.7962, -122.3885]], [0xffd24c, 0xffffff, 0xff5fa2, 0x5fe0ff, 0x9d7bff]);

  const themes = buildThemes({
    trees: treeCoords,
    roadsData: spatial.roadsData,
    heightAt: getElevation,
    isOnRoad: (x, z, pad = 0.55) => Boolean(roadIndex?.isOnRoadAsphalt(x, z, pad)),
    isBuilding: (x, z, pad = 0) => Boolean(buildingIndex?.isInsideBuilding(x, z, pad)),
    isOnPier: (x, z) => Boolean(spatial.pierIndex?.isOnPier(x, z)),
    obstacles: [
      ...(spatial.streetObstacles || []),
      ...(spatial.signals || []).map((s) => ({ x: s.x, z: s.z, r: 2.6 })),
      ...(spatial.islandAnchors || []).map((a) => ({ x: a.x, z: a.z, r: 4.5 })),
    ],
    dotTexture: softDotTex,
  });
  group.add(themes.group);

  scene.add(group);
  // Patch TerrainMesh and OSMParkLawns with the ground map BEFORE createWetGround() runs so weather layers on top
  if (ground) {
    if (terrainMesh) ground.patchMaterial(terrainMesh, false);
    if (parkMesh) ground.patchMaterial(parkMesh, true);
  }
  const wetGround = createWetGround(scene, SOAKS);

  let currentSeason = 'spring';
  let currentAppearance = 'normal';
  let useSeasonOverride = false;
  let liveWeather = null; // from readWeather() in weather.js
  const CALM_WIND = { x: 1, z: 0 };
  const falls = { kind: 'rain', strength: 0, amount: 0, wind: CALM_WIND };
  const look = { gloom: 0, cover: 0, haze: 1, lamps: 0, wet: 0, snow: 0, hail: 0, ice: 0, blow: 0 }; // eases towards the live weather
  const FAIR = { ...look };
  const soundCues = { theme: 'normal', night: 0, rain: 0, fog: 0, wind: 1, strike: null, bursts: [] };

  function setSeason(seasonKey) {
    if (!SEASONS[seasonKey]) return;
    currentSeason = seasonKey;
    useSeasonOverride = true;
    applyTreePalette(SEASONS[seasonKey]);
    fireworksGroup.visible = false;
    themes.set('normal');
  }

  function setAppearance(themeId) {
    if (!APPEARANCES[themeId]) return;
    currentAppearance = themeId;
    useSeasonOverride = false;
    const app = APPEARANCES[themeId];
    applyTreePalette(app);
    fireworksGroup.visible = Boolean(app.fireworks);
    themes.set(themeId);
  }

  function setLiveWeather(weather) {
    liveWeather = weather || null;
    // What falls keeps its kind while it fades out
    if (liveWeather?.falls) Object.assign(falls, { kind: liveWeather.falls, strength: liveWeather.fallStrength, wind: liveWeather.wind });
  }

  // Dedicated seasonal sky palettes (Spring, Golden, Winter Storm, Karl Fog)
  const SKY_PALETTES = {
    spring: {
      zenith: new THREE.Color(0x3d82c8),
      horizon: new THREE.Color(0xc8dfee),
      nadir: new THREE.Color(0xbcd3e2),
      cloudLight: new THREE.Color(0xfbfdff),
      cloudShadow: new THREE.Color(0xcfdce8),
      cumulus: new THREE.Color(0xfffdf8),
      cumulusOpacity: 0.72,
      cloudDensity: 0.42,
      hemiSky: new THREE.Color(0xf2f8ff),
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    golden: {
      zenith: new THREE.Color(0x3c6ca8),
      horizon: new THREE.Color(0xf2be88),
      nadir: new THREE.Color(0xe2ba92),
      cloudLight: new THREE.Color(0xfff0d4),
      cloudShadow: new THREE.Color(0xd89d72),
      cumulus: new THREE.Color(0xffe6c8),
      cumulusOpacity: 0.74,
      cloudDensity: 0.46,
      hemiSky: new THREE.Color(0xffeeda),
      sunWarmBias: 0.32,
      twilightFloor: 0.38,
    },
    winter: {
      zenith: new THREE.Color(0x3b4e63),
      horizon: new THREE.Color(0x8799aa),
      nadir: new THREE.Color(0x6d7f90),
      cloudLight: new THREE.Color(0xaec0cf),
      cloudShadow: new THREE.Color(0x536475),
      cumulus: new THREE.Color(0x8e9fae),
      cumulusOpacity: 0.82,
      cloudDensity: 0.88,
      hemiSky: new THREE.Color(0xb8ccde),
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    fog: {
      zenith: new THREE.Color(0x6d8aa6),
      horizon: new THREE.Color(0xc8d4dd),
      nadir: new THREE.Color(0xbac6d0),
      cloudLight: new THREE.Color(0xedf2f6),
      cloudShadow: new THREE.Color(0xaebcc8),
      cumulus: new THREE.Color(0xe8eef2),
      cumulusOpacity: 0.78,
      cloudDensity: 0.80,
      hemiSky: new THREE.Color(0xe2eaf0),
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
  };
  const cZenithTwilight = new THREE.Color(0x2a3f6e);
  const cHorizonTwilight = new THREE.Color(0xf29a68);
  const cZenithNight = new THREE.Color(0x070d1c);
  const cHorizonNight = new THREE.Color(0x16243a);
  const cNadirNight = new THREE.Color(0x0b1220);
  const cSunDay = new THREE.Color(0xfff8ec);
  const cSunWarm = new THREE.Color(0xff9c5c);
  const cSunGlowDay = new THREE.Color(0xfff1d6);
  const cSunGlowWarm = new THREE.Color(0xffd59a);
  const cMoon = new THREE.Color(0x88a8d8);
  const cCloudPeach = new THREE.Color(0xffccb0);
  const cCloudNight = new THREE.Color(0x222d40);
  // Closed cloud cover, from a bright overcast day to a storm
  const cGrayZenith = [new THREE.Color(0xa9b5bf), new THREE.Color(0x4a5561)];
  const cGrayHorizon = [new THREE.Color(0xd3d9dd), new THREE.Color(0x7d8892)];
  const cGrayHemi = new THREE.Color(0xdde4ea);
  const cWhite = new THREE.Color(0xffffff);
  const grayZenith = new THREE.Color();
  const grayHorizon = new THREE.Color();
  const grayMix = new THREE.Color();
  const tmpZenith = new THREE.Color();
  const tmpHorizon = new THREE.Color();
  const tmpNadir = new THREE.Color();
  const tmpSunDir = new THREE.Vector3();
  let lastShadowHalf = d;

  function updateEnvironment(hours, dt, focusTarget = null, cameraDist = 1400, cameraPos = null, elapsed = 0) {
    const s = SEASONS[currentSeason];
    const sunAngle = ((hours - 6.25) / 12.5) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const azimuth = ((hours - 6.25) / 12.5) * Math.PI - Math.PI / 2;

    const radius = 2900;
    const sx = Math.sin(azimuth) * Math.cos(Math.max(-0.2, sunElev * 0.9)) * radius;
    const sy = Math.max(180, Math.sin(Math.max(0.1, sunElev)) * radius);
    const sz = Math.cos(azimuth) * 1250 + 660;

    // Tighten shadow frustum dynamically around camera focus (snapped to texel grid to prevent shimmer)
    const halfSize = THREE.MathUtils.clamp(cameraDist * 0.95, 320, 3200);
    const texelSize = (halfSize * 2) / QUALITY.shadowMap;
    const rawTx = focusTarget ? focusTarget.x : 0;
    const rawTz = focusTarget ? focusTarget.z : 0;
    const tx = Math.round(rawTx / texelSize) * texelSize;
    const tz = Math.round(rawTz / texelSize) * texelSize;

    sunLight.target.position.set(tx, 0, tz);
    sunLight.position.set(tx + sx, sy, tz + sz);

    if (Math.abs(halfSize - lastShadowHalf) > 25) {
      lastShadowHalf = halfSize;
      sunLight.shadow.camera.left = -halfSize;
      sunLight.shadow.camera.right = halfSize;
      sunLight.shadow.camera.top = halfSize;
      sunLight.shadow.camera.bottom = -halfSize;
      sunLight.shadow.camera.updateProjectionMatrix();
    }

    const dayFactor = THREE.MathUtils.clamp((sunElev + 0.14) / 0.45, 0, 1);
    const nightFactor = 1 - dayFactor;
    const twilight = Math.exp(-Math.pow((sunElev - 0.04) * 5.0, 2));

    const activeTheme = useSeasonOverride ? SEASONS[currentSeason] : APPEARANCES[currentAppearance];
    let baseSky = useSeasonOverride
      ? (SKY_PALETTES[currentSeason] || SKY_PALETTES.spring)
      : {
          zenith: tmpZenith.setHex(activeTheme.sky.zenith).clone(),
          horizon: tmpHorizon.setHex(activeTheme.sky.horizon).clone(),
          nadir: tmpNadir.setHex(activeTheme.sky.nadir).clone(),
          cloudLight: new THREE.Color(activeTheme.sky.cloudLight),
          cloudShadow: new THREE.Color(activeTheme.sky.cloudShadow),
          cumulus: new THREE.Color(activeTheme.sky.cumulus),
          cumulusOpacity: activeTheme.sky.cumulusOpacity,
          cloudDensity: activeTheme.sky.cloudDensity,
          hemiSky: new THREE.Color(activeTheme.sky.hemiSky),
          sunWarmBias: activeTheme.sky.sunWarmBias,
          twilightFloor: activeTheme.sky.twilightFloor,
        };
    // The weather comes in over about two seconds
    const ease = (from, to) => (Math.abs(to - from) < 0.002 ? to : THREE.MathUtils.damp(from, to, 2, dt));
    const goal = liveWeather ?? FAIR;
    for (const key in look) look[key] = ease(look[key], goal[key]);
    const { gloom, cover } = look;
    if (cover > 0) {
      grayZenith.lerpColors(cGrayZenith[0], cGrayZenith[1], gloom);
      grayHorizon.lerpColors(cGrayHorizon[0], cGrayHorizon[1], gloom);
      baseSky = {
        zenith: baseSky.zenith.clone().lerp(grayZenith, cover),
        horizon: baseSky.horizon.clone().lerp(grayHorizon, cover),
        nadir: baseSky.nadir.clone().lerp(grayHorizon, cover),
        cloudLight: baseSky.cloudLight.clone().lerp(grayMix.copy(grayHorizon).lerp(cWhite, 0.12), cover),
        cloudShadow: baseSky.cloudShadow.clone().lerp(grayZenith, cover),
        cumulus: baseSky.cumulus.clone().lerp(grayHorizon, cover),
        cumulusOpacity: baseSky.cumulusOpacity,
        cloudDensity: baseSky.cloudDensity,
        hemiSky: baseSky.hemiSky.clone().lerp(cGrayHemi, cover),
        sunWarmBias: baseSky.sunWarmBias * (1 - cover),
        twilightFloor: baseSky.twilightFloor * (1 - cover),
      };
    }
    lightningDir.copy(lightning.dir);
    const flash = lightning.update(liveWeather?.kind === 'storm', dt);
    const isOvercast = liveWeather
      ? cover > 0.5
      : (useSeasonOverride ? (currentSeason === 'winter' || currentSeason === 'fog') : (currentAppearance === 'christmas'));
    const twilightAtten = (isOvercast ? 0.38 : 1.0) * (1 - cover * 0.6);

    if (dayFactor > 0.05) {
      const warmMix = Math.max(baseSky.sunWarmBias * dayFactor, twilight * 0.8);
      sunLight.color.copy(cSunDay).lerp(cSunWarm, warmMix);
      sunLight.intensity = (0.45 + dayFactor * 2.05) * activeTheme.sunIntensityMul * THREE.MathUtils.lerp(1, 0.24 - gloom * 0.14, cover);
    } else {
      sunLight.color.copy(cMoon);
      sunLight.intensity = 0.35 * (1 - cover * 0.6);
    }

    hemiLight.color.copy(baseSky.hemiSky);
    hemiLight.intensity = 0.3 + dayFactor * (isOvercast ? 0.76 : 0.82);
    // Under clouds the light comes from the whole sky instead of the sun. A flash lifts it for a moment
    hemiLight.intensity = hemiLight.intensity * (1 + cover * dayFactor * (0.48 - gloom * 0.3)) + flash * 0.8;
    fillLight.intensity = 0.48 * (1 - cover * (0.3 + gloom * 0.4));
    scene.environmentIntensity = (0.14 + dayFactor * 0.86) * (1 - cover * (0.14 + gloom * 0.16));

    // Synchronize GLSL Sky Dome, fog & background across time-of-day, appearance & live weather
    const effectiveTwilight = Math.max(twilight * twilightAtten, baseSky.twilightFloor * dayFactor);
    tmpZenith.copy(baseSky.zenith).lerp(cZenithTwilight, twilight * twilightAtten).lerp(cZenithNight, nightFactor * 0.96);
    tmpHorizon.copy(baseSky.horizon).lerp(cHorizonTwilight, twilight * twilightAtten).lerp(cHorizonNight, nightFactor * 0.95);
    tmpNadir.copy(baseSky.nadir).lerp(cNadirNight, nightFactor * 0.95);

    const cloudDens = liveWeather
      ? THREE.MathUtils.clamp(0.12 + liveWeather.cloudCover * 0.85, 0.1, 0.97)
      : baseSky.cloudDensity;
    const windFactor = liveWeather
      ? THREE.MathUtils.clamp(liveWeather.windMs / 4.47, 0.4, 3.2)
      : 1.0;

    tmpSunDir.set(sx, Math.sin(sunAngle) * radius, sz).normalize();
    skyUniforms.uZenithColor.value.copy(tmpZenith);
    skyUniforms.uHorizonColor.value.copy(tmpHorizon);
    skyUniforms.uNadirColor.value.copy(tmpNadir);
    skyUniforms.uCloudLightColor.value.copy(baseSky.cloudLight);
    skyUniforms.uCloudShadowColor.value.copy(baseSky.cloudShadow);
    skyUniforms.uSunDir.value.copy(tmpSunDir);
    skyUniforms.uSunColor.value.copy(cSunGlowDay).lerp(cSunGlowWarm, effectiveTwilight);
    skyUniforms.uTwilight.value = effectiveTwilight;
    skyUniforms.uNight.value = nightFactor;
    skyUniforms.uCloudDensity.value = cloudDens;
    skyUniforms.uOvercast.value = cover;
    skyUniforms.uFlash.value = flash;
    skyUniforms.uTime.value = elapsed * (0.6 + windFactor * 0.4);

    if (cameraPos) {
      skyDome.position.copy(cameraPos);
    }

    // Drift high-altitude sculpted cumulus clouds (speed scaled by live SF wind)
    cumulusMat.color.copy(baseSky.cumulus).lerp(cCloudPeach, twilight * twilightAtten * 0.65).lerp(cCloudNight, nightFactor * 0.85);
    const liveCumulusOp = liveWeather ? Math.max(0.18, liveWeather.cloudCover * 0.88) : baseSky.cumulusOpacity;
    cumulusMat.opacity = (0.35 + dayFactor * (liveCumulusOp - 0.35)) * (1 - nightFactor * 0.55) * (1 - cover);
    for (const item of cumulusClusters) {
      item.cluster.position.x += item.speed * windFactor * dt;
      if (item.cluster.position.x > 3300) item.cluster.position.x = -2400;
    }

    scene.background.copy(tmpHorizon);
    fog.color.copy(tmpHorizon);
    const effFogDensity = liveWeather
      ? Math.max(activeTheme.fogDensity, 0.00012 + liveWeather.fog * 0.0002)
      : activeTheme.fogDensity;
    // Ease the haze off when the camera is far back, so the whole slab stays clear
    const farEase = Math.min(1, 2600 / Math.max(1, cameraDist));
    fog.density = effFogDensity * (1 + (look.haze - 1) * farEase) * (0.78 + nightFactor * 0.24) * farEase;

    // Everyday has a foggy early morning. Live weather brings the bank in when it is foggy outside
    const fogAmount = liveWeather
      ? THREE.MathUtils.clamp((liveWeather.fog - 0.15) / 0.4, 0, 1)
      : currentAppearance === 'normal' && !useSeasonOverride ? morningFog(hours) : 0;
    fogBank.update(fogAmount, elapsed, dayFactor, tmpHorizon);

    // Without live weather only a theme's own rain falls: Christmas has a faint drizzle
    const themeRain = activeTheme.rainIntensity;
    if (liveWeather || falls.amount > 0.01) {
      falls.amount = ease(falls.amount, liveWeather?.falls ? 1 : 0);
      precipitation.update(falls.kind, falls.strength, falls.amount, falls.wind, dayFactor, dt, elapsed);
    } else {
      precipitation.update('drizzle', themeRain, 0.6, CALM_WIND, dayFactor, dt, elapsed);
    }
    const rainHeard = liveWeather ? (liveWeather.kind === 'snow' ? 0 : liveWeather.strength * (liveWeather.hail ? 1.3 : 1)) : themeRain;
    Object.assign(soundCues, { night: nightFactor, rain: rainHeard, fog: fogAmount, wind: windFactor, strike: lightning.strike });
    wetGround.update(look, tmpHorizon, elapsed);

    themes.update(prefersCalm ? 0 : elapsed, nightFactor);

    newYearFireworks.visible = currentAppearance === 'christmas' && !useSeasonOverride && (hours >= 23.5 || hours < 0.5);
    for (const { show, fwBursts } of fireworkShows) {
      if (!show.visible) continue;
      for (const fw of fwBursts) {
        const localT = ((prefersCalm ? 1.1 : elapsed) + fw.phase) % fw.period;
        const life = localT / fw.period;
        fw.age = localT;
        const arr = fw.geo.attributes.position.array;
        const expand = Math.pow(life, 0.55) * 1.65;
        const grav = 0.5 * 46 * localT * localT;
        for (let k = 0; k < fw.dirs.length; k += 3) {
          arr[k] = fw.originX + fw.dirs[k] * expand;
          arr[k + 1] = fw.originY + fw.dirs[k + 1] * expand - grav;
          arr[k + 2] = fw.originZ + fw.dirs[k + 2] * expand;
        }
        fw.geo.attributes.position.needsUpdate = true;
        fw.mat.opacity = Math.max(0, (1.0 - life * life) * (life < 0.08 ? life / 0.08 : 1.0));
      }
    }

    // How gray the bay is, and how bright lamps and lit windows are: a dark day turns some on
    return { blow: look.blow, gray: cover * (0.55 + gloom * 0.45), lamps: Math.max(nightFactor, look.lamps), dayFactor, nightFactor, horizonColor: tmpHorizon, windFactor, sunDir: tmpSunDir, sunColor: sunLight.color };
  }

  /** What can be heard right now, for sound.js. A season view shows no holiday, so it has no holiday sounds. */
  function getSoundCues() {
    const showing = fireworkShows.find(({ show }) => show.visible);
    return Object.assign(soundCues, {
      theme: useSeasonOverride ? 'normal' : currentAppearance,
      bursts: showing ? showing.fwBursts : NO_BURSTS,
      flights: undefined,
      ships: undefined,
    }, themes.getSounds());
  }

  return { setSeason, setAppearance, setLiveWeather, updateEnvironment, getSoundCues };
}

function createSoftDotTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.5, 'rgba(240,246,252,0.28)');
  grad.addColorStop(1, 'rgba(240,246,252,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function createParkLawnTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // High-luminance grass base so season parkColor tints cleanly
  ctx.fillStyle = '#e5ecd8';
  ctx.fillRect(0, 0, size, size);

  // Subtle mown lawn stripes
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(40,68,28,0.07)';
    ctx.fillRect(i * (size / 8), 0, size / 8, size);
  }

  // Organic turf stippling
  for (let i = 0; i < 3200; i++) {
    const h1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 7.1) * 23421.631;
    const h3 = Math.sin(i * 39.425 + 4.9) * 19532.113;
    const x = (h1 - Math.floor(h1)) * size;
    const y = (h2 - Math.floor(h2)) * size;
    const t = h3 - Math.floor(h3);
    ctx.fillStyle = t > 0.5 ? 'rgba(255,255,238,0.14)' : 'rgba(34,58,24,0.16)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
