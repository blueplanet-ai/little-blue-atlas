import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY, isLite } from './device.js';
import { createLightning, createPrecipitation, createWetGround } from './weather.js';
import { mergeStatic } from './batch.js';
import { createSheet, layPolygon } from './streets.js';
import { buildThemes } from './themes.js';
import { createMiddayContrast, middayAmount } from './midday.js';
import { APPEARANCES, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';
import { clipPolyToBox } from './ground.js';
import { outsidePaving, trocaderoSurface } from './trocadero_ground.js';

// What gets wet or white in live weather: [mesh or material names, how much darker, how much it mirrors the sky, how white in snow]
const SOAKS = [
  [/^Paris(Asphalt|Cobbles)/, 0.42, 1],
  [/^ParisPavements|^SeineBridgePavements/, 0.34, 0.75],
  [/^ParisRoadMarkings/, 0.2, 0.6],
  [/^ParisRoofDecks/, 0.26, 0.45],
  [/^LandmarkRoof/, 0.24, 0.2, 0.8],
  [/^ParisMansardRoofs/, 0.24, 0.2, 0.6], // too steep to hold much snow
  [/^TerrainMesh|^ParisGardenPaths|^ParkBasinRims|^TrocaderoPaving/, 0.26, 0.3],
  [/^OSMParkLawns|^TrocaderoLawns/, 0.34, 0],
];

/**
 * Paris daylight rig, OSM park & garden lawns (preserving holes), real OSM boulevard & park trees,
 * live weather, drifting river mist, winter snow, autumn falling leaves, and 14 July fireworks by the Eiffel Tower.
 */
export function buildEnvironment(scene, renderer, parksData, getElevation, spatial = {}) {
  const {
    roadIndex = null,
    pathIndex = null,
    buildingIndex = null,
    getLandElevation = getElevation,
    isBuilt = () => false,
    ground = null,
    planting = null,
    places = null,
    solidIndex = null,
    obstacleIndex = null,
  } = spatial;
  const group = new THREE.Group();
  group.name = 'EnvironmentGroup';

  // 1. Airy architectural lighting rig
  const hemiLight = new THREE.HemisphereLight(0xf2f8ff, 0x948d7e, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 2.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(QUALITY.shadowMap, QUALITY.shadowMap);
  const d = 2200;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 180;
  sunLight.shadow.camera.far = 5500;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0xaad0f0, 0.48);
  fillLight.position.set(1100, 650, -900);
  scene.add(fillLight);

  const fog = new THREE.FogExp2(0xd6e5ec, 0.00010);
  scene.fog = fog;
  scene.background = new THREE.Color(0xd6e5ec);

  const lightningDir = new THREE.Vector3(0, 0.2, -1);

  // Camera-locked Atmospheric Sky Dome
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(0x3d80c6) },
    uHorizonColor: { value: new THREE.Color(0xc9dfee) },
    uNadirColor: { value: new THREE.Color(0xbed3e2) },
    uCloudLightColor: { value: new THREE.Color(0xfbfdff) },
    uCloudShadowColor: { value: new THREE.Color(0xcfdce8) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uTwilight: { value: 0.0 },
    uNight: { value: 0.0 },
    uCloudDensity: { value: 0.40 },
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

  vec3 moonDir = normalize(vec3(-sunDir.x, max(0.24, -sunDir.y + 0.52), -sunDir.z));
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
    cloudCol = mix(cloudCol, vec3(0.11, 0.16, 0.24), uNight * 0.88);
    col = mix(col, cloudCol, cloudMask * mix(0.78, 0.26, uNight));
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

  // High-altitude sculpted cumulus clusters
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
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'CumulusClouds';
  for (let i = 0; i < 9; i++) {
    const cluster = new THREE.Group();
    const puffs = 4 + (i % 2);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cumulusPuffGeo, cumulusMat);
      const px = (p - (puffs - 1) * 0.5) * 46;
      const py = Math.sin(p * 1.4 + i) * 14 + (p === 1 || p === 2 ? 12 : -4);
      const pz = Math.cos(p * 2.1 + i) * 20;
      const sx = 48 + ((i * 19 + p * 31) % 26);
      m.position.set(px, py, pz);
      m.scale.set(sx, sx * 0.46, sx * 0.66);
      cluster.add(m);
    }
    const cx = ((i * 811) % 5200) - 2600;
    const cz = ((i * 1091) % 3400) - 1700;
    const cy = 620 + (i % 5) * 38;
    cluster.position.set(cx, cy, cz);
    cluster.rotation.y = (i * 0.7) % Math.PI;
    mergeStatic(cluster);
    cloudGroup.add(cluster);
    cumulusClusters.push({ cluster, speed: 9 + (i % 4) * 3.5 });
  }
  group.add(cloudGroup);

  // Subtle PMREM environment reflection for glass pyramid, Grand Palais roof & Seine
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xcde2f2);
  envScene.add(new THREE.HemisphereLight(0xffffff, 0x6c8ca3, 1.4));
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();

  // 2. OSM Parks & Gardens (Champ de Mars, Tuileries, Esplanade des Invalides, Trocadéro, Champs-Élysées)
  const maxParkX = WORLD_WIDTH / 2 - 2.0;
  const maxParkZ = WORLD_DEPTH / 2 - 2.0;
  const lawns = createSheet();
  // Lawns stop at the paving of the Trocadéro: they are cut out below it, or they would come up through it. Their corners
  // there still follow the ground, because the paving's edges are too sharp for their wide triangles.
  const cutLawns = { tri: (a, b, c) => { for (const part of outsidePaving(a, b, c)) lawns.tri(...part); } };
  const lawnGround = (x, z) => (trocaderoSurface(x, z) === null ? getElevation(x, z) : getLandElevation(x, z));
  for (const park of parksData?.parks || []) {
    const rawPts = park.p;
    if (!rawPts || rawPts.length < 3) continue;
    const pts = clipPolyToBox(rawPts, -maxParkX, maxParkX, -maxParkZ, maxParkZ);
    if (pts.length < 3) continue;
    const middle = pts.reduce((m, [x, z]) => [m[0] + x / pts.length, m[1] + z / pts.length], [0, 0]);
    if (getElevation(...middle) < 0.8) continue;
    layPolygon(cutLawns, pts, park.i || [], (x, z) => Math.max(1.8, lawnGround(x, z)) + 0.16);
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
  const lawnMesh = lawns.mesh('OSMParkLawns', parkMat, 25);
  if (ground) ground.patchMaterial(lawnMesh, true);
  group.add(lawnMesh);

  // 3. Street and park trees mapped in OpenStreetMap, kept off roads, buildings, landmarks and the Métro
  const eiffelPt = latLonToXZ(48.85837, 2.29448);
  const isPalaceTree = (x, z) => x >= -660 && x <= -100 && z >= -670 && z <= -185;
  const palaceSpots = [];
  const otherSpots = [];
  const taken = new Set();
  for (const [mx, mz] of parksData?.trees || []) {
    if (Math.abs(mx) > maxParkX - 4 || Math.abs(mz) > maxParkZ - 4) continue;
    // Drawn roads are a little wider than real ones, so a row in the way steps back to the kerb
    const beside = pathIndex ? pathIndex.moveToKerb(mx, mz, 1.2) || [mx, mz] : [mx, mz];
    const spot = roadIndex ? roadIndex.moveToKerb(...beside, 2.2) : beside;
    if (!spot) continue;
    const [tx, tz] = spot;
    const nearPalaces = isPalaceTree(tx, tz);
    const cell = nearPalaces ? 3 : 5;
    const key = `${nearPalaces ? 'p' : 'o'}:${Math.round(tx / cell)},${Math.round(tz / cell)}`;
    if (taken.has(key)) continue;
    const ty = getElevation(tx, tz);
    if (ty < 1.6) continue;
    if (buildingIndex && buildingIndex.isInsideBuilding(tx, tz, 2)) continue;
    if (solidIndex && solidIndex.isSolid(tx, tz, 1.5)) continue;
    if (isBuilt(tx, tz)) continue;
    if (places && places.replacesTree(tx, tz)) continue;
    taken.add(key);
    const street = Boolean(roadIndex && roadIndex.isOnRoadAsphalt(tx, tz, 9));
    (nearPalaces ? palaceSpots : otherSpots).push([tx, ty, tz, street, nearPalaces]);
  }
  // Keep every tree around Grand & Petit Palais, and thin the rest evenly to stay within maxTrees
  const maxTrees = isLite ? 4500 : 11900;
  const otherBudget = Math.max(0, maxTrees - palaceSpots.length);
  const keep = Math.min(1, otherBudget / Math.max(1, otherSpots.length));
  const treeCoords = palaceSpots.concat(
    otherSpots.filter((_, i) => Math.floor((i + 1) * keep) > Math.floor(i * keep))
  );
  if (obstacleIndex) {
    for (let i = 0; i < treeCoords.length; i++) obstacleIndex.addCircle(treeCoords[i][0], treeCoords[i][2], 1.8);
  }

  const treeCount = treeCoords.length;
  const paintShade = (rawGeo, shade) => {
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    cols.fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  };
  const primaryLobe = (isLite ? new THREE.OctahedronGeometry(3.8, 0) : new THREE.SphereGeometry(3.8, 4, 3))
    .scale(1.05, 0.96, 1.05)
    .translate(0, 6.8, 0);
  const sideLobe = new THREE.OctahedronGeometry(3.8, 0)
    .scale(0.78, 0.72, 0.78)
    .rotateX(0.5)
    .rotateY(1.0)
    .rotateZ(0.3)
    .translate(1.9, 5.7, 0);
  const canopyGeo = mergeGeometries([paintShade(primaryLobe, 1.04), paintShade(sideLobe, 0.90)], false);
  primaryLobe.dispose();
  sideLobe.dispose();

  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0.02 });
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, treeCount));
  canopyInst.name = 'ParisTreeCrowns'; // weather.js finds it by this name
  canopyInst.castShadow = !isLite;
  canopyInst.receiveShadow = true;

  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.72, 4.4, 3, 1, true);
  trunkGeo.translate(0, 2.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b523e, roughness: 0.95 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));

  const dummy = new THREE.Object3D();
  const treeSpecies = [];
  for (let i = 0; i < treeCount; i++) {
    const [tx, ty, tz, street, nearPalaces] = treeCoords[i];
    const vary = ((i * 37) % 11) / 10;
    const sc = nearPalaces
      ? 1.32 + vary * 0.24 // mature chestnut/plane trees around Grand & Petit Palais with nearly touching crowns
      : (street ? 0.84 + vary * 0.12 : 0.72 + vary * 0.55); // avenue rows are clipped to one size
    const rot = (i * 2.1) % (Math.PI * 2);

    dummy.position.set(tx, ty - 0.2, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setMatrixAt(i, dummy.matrix);

    const species = i % 11 === 0 ? 4 : i % 4;
    treeSpecies.push(species);
  }
  if (treeCount > 0) group.add(canopyInst, trunkInst);

  // Cherry blossoms flourish around Champ de Mars, Trocadéro, Tuileries, and Notre-Dame in spring
  const orchards = [
    [eiffelPt, 420],
    [latLonToXZ(48.85297, 2.3499), 220],
    [latLonToXZ(48.8635, 2.3275), 220],
    [latLonToXZ(48.8612, 2.2898), 185],
  ];
  const isCherry = treeCoords.map(([x, , z], i) => {
    const near = orchards.some(([p, reach]) => Math.hypot(p.x - x, p.z - z) < reach);
    return near ? i % 5 !== 0 : i % 13 === 0;
  });
  const tmpTreeCol = new THREE.Color();
  function applyTreePalette(themeObj) {
    const { treePalette, blossom } = themeObj;
    for (let i = 0; i < treeCount; i++) {
      tmpTreeCol.setHex(blossom && isCherry[i] ? blossom[treeSpecies[i] % blossom.length] : treePalette[treeSpecies[i]]);
      canopyInst.setColorAt(i, tmpTreeCol);
    }
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    parkMat.color.setHex(themeObj.parkColor);
    if (ground) ground.setParkColor(themeObj.parkColor);
    if (planting) planting.setTreePalette(themeObj.treePalette);
    if (places) places.setTreePalette(themeObj.treePalette);
  }
  applyTreePalette(APPEARANCES.normal);

  // 4. Ordinary Parisian river mist (low cloud wisps over the Seine when foggy/misty)
  const mistGroup = new THREE.Group();
  const softDotTex = createSoftPuffTexture();
  const mistMat = new THREE.SpriteMaterial({
    map: softDotTex,
    color: 0xf2f6fa,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const mistSprites = [];
  for (let i = 0; i < 28; i++) {
    const sp = new THREE.Sprite(mistMat);
    sp.position.set(((i * 347) % 4400) - 2200, 75 + (i % 6) * 24, ((i * 521) % 2400) - 1200);
    const scale = 420 + (i % 5) * 140;
    sp.scale.set(scale, scale * 0.38, 1);
    mistGroup.add(sp);
    mistSprites.push({ sp, speed: 10 + (i % 5) * 3.5 });
  }
  group.add(mistGroup);

  // 5. Live rain and snow around the camera, and lightning (weather.js)
  const precipitation = createPrecipitation();
  group.add(precipitation.mesh);
  const lightning = createLightning();

  // 6. Christmas snowflakes over the whole city
  const snowCount = 1100;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * WORLD_WIDTH * 0.96;
    snowPos[i * 3 + 1] = Math.random() * 500;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * WORLD_DEPTH * 0.96;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, map: softDotTex, size: 6.5, transparent: true, opacity: 0.0, depthWrite: false });
  group.add(new THREE.Points(snowGeo, snowMat));

  // 7. Falling leaves in autumn, petals in spring
  const leavesCount = 720;
  const leavesPos = new Float32Array(leavesCount * 3);
  const leavesCol = new Float32Array(leavesCount * 3);
  for (let i = 0; i < leavesCount; i++) {
    leavesPos[i * 3] = (Math.random() - 0.5) * WORLD_WIDTH * 0.94;
    leavesPos[i * 3 + 1] = Math.random() * 460;
    leavesPos[i * 3 + 2] = (Math.random() - 0.5) * WORLD_DEPTH * 0.94;
  }
  const leavesGeo = new THREE.BufferGeometry();
  leavesGeo.setAttribute('position', new THREE.BufferAttribute(leavesPos, 3));
  leavesGeo.setAttribute('color', new THREE.BufferAttribute(leavesCol, 3));
  const leavesMat = new THREE.PointsMaterial({ vertexColors: true, map: softDotTex, size: 7.5, transparent: true, opacity: 0.0, depthWrite: false });
  group.add(new THREE.Points(leavesGeo, leavesMat));

  // 8. 14 July Bastille Day Fireworks (launched from Eiffel Tower decks & Champ de Mars) + Illuminated Drone Show
  const fireworksGroup = new THREE.Group();
  fireworksGroup.name = 'BastilleDayFireworks';
  fireworksGroup.visible = false;
  const fwSparkTex = createCrispSparkTexture();
  const fwCenters = [
    // Launched directly around the Eiffel Tower upper shaft & decks
    [eiffelPt.x - 55, 295, eiffelPt.z - 45, 0x2f74ff],
    [eiffelPt.x + 65, 320, eiffelPt.z + 55, 0xffffff],
    [eiffelPt.x - 25, 365, eiffelPt.z + 30, 0xff3b3b],
    [eiffelPt.x + 115, 255, eiffelPt.z - 75, 0xffd65c],
    [eiffelPt.x - 125, 245, eiffelPt.z + 95, 0x3b86ff],
    [eiffelPt.x + 35, 345, eiffelPt.z - 115, 0xff4848],
    [eiffelPt.x - 165, 280, eiffelPt.z - 90, 0xffe288],
    [eiffelPt.x + 150, 290, eiffelPt.z + 115, 0xffffff],
    // Lower deck fan salutes springing out from the 1st/2nd deck perimeter
    [eiffelPt.x - 32, 138, eiffelPt.z + 32, 0xffd24c],
    [eiffelPt.x + 32, 138, eiffelPt.z - 32, 0x5aa4ff],
  ];
  const fwBursts = [];
  for (let b = 0; b < fwCenters.length; b++) {
    const isWillow = b % 3 === 0;
    const pCount = isLite ? 95 : 150;
    const basePos = new Float32Array(pCount * 3);
    const dirs = new Float32Array(pCount * 3);
    for (let k = 0; k < pCount; k++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const ringBias = b % 2 === 0 ? (0.85 + Math.random() * 0.22) : (0.45 + Math.random() * 0.65);
      const spd = (isWillow ? 72 : 92) * ringBias;
      dirs[k * 3] = Math.sin(ph) * Math.cos(th) * spd;
      dirs[k * 3 + 1] = Math.cos(ph) * spd;
      dirs[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    const mat = new THREE.PointsMaterial({
      color: fwCenters[b][3],
      map: fwSparkTex,
      size: isWillow ? 11.5 : 13.5,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    fireworksGroup.add(pts);
    fwBursts.push({
      geo, mat, dirs, isWillow,
      originX: fwCenters[b][0],
      originY: fwCenters[b][1],
      originZ: fwCenters[b][2],
      phase: b * 0.37,
      period: 2.9 + (b % 3) * 0.45,
    });
  }

  // Modern Paris Bastille Day choreographed LED drone swarm hovering over Champ de Mars
  const dronePts = [];
  const droneCols = [];
  const dcB = new THREE.Color(0x3a82ff);
  const dcW = new THREE.Color(0xffffff);
  const dcR = new THREE.Color(0xff4242);
  const dcG = new THREE.Color(0xffdc72);
  // Concentric luminous tricolore rings + star crown SE of the Eiffel Tower
  for (let ring = 0; ring < 3; ring++) {
    const r = 34 + ring * 24;
    const count = 28 + ring * 14;
    const col = ring === 0 ? dcB : (ring === 1 ? dcW : dcR);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      dronePts.push(Math.cos(a) * r, Math.sin(a) * r * 0.85, Math.sin(a * 3) * 12);
      droneCols.push(col.r, col.g, col.b);
    }
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const r = k % 2 === 0 ? 22 : 10;
    dronePts.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    droneCols.push(dcG.r, dcG.g, dcG.b);
  }
  const droneGeo = new THREE.BufferGeometry();
  droneGeo.setAttribute('position', new THREE.Float32BufferAttribute(dronePts, 3));
  droneGeo.setAttribute('color', new THREE.Float32BufferAttribute(droneCols, 3));
  const droneMat = new THREE.PointsMaterial({
    vertexColors: true,
    map: fwSparkTex,
    size: 9.5,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const droneSwarm = new THREE.Points(droneGeo, droneMat);
  droneSwarm.position.set(eiffelPt.x + 195, 225, eiffelPt.z + 195);
  droneSwarm.rotation.y = Math.PI / 4;
  droneSwarm.frustumCulled = false;
  fireworksGroup.add(droneSwarm);

  group.add(fireworksGroup);
  scene.add(group);

  const themes = buildThemes({
    trees: treeCoords,
    heightAt: getElevation,
    isOnRoad: (x, z, pad) => Boolean(roadIndex?.isOnRoadAsphalt(x, z, pad)),
    isBuilding: (x, z) => Boolean(buildingIndex?.isInsideBuilding(x, z, 0)),
    dotTexture: softDotTex,
  });
  group.add(themes.group);
  const wetGround = createWetGround(scene, SOAKS);
  const middayContrast = createMiddayContrast(scene, ground);

  let currentAppearance = 'normal';
  let liveWeather = null; // from readWeather() in weather.js
  const falls = { kind: 'rain', strength: 0, amount: 0, wind: { x: 1, z: 0 } };
  const look = { gloom: 0, cover: 0, haze: 1, lamps: 0, wet: 0, snow: 0, hail: 0, ice: 0, blow: 0 }; // eases towards the live weather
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
    if (app.leafPalette) {
      const attr = leavesGeo.attributes.color;
      for (let i = 0; i < leavesCount; i++) {
        tmpTreeCol.setHex(app.leafPalette[i % app.leafPalette.length]);
        attr.setXYZ(i, tmpTreeCol.r, tmpTreeCol.g, tmpTreeCol.b);
      }
      attr.needsUpdate = true;
    }
  }

  function setLiveWeather(weather) {
    liveWeather = weather || null;
    // What falls keeps its kind while it fades out
    if (liveWeather?.falls) Object.assign(falls, { kind: liveWeather.falls, strength: liveWeather.fallStrength, wind: liveWeather.wind });
  }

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
    const sunAngle = ((hours - 6.25) / 12.5) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const azimuth = ((hours - 6.25) / 12.5) * Math.PI - Math.PI / 2;

    const radius = 2600;
    const sx = Math.sin(azimuth) * Math.cos(Math.max(-0.2, sunElev * 0.9)) * radius;
    const sy = Math.max(200, Math.sin(Math.max(0.1, sunElev)) * radius);
    const sz = Math.cos(azimuth) * 1050 + 550;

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
    const skyCfg = APPEARANCES[currentAppearance]?.sky || APPEARANCES.normal.sky;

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

    const isOvercast = liveWeather ? cover > 0.5 : currentAppearance === 'christmas';
    const twilightAtten = (isOvercast ? 0.38 : 1.0) * (1 - cover * 0.6);

    if (dayFactor > 0.05) {
      const warmMix = Math.max(skyCfg.sunWarmBias * (1 - cover) * dayFactor, twilight * 0.8);
      sunLight.color.copy(cSunDay).lerp(cSunWarm, warmMix);
      sunLight.intensity = (0.45 + dayFactor * 2.05) * activeTheme.sunIntensityMul * THREE.MathUtils.lerp(1, 0.24 - gloom * 0.14, cover);
    } else {
      sunLight.color.copy(cMoon);
      sunLight.intensity = 0.35 * (1 - cover * 0.6);
    }

    hemiLight.color.setHex(skyCfg.hemiSky).lerp(cGrayHemi, cover);
    hemiLight.intensity = 0.32 + dayFactor * (isOvercast ? 0.74 : 0.82);
    // Under clouds the light comes from the whole sky instead of the sun. A flash lifts it for a moment
    hemiLight.intensity = hemiLight.intensity * (1 + cover * dayFactor * (0.48 - gloom * 0.3)) + flash * 0.8;
    fillLight.intensity = 0.48 * (1 - cover * (0.3 + gloom * 0.4));
    scene.environmentIntensity = (0.16 + dayFactor * 0.84) * (1 - cover * (0.14 + gloom * 0.16));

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
    skyUniforms.uTime.value = elapsed * (0.6 + windFactor * 0.4);

    if (cameraPos) skyDome.position.copy(cameraPos);

    cumulusMat.color.setHex(skyCfg.cumulus).lerp(grayHorizon, cover).lerp(cCloudPeach, twilight * twilightAtten * 0.65).lerp(cCloudNight, nightFactor * 0.85);
    const liveCumulusOp = liveWeather ? Math.max(0.18, liveWeather.cloudCover * 0.88) : skyCfg.cumulusOpacity;
    cumulusMat.opacity = (0.35 + dayFactor * (liveCumulusOp - 0.35)) * (1 - nightFactor * 0.55) * (1 - cover);
    for (const item of cumulusClusters) {
      item.cluster.position.x += item.speed * windFactor * dt;
      if (item.cluster.position.x > 2900) item.cluster.position.x = -2900;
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

    // Live weather lays mist along the river when it is foggy outside
    mist = ease(mist, liveWeather ? THREE.MathUtils.clamp((liveWeather.fog - 0.15) / 0.4, 0, 1) * 0.55 : activeTheme.mistOpacity || 0);
    mistMat.color.copy(cMist).lerp(tmpHorizon, cover);
    mistMat.opacity = mist * (0.45 + 0.55 * dayFactor);
    if (mistMat.opacity > 0.01) {
      for (const item of mistSprites) {
        item.sp.position.x += item.speed * windFactor * dt;
        if (item.sp.position.x > 2400) item.sp.position.x = -2400;
      }
    }

    falls.amount = ease(falls.amount, liveWeather?.falls ? 1 : 0);
    precipitation.update(falls.kind, falls.strength, falls.amount, falls.wind, dayFactor, dt, elapsed);
    const rainHeard = liveWeather && liveWeather.kind !== 'snow' ? liveWeather.strength * (liveWeather.hail ? 1.3 : 1) : 0;
    Object.assign(soundCues, { theme: currentAppearance, night: nightFactor, rain: rainHeard, fog: liveWeather?.fog ?? 0, wind: windFactor });
    wetGround.update(look, tmpHorizon, elapsed);
    // Lying snow, hail and ice stay white, and so does the Christmas snow
    const white = activeTheme.snowIntensity && !liveWeather ? 1 : Math.max(look.snow, look.hail, look.ice);
    middayContrast.update(middayAmount(sunElev) * (1 - white));

    // Christmas has its own snow. Live weather shows only what really falls
    const effSnow = liveWeather ? 0 : activeTheme.snowIntensity || 0;
    snowMat.opacity = effSnow * 0.78;
    if (effSnow > 0.01) {
      const arr = snowGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(elapsed * 1.1 + i) * 8 * dt;
        arr[i + 1] -= 22 * dt;
        arr[i + 2] += Math.cos(elapsed * 0.9 + i * 0.5) * 6 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 500;
      }
      snowGeo.attributes.position.needsUpdate = true;
    }

    const effLeaves = activeTheme.leavesIntensity || 0;
    leavesMat.opacity = effLeaves * 0.85;
    if (effLeaves > 0.01) {
      const arr = leavesGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(elapsed * 1.4 + i) * 14 * dt;
        arr[i + 1] -= 28 * dt;
        arr[i + 2] += Math.cos(elapsed * 1.1 + i * 0.7) * 10 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 460;
      }
      leavesGeo.attributes.position.needsUpdate = true;
    }

    themes.update(elapsed, nightFactor);
    if (planting && cameraPos) planting.update(cameraPos);

    fireworksGroup.visible = Boolean(activeTheme.fireworks) && nightFactor > 0.45;
    if (fireworksGroup.visible) {
      for (const fw of fwBursts) {
        const localT = (elapsed + fw.phase) % fw.period;
        const life = localT / fw.period;
        fw.age = localT; // for the sound
        const arr = fw.geo.attributes.position.array;
        const expand = Math.pow(life, fw.isWillow ? 0.48 : 0.56) * (fw.isWillow ? 1.45 : 1.72);
        const grav = 0.5 * (fw.isWillow ? 62 : 40) * localT * localT;
        for (let k = 0; k < fw.dirs.length; k += 3) {
          arr[k] = fw.originX + fw.dirs[k] * expand;
          arr[k + 1] = fw.originY + fw.dirs[k + 1] * expand - grav;
          arr[k + 2] = fw.originZ + fw.dirs[k + 2] * expand;
        }
        fw.geo.attributes.position.needsUpdate = true;
        const fadeIn = life < 0.07 ? life / 0.07 : 1.0;
        const fadeOut = Math.pow(Math.max(0, 1.0 - life), fw.isWillow ? 0.85 : 1.15);
        fw.mat.opacity = Math.min(1.0, fadeIn * fadeOut * 1.15);
      }
      droneSwarm.rotation.y = Math.PI / 4 + Math.sin(elapsed * 0.28) * 0.25;
      droneSwarm.position.y = 225 + Math.sin(elapsed * 0.8) * 6.0;
      droneMat.opacity = 0.78 + 0.18 * Math.sin(elapsed * 2.4);
    }

    // How gray the river is, and how bright headlights and lit windows are: a dark day turns some on
    return { gray: cover * (0.55 + gloom * 0.45), lamps: Math.max(nightFactor, look.lamps), dayFactor, nightFactor, horizonColor: tmpHorizon, windFactor, sunDir: tmpSunDir, sunColor: sunLight.color };
  }

  /** What can be heard right now, for shared/sound.js */
  const getSoundCues = () => Object.assign(soundCues, {
    bursts: fireworksGroup.visible ? fwBursts : NO_BURSTS,
    flights: undefined,
    cafes: undefined,
  }, themes.getSounds());

  return { skyDome, cloudGroup, setAppearance, setLiveWeather, updateEnvironment, getSoundCues };
}

function createCrispSparkTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,248,230,0.32)');
  g.addColorStop(1.0, 'rgba(255,240,210,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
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
  ctx.fillStyle = '#e5ecd8';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(40,68,28,0.06)';
    ctx.fillRect(i * (size / 8), 0, size / 8, size);
  }
  for (let i = 0; i < 2400; i++) {
    const h1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 7.1) * 23421.631;
    const x = (h1 - Math.floor(h1)) * size;
    const y = (h2 - Math.floor(h2)) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,238,0.13)' : 'rgba(34,58,24,0.14)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
