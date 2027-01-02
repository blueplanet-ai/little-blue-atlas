import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY, isLite, prefersCalm } from './device.js';
import { createLightning, createPrecipitation, createWetGround } from './weather.js';
import { mergeStatic } from './batch.js';
import { createSheet, layPolygon } from './streets.js';
import { buildThemes } from './themes.js';
import { APPEARANCES, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

// What gets wet or white in weather: [mesh or material names, how much darker, how much it mirrors the sky, how white in snow]
const SOAKS = [
  [/^Sydney(Asphalt|Cobbles)|^HarbourBridgeApproachAsphalt|^SydneyRoadBridges|^SydneyRaisedAsphalt|^CircularQuayAsphalt/, 0.42, 1],
  [/^HarbourBridgeDeckAsphalt/, 0.42, 1],
  [/^SydneyPavements|^SydneyFootbridges|^TimberWharves|^ConcreteWharves|^CircularQuayWharves|^TheRocksApron/, 0.34, 0.75],
  [/^SydneyRoadMarkings|^HarbourBridgeApproachLines/, 0.2, 0.6],
  [/^BuildingRoofsMembrane|^RoofKit/, 0.26, 0.45],
  [/^BuildingRoofsTile/, 0.24, 0.2, 0.6],
  [/^LandmarkRoof/, 0.24, 0.2, 0.8],
  [/^TerrainMesh|^SydneyGardenPaths/, 0.26, 0.3],
  [/^OSMParkLawns/, 0.34, 0],
];

/**
 * Sydney Harbour daylight rig, OSM parks, 3 evergreen Australian tree species
 * (Moreton Bay figs, silvery-green eucalypts, palms around Farm Cove & Circular Quay),
 * live/simulated weather, and New Year's Eve fireworks over the Harbour Bridge.
 *
 * Southern-hemisphere sun: rises east (+x), passes NORTH (-z) at noon, sets west (-x),
 * so noon shadows point SOUTH (+z). December is summer (no snow, no bare trees).
 */
export function buildEnvironment(scene, renderer, parksData, getElevation, spatial = {}) {
  const { roadIndex = null, pathIndex = null, buildingIndex = null, basins = [], isBuilt = () => false } = spatial;
  const group = new THREE.Group();
  group.name = 'EnvironmentGroup';

  // 1. Lighting rig: northern sun key + soft southern sky bounce fill
  const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x9c917d, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 2.25);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(QUALITY.shadowMap, QUALITY.shadowMap);
  const d = 2200;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 180;
  sunLight.shadow.camera.far = 5600;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Fill light from the south (+z) to lift shadowed south-facing facades
  const fillLight = new THREE.DirectionalLight(0xaad0f0, 0.50);
  fillLight.position.set(-900, 620, 1200);
  scene.add(fillLight);

  const fog = new THREE.FogExp2(0xc2dced, 0.00009);
  scene.fog = fog;
  scene.background = new THREE.Color(0xc2dced);

  const lightningDir = new THREE.Vector3(0, 0.2, -1);

  // Camera-locked Atmospheric Sky Dome (sun in northern sky at noon)
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(0x2e76c4) },
    uHorizonColor: { value: new THREE.Color(0xc2dced) },
    uNadirColor: { value: new THREE.Color(0xb4cfe0) },
    uCloudLightColor: { value: new THREE.Color(0xfcfdff) },
    uCloudShadowColor: { value: new THREE.Color(0xc9d9e8) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uTwilight: { value: 0.0 },
    uNight: { value: 0.0 },
    uCloudDensity: { value: 0.34 },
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
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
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
  float skyH = clamp((d.y + 0.14) / 0.72, 0.0, 1.0);
  vec3 col = mix(uHorizonColor, uZenithColor, pow(skyH, 0.62));
  if (d.y < -0.14) col = mix(uHorizonColor, uNadirColor, smoothstep(-0.14, -0.45, d.y));

  vec3 sunDir = normalize(uSunDir);
  float sunCos = max(dot(d, sunDir), 0.0);
  float clearSky = 1.0 - uOvercast; // no sun, moon or stars through a closed cloud cover
  float dayVis = (1.0 - smoothstep(0.65, 0.96, uNight)) * clearSky;
  float horizonBand = pow(1.0 - skyH, 2.6);
  float mieGlow = pow(sunCos, 5.0) * (0.3 + uTwilight * 0.62) * (0.45 + 0.55 * horizonBand);
  float sunDisc = smoothstep(0.9968, 0.9988, sunCos);
  col += uSunColor * (mieGlow * dayVis + sunDisc * 1.15 * dayVis);
  col = mix(col, vec3(0.95, 0.56, 0.34), uTwilight * horizonBand * (0.32 + 0.68 * pow(sunCos, 2.0)) * 0.45);

  // Opposite moon in northern-western/eastern sky
  vec3 moonDir = normalize(vec3(-sunDir.x, max(0.26, -sunDir.y + 0.52), -abs(sunDir.z) * 0.65 - 0.15));
  float moonCos = max(dot(d, moonDir), 0.0);
  col += vec3(0.76, 0.85, 1.0) * (pow(moonCos, 16.0) * 0.16 + smoothstep(0.9978, 0.9991, moonCos) * 0.85) * smoothstep(0.25, 0.85, uNight) * clearSky;

  if (d.y > -0.10) {
    float cElev = max(0.03, d.y + 0.14);
    vec2 cloudUv = d.xz / (cElev + 0.18) * 1.55 + vec2(uTime * 0.012, uTime * 0.005);
    float n = fbm(cloudUv);
    float nShadow = fbm(cloudUv + vec2(0.08, -0.05));
    float thresh = mix(0.62, 0.30, clamp(uCloudDensity, 0.0, 1.0));
    float cloudMask = smoothstep(thresh, thresh + 0.22, n);
    cloudMask = mix(cloudMask, 0.6 + 0.4 * cloudMask, uOvercast);
    cloudMask *= smoothstep(-0.10, 0.04, d.y) * (1.0 - smoothstep(0.88, 1.0, d.y) * 0.2);
    vec3 cloudBase = mix(uCloudShadowColor, uCloudLightColor, clamp(0.55 + (n - nShadow) * 2.4, 0.0, 1.0));
    vec3 cloudCol = mix(cloudBase, vec3(1.0, 0.74, 0.54), clamp(uTwilight * 0.55 + pow(sunCos, 3.0) * 0.18 * uTwilight, 0.0, 0.75));
    cloudCol = mix(cloudCol, vec3(0.09, 0.14, 0.22), uNight * 0.88);
    col = mix(col, cloudCol, cloudMask * mix(0.76, 0.24, uNight));
  }

  if (uNight > 0.15 && d.y > -0.04 && clearSky > 0.01) {
    vec2 starCell = floor((d.xz / (max(0.05, d.y + 0.22) + 0.25)) * 185.0);
    float r = hash21(starCell);
    if (r > 0.992) {
      float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + fract(r * 91.7) * 3.0) + r * 40.0);
      col += vec3(0.9, 0.94, 1.0) * twinkle * smoothstep(-0.04, 0.22, d.y) * smoothstep(0.15, 0.85, uNight) * 0.8 * clearSky;
    }
  }

  // Lightning glows inside the clouds
  if (uFlash > 0.0) col += vec3(0.72, 0.8, 1.0) * uFlash * (0.1 + 0.5 * pow(max(dot(d, uFlashDir), 0.0), 4.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(14000, 32, 20), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  skyDome.name = 'AtmosphericSkyDome';
  scene.add(skyDome);

  // Sculpted cumulus clouds
  const cumulusMat = new THREE.MeshStandardMaterial({
    color: 0xfffef9,
    roughness: 0.92,
    metalness: 0.0,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    fog: false,
  });
  const cumulusPuffGeo = new THREE.IcosahedronGeometry(1, 1);
  const cumulusClusters = [];
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'CumulusClouds';
  for (let i = 0; i < 8; i++) {
    const cluster = new THREE.Group();
    const puffs = 4 + (i % 2);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cumulusPuffGeo, cumulusMat);
      const px = (p - (puffs - 1) * 0.5) * 48;
      const py = Math.sin(p * 1.4 + i) * 12 + (p === 1 || p === 2 ? 12 : -4);
      const pz = Math.cos(p * 2.1 + i) * 18;
      const sx = 46 + ((i * 19 + p * 31) % 24);
      m.position.set(px, py, pz);
      m.scale.set(sx, sx * 0.42, sx * 0.62);
      cluster.add(m);
    }
    const ang = (i / 8) * Math.PI * 2 + 0.35;
    const rad = 1850 + (i % 3) * 260;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const cy = 980 + (i % 4) * 65;
    cluster.position.set(cx, cy, cz);
    cluster.rotation.y = (i * 0.7) % Math.PI;
    mergeStatic(cluster);
    cloudGroup.add(cluster);
    cumulusClusters.push({ cluster, speed: 6 + (i % 4) * 2.5 });
  }
  group.add(cloudGroup);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xc8e4f6);
  envScene.add(new THREE.HemisphereLight(0xffffff, 0x5c859e, 1.4));
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();

  // 2. OSM Parks & Gardens (Royal Botanic Garden, Hyde Park, The Domain, Barangaroo Reserve, Bradfield Park)
  const maxParkX = WORLD_WIDTH / 2 - 2.0;
  const maxParkZ = WORLD_DEPTH / 2 - 2.0;
  const lawns = createSheet();
  for (const park of parksData?.parks || []) {
    const rawPts = park.p;
    if (!rawPts || rawPts.length < 3) continue;
    const pts = rawPts.map(([x, z]) => [
      Math.max(-maxParkX, Math.min(maxParkX, x)),
      Math.max(-maxParkZ, Math.min(maxParkZ, z)),
    ]);
    const landCount = pts.reduce((acc, [x, z]) => acc + (getElevation(x, z) > 0.8 ? 1 : 0), 0);
    if (landCount / pts.length < 0.25) continue;
    const holes = (park.i || []).map((ring) => ring.map(([x, z]) => [
      Math.max(-maxParkX, Math.min(maxParkX, x)),
      Math.max(-maxParkZ, Math.min(maxParkZ, z)),
    ]));
    layPolygon(lawns, pts, holes, (x, z) => {
      const e = getElevation(x, z);
      return e > 0.8 ? e + 0.14 : -1.8;
    });
  }
  const parkMat = new THREE.MeshStandardMaterial({
    color: APPEARANCES.normal.parkColor,
    map: createParkLawnTexture(),
    roughness: 0.92,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  group.add(lawns.mesh('OSMParkLawns', parkMat, 25));

  // 3. Evergreen Australian trees: Moreton Bay figs, eucalypts & palms (kept clear of ponds/basins)
  const botanicPt = latLonToXZ(-33.8640, 151.2169);
  const cqPt = latLonToXZ(-33.8615, 151.2108);
  const figSpots = [];
  const eucSpots = [];
  const palmSpots = [];
  const taken = new Set();

  const pointInRing = (x, z, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  };
  const segDist = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };
  const isInBasin = (x, z, pad = 2.5) => {
    for (let i = 0; i < basins.length; i++) {
      const bs = basins[i];
      const ring = bs?.o;
      if (!ring || ring.length < 3) continue;
      if (pointInRing(x, z, ring)) {
        let onIsland = false;
        const holes = bs.i || [];
        for (let h = 0; h < holes.length; h++) {
          if (holes[h].length >= 3 && pointInRing(x, z, holes[h])) { onIsland = true; break; }
        }
        if (!onIsland) return true;
      }
      if (pad > 0) {
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (segDist(x, z, a[0], a[1], b[0], b[1]) <= pad) return true;
        }
      }
    }
    return false;
  };
  const moveOutOfBasin = (x, z) => {
    for (const r of [6, 10, 14, 18, 24]) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (Math.abs(nx) > maxParkX - 4 || Math.abs(nz) > maxParkZ - 4) continue;
        if (isInBasin(nx, nz, 2.5)) continue;
        if (getElevation(nx, nz) < 1.8) continue;
        if (roadIndex && roadIndex.isOnRoadAsphalt(nx, nz, 2.0)) continue;
        if (pathIndex && pathIndex.isOnRoadAsphalt(nx, nz, 1.2)) continue;
        if (buildingIndex && buildingIndex.isInsideBuilding(nx, nz, 2)) continue;
        if (isBuilt(nx, nz)) continue;
        return [nx, nz];
      }
    }
    return null;
  };

  for (const [mx, mz] of parksData?.trees || []) {
    if (Math.abs(mx) > maxParkX - 4 || Math.abs(mz) > maxParkZ - 4) continue;
    const beside = pathIndex ? pathIndex.moveToKerb(mx, mz, 1.2) || [mx, mz] : [mx, mz];
    const spot = roadIndex ? roadIndex.moveToKerb(...beside, 2.2) : beside;
    if (!spot) continue;
    let [tx, tz] = spot;
    if (isInBasin(tx, tz, 2.5)) {
      const moved = moveOutOfBasin(tx, tz);
      if (!moved) continue;
      [tx, tz] = moved;
    }
    const key = `${Math.round(tx / 5)},${Math.round(tz / 5)}`;
    if (taken.has(key)) continue;
    const ty = getElevation(tx, tz);
    if (ty < 1.8) continue;
    if (buildingIndex && buildingIndex.isInsideBuilding(tx, tz, 2)) continue;
    if (isBuilt(tx, tz)) continue;
    taken.add(key);

    const nearWaterfront = Math.hypot(tx - botanicPt.x, tz - botanicPt.z) < 340 || Math.hypot(tx - cqPt.x, tz - cqPt.z) < 220;
    const h = Math.abs(Math.sin(tx * 12.9898 + tz * 78.233) * 43758.5453) % 1;
    if (nearWaterfront && h < 0.28) {
      palmSpots.push([tx, ty, tz]);
    } else if (h < 0.56) {
      figSpots.push([tx, ty, tz]);
    } else {
      eucSpots.push([tx, ty, tz]);
    }
  }

  const paintShade = (rawGeo, shade) => {
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    cols.fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  };

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5642, roughness: 0.94 });
  const eucTrunkMat = new THREE.MeshStandardMaterial({ color: 0x9c9282, roughness: 0.92 });
  const figCanopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const eucCanopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.84, metalness: 0.02 });
  const palmCanopyMat = new THREE.MeshStandardMaterial({ color: 0x457c3b, roughness: 0.82, side: THREE.DoubleSide });

  const dummy = new THREE.Object3D();
  const tmpTreeCol = new THREE.Color();

  // Species A: Broad spreading Moreton Bay Fig
  const figLobe1 = (isLite ? new THREE.OctahedronGeometry(4.6, 0) : new THREE.SphereGeometry(4.6, 5, 3)).scale(1.25, 0.72, 1.25).translate(0, 6.2, 0);
  const figLobe2 = new THREE.OctahedronGeometry(3.6, 0).scale(1.1, 0.65, 1.0).translate(2.5, 5.2, 1.2);
  const figLobe3 = new THREE.OctahedronGeometry(3.3, 0).scale(1.05, 0.62, 1.1).translate(-2.2, 5.0, -1.0);
  const figCanopyGeo = mergeGeometries([paintShade(figLobe1, 1.02), paintShade(figLobe2, 0.90), paintShade(figLobe3, 0.86)], false);
  figLobe1.dispose(); figLobe2.dispose(); figLobe3.dispose();
  const figTrunkGeo = new THREE.CylinderGeometry(0.55, 1.15, 4.2, 5, 1, true).translate(0, 2.1, 0);
  const figCanopyInst = new THREE.InstancedMesh(figCanopyGeo, figCanopyMat, Math.max(1, figSpots.length));
  const figTrunkInst = new THREE.InstancedMesh(figTrunkGeo, trunkMat, Math.max(1, figSpots.length));
  figCanopyInst.name = 'FigTreeCrowns';
  figCanopyInst.castShadow = !isLite; figCanopyInst.receiveShadow = true;
  for (let i = 0; i < figSpots.length; i++) {
    const [tx, ty, tz] = figSpots[i];
    const sc = 0.78 + ((i * 37) % 11) / 22;
    dummy.position.set(tx, ty - 0.2, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, (i * 2.1) % (Math.PI * 2), 0);
    dummy.updateMatrix();
    figCanopyInst.setMatrixAt(i, dummy.matrix);
    figTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  if (figSpots.length > 0) group.add(figCanopyInst, figTrunkInst);

  // Species B: Slender silvery-green Eucalypt (tall open gum crown)
  const eucLobe1 = new THREE.OctahedronGeometry(2.9, 0).scale(1.0, 1.18, 0.95).translate(0, 9.8, 0);
  const eucLobe2 = new THREE.OctahedronGeometry(2.2, 0).scale(1.1, 0.95, 1.0).translate(1.4, 8.2, -0.8);
  const eucCanopyGeo = mergeGeometries([paintShade(eucLobe1, 1.05), paintShade(eucLobe2, 0.92)], false);
  eucLobe1.dispose(); eucLobe2.dispose();
  const eucTrunkGeo = new THREE.CylinderGeometry(0.28, 0.52, 7.6, 4, 1, true).translate(0, 3.8, 0);
  const eucCanopyInst = new THREE.InstancedMesh(eucCanopyGeo, eucCanopyMat, Math.max(1, eucSpots.length));
  const eucTrunkInst = new THREE.InstancedMesh(eucTrunkGeo, eucTrunkMat, Math.max(1, eucSpots.length));
  eucCanopyInst.name = 'EucalyptTreeCrowns';
  eucCanopyInst.castShadow = !isLite; eucCanopyInst.receiveShadow = true;
  for (let i = 0; i < eucSpots.length; i++) {
    const [tx, ty, tz] = eucSpots[i];
    const sc = 0.78 + ((i * 29) % 13) / 26;
    dummy.position.set(tx, ty - 0.2, tz);
    dummy.scale.set(sc, sc * (0.95 + (i % 4) * 0.08), sc);
    dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), 0);
    dummy.updateMatrix();
    eucCanopyInst.setMatrixAt(i, dummy.matrix);
    eucTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  if (eucSpots.length > 0) group.add(eucCanopyInst, eucTrunkInst);

  // Species C: Coastal Palm (curved trunk + arched fronds around Farm Cove & Circular Quay)
  const palmParts = [];
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2;
    const frond = new THREE.PlaneGeometry(1.15, 4.4, 1, 2);
    const p = frond.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const ly = Math.max(0, p.getY(k) + 2.2);
      p.setZ(k, -Math.pow(ly / 4.4, 1.8) * 1.8);
      p.setY(k, ly * 0.55);
    }
    frond.rotateX(Math.PI * 0.48);
    frond.rotateY(a);
    frond.translate(0, 8.2, 0);
    frond.computeVertexNormals();
    palmParts.push(frond.index ? frond.toNonIndexed() : frond);
  }
  const palmFrondGeo = mergeGeometries(palmParts, false);
  palmParts.forEach((p) => p.dispose());
  const palmTrunkGeo = new THREE.CylinderGeometry(0.20, 0.38, 8.4, 5, 1, true).translate(0, 4.2, 0);
  const palmFrondInst = new THREE.InstancedMesh(palmFrondGeo, palmCanopyMat, Math.max(1, palmSpots.length));
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, eucTrunkMat, Math.max(1, palmSpots.length));
  palmFrondInst.name = 'PalmTreeCrowns';
  for (let i = 0; i < palmSpots.length; i++) {
    const [tx, ty, tz] = palmSpots[i];
    const sc = 0.8 + ((i * 19) % 9) / 22;
    dummy.position.set(tx, ty - 0.15, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, (i * 2.3) % (Math.PI * 2), 0);
    dummy.updateMatrix();
    palmFrondInst.setMatrixAt(i, dummy.matrix);
    palmTrunkInst.setMatrixAt(i, dummy.matrix);
  }
  if (palmSpots.length > 0) group.add(palmFrondInst, palmTrunkInst);

  function applyTreePalette(themeObj) {
    const pal = themeObj.treePalette;
    for (let i = 0; i < figSpots.length; i++) {
      tmpTreeCol.setHex(pal[i % 3 === 0 ? 2 : 0]);
      figCanopyInst.setColorAt(i, tmpTreeCol);
    }
    if (figCanopyInst.instanceColor) figCanopyInst.instanceColor.needsUpdate = true;
    for (let i = 0; i < eucSpots.length; i++) {
      tmpTreeCol.setHex(pal[i % 2 === 0 ? 1 : 3]);
      eucCanopyInst.setColorAt(i, tmpTreeCol);
    }
    if (eucCanopyInst.instanceColor) eucCanopyInst.instanceColor.needsUpdate = true;
    palmCanopyMat.color.setHex(pal[2]);
    parkMat.color.setHex(themeObj.parkColor);
  }
  applyTreePalette(APPEARANCES.normal);

  // 4. Shared weather precipitation & lightning (rain, drizzle, hail, snow, blizzard, blowing leaves)
  const lightning = createLightning();
  const precipitation = createPrecipitation();
  group.add(precipitation.mesh);

  // Harbour mist (live/simulated fog weather)
  const softDotTex = createSoftPuffTexture();
  const mistMat = new THREE.SpriteMaterial({ map: softDotTex, color: 0xf2f6fa, transparent: true, opacity: 0.0, depthWrite: false });
  const mistGroup = new THREE.Group();
  const mistSprites = [];
  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Sprite(mistMat);
    sp.position.set(((i * 389) % 2800) - 1400, 62 + (i % 4) * 20, ((i * 541) % 2800) - 1400);
    const scale = 360 + (i % 4) * 120;
    sp.scale.set(scale, scale * 0.36, 1);
    mistGroup.add(sp);
    mistSprites.push({ sp, speed: 9 + (i % 4) * 3.0 });
  }
  group.add(mistGroup);

  // Themes module (Vivid projections, Boxing Day yachts, NYE fireworks & flotilla)
  const themes = buildThemes({
    trees: [...figSpots, ...eucSpots],
    heightAt: getElevation,
    isOnRoad: (x, z, pad) => Boolean(roadIndex?.isOnRoadAsphalt(x, z, pad)),
    isBuilding: (x, z) => Boolean(buildingIndex?.isInsideBuilding(x, z, 0)),
    dotTexture: softDotTex,
  });
  group.add(themes.group);
  scene.add(group);

  const wetGround = createWetGround(scene, SOAKS);

  let currentAppearance = 'normal';
  let liveWeather = null; // from readWeather() in weather.js
  const falls = { kind: 'rain', strength: 0, amount: 0, wind: { x: 1, z: 0 } };
  const look = { gloom: 0, cover: 0, haze: 1, lamps: 0, wet: 0, snow: 0, hail: 0, ice: 0, blow: 0 };
  const FAIR = { ...look };
  let mist = 0;
  const soundCues = { theme: 'normal', night: 0, rain: 0, fog: 0, wind: 1, strike: lightning.strike, bursts: [] };
  const NO_BURSTS = [];

  function setAppearance(themeId) {
    if (!APPEARANCES[themeId]) return;
    currentAppearance = themeId;
    const app = APPEARANCES[themeId];
    applyTreePalette(app);
    themes.set(themeId);
  }

  function setLiveWeather(weather) {
    liveWeather = weather || null;
    // What falls keeps its kind while it fades out
    if (liveWeather?.falls) Object.assign(falls, { kind: liveWeather.falls, strength: liveWeather.fallStrength, wind: liveWeather.wind });
  }

  const cZenithTwilight = new THREE.Color(0x283e6e);
  const cHorizonTwilight = new THREE.Color(0xf29a68);
  const cZenithNight = new THREE.Color(0x060d1c);
  const cHorizonNight = new THREE.Color(0x14243a);
  const cNadirNight = new THREE.Color(0x0a1322);
  const cSunDay = new THREE.Color(0xfff9ee);
  const cSunWarm = new THREE.Color(0xff9c5c);
  const cSunGlowDay = new THREE.Color(0xfff2d8);
  const cSunGlowWarm = new THREE.Color(0xffd59a);
  const cMoon = new THREE.Color(0x88a8d8);
  const cCloudPeach = new THREE.Color(0xffccb0);
  const cCloudNight = new THREE.Color(0x202c3f);
  // Closed cloud cover, from a bright overcast day to a storm
  const cGrayZenith = [new THREE.Color(0xa9b5bf), new THREE.Color(0x4a5561)];
  const cGrayHorizon = [new THREE.Color(0xd3d9dd), new THREE.Color(0x7d8892)];
  const cGrayHemi = new THREE.Color(0xdde4ea);
  const cWhite = new THREE.Color(0xffffff);
  const cMist = mistMat.color.clone();
  const grayZenith = new THREE.Color();
  const grayHorizon = new THREE.Color();
  const grayCloud = new THREE.Color();
  const tmpZenith = new THREE.Color();
  const tmpHorizon = new THREE.Color();
  const tmpNadir = new THREE.Color();
  const tmpSunDir = new THREE.Vector3();
  let lastShadowHalf = d;

  function updateEnvironment(hours, dt, focusTarget = null, cameraDist = 1600, cameraPos = null, elapsed = 0) {
    // SOUTHERN HEMISPHERE SUN:
    // Rises in the EAST (+x) at ~06:00, peaks in the NORTH (-z) at 12:00, sets in the WEST (-x) at ~18:30.
    // Noon shadows therefore point SOUTH (+z)!
    const sunAngle = ((hours - 6.0) / 12.5) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const radius = 2600;
    const sx = Math.cos(sunAngle) * radius;                        // +x (east) morning -> 0 noon -> -x (west) evening
    const sy = Math.max(220, Math.sin(Math.max(0.1, sunElev)) * radius);
    const sz = -Math.max(0.25, Math.sin(sunAngle)) * 1650 - 300;   // NEGATIVE z (north!) -> shadows point SOUTH (+z)

    const halfSize = THREE.MathUtils.clamp(cameraDist * 0.95, 360, 2900);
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

    const activeTheme = APPEARANCES[currentAppearance];
    const skyCfg = activeTheme?.sky || APPEARANCES.normal.sky;

    // The weather comes in over about two seconds
    const ease = (from, to) => (Math.abs(to - from) < 0.002 ? to : THREE.MathUtils.damp(from, to, 2, dt));
    const goal = liveWeather ?? FAIR;
    for (const key in look) look[key] = ease(look[key], goal[key]);
    const { gloom, cover } = look;
    grayZenith.lerpColors(cGrayZenith[0], cGrayZenith[1], gloom);
    grayHorizon.lerpColors(cGrayHorizon[0], cGrayHorizon[1], gloom);
    grayCloud.lerpColors(grayHorizon, cWhite, 0.12);
    lightningDir.copy(lightning.dir);
    const flash = lightning.update(liveWeather?.kind === 'storm', dt);

    const isOvercast = liveWeather ? cover > 0.5 : false;
    const twilightAtten = (isOvercast ? 0.38 : 1.0) * (1 - cover * 0.6);

    if (dayFactor > 0.05) {
      const warmMix = Math.max(skyCfg.sunWarmBias * (1 - cover) * dayFactor, twilight * 0.8);
      sunLight.color.copy(cSunDay).lerp(cSunWarm, warmMix);
      sunLight.intensity = (0.45 + dayFactor * 2.1) * activeTheme.sunIntensityMul * THREE.MathUtils.lerp(1, 0.24 - gloom * 0.14, cover);
    } else {
      sunLight.color.copy(cMoon);
      sunLight.intensity = 0.36 * (1 - cover * 0.6);
    }

    hemiLight.color.setHex(skyCfg.hemiSky).lerp(cGrayHemi, cover);
    hemiLight.intensity = 0.32 + dayFactor * (isOvercast ? 0.74 : 0.82);
    // Under clouds the light comes from the whole sky instead of the sun. A flash lifts it for a moment
    hemiLight.intensity = hemiLight.intensity * (1 + cover * dayFactor * (0.48 - gloom * 0.3)) + flash * 0.8;
    fillLight.intensity = 0.50 * (1 - cover * (0.3 + gloom * 0.4));
    scene.environmentIntensity = (0.18 + dayFactor * 0.84) * (1 - cover * (0.14 + gloom * 0.16));

    const effectiveTwilight = Math.max(twilight * twilightAtten, skyCfg.twilightFloor * (1 - cover) * dayFactor);
    tmpZenith.setHex(skyCfg.zenith).lerp(grayZenith, cover).lerp(cZenithTwilight, twilight * twilightAtten).lerp(cZenithNight, nightFactor * 0.96);
    tmpHorizon.setHex(skyCfg.horizon).lerp(grayHorizon, cover).lerp(cHorizonTwilight, twilight * twilightAtten).lerp(cHorizonNight, nightFactor * 0.95);
    tmpNadir.setHex(skyCfg.nadir).lerp(grayHorizon, cover).lerp(cNadirNight, nightFactor * 0.95);

    const cloudDens = liveWeather
      ? THREE.MathUtils.clamp(0.12 + liveWeather.cloudCover * 0.85, 0.1, 0.97)
      : skyCfg.cloudDensity;
    const windFactor = liveWeather
      ? THREE.MathUtils.clamp(liveWeather.windMs / 4.47, 0.4, 3.2)
      : 1.0;

    tmpSunDir.set(sx, Math.sin(sunAngle) * radius, sz).normalize();
    skyUniforms.uZenithColor.value.copy(tmpZenith);
    skyUniforms.uHorizonColor.value.copy(tmpHorizon);
    skyUniforms.uNadirColor.value.copy(tmpNadir);
    skyUniforms.uCloudLightColor.value.setHex(skyCfg.cloudLight).lerp(grayCloud, cover);
    skyUniforms.uCloudShadowColor.value.setHex(skyCfg.cloudShadow).lerp(grayZenith, cover);
    skyUniforms.uSunDir.value.copy(tmpSunDir);
    skyUniforms.uSunColor.value.copy(cSunGlowDay).lerp(cSunGlowWarm, effectiveTwilight);
    skyUniforms.uTwilight.value = effectiveTwilight;
    skyUniforms.uNight.value = nightFactor;
    skyUniforms.uCloudDensity.value = cloudDens;
    skyUniforms.uOvercast.value = cover;
    skyUniforms.uFlash.value = flash;
    skyUniforms.uTime.value = prefersCalm ? 0.0 : elapsed * (0.6 + windFactor * 0.4);

    if (cameraPos) skyDome.position.copy(cameraPos);

    cumulusMat.color.setHex(skyCfg.cumulus).lerp(grayHorizon, cover).lerp(cCloudPeach, twilight * twilightAtten * 0.65).lerp(cCloudNight, nightFactor * 0.85);
    const liveCumulusOp = liveWeather ? Math.max(0.18, liveWeather.cloudCover * 0.88) : skyCfg.cumulusOpacity;
    cumulusMat.opacity = (0.35 + dayFactor * (liveCumulusOp - 0.35)) * (1 - nightFactor * 0.55) * (1 - cover);
    if (!prefersCalm) {
      for (const item of cumulusClusters) {
        item.cluster.position.x += item.speed * windFactor * dt;
        if (item.cluster.position.x > 2200) item.cluster.position.x = -2200;
      }
    }

    if (scene.background && scene.background.isColor) scene.background.copy(tmpHorizon);
    if (scene.fog) {
      fog.color.copy(tmpHorizon);
      const effFogDensity = liveWeather
        ? Math.max(activeTheme.fogDensity, 0.00011 + liveWeather.fog * 0.0002)
        : activeTheme.fogDensity;
      const farEase = Math.min(1, 3000 / Math.max(1, cameraDist));
      fog.density = effFogDensity * (1 + (look.haze - 1) * farEase * (1 - nightFactor * 0.4)) * (0.78 + nightFactor * 0.24) * farEase;
    }

    // Weather lays mist along the harbour when it is foggy outside
    mist = ease(mist, liveWeather ? THREE.MathUtils.clamp((liveWeather.fog - 0.15) / 0.4, 0, 1) * 0.55 : activeTheme.mistOpacity || 0);
    mistMat.color.copy(cMist).lerp(tmpHorizon, cover);
    mistMat.opacity = mist * (0.45 + 0.55 * dayFactor);
    if (mistMat.opacity > 0.01 && !prefersCalm) {
      for (const item of mistSprites) {
        item.sp.position.x += item.speed * windFactor * dt;
        if (item.sp.position.x > 1600) item.sp.position.x = -1600;
      }
    }

    falls.amount = ease(falls.amount, liveWeather?.falls ? 1 : 0);
    precipitation.update(falls.kind, falls.strength, falls.amount, falls.wind, dayFactor, dt, elapsed);
    const rainHeard = liveWeather && liveWeather.kind !== 'snow' ? liveWeather.strength * (liveWeather.hail ? 1.3 : 1) : 0;
    Object.assign(soundCues, { theme: currentAppearance, night: nightFactor, rain: rainHeard, fog: liveWeather?.fog ?? 0, wind: windFactor });
    wetGround.update(look, tmpHorizon, elapsed);

    const fwState = themes.update(elapsed, nightFactor, dt);

    // How gray the harbour is, how choppy it is, and how bright headlights and lit windows are
    return {
      gray: cover * (0.55 + gloom * 0.45),
      blow: look.blow,
      lamps: Math.max(nightFactor, look.lamps),
      dayFactor,
      nightFactor,
      horizonColor: tmpHorizon,
      windFactor,
      sunDir: tmpSunDir,
      sunColor: sunLight.color,
      fireworkGlow: fwState || null,
    };
  }

  /** What can be heard right now, for shared/sound.js */
  const getSoundCues = () => Object.assign(soundCues, { bursts: NO_BURSTS, spectators: undefined }, themes.getSounds());

  return { skyDome, cloudGroup, setAppearance, setLiveWeather, updateEnvironment, themes, getSoundCues };
}

function createSoftPuffTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.5, 'rgba(240,246,252,0.28)');
  grad.addColorStop(1, 'rgba(240,246,252,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function createParkLawnTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dde7cf';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(34,62,24,0.06)';
    ctx.fillRect(i * (size / 8), 0, size / 8, size);
  }
  for (let i = 0; i < 2000; i++) {
    const h1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 7.1) * 23421.631;
    const x = (h1 - Math.floor(h1)) * size;
    const y = (h2 - Math.floor(h2)) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,238,0.12)' : 'rgba(30,54,22,0.14)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
