import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';

/**
 * Exclusions added incrementally as each Phase 3 landmark is built.
 * Each entry: { x, z, r } or { x0, x1, z0, z1 }.
 */
export const LANDMARK_EXCLUSIONS = [
  // 1. Sydney Opera House (Bennelong Point — exact OSM relation 9596872)
  { x0: 175, x1: 318, z0: -330, z1: -143 },
  // 2. Sydney Harbour Bridge (4 granite pylons + cross-walls)
  { x0: -332, x1: -268, z0: -550, z1: -498 },
  { x0: -70, x1: -6, z0: -1052, z1: -1000 },
  // 3. Circular Quay (Wharves 2-6 + station viaduct + 1845 Customs House; keeps AMP & Gateway)
  { x0: -256, x1: -28, z0: 120, z1: 258 },
  { x0: -178, x1: -124, z0: 292, z1: 345 },
  // 4. The Rocks (OPT b[324]/b[341] + Campbell's Stores b[2513])
  { x0: -265, x1: -194, z0: -215, z1: -42 },
  { x0: -338, x1: -274, z0: -290, z1: -196 },
  // 5. Luna Park (Milsons Point)
  { x0: -295, x1: -180, z0: -1375, z1: -1185 },
  // 6. Barangaroo (Crown Sydney only; preserves One Sydney Harbour T1/T2)
  { x: -1055, z: 321, r: 36 },
  // 7. Sydney Tower (Centrepoint + Westfield podium b[8])
  { x: -328.6, z: 1252.0, r: 20 },
  // 8. Queen Victoria Building (b[2]/b[105]/b[106]/b[127])
  { x0: -558, x1: -516, z0: 1296, z1: 1492 },
  // 9. St Mary's Cathedral (b[1494])
  { x0: 52, x1: 120, z0: 1268, z1: 1388 },
  // 10. Government House (b[308]/b[309]/b[2292])
  { x0: 192, x1: 264, z0: 30, z1: 116 },
  // 11. Fort Denison / Muddawahnyuh (b[4133]/b[384])
  { x: 1209, z: -484, r: 58 },
];

function isExcluded(cx, cz) {
  for (let i = 0; i < LANDMARK_EXCLUSIONS.length; i++) {
    const ex = LANDMARK_EXCLUSIONS[i];
    if (ex.r !== undefined) {
      if (Math.hypot(cx - ex.x, cz - ex.z) < ex.r) return true;
    } else if (cx >= ex.x0 && cx <= ex.x1 && cz >= ex.z0 && cz <= ex.z1) {
      return true;
    }
  }
  return false;
}

export function preloadIllustratedTextures() {
  return Promise.resolve([
    makeFacadeTexture(0), // 0: CBD curtain-wall glass tower
    makeFacadeTexture(1), // 1: Concrete & steel commercial
    makeFacadeTexture(2), // 2: The Rocks golden sandstone & heritage brick
    makeFacadeTexture(3), // 3: Kirribilli / Millers Point terrace & residential
    makeFacadeTexture(4), // 4: Walsh Bay timber wharf shed
  ]);
}

