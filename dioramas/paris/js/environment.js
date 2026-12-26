import * as THREE from 'three';
import { QUALITY, isLite } from './device.js';
import { mergeStatic } from './batch.js';
import { SEASONS, APPEARANCES, WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/**
 * Paris daylight rig, OSM park & garden lawns (preserving holes), real OSM boulevard & park trees,
 * drifting morning mist, winter snow/rain, autumn falling leaves, and 14 July fireworks by the Eiffel Tower.
 */
export function buildEnvironment(scene, renderer, parksData, getElevation, spatial = {}) {
  const { roadIndex = null, buildingIndex = null, isBuilt = () => false } = spatial;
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
  float dayVis = 1.0 - smoothstep(0.65, 0.96, uNight);
  float horizonBand = pow(1.0 - skyH, 2.6);
  float mieGlow = pow(sunCos, 5.0) * (0.3 + uTwilight * 0.62) * (0.45 + 0.55 * horizonBand);
  float sunDisc = smoothstep(0.9968, 0.9988, sunCos);
  col += uSunColor * (mieGlow * dayVis + sunDisc * 1.15 * dayVis);
  col = mix(col, vec3(0.95, 0.56, 0.34), uTwilight * horizonBand * (0.32 + 0.68 * pow(sunCos, 2.0)) * 0.45);

  vec3 moonDir = normalize(vec3(-sunDir.x, max(0.24, -sunDir.y + 0.52), -sunDir.z));
  float moonCos = max(dot(d, moonDir), 0.0);
  col += vec3(0.76, 0.85, 1.0) * (pow(moonCos, 16.0) * 0.16 + smoothstep(0.9978, 0.9991, moonCos) * 0.85) * smoothstep(0.25, 0.85, uNight);

  if (d.y > -0.10) {
    float cElev = max(0.03, d.y + 0.14);
    vec2 cloudUv = d.xz / (cElev + 0.18) * 1.55 + vec2(uTime * 0.012, uTime * 0.005);
    float n = fbm(cloudUv);
    float nShadow = fbm(cloudUv + vec2(0.08, -0.05));
    float thresh = mix(0.62, 0.30, clamp(uCloudDensity, 0.0, 1.0));
    float cloudMask = smoothstep(thresh, thresh + 0.22, n) * smoothstep(-0.10, 0.04, d.y) * (1.0 - smoothstep(0.88, 1.0, d.y) * 0.2);
    vec3 cloudBase = mix(uCloudShadowColor, uCloudLightColor, clamp(0.55 + (n - nShadow) * 2.4, 0.0, 1.0));
    vec3 cloudCol = mix(cloudBase, vec3(1.0, 0.74, 0.54), clamp(uTwilight * 0.55 + pow(sunCos, 3.0) * 0.18 * uTwilight, 0.0, 0.75));
    cloudCol = mix(cloudCol, vec3(0.11, 0.16, 0.24), uNight * 0.88);
    col = mix(col, cloudCol, cloudMask * mix(0.78, 0.26, uNight));
  }

  if (uNight > 0.15 && d.y > -0.04) {
    vec2 starCell = floor((d.xz / (max(0.05, d.y + 0.22) + 0.25)) * 185.0);
    float r = hash21(starCell);
    if (r > 0.992) {
      float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + fract(r * 91.7) * 3.0) + r * 40.0);
      col += vec3(0.9, 0.94, 1.0) * twinkle * smoothstep(-0.04, 0.22, d.y) * smoothstep(0.15, 0.85, uNight) * 0.8;
    }
  }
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
  const parkPos = [];
  const parkUV = [];

  for (const park of parksData?.parks || []) {
    const pts = park.p;
    if (!pts || pts.length < 3) continue;
    let cx = 0, cz = 0;
    let outOfBounds = false;
    for (const [px, pz] of pts) {
      cx += px; cz += pz;
      if (Math.abs(px) > maxParkX || Math.abs(pz) > maxParkZ) outOfBounds = true;
    }
    cx /= pts.length; cz /= pts.length;
    if (outOfBounds) continue;
    const cy = getElevation(cx, cz);
    if (cy < 0.8) continue;

    let sa = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      sa += x1 * z2 - x2 * z1;
    }
    const ordered = sa > 0 ? pts.slice().reverse() : pts;
    const contour2D = ordered.map(([px, pz]) => new THREE.Vector2(px, -pz));
    const holesRaw = park.i || [];
    const holes2D = holesRaw.map((h) => h.map(([px, pz]) => new THREE.Vector2(px, -pz)));
    const allPts = ordered.concat(...holesRaw);
    try {
      const tris = THREE.ShapeUtils.triangulateShape(contour2D, holes2D);
      for (let t = 0; t < tris.length; t++) {
        const [ia, ib, ic] = tris[t];
        const pa = allPts[ia], pb = allPts[ib], pc = allPts[ic];
        if (!pa || !pb || !pc) continue;
        const triElev = getElevation((pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3);
        if (triElev < 0.7) continue;
        const ay = Math.max(1.8, getElevation(pa[0], pa[1])) + 0.16;
        const by = Math.max(1.8, getElevation(pb[0], pb[1])) + 0.16;
        const cyv = Math.max(1.8, getElevation(pc[0], pc[1])) + 0.16;
        const ny = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]);
        if (ny >= 0) {
          parkPos.push(pa[0], ay, pa[1], pb[0], by, pb[1], pc[0], cyv, pc[1]);
          parkUV.push(pa[0] * 0.04, pa[1] * 0.04, pb[0] * 0.04, pb[1] * 0.04, pc[0] * 0.04, pc[1] * 0.04);
        } else {
          parkPos.push(pa[0], ay, pa[1], pc[0], cyv, pc[1], pb[0], by, pb[1]);
          parkUV.push(pa[0] * 0.04, pa[1] * 0.04, pc[0] * 0.04, pc[1] * 0.04, pb[0] * 0.04, pb[1] * 0.04);
        }
      }
    } catch {
      // skip degenerate park polygon
    }
  }

  let parkMat = null;
  if (parkPos.length > 0) {
    const parkGeo = new THREE.BufferGeometry();
    parkGeo.setAttribute('position', new THREE.Float32BufferAttribute(parkPos, 3));
    parkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(parkUV, 2));
    parkGeo.computeVertexNormals();
    parkMat = new THREE.MeshStandardMaterial({
      color: APPEARANCES.normal.parkColor,
      map: createParkLawnTexture(),
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const parkMesh = new THREE.Mesh(parkGeo, parkMat);
    parkMesh.receiveShadow = true;
    parkMesh.name = 'OSMParkLawns';
    group.add(parkMesh);
  }

  // 3. Street and park trees mapped in OpenStreetMap, kept off roads, buildings, landmarks and the Métro
  const eiffelPt = latLonToXZ(48.85837, 2.29448);
  const spots = [];
  const taken = new Set();
  for (const [mx, mz] of parksData?.trees || []) {
    if (Math.abs(mx) > maxParkX - 4 || Math.abs(mz) > maxParkZ - 4) continue;
    // Drawn roads are a little wider than real ones, so a row in the way steps back to the kerb
    const spot = roadIndex ? roadIndex.moveToKerb(mx, mz, 2.2) : [mx, mz];
    if (!spot) continue;
    const [tx, tz] = spot;
    const key = `${Math.round(tx / 5)},${Math.round(tz / 5)}`;
    if (taken.has(key)) continue;
    const ty = getElevation(tx, tz);
    if (ty < 1.6) continue;
    if (buildingIndex && buildingIndex.isInsideBuilding(tx, tz, 2)) continue;
    if (isBuilt(tx, tz)) continue;
    taken.add(key);
    const street = Boolean(roadIndex && roadIndex.isOnRoadAsphalt(tx, tz, 9));
    spots.push([tx, ty, tz, street]);
  }
  // Thin evenly over the whole city when there are more than the device should draw
  const maxTrees = isLite ? 4500 : 12400;
  const keep = Math.min(1, maxTrees / Math.max(1, spots.length));
  const treeCoords = spots.filter((_, i) => Math.floor((i + 1) * keep) > Math.floor(i * keep));

  const treeCount = treeCoords.length;
  const puffGeo = isLite ? new THREE.OctahedronGeometry(3.8, 0) : new THREE.IcosahedronGeometry(3.8, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });
  const canopyInst = new THREE.InstancedMesh(puffGeo, canopyMat, Math.max(1, treeCount * 2));
  canopyInst.castShadow = !isLite;
  canopyInst.receiveShadow = true;

  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.72, 4.4, isLite ? 3 : 4, 1, true);
  trunkGeo.translate(0, 2.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b523e, roughness: 0.95 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));

  const dummy = new THREE.Object3D();
  const treeSpecies = [];
  for (let i = 0; i < treeCount; i++) {
    const [tx, ty, tz, street] = treeCoords[i];
    const vary = ((i * 37) % 11) / 10;
    const sc = street ? 0.84 + vary * 0.12 : 0.72 + vary * 0.55; // avenue rows are clipped to one size
    const rot = (i * 2.1) % (Math.PI * 2);

    dummy.position.set(tx, ty - 0.2, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const species = i % 11 === 0 ? 4 : i % 4;
    treeSpecies.push(species);

    // 2 sculpted Parisian plane/chestnut tree canopy puffs
    const puffs = [
      [0, 6.8, 0, 1.05],
      [Math.cos(rot) * 1.9, 5.7, Math.sin(rot) * 1.9, 0.78],
    ];
    for (let p = 0; p < 2; p++) {
      const [ox, oy, oz, ps] = puffs[p];
      dummy.position.set(tx + ox * sc, ty + oy * sc, tz + oz * sc);
      dummy.scale.set(sc * ps, sc * ps * 0.92, sc * ps);
      dummy.rotation.set(p * 0.5, rot + p, p * 0.3);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i * 2 + p, dummy.matrix);
    }
  }
  if (treeCount > 0) group.add(canopyInst, trunkInst);

  const tmpTreeCol = new THREE.Color();
  const tmpPuffCol = new THREE.Color();
  function applyTreePalette(themeObj) {
    const pal = themeObj.treePalette;
    for (let i = 0; i < treeCount; i++) {
      tmpTreeCol.setHex(pal[treeSpecies[i]]);
      for (let p = 0; p < 2; p++) {
        tmpPuffCol.copy(tmpTreeCol).multiplyScalar(p === 0 ? 1.04 : 0.92);
        canopyInst.setColorAt(i * 2 + p, tmpPuffCol);
      }
    }
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    if (parkMat) parkMat.color.setHex(themeObj.parkColor);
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

  // 5. Rain streaks
  const rainCount = 1800;
  const rainHalfW = WORLD_WIDTH * 0.5;
  const rainHalfD = WORLD_DEPTH * 0.5;
  const rainPos = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * WORLD_WIDTH;
    const ry = Math.random() * 540;
    const rz = (Math.random() - 0.5) * WORLD_DEPTH;
    const b = i * 6;
    rainPos[b] = rx; rainPos[b + 1] = ry; rainPos[b + 2] = rz;
    rainPos[b + 3] = rx - 0.8; rainPos[b + 4] = ry + 7.5; rainPos[b + 5] = rz;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xa8cceb, transparent: true, opacity: 0.0, depthWrite: false });
  group.add(new THREE.LineSegments(rainGeo, rainMat));

  // 6. Winter Snowflakes (Christmas)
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

  // 7. Autumn Falling Leaves
  const leavesCount = 720;
  const leavesPos = new Float32Array(leavesCount * 3);
  const leavesCol = new Float32Array(leavesCount * 3);
  const leafPal = [0xc85a2e, 0xe08d34, 0x9e3422, 0xe6b544];
  const lCol = new THREE.Color();
  for (let i = 0; i < leavesCount; i++) {
    leavesPos[i * 3] = (Math.random() - 0.5) * WORLD_WIDTH * 0.94;
    leavesPos[i * 3 + 1] = Math.random() * 460;
    leavesPos[i * 3 + 2] = (Math.random() - 0.5) * WORLD_DEPTH * 0.94;
    lCol.setHex(leafPal[i % leafPal.length]);
    leavesCol[i * 3] = lCol.r; leavesCol[i * 3 + 1] = lCol.g; leavesCol[i * 3 + 2] = lCol.b;
  }
  const leavesGeo = new THREE.BufferGeometry();
  leavesGeo.setAttribute('position', new THREE.BufferAttribute(leavesPos, 3));
  leavesGeo.setAttribute('color', new THREE.BufferAttribute(leavesCol, 3));
  const leavesMat = new THREE.PointsMaterial({ vertexColors: true, map: softDotTex, size: 7.5, transparent: true, opacity: 0.0, depthWrite: false });
  group.add(new THREE.Points(leavesGeo, leavesMat));

  // 8. 14 July Bastille Day Fireworks launched around the Eiffel Tower & Champ de Mars
  const fireworksGroup = new THREE.Group();
  fireworksGroup.name = 'BastilleDayFireworks';
  fireworksGroup.visible = false;
  const fwCenters = [
    [eiffelPt.x - 110, 290, eiffelPt.z - 80],
    [eiffelPt.x + 120, 310, eiffelPt.z + 90],
    [eiffelPt.x - 40, 360, eiffelPt.z + 40],
    [eiffelPt.x + 180, 250, eiffelPt.z - 110],
    [eiffelPt.x - 160, 260, eiffelPt.z + 130],
    [eiffelPt.x + 40, 340, eiffelPt.z - 150],
  ];
  const fwPalette = [0x2f74ff, 0xffffff, 0xff3b3b, 0xffd24c];
  const fwBursts = [];
  for (let b = 0; b < fwCenters.length; b++) {
    const pCount = 54;
    const basePos = new Float32Array(pCount * 3);
    const dirs = new Float32Array(pCount * 3);
    for (let k = 0; k < pCount; k++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = 80 + Math.random() * 65;
      dirs[k * 3] = Math.sin(ph) * Math.cos(th) * spd;
      dirs[k * 3 + 1] = Math.cos(ph) * spd;
      dirs[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    const mat = new THREE.PointsMaterial({
      color: fwPalette[b % fwPalette.length],
      map: softDotTex,
      size: 24.0,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    fireworksGroup.add(pts);
    fwBursts.push({
      geo, mat, dirs,
      originX: fwCenters[b][0],
      originY: fwCenters[b][1],
      originZ: fwCenters[b][2],
      phase: b * 0.56,
      period: 3.4,
    });
  }
  group.add(fireworksGroup);
  scene.add(group);

  let currentSeason = 'spring';
  let currentAppearance = 'normal';
  let useSeasonOverride = false;
  let liveWeather = null;

  function setSeason(seasonKey) {
    if (!SEASONS[seasonKey]) return;
    currentSeason = seasonKey;
    useSeasonOverride = true;
    applyTreePalette(SEASONS[seasonKey]);
    fireworksGroup.visible = false;
  }

  function setAppearance(themeId) {
    if (!APPEARANCES[themeId]) return;
    currentAppearance = themeId;
    useSeasonOverride = false;
    const app = APPEARANCES[themeId];
    applyTreePalette(app);
    fireworksGroup.visible = Boolean(app.fireworks);
  }

  function setLiveWeather(weather) {
    liveWeather = weather || null;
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

    const activeTheme = useSeasonOverride ? SEASONS[currentSeason] : APPEARANCES[currentAppearance];
    const skyCfg = APPEARANCES[currentAppearance]?.sky || APPEARANCES.normal.sky;
    const isOvercast = liveWeather ? liveWeather.isOvercast : (currentAppearance === 'christmas');
    const twilightAtten = isOvercast ? 0.38 : 1.0;

    if (dayFactor > 0.05) {
      const warmMix = Math.max(skyCfg.sunWarmBias * dayFactor, twilight * 0.8);
      sunLight.color.copy(cSunDay).lerp(cSunWarm, warmMix);
      sunLight.intensity = (0.45 + dayFactor * 2.05) * activeTheme.sunIntensityMul * (liveWeather?.isOvercast ? 0.72 : 1.0);
    } else {
      sunLight.color.copy(cMoon);
      sunLight.intensity = 0.35;
    }

    hemiLight.color.setHex(skyCfg.hemiSky);
    hemiLight.intensity = 0.32 + dayFactor * (isOvercast ? 0.74 : 0.82);
    scene.environmentIntensity = 0.16 + dayFactor * 0.84;

    const effectiveTwilight = Math.max(twilight * twilightAtten, skyCfg.twilightFloor * dayFactor);
    tmpZenith.setHex(skyCfg.zenith).lerp(cZenithTwilight, twilight * twilightAtten).lerp(cZenithNight, nightFactor * 0.96);
    tmpHorizon.setHex(skyCfg.horizon).lerp(cHorizonTwilight, twilight * twilightAtten).lerp(cHorizonNight, nightFactor * 0.95);
    tmpNadir.setHex(skyCfg.nadir).lerp(cNadirNight, nightFactor * 0.95);

    const cloudDens = liveWeather
      ? THREE.MathUtils.clamp(0.12 + liveWeather.cloudCover * 0.85, 0.1, 0.97)
      : skyCfg.cloudDensity;
    const windFactor = liveWeather
      ? THREE.MathUtils.clamp((liveWeather.windSpeedKmh ?? 14) / 16.0, 0.4, 3.2)
      : 1.0;

    tmpSunDir.set(sx, Math.sin(sunAngle) * radius, sz).normalize();
    skyUniforms.uZenithColor.value.copy(tmpZenith);
    skyUniforms.uHorizonColor.value.copy(tmpHorizon);
    skyUniforms.uNadirColor.value.copy(tmpNadir);
    skyUniforms.uCloudLightColor.value.setHex(skyCfg.cloudLight);
    skyUniforms.uCloudShadowColor.value.setHex(skyCfg.cloudShadow);
    skyUniforms.uSunDir.value.copy(tmpSunDir);
    skyUniforms.uSunColor.value.copy(cSunGlowDay).lerp(cSunGlowWarm, effectiveTwilight);
    skyUniforms.uTwilight.value = effectiveTwilight;
    skyUniforms.uNight.value = nightFactor;
    skyUniforms.uCloudDensity.value = cloudDens;
    skyUniforms.uTime.value = elapsed * (0.6 + windFactor * 0.4);

    if (cameraPos) skyDome.position.copy(cameraPos);

    cumulusMat.color.setHex(skyCfg.cumulus).lerp(cCloudPeach, twilight * twilightAtten * 0.65).lerp(cCloudNight, nightFactor * 0.85);
    const liveCumulusOp = liveWeather ? Math.max(0.18, liveWeather.cloudCover * 0.88) : skyCfg.cumulusOpacity;
    cumulusMat.opacity = (0.35 + dayFactor * (liveCumulusOp - 0.35)) * (1 - nightFactor * 0.55);
    for (const item of cumulusClusters) {
      item.cluster.position.x += item.speed * windFactor * dt;
      if (item.cluster.position.x > 2900) item.cluster.position.x = -2900;
    }

    if (scene.background && scene.background.isColor) scene.background.copy(tmpHorizon);
    if (scene.fog) {
      fog.color.copy(tmpHorizon);
      const effFogDensity = liveWeather
        ? Math.max(activeTheme.fogDensity, 0.00011 + liveWeather.fogOpacity * 0.00034)
        : activeTheme.fogDensity;
      const farEase = Math.min(1, 3000 / Math.max(1, cameraDist));
      fog.density = effFogDensity * (0.78 + nightFactor * 0.24) * farEase;
    }

    const effMist = liveWeather ? liveWeather.fogOpacity : (activeTheme.mistOpacity || 0);
    mistMat.opacity = effMist * (0.45 + 0.55 * dayFactor);
    if (mistMat.opacity > 0.01) {
      for (const item of mistSprites) {
        item.sp.position.x += item.speed * windFactor * dt;
        if (item.sp.position.x > 2400) item.sp.position.x = -2400;
      }
    }

    const effRain = liveWeather ? liveWeather.rainIntensity : (activeTheme.rainIntensity || 0);
    rainMat.opacity = effRain * 0.55;
    if (effRain > 0.01) {
      const arr = rainGeo.attributes.position.array;
      const windDx = (liveWeather ? (liveWeather.windSpeedKmh ?? 14) * 1.3 : 8.0) * dt;
      const dy = 260 * dt;
      for (let i = 0; i < arr.length; i += 6) {
        let rx = arr[i] + windDx;
        let ry = arr[i + 1] - dy;
        const rz = arr[i + 2];
        if (rx > rainHalfW) rx = -rainHalfW;
        if (ry < 0) ry = 540;
        arr[i] = rx; arr[i + 1] = ry; arr[i + 2] = rz;
        arr[i + 3] = rx - 0.8; arr[i + 4] = ry + 7.5; arr[i + 5] = rz;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    const effSnow = liveWeather?.snowIntensity || activeTheme.snowIntensity || 0;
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

    if (fireworksGroup.visible) {
      for (const fw of fwBursts) {
        const localT = (elapsed + fw.phase) % fw.period;
        const life = localT / fw.period;
        const arr = fw.geo.attributes.position.array;
        const expand = Math.pow(life, 0.55) * 1.65;
        const grav = 0.5 * 44 * localT * localT;
        for (let k = 0; k < fw.dirs.length; k += 3) {
          arr[k] = fw.originX + fw.dirs[k] * expand;
          arr[k + 1] = fw.originY + fw.dirs[k + 1] * expand - grav;
          arr[k + 2] = fw.originZ + fw.dirs[k + 2] * expand;
        }
        fw.geo.attributes.position.needsUpdate = true;
        fw.mat.opacity = Math.max(0, (1.0 - life) * (life < 0.08 ? life / 0.08 : 1.0));
      }
    }

    return { dayFactor, nightFactor, horizonColor: tmpHorizon, windFactor, sunDir: tmpSunDir, sunColor: sunLight.color };
  }

  return { skyDome, cloudGroup, setSeason, setAppearance, setLiveWeather, updateEnvironment };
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
