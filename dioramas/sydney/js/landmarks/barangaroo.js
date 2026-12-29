import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

function createCrownGlassTexture() {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');

  ctx.fillStyle = '#1b3854';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const hash = (a, b) => {
    const v = Math.sin(a * 19.31 + b * 73.17) * 43758.5453;
    return v - Math.floor(v);
  };

  const rows = 16, cols = 8;
  const rh = h / rows, cw = w / cols;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#0f2236';
    ctx.fillRect(0, r * rh, w, 3);
    for (let k = 0; k < cols; k++) {
      const rv = hash(k, r);
      ctx.fillStyle = rv > 0.72 ? '#3b6a90' : rv > 0.35 ? '#244b6d' : '#18324a';
      ctx.fillRect(k * cw + 1, r * rh + 3, cw - 2, rh - 4);
      if (rv > 0.58) {
        ectx.fillStyle = rv > 0.80 ? '#d8ecff' : '#ffd89a';
        ectx.fillRect(k * cw + 2, r * rh + 4, cw - 4, rh - 6);
      }
    }
  }
  const wrap = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: wrap(c), emissiveMap: wrap(ec) };
}

/**
 * Barangaroo precinct:
 * - Barangaroo Reserve: low stepped Hawkesbury sandstone foreshore ledges tucked right along
 *   the mapped seawall edge (clear of the coastal footpath)
 * - Crown Sydney (Wilkinson Eyre, 2020): 271 m twisting 3-petal sculptural glass tower with white
 *   diagrid fins and a procedural curtain-wall window texture for crisp day & night contrast
 */
export function buildBarangaroo(getElevation) {
  const group = new THREE.Group();
  group.name = 'Barangaroo';

  // 1. Crown Sydney (271 m architectural height) at (-1055, 321)
  const cx = -1055, cz = 321;
  const gY = Math.max(2.6, getElevation(cx, cz));
  addPedestrianObstacle(cx, cz, 34);

  const glassTex = createCrownGlassTexture();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: glassTex.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: glassTex.emissiveMap,
    emissiveIntensity: 0.0,
    roughness: 0.20,
    metalness: 0.58,
    envMapIntensity: 0.65,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xeff2f5,
    roughness: 0.48,
    metalness: 0.24,
    emissive: new THREE.Color(0xddeaff),
    emissiveIntensity: 0.0,
  });
  const crownUplight = applyUplightShader(finMat, { height: 271, span: 65, baseBoost: 0.45, topKeep: 0.35, roofDamp: 0.1 });
  const roofCapMat = new THREE.MeshStandardMaterial({ color: 0x3a434c, roughness: 0.78, metalness: 0.22 });

  const crownGroup = new THREE.Group();
  crownGroup.position.set(cx, gY - 1.0, cz);

  // Harbourside stepped podium with glazed bands & dark terrace roof cap
  const podium = new THREE.Mesh(new THREE.BoxGeometry(58, 18, 66), finMat);
  podium.position.set(0, 9.0, 0);
  podium.castShadow = true;
  podium.receiveShadow = true;
  const podiumGlass = new THREE.Mesh(new THREE.BoxGeometry(58.6, 10.5, 66.6), glassMat);
  podiumGlass.position.set(0, 9.2, 0);
  const podiumRoof = new THREE.Mesh(new THREE.BoxGeometry(57.2, 1.0, 65.2), roofCapMat);
  podiumRoof.position.set(0, 18.2, 0);
  crownGroup.add(podium, podiumGlass, podiumRoof);

  // Sculptural twisting 3-petal geometry built in stacked tapered tiers (total height = 271 m)
  const tiers = 28;
  const maxH = 271.0;
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const y0 = 16.0 + f * (maxH - 16.0);
    const th = (maxH - 16.0) / tiers + 0.18;
    const taper = f < 0.72 ? (1.0 - f * 0.22) : Math.max(0.28, (0.84 - (f - 0.72) * 1.95));
    const twist = f * 1.12; // ~64 degree helical rotation
    const petalRadius = 15.8 * taper;
    const petalOffset = 10.6 * taper;

    const tierGroup = new THREE.Group();
    tierGroup.position.y = y0 + th * 0.5;
    tierGroup.rotation.y = twist;

    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI * 2;
      const px = Math.cos(a) * petalOffset;
      const pz = Math.sin(a) * petalOffset;
      const petal = new THREE.Mesh(new THREE.CylinderGeometry(petalRadius * 0.94, petalRadius, th, 8), glassMat);
      petal.position.set(px, 0, pz);
      petal.scale.set(1.0, 1.0, 0.72);
      petal.rotation.y = -a;
      petal.castShadow = true;
      tierGroup.add(petal);

      // Signature slim white sculptural outer fin ribbon
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.85, th + 0.35, petalRadius * 1.25), finMat);
      fin.position.set(Math.cos(a) * (petalOffset + petalRadius * 0.80), 0, Math.sin(a) * (petalOffset + petalRadius * 0.80));
      fin.rotation.y = -a + 0.28;
      tierGroup.add(fin);
    }
    crownGroup.add(tierGroup);
  }
  const crownTop = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 7.2, 14, 9), finMat);
  crownTop.position.set(0, maxH - 6.0, 0);
  crownGroup.add(crownTop);

  mergeStatic(crownGroup);
  group.add(crownGroup);

  // 2. Barangaroo Reserve: low stepped Hawkesbury sandstone ledges tucked cleanly along seawall edge
  const sandstoneTex = getSandstoneTexture();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xc89f68, map: sandstoneTex, roughness: 0.92, metalness: 0.02 });
  const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0xac824e, map: sandstoneTex, roughness: 0.94, metalness: 0.02 });
  const boulders = new THREE.Group();
  const shorePts = [
    [-1008, -430], [-1040, -430], [-1074, -420], [-1100, -408], [-1125, -384],
    [-1130, -352], [-1128, -314], [-1124, -274], [-1122, -234], [-1142, -206],
    [-1142, -172], [-1136, -134],
  ];
  for (let i = 0; i < shorePts.length; i++) {
    const [bx, bz] = shorePts[i];
    // Outward edge right against water (0 m) and slight low step just behind (2.8 m inland toward headland center)
    const dirX = bx < -1050 ? 1 : 0;
    const dirZ = bz < -380 ? 1 : 0;
    for (let step = 0; step < 2; step++) {
      const rx = bx + step * (dirX * 3.0 + 0.5);
      const rz = bz + step * (dirZ * 2.8);
      const h = step === 0 ? 1.85 : 1.35;
      const w = 6.8 + ((i * 7 + step * 5) % 3) * 1.1;
      const d = 5.4 + ((i * 3 + step * 4) % 3) * 0.9;
      const rock = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), (i + step) % 2 === 0 ? rockMat : rockDarkMat);
      rock.position.set(rx, WATER_LEVEL + (step === 0 ? 0.55 : 1.55), rz);
      rock.rotation.y = (i * 0.55 + step * 0.35);
      rock.receiveShadow = true;
      rock.castShadow = true;
      boulders.add(rock);
    }
  }
  mergeStatic(boulders);
  group.add(boulders);

  const halos = [
    { position: [cx, 258, cz], radius: 38, color: 0x99ccff, strength: 0.24, pulse: 0.08 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    crownUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    crownUplight.uUplightTime.value = elapsed;
    glassMat.emissiveIntensity = nightFactor * 0.85;
    finMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.42 : 0.08);
    void gY;
  }

  return { group, halos, update, setAppearance };
}