function makeFacadeTexture(style) {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const hash = (a, b) => {
    const v = Math.sin(a * 12.9898 + b * 78.233 + style * 37.13) * 43758.5453;
    return v - Math.floor(v);
  };

  if (style === 0) {
    // Sleek Sydney CBD blue-slate curtain wall with crisp spandrels
    ctx.fillStyle = '#25394c';
    ctx.fillRect(0, 0, w, h);
    const cols = 4, rows = 8;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#182633';
      ctx.fillRect(0, r * rh, w, 6);
      ctx.fillStyle = '#476178';
      ctx.fillRect(0, r * rh + 6, w, 1.5);
      for (let k = 0; k < cols; k++) {
        const rv = hash(k, r);
        ctx.fillStyle = rv > 0.72 ? '#426b88' : rv > 0.38 ? '#2f4e68' : '#1f3344';
        ctx.fillRect(k * cw + 2, r * rh + 7, cw - 4, rh - 8);
        ctx.fillStyle = 'rgba(165,205,235,0.16)';
        ctx.fillRect(k * cw + 2, r * rh + 7, (cw - 4) * 0.38, rh - 8);
        if (rv > 0.56) {
          ectx.fillStyle = rv > 0.80 ? '#d8ecff' : '#ffdca2';
          ectx.fillRect(k * cw + 4, r * rh + 9, cw - 8, rh - 12);
        }
      }
    }
  } else if (style === 1) {
    // Modern concrete, limestone & steel commercial office
    ctx.fillStyle = '#cfc9be';
    ctx.fillRect(0, 0, w, h);
    const cols = 4, rows = 8;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#b4aea2';
      ctx.fillRect(0, r * rh, w, 3);
      for (let k = 0; k < cols; k++) {
        const rv = hash(k, r);
        ctx.fillStyle = '#3c4c59';
        ctx.fillRect(k * cw + 5, r * rh + 9, cw - 10, rh - 14);
        if (rv > 0.58) {
          ectx.fillStyle = rv > 0.82 ? '#ffefc4' : '#ffd58c';
          ectx.fillRect(k * cw + 6, r * rh + 10, cw - 12, rh - 16);
        }
      }
    }
  } else if (style === 2) {
    // The Rocks heritage Hawkesbury sandstone & Colonial brick
    ctx.fillStyle = '#c8a774';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = 'rgba(105,74,38,0.18)';
      ctx.fillRect(0, y, w, 1);
    }
    const cols = 3, rows = 6;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const wx = k * cw + 9, wy = r * rh + 10, ww = cw - 18, wh = rh - 18;
        ctx.fillStyle = '#f2ede2';
        ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        ctx.fillStyle = '#2d3540';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#f2ede2';
        ctx.fillRect(wx, wy + wh * 0.48, ww, 1.5);
        if (hash(k, r) > 0.48) {
          ectx.fillStyle = '#ffcb74';
          ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
  } else if (style === 3) {
    // Kirribilli / Millers Point terraces & residential apartments
    ctx.fillStyle = '#dfd8ca';
    ctx.fillRect(0, 0, w, h);
    const cols = 4, rows = 7;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = 'rgba(110,104,96,0.22)';
      ctx.fillRect(0, r * rh, w, 2);
      for (let k = 0; k < cols; k++) {
        const wx = k * cw + 6, wy = r * rh + 10, ww = cw - 12, wh = rh - 17;
        ctx.fillStyle = '#33404b';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#5c666e';
        ctx.fillRect(wx - 1, wy + wh - 2, ww + 2, 3);
        if (hash(k, r) > 0.50) {
          ectx.fillStyle = hash(r, k) > 0.7 ? '#ffe09c' : '#ffbd66';
          ectx.fillRect(wx + 1, wy + 1, ww - 2, wh - 3);
        }
      }
    }
  } else {
    // Walsh Bay timber wharf warehouse (weathered jarrah/ironbark cladding)
    ctx.fillStyle = '#7c5d42';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? 'rgba(40,26,16,0.22)' : 'rgba(220,185,140,0.08)';
      ctx.fillRect(x, 0, 2, h);
    }
    const cols = 3, rows = 4;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const wx = k * cw + 8, wy = r * rh + 14, ww = cw - 16, wh = rh - 24;
        ctx.fillStyle = '#2d2c2a';
        ctx.fillRect(wx, wy, ww, wh);
        if (hash(k, r) > 0.62) {
          ectx.fillStyle = '#ffcb80';
          ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

function makeBucket() {
  return { pos: [], norm: [], uv: [], col: [] };
}

function pushQuad(b, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1, col) {
  b.pos.push(
    p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
    p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
  );
  for (let i = 0; i < 6; i++) {
    b.norm.push(nx, ny, nz);
    b.col.push(col[0], col[1], col[2]);
  }
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

function pushTri(b, p0, p1, p2, col) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  for (let i = 0; i < 3; i++) {
    b.norm.push(nx, ny, nz);
    b.col.push(col[0], col[1], col[2]);
  }
  b.uv.push(0, 0, 1, 0, 0.5, 1);
}

function buildBucketMesh(b, mat, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

export function buildOSMBuildings(buildingsData, getElevation, assets, pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'SydneyBuildingsGroup';

  const styleBuckets = [makeBucket(), makeBucket(), makeBucket(), makeBucket(), makeBucket()];
  const roofFlatBucket = makeBucket();
  const roofTileBucket = makeBucket();

  const hw = WORLD_WIDTH * 0.5 - 2;
  const hd = WORLD_DEPTH * 0.5 - 2;
  const list = buildingsData?.buildings || [];
  let builtCount = 0;

  const tmpCol = new THREE.Color();
  const wallTints = [
    [0x98b0c6, 0x829bb2, 0xa8b8c8, 0x768fa6, 0xb2bcc6], // glass towers
    [0xf0ece4, 0xe2dcd0, 0xd8d2c6, 0xebe6dc], // concrete/commercial
    [0xecd4ab, 0xdcb48a, 0xc99672, 0xe4c694], // Rocks sandstone & brick
    [0xf2ece1, 0xe6dfd3, 0xd8d0c4, 0xebd9c8], // terraces/apartments
    [0xccb59a, 0xb89e82, 0xd4c0a8, 0xa89078], // Walsh Bay timber
  ];
  const tileRoofs = [0xb3523a, 0xa44832, 0xc06246, 0x8e4a38, 0x61676e];
  const flatRoofs = [0x6f757c, 0x5c646d, 0x85898c, 0x4d555e];

  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const pts = b.p;
    if (!pts || pts.length < 3) continue;

    let cx = 0, cz = 0;
    let out = false;
    for (let j = 0; j < pts.length; j++) {
      const [px, pz] = pts[j];
      cx += px; cz += pz;
      if (Math.abs(px) > hw || Math.abs(pz) > hd) out = true;
    }
    if (out) continue;
    cx /= pts.length;
    cz /= pts.length;

    if (isExcluded(cx, cz)) continue;

    // Ground height across footprint corners so buildings never float on Sydney's hills
    let baseY = getElevation(cx, cz);
    for (let j = 0; j < pts.length; j++) {
      const gy = getElevation(pts[j][0], pts[j][1]);
      if (gy > 0.5 && gy < baseY) baseY = gy;
    }
    if (baseY < 0.8) {
      if (pierIndex && pierIndex.isOnPier(cx, cz)) {
        baseY = 2.6;
      } else {
        continue;
      }
    }

    const rawH = Math.max(3.2, Number(b.h) || 10.0);
    const mh = Math.max(0, Number(b.mh) || 0);
    const yBot = mh > 0.5 ? baseY + mh : baseY - 0.8;
    const yTop = baseY + rawH;
    if (yTop - yBot < 1.2) continue;

    // Winding check (ensure outward normals)
    let sa = 0;
    for (let j = 0; j < pts.length; j++) {
      const [x1, z1] = pts[j];
      const [x2, z2] = pts[(j + 1) % pts.length];
      sa += x1 * z2 - x2 * z1;
    }
    const ring = sa < 0 ? pts.slice().reverse() : pts;

    const style = Math.max(0, Math.min(4, b.c ?? 1));
    const bucket = styleBuckets[style];
    const tintPalette = wallTints[style];
    tmpCol.setHex(tintPalette[(i * 7) % tintPalette.length]);
    const wCol = [tmpCol.r, tmpCol.g, tmpCol.b];

    const uScale = style === 0 ? 1 / 14 : style === 1 ? 1 / 13 : 1 / 11;
    const vScale = style === 0 ? 1 / 28 : style === 1 ? 1 / 26 : 1 / 18;
    const wallH = yTop - yBot;

    for (let j = 0; j < ring.length; j++) {
      const [x1, z1] = ring[j];
      const [x2, z2] = ring[(j + 1) % ring.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.35) continue;
      // Outward normal for CW ring in (x, z)
      const nx = dz / len;
      const nz = -dx / len;
      pushQuad(
        bucket,
        [x1, yBot, z1],
        [x2, yBot, z2],
        [x2, yTop, z2],
        [x1, yTop, z1],
        nx, 0, nz,
        0, 0, len * uScale, wallH * vScale,
        wCol
      );
    }

    // Roof geometry: red-tiled pitched roofs for Kirribilli/Millers Point terraces & low residential (c === 3)
    const c2d = ring.map(([px, pz]) => new THREE.Vector2(px, -pz));
    let tris;
    try {
      tris = THREE.ShapeUtils.triangulateShape(c2d, []);
    } catch {
      tris = [];
    }

    const usePitchedTile = (style === 3 && rawH < 18.0 && ring.length <= 10) || (style === 2 && rawH < 15.0 && i % 3 === 0);
    if (usePitchedTile) {
      tmpCol.setHex(tileRoofs[(i * 11) % (tileRoofs.length - 1)]);
      const rCol = [tmpCol.r, tmpCol.g, tmpCol.b];
      const ridgeH = Math.min(3.6, Math.max(1.8, rawH * 0.22));
      for (let j = 0; j < ring.length; j++) {
        const [x1, z1] = ring[j];
        const [x2, z2] = ring[(j + 1) % ring.length];
        pushTri(roofTileBucket, [x1, yTop, z1], [x2, yTop, z2], [cx, yTop + ridgeH, cz], rCol);
      }
    } else {
      const targetRoof = style === 4 ? roofTileBucket : roofFlatBucket;
      tmpCol.setHex(style === 4 ? 0x626b72 : flatRoofs[(i * 5) % flatRoofs.length]);
      const rCol = [tmpCol.r, tmpCol.g, tmpCol.b];
      for (const [ia, ib, ic] of tris) {
        const [ax, az] = ring[ia];
        const [bx, bz] = ring[ib];
        const [cxp, czp] = ring[ic];
        const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
        if (ny >= 0) {
          targetRoof.pos.push(ax, yTop, az, bx, yTop, bz, cxp, yTop, czp);
        } else {
          targetRoof.pos.push(ax, yTop, az, cxp, yTop, czp, bx, yTop, bz);
        }
        for (let k = 0; k < 3; k++) {
          targetRoof.norm.push(0, 1, 0);
          targetRoof.col.push(rCol[0], rCol[1], rCol[2]);
        }
        targetRoof.uv.push(ax * 0.05, az * 0.05, bx * 0.05, bz * 0.05, cxp * 0.05, czp * 0.05);
      }
    }
    builtCount++;
  }

  const nightMats = [];
  const wallNames = ['CBDGlassTowers', 'CommercialBuildings', 'RocksHeritageBuildings', 'TerraceResidential', 'WharfTimberSheds'];
  for (let s = 0; s < 5; s++) {
    const tex = assets[s];
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: tex.map,
      emissive: new THREE.Color(s === 0 ? 0xeaf4ff : 0xffd28a),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: s === 0 ? 0.40 : s === 1 ? 0.65 : 0.85,
      metalness: s === 0 ? 0.26 : s === 1 ? 0.16 : 0.04,
      envMapIntensity: s === 0 ? 0.45 : 0.7,
      side: THREE.DoubleSide,
    });
    nightMats.push({ mat, gain: s === 0 ? 0.72 : 0.68 });
    const mesh = buildBucketMesh(styleBuckets[s], mat, wallNames[s]);
    if (mesh) group.add(mesh);
  }

  const flatMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const tileMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const rfMesh = buildBucketMesh(roofFlatBucket, flatMat, 'BuildingFlatRoofs');
  const rtMesh = buildBucketMesh(roofTileBucket, tileMat, 'BuildingTileRoofs');
  if (rfMesh) group.add(rfMesh);
  if (rtMesh) group.add(rtMesh);

  let _nightFactor = 0;
  function updateNightLights(nightFactor) {
    _nightFactor = nightFactor;
    for (let i = 0; i < nightMats.length; i++) {
      nightMats[i].mat.emissiveIntensity = nightFactor * nightMats[i].gain;
    }
  }

  function setAppearance(id) {
    // Re-apply subtle brightness lift on Vivid / NYE nights
    const mult = id === 'vivid' ? 1.12 : id === 'nye' ? 1.18 : 1.0;
    for (let i = 0; i < nightMats.length; i++) {
      nightMats[i].mat.emissiveIntensity = _nightFactor * nightMats[i].gain * mult;
    }
  }

  return { group, builtCount, updateNightLights, setAppearance };
}
