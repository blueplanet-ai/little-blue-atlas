import * as THREE from 'three';
import { isLite } from '../device.js';

// Exact mapped outlines in Grand Palais local frame (x east toward Petit Palais, z south toward Seine)
// Source: OpenStreetMap (ODbL)
export const GP_HALL_RING = [
  [-104.5,-47.6],[-94.7,56.5],[-93.4,56.4],[-92.7,55.3],[-41.9,55.2],[-41.7,98.4],[-43.9,98.3],[-43.8,109.7],
  [-41.7,109.7],[-41.7,111.3],[-40.6,111.3],[-40.6,111.7],[-38.3,112.9],[-37.5,114.6],[-37.3,116.7],[-36.9,116.7],
  [-36.9,117.8],[-30.3,117.8],[-30.5,116.7],[-29.8,116.6],[-29.6,115.9],[-21.6,119.1],[-13.1,121.4],[-6.1,122.5],
  [-6.1,123.1],[-2.1,123.1],[-2.1,121.7],[3.3,121.6],[3.3,123.0],[7.4,123.0],[7.3,122.3],[13.0,121.6],
  [20.5,119.8],[30.6,115.7],[31.1,115.9],[31.0,116.5],[31.5,116.5],[31.5,117.6],[38.1,117.6],[38.0,116.9],
  [40.2,116.9],[40.2,115.3],[40.8,115.5],[42.1,117.5],[43.8,116.0],[42.6,114.4],[41.6,115.3],[40.1,114.7],
  [41.4,111.1],[39.9,110.1],[39.9,109.4],[42.5,106.8],[43.3,106.7],[44.3,108.3],[47.7,107.0],[48.4,108.4],
  [47.4,109.5],[49.3,111.2],[50.7,109.3],[48.8,108.0],[48.4,107.1],[50.0,107.1],[49.9,104.9],[50.8,104.9],
  [50.7,98.3],[49.6,98.3],[49.3,36.2],[54.4,35.7],[54.4,32.9],[55.6,33.0],[55.5,31.5],[57.3,31.4],
  [57.3,25.7],[55.5,25.7],[55.5,24.3],[54.4,24.3],[54.3,21.5],[51.7,21.5],[51.4,-11.5],[51.6,-14.2],
  [54.3,-14.2],[54.3,-16.9],[55.5,-17.0],[55.4,-18.4],[57.3,-18.5],[57.2,-24.1],[55.5,-24.1],[55.5,-25.7],
  [54.4,-25.7],[54.4,-28.5],[49.4,-28.9],[49.2,-91.1],[50.3,-91.0],[50.4,-97.6],[49.6,-97.6],[49.6,-99.7],
  [48.0,-99.7],[48.2,-100.4],[50.2,-101.6],[49.0,-103.2],[47.0,-102.1],[48.0,-101.2],[47.3,-99.7],[43.8,-101.0],
  [42.8,-99.5],[42.1,-99.5],[39.4,-102.2],[39.4,-102.9],[40.9,-103.9],[39.6,-107.2],[41.1,-108.0],[42.1,-106.9],
  [43.5,-108.7],[41.7,-110.2],[40.3,-108.2],[39.7,-108.0],[39.7,-109.5],[37.6,-109.5],[37.6,-110.3],[31.0,-110.3],
  [31.0,-109.2],[30.6,-109.2],[30.3,-108.5],[25.0,-110.8],[17.2,-113.2],[6.8,-114.9],[6.8,-116.8],[2.9,-116.7],
  [2.6,-113.6],[-2.3,-113.6],[-2.6,-116.8],[-6.6,-116.7],[-6.6,-114.9],[-11.9,-114.2],[-17.6,-112.9],[-24.1,-110.8],
  [-29.9,-108.3],[-30.3,-109.1],[-30.7,-109.1],[-30.7,-110.2],[-37.3,-110.2],[-38.0,-106.6],[-38.7,-105.4],[-41.0,-104.2],
  [-41.0,-103.8],[-42.1,-103.7],[-42.1,-102.2],[-44.2,-102.2],[-44.2,-90.8],[-42.1,-90.8],[-42.1,-47.6],[-69.0,-47.6],
  [-69.2,-49.9],[-69.8,-49.9],[-69.8,-47.4],[-70.3,-47.4],[-70.3,-46.6],[-76.2,-46.6],[-76.2,-47.4],[-76.7,-47.4],
  [-76.6,-49.9],[-77.3,-49.8],[-77.4,-47.6],
];

export const GP_REAR_RING = [
  [-94.2,61.0],[-104.5,-47.6],[-105.4,-48.8],[-106.5,-48.9],[-107.0,-53.3],[-106.6,-53.3],[-106.8,-54.1],[-105.8,-54.2],
  [-107.0,-64.1],[-107.9,-64.0],[-108.6,-66.3],[-117.2,-65.9],[-117.5,-68.2],[-118.3,-68.1],[-118.4,-69.0],[-141.6,-66.4],
  [-141.4,-65.4],[-142.3,-65.4],[-142.0,-63.0],[-150.9,-62.0],[-150.6,-59.6],[-153.0,-59.4],[-152.6,-56.3],[-153.4,-55.5],
  [-153.8,-54.4],[-153.4,-52.7],[-152.2,-51.9],[-147.0,-6.3],[-150.2,-5.9],[-149.8,-2.7],[-151.6,-2.6],[-151.1,2.0],
  [-149.3,1.8],[-149.0,5.0],[-148.6,4.9],[-148.5,5.4],[-146.5,5.2],[-145.6,12.9],[-147.7,13.2],[-147.6,13.6],
  [-148.0,13.7],[-147.7,16.9],[-149.4,17.0],[-148.9,21.7],[-147.2,21.5],[-146.8,24.6],[-143.6,24.3],[-138.6,69.9],
  [-139.5,70.9],[-139.8,71.9],[-139.2,73.6],[-138.1,74.2],[-137.8,77.4],[-135.4,77.1],[-135.2,79.6],[-126.3,78.5],
  [-126.0,80.9],[-125.3,80.8],[-125.2,81.7],[-101.9,79.2],[-102.1,78.2],[-101.4,78.0],[-101.4,75.9],[-92.7,74.7],
  [-92.8,73.1],[-92.5,73.1],[-92.5,72.3],[-91.6,72.2],[-92.8,61.6],[-93.7,61.7],[-93.8,60.9],
];

const GP_ATTIC_RING = [
  [27.7,-28.0],[27.5,-97.3],[16.2,-102.1],[7.1,-104.3],[-1.3,-104.8],[-9.7,-104.0],[-17.9,-101.8],[-28.9,-97.2],
  [-28.7,-27.7],[-76.8,-27.5],[-76.6,31.4],[-28.9,31.1],[-28.7,100.2],[-16.6,104.7],[-8.6,106.4],[-0.2,107.1],
  [8.0,106.1],[16.3,104.0],[27.7,100.0],[27.6,30.9],[38.8,30.9],[38.6,-28.0],
];

const GP_NAVE_HOLE = [
  [21.4,-20.5],[21.4,-93.5],[14.0,-98.8],[6.0,-101.8],[-0.5,-102.6],[-7.5,-101.8],[-15.0,-98.8],[-22.5,-93.5],
  [-22.5,-20.5],[-50.0,-20.5],[-55.0,-19.7],[-62.4,-15.3],[-67.5,-7.8],[-69.3,1.5],[-67.5,10.8],[-62.4,18.3],[-55.0,22.7],[-50.0,23.5],[-22.5,23.5],[-22.5,95.5],[-15.0,101.0],[-7.5,103.6],[-0.5,104.6],
  [6.5,103.6],[14.0,100.8],[21.4,95.5],[21.4,23.5],[38.0,23.5],[38.0,-20.5],
];

let _galleryTex = null;
let _glassTex = null;

/** Tall Beaux-Arts exhibition-hall facade texture (tall arched gallery windows, pilasters, cornice). */
export function getPalaceGalleryTextures() {
  if (_galleryTex) return _galleryTex;
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Warm Lutetian limestone ashlar background
  ctx.fillStyle = '#e7decb';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(115, 102, 84, 0.14)';
  for (let y = 0; y < h; y += 12) ctx.fillRect(0, y, w, 1);

  // Entablature & dentil cornice at top, rusticated plinth at bottom
  ctx.fillStyle = '#d3c7b0';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillStyle = '#b4a58c';
  ctx.fillRect(0, 26, w, 4);
  ctx.fillStyle = '#d7cbb5';
  ctx.fillRect(0, h - 38, w, 38);
  ctx.fillStyle = '#b2a48c';
  ctx.fillRect(0, h - 40, w, 3);

  // 4 monumental tall arched gallery bays (NOT residential apartments)
  const bays = 4;
  const bw = w / bays;
  for (let i = 0; i < bays; i++) {
    const bx = i * bw;
    // Fluted stone pilasters flanking each bay
    ctx.fillStyle = '#efe7d7';
    ctx.fillRect(bx + 2, 30, 8, h - 70);
    ctx.fillRect(bx + bw - 10, 30, 8, h - 70);
    ctx.fillStyle = 'rgba(130, 118, 98, 0.25)';
    ctx.fillRect(bx + 10, 30, 2, h - 70);
    ctx.fillRect(bx + bw - 12, 30, 2, h - 70);

    // Tall arched gallery window
    const wx = bx + 15;
    const ww = bw - 30;
    const wyTop = 58;
    const wyBot = h - 50;
    const r = ww * 0.5;
    ctx.fillStyle = '#2d3b49';
    ctx.beginPath();
    ctx.moveTo(wx, wyBot);
    ctx.lineTo(wx, wyTop + r);
    ctx.arc(wx + r, wyTop + r, r, Math.PI, 0);
    ctx.lineTo(wx + ww, wyBot);
    ctx.closePath();
    ctx.fill();

    // Stone archivolts & fine mullions
    ctx.strokeStyle = '#c5b89f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#8b99a3';
    ctx.fillRect(wx + ww * 0.5 - 1, wyTop + 4, 2, wyBot - wyTop - 4);
    for (let gy = wyTop + r + 20; gy < wyBot - 10; gy += 28) {
      ctx.fillRect(wx + 2, gy, ww - 4, 1.5);
    }

    // Warm subtle museum interior glow at night
    ectx.fillStyle = i % 2 === 0 ? '#ffd084' : '#e8b366';
    ectx.beginPath();
    ectx.moveTo(wx + 2, wyBot - 2);
    ectx.lineTo(wx + 2, wyTop + r);
    ectx.arc(wx + r, wyTop + r, r - 2, Math.PI, 0);
    ectx.lineTo(wx + ww - 2, wyBot - 2);
    ectx.closePath();
    ectx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  _galleryTex = { map, emissiveMap };
  return _galleryTex;
}

/** Pale grey-blue glass roof texture with fine close Réséda green-grey ribs. */
function getGrandPalaisGlassTextures() {
  if (_glassTex) return _glassTex;
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');

  // Pale cool grey-blue glass gradient with subtle sky sheen
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#c6dae5');
  grad.addColorStop(0.45, '#b2cad8');
  grad.addColorStop(0.55, '#c2d7e3');
  grad.addColorStop(1.0, '#9cb8c9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle pane-to-pane glass variation
  const cols = 16;
  const rows = 16;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const v = ((r * 7 + col * 13) % 5) - 2;
      ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v * 0.03})` : `rgba(38,62,74,${-v * 0.025})`;
      ctx.fillRect(col * cw, r * ch, cw, ch);
    }
  }

  // Emissive base: bright glass panes
  ectx.fillStyle = '#e8e8e8';
  ectx.fillRect(0, 0, w, h);

  // Fine glazing bars (every column & row)
  ctx.fillStyle = '#738d83';
  ectx.fillStyle = '#484848';
  for (let col = 0; col < cols; col++) {
    ctx.fillRect(col * cw, 0, 2.5, h);
    ectx.fillRect(col * cw, 0, 2.5, h);
  }
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * ch, w, 2.0);
    ectx.fillRect(0, r * ch, w, 2.0);
  }

  // Medium Réséda green-grey structural purlins & secondary ribs
  ctx.fillStyle = '#536f65';
  ectx.fillStyle = '#1d1d1d';
  for (let col = 0; col < cols; col += 4) {
    ctx.fillRect(col * cw - 1, 0, 5.5, h);
    ectx.fillRect(col * cw - 1, 0, 5.5, h);
  }
  for (let r = 0; r < rows; r += 4) {
    ctx.fillRect(0, r * ch - 1, w, 4.5);
    ectx.fillRect(0, r * ch - 1, w, 4.5);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  _glassTex = { map, emissiveMap };
  return _glassTex;
}

/** Signed area in XZ (negative => CCW when viewed from +Y). */
export function signedAreaXZ(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    a += x1 * z2 - x2 * z1;
  }
  return a * 0.5;
}

/**
 * Extrude a closed XZ polygon ring into vertical walls (carrying down to yBot)
 * and an optional horizontal cap at yTop (with optional hole rings).
 */
export function addExtrudedRing(parent, ring, yBot, yTop, wallMat, {
  holes = [],
  roofMat = null,
  uScale = 1 / 16.0,
  castShadow = true,
} = {}) {
  const outer = signedAreaXZ(ring) > 0 ? ring.slice().reverse() : ring;
  const wallPos = [];
  const wallUv = [];

  const pushWalls = (pts) => {
    let accU = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.05) continue;
      const u0 = accU * uScale;
      const u1 = (accU + len) * uScale;
      accU += len;
      wallPos.push(
        x1, yBot, z1,  x2, yBot, z2,  x2, yTop, z2,
        x1, yBot, z1,  x2, yTop, z2,  x1, yTop, z1
      );
      wallUv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    }
  };
  pushWalls(outer);

  const holeRingsCW = [];
  for (const h of holes) {
    if (!h || h.length < 3) continue;
    const cw = signedAreaXZ(h) < 0 ? h.slice().reverse() : h;
    holeRingsCW.push(cw);
    pushWalls(cw);
  }

  if (wallPos.length > 0) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
    wGeo.computeVertexNormals();
    const wMesh = new THREE.Mesh(wGeo, wallMat);
    wMesh.castShadow = castShadow;
    wMesh.receiveShadow = true;
    parent.add(wMesh);
  }

  if (roofMat) {
    // ShapeUtils expects CCW in 2D (x, -z) -> upward normal (+y)
    const contour = outer.map(([x, z]) => new THREE.Vector2(x, -z));
    const holeVecs = holeRingsCW.map((h) => h.map(([x, z]) => new THREE.Vector2(x, -z)));
    const tris = THREE.ShapeUtils.triangulateShape(contour, holeVecs);
    const allPts = contour.concat(...holeVecs);
    const rPos = [];
    const rUv = [];
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const pa = allPts[a], pb = allPts[b], pc = allPts[c];
      rPos.push(pa.x, yTop, -pa.y, pb.x, yTop, -pb.y, pc.x, yTop, -pc.y);
      rUv.push(pa.x * 0.05, -pa.y * 0.05, pb.x * 0.05, -pb.y * 0.05, pc.x * 0.05, -pc.y * 0.05);
    }
    if (rPos.length > 0) {
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
      rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
      rGeo.computeVertexNormals();
      const rMesh = new THREE.Mesh(rGeo, roofMat);
      rMesh.castShadow = castShadow;
      rMesh.receiveShadow = true;
      parent.add(rMesh);
    }
  }
}

/**
 * Builds the Grand Palais inside `root` (local frame: x east, z south, y up from baseY = 10 m).
 * Returns references to materials animated by update() / setAppearance().
 */
export function addGrandPalais(root, mats) {
  const { stoneMat, slateMat, bronzeMat, goldMat, recessMat, ironGreenMat, naveFloorMat } = mats;
  const { map: galMap, emissiveMap: galEmissive } = getPalaceGalleryTextures();
  const galleryMat = new THREE.MeshStandardMaterial({
    color: 0xe9e1cf,
    map: galMap,
    emissive: new THREE.Color(0xffcd82),
    emissiveMap: galEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });

  const { map: glassMap, emissiveMap: glassEmissive } = getGrandPalaisGlassTextures();
  const glassVaultMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0xdcebf2,
    map: glassMap,
    emissive: new THREE.Color(0xffca7a),
    emissiveMap: glassEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.20,
    transparent: true,
    opacity: 0.88,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const colSegs = isLite ? 6 : 8;
  const domeSegs = isLite ? 12 : 20;

  // =========================================================================
  // 1. GRAND PALAIS HALL & MIDDLE WING WALLS (from exact GP_HALL_RING)
  // =========================================================================
  // Base stylobate & deep foundation (-6 m to +1.8 m) follows exact mapped footprint
  addExtrudedRing(root, GP_HALL_RING, -6.0, 1.8, stoneMat, { roofMat: stoneMat, uScale: 1 / 12 });

  // Main outer wall (1.8 m to 18.2 m): recess east colonnade & central entrance bays behind columns and portico
  const hallWallRing = GP_HALL_RING.map(([x, z]) => {
    if (x > 46.0 && z >= -91.5 && z <= 98.5) {
      return [42.2, z];
    }
    return [x, z];
  });
  addExtrudedRing(root, hallWallRing, 1.8, 18.2, galleryMat, { uScale: 1 / 18 });

  // Continuous entablature & perimeter cornice (18.2 m to 20.0 m) back out to exact GP_HALL_RING
  addExtrudedRing(root, GP_HALL_RING, 18.2, 20.0, stoneMat, {
    holes: [GP_NAVE_HOLE],
    roofMat: slateMat,
    uScale: 1 / 14,
  });

  // Raised inner attic/parapet surrounding the glass nave (Part 7: 20.0 m to 25.0 m)
  addExtrudedRing(root, GP_ATTIC_RING, 20.0, 25.0, stoneMat, {
    holes: [GP_NAVE_HOLE],
    roofMat: slateMat,
    uScale: 1 / 16,
  });

  // Underside of the cornice over the recessed east wall, or the sky shows between the columns and the roof
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.3, 190.0), stoneMat);
  soffit.position.set(45.6, 18.3, 3.5);
  root.add(soffit);

  // Interior dark nave floor (visible beneath translucent glass & through arched east window)
  const naveFloor = new THREE.Mesh(new THREE.BoxGeometry(44, 0.8, 194), naveFloorMat);
  naveFloor.position.set(-0.5, 0.6, 1.0);
  const crossFloor = new THREE.Mesh(new THREE.BoxGeometry(108, 0.8, 44), naveFloorMat);
  crossFloor.position.set(-15.0, 0.6, 1.5);
  root.add(naveFloor, crossFloor);

  // =========================================================================
  // 2. EAST COLONNADE (Paired Ionic columns) & CENTRAL ENTRANCE PORTICO
  // =========================================================================
  const addIonicColumn = (cx, cz, yBase = 1.8, h = 16.4, r = 0.72) => {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.88, r, h - 1.2, colSegs), stoneMat);
    shaft.position.set(cx, yBase + (h - 1.2) * 0.5 + 0.6, cz);
    shaft.castShadow = !isLite;
    const base = new THREE.Mesh(new THREE.BoxGeometry(r * 2.5, 0.7, r * 2.5), stoneMat);
    base.position.set(cx, yBase + 0.35, cz);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(r * 2.7, 0.75, r * 2.3), stoneMat);
    cap.position.set(cx, yBase + h - 0.35, cz);
    root.add(shaft, base, cap);
  };

  // Paired Ionic colonnade along the north & south east wings (x = 47.6)
  for (const [zStart, zEnd] of [[-86.0, -34.0], [41.0, 93.0]]) {
    const pairCount = isLite ? 5 : 7;
    for (let i = 0; i < pairCount; i++) {
      const zMid = zStart + (i / (pairCount - 1)) * (zEnd - zStart);
      addIonicColumn(47.6, zMid - 1.45);
      addIonicColumn(47.6, zMid + 1.45);
    }
  }

  // Monumental Central Entrance Portico (Part 0: x = 38.6..55.7, z = -31.1..34.1, height 25 m)
  // Built as tall stone piers flanking a deep triple-arched entrance recess
  const pierGeo = new THREE.BoxGeometry(11.5, 25.2, 13.5);
  const northPier = new THREE.Mesh(pierGeo, stoneMat);
  northPier.position.set(49.8, 12.6, -24.0);
  northPier.castShadow = true;
  const southPier = new THREE.Mesh(pierGeo, stoneMat);
  southPier.position.set(49.8, 12.6, 27.0);
  southPier.castShadow = true;
  root.add(northPier, southPier);

  // Portico triple-arch screen (exact 3 semicircular arched openings, not plain rectangles!)
  const porticoScreenShape = new THREE.Shape();
  porticoScreenShape.moveTo(-21.0, 0);
  porticoScreenShape.lineTo(-21.0, 25.0);
  porticoScreenShape.lineTo(21.0, 25.0);
  porticoScreenShape.lineTo(21.0, 0);
  // Carve 3 monumental arches (z centers -12.5, 0, +12.5 -> mapped to shape X)
  for (const ax of [12.5, 0, -12.5]) {
    const hw = ax === 0 ? 4.8 : 4.2;
    const ah = ax === 0 ? 11.2 : 10.4;
    porticoScreenShape.lineTo(ax + hw, 0);
    porticoScreenShape.lineTo(ax + hw, ah);
    porticoScreenShape.absarc(ax, ah, hw, 0, Math.PI, false);
    porticoScreenShape.lineTo(ax - hw, 0);
  }
  porticoScreenShape.closePath();
  const porticoScreenGeo = new THREE.ExtrudeGeometry(porticoScreenShape, {
    depth: 5.0,
    bevelEnabled: false,
    curveSegments: isLite ? 6 : 10,
  });
  porticoScreenGeo.translate(0, 0, -2.5);
  porticoScreenGeo.rotateY(Math.PI / 2);
  const porticoScreen = new THREE.Mesh(porticoScreenGeo, stoneMat);
  porticoScreen.position.set(50.2, 0, 1.5);
  porticoScreen.castShadow = true;
  root.add(porticoScreen);

  // Warm recessed entrance hall behind the triple arches + grand steps
  const porticoBack = new THREE.Mesh(new THREE.BoxGeometry(2.0, 18.0, 38.0), recessMat);
  porticoBack.position.set(44.2, 9.0, 1.5);
  root.add(porticoBack);
  // Paired giant Ionic columns framing the central entrance piers
  for (const cz of [-28.5, -25.2, -19.5, -16.5, 19.5, 22.5, 28.2, 31.5]) {
    addIonicColumn(55.4, cz, 1.8, 19.2, 0.84);
  }
  // Giant columns on pedestals between the three arches, and the entablature all columns carry
  for (const cz of [-5.0, 8.0]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.8, 2.5), stoneMat);
    foot.position.set(54.2, -0.1, cz);
    root.add(foot);
    addIonicColumn(54.2, cz, 1.8, 19.2, 0.84);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.5, 65.0), stoneMat);
  beam.position.set(53.9, 21.7, 1.5);
  root.add(beam);
  // Portico cornice & attic balustrade at y = 25 m
  const porticoCap = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.6, 65.5), stoneMat);
  porticoCap.position.set(47.2, 24.8, 1.5);
  const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.4, 64.5), slateMat);
  porticoRoof.position.set(47.2, 25.65, 1.5);
  root.add(porticoCap, porticoRoof);
  // Grand entrance steps descending into ground
  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 42 + s * 3.0), stoneMat);
    step.position.set(52.8 + s * 1.9, -0.3 - s * 0.45, 1.5);
    root.add(step);
  }

  // Two Front Corner Bronze Four-Horse Quadrigas (Georges Récipon)
  const addQuadriga = (qx, qy, qz, rotY) => {
    const qg = new THREE.Group();
    qg.position.set(qx, qy, qz);
    qg.rotation.y = rotY;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.4, 8.5), stoneMat);
    ped.position.set(0, 2.2, 0);
    qg.add(ped);
    const chariot = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 3.4), bronzeMat);
    chariot.position.set(-1.5, 5.5, 0);
    const figure = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 3.8, 6), bronzeMat);
    figure.position.set(-1.4, 7.8, 0);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 0.25), bronzeMat);
    wingL.position.set(-2.0, 8.4, -0.85);
    wingL.rotation.set(0.3, 0.35, -0.4);
    const wingR = wingL.clone();
    wingR.position.z = 0.85;
    wingR.rotation.set(-0.3, -0.35, -0.4);
    qg.add(chariot, figure, wingL, wingR);
    // Four rearing horses side by side: body, neck, head, raised forelegs, hind legs, tail
    const part = (w, h, d, x, y, z, turn) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bronzeMat);
      m.position.set(x, y, z);
      m.rotation.z = turn;
      qg.add(m);
    };
    for (const hz of [-2.7, -0.9, 0.9, 2.7]) {
      part(3.0, 1.15, 0.85, 1.5, 6.5, hz, 0.5);
      part(0.7, 1.9, 0.5, 3.1, 8.1, hz, -0.45);
      part(1.25, 0.55, 0.42, 3.8, 8.8, hz, -0.4);
      part(1.5, 0.3, 0.55, 3.4, 6.9, hz, 0.35);
      part(0.3, 1.2, 0.5, 4.0, 6.6, hz, 0.25);
      part(0.42, 2.0, 0.6, 0.5, 5.2, hz, -0.15);
      part(0.3, 1.6, 0.3, -0.1, 5.9, hz, -0.5);
    }
    root.add(qg);
  };
  addQuadriga(43.5, 20.0, -102.5, Math.PI * 0.22); // NE corner facing Champs-Élysées / Av. Winston-Churchill
  addQuadriga(43.5, 20.0, 109.0, -Math.PI * 0.22); // SE corner facing Seine / Pont Alexandre III

  // =========================================================================
  // 3. GLASS ROOF: MITERED VAULTS, ROUNDED CLOSED APSES & STEPPED CENTRAL DOME
  // =========================================================================
  const x0 = -0.5;
  const zc = 1.5;
  const R = 22.0;      // half-span of both barrel vaults
  const ySpring = 25.0;
  const yRise = 17.0;  // ridge at 42.0 m
  const profileY = (t) => ySpring + yRise * Math.pow(Math.sin(t), 0.88);
  const profileU = (t) => -R * Math.cos(t); // -R at t=0, +R at t=pi

  const glassPos = [];
  const glassUv = [];
  const pushQuad = (ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv, dx, dy, dz, du, dv) => {
    glassPos.push(
      ax, ay, az,  bx, by, bz,  cx, cy, cz,
      ax, ay, az,  cx, cy, cz,  dx, dy, dz
    );
    glassUv.push(au, av, bu, bv, cu, cv, au, av, cu, cv, du, dv);
  };

  const arcSegs = isLite ? 12 : 20;
  const zNorth = -93.5;
  const zSouth = 95.5;
  const xEast = 38.5;
  const xWest = -50.0;

  // Helper: build one mitered barrel arm along Z (dir = -1 north, +1 south)
  const addBarrelArmZ = (zEnd, dir) => {
    const zSteps = isLite ? 6 : 10;
    for (let i = 0; i < arcSegs; i++) {
      const t0 = (i / arcSegs) * Math.PI;
      const t1 = ((i + 1) / arcSegs) * Math.PI;
      const u0 = profileU(t0), y0 = profileY(t0);
      const u1 = profileU(t1), y1 = profileY(t1);
      // Exact 45-deg miter seam where N-S and E-W vaults intersect
      const zStart0 = zc + dir * Math.abs(u0);
      const zStart1 = zc + dir * Math.abs(u1);
      for (let j = 0; j < zSteps; j++) {
        const f0 = j / zSteps, f1 = (j + 1) / zSteps;
        const za0 = zStart0 + (zEnd - zStart0) * f0;
        const zb0 = zStart0 + (zEnd - zStart0) * f1;
        const za1 = zStart1 + (zEnd - zStart1) * f0;
        const zb1 = zStart1 + (zEnd - zStart1) * f1;
        const v0 = (i / arcSegs) * 2.5, v1 = ((i + 1) / arcSegs) * 2.5;
        if (dir < 0) {
          pushQuad(
            x0 + u0, y0, za0, za0 / 24, v0,
            x0 + u1, y1, za1, za1 / 24, v1,
            x0 + u1, y1, zb1, zb1 / 24, v1,
            x0 + u0, y0, zb0, zb0 / 24, v0
          );
        } else {
          pushQuad(
            x0 + u0, y0, za0, za0 / 24, v0,
            x0 + u0, y0, zb0, zb0 / 24, v0,
            x0 + u1, y1, zb1, zb1 / 24, v1,
            x0 + u1, y1, za1, za1 / 24, v1
          );
        }
      }
    }
    // Rounded closed semi-dome apse cap beyond zEnd (curving ~10 m outward)
    const apseLen = 10.0;
    const apseRings = isLite ? 4 : 6;
    for (let j = 0; j < apseRings; j++) {
      const p0 = (j / apseRings) * (Math.PI * 0.5);
      const p1 = ((j + 1) / apseRings) * (Math.PI * 0.5);
      const c0 = Math.cos(p0), s0 = Math.sin(p0);
      const c1 = Math.cos(p1), s1 = Math.sin(p1);
      for (let i = 0; i < arcSegs; i++) {
        const t0 = (i / arcSegs) * Math.PI;
        const t1 = ((i + 1) / arcSegs) * Math.PI;
        const u0 = profileU(t0), u1 = profileU(t1);
        const h0 = Math.pow(Math.sin(t0), 0.88), h1 = Math.pow(Math.sin(t1), 0.88);
        const ax = x0 + u0 * c0, ay = ySpring + yRise * h0 * c0, az = zEnd + dir * apseLen * s0;
        const bx = x0 + u1 * c0, by = ySpring + yRise * h1 * c0, bz = zEnd + dir * apseLen * s0;
        const cx = x0 + u1 * c1, cy = ySpring + yRise * h1 * c1, cz = zEnd + dir * apseLen * s1;
        const dx = x0 + u0 * c1, dy = ySpring + yRise * h0 * c1, dz = zEnd + dir * apseLen * s1;
        const v0 = (i / arcSegs) * 2.5, v1 = ((i + 1) / arcSegs) * 2.5;
        if (dir < 0) {
          pushQuad(ax, ay, az, j * 0.25, v0, bx, by, bz, j * 0.25, v1, cx, cy, cz, (j + 1) * 0.25, v1, dx, dy, dz, (j + 1) * 0.25, v0);
        } else {
          pushQuad(ax, ay, az, j * 0.25, v0, dx, dy, dz, (j + 1) * 0.25, v0, cx, cy, cz, (j + 1) * 0.25, v1, bx, by, bz, j * 0.25, v1);
        }
      }
    }
  };

  // Helper: build one mitered cross-vault arm along X (dir = +1 east, -1 west)
  const addBarrelArmX = (xEnd, dir) => {
    const xSteps = isLite ? 4 : 6;
    for (let i = 0; i < arcSegs; i++) {
      const t0 = (i / arcSegs) * Math.PI;
      const t1 = ((i + 1) / arcSegs) * Math.PI;
      const u0 = profileU(t0), y0 = profileY(t0);
      const u1 = profileU(t1), y1 = profileY(t1);
      const xStart0 = x0 + dir * Math.abs(u0);
      const xStart1 = x0 + dir * Math.abs(u1);
      for (let j = 0; j < xSteps; j++) {
        const f0 = j / xSteps, f1 = (j + 1) / xSteps;
        const xa0 = xStart0 + (xEnd - xStart0) * f0;
        const xb0 = xStart0 + (xEnd - xStart0) * f1;
        const xa1 = xStart1 + (xEnd - xStart1) * f0;
        const xb1 = xStart1 + (xEnd - xStart1) * f1;
        const v0 = (i / arcSegs) * 2.5, v1 = ((i + 1) / arcSegs) * 2.5;
        if (dir > 0) {
          pushQuad(
            xa0, y0, zc + u0, xa0 / 24, v0,
            xa1, y1, zc + u1, xa1 / 24, v1,
            xb1, y1, zc + u1, xb1 / 24, v1,
            xb0, y0, zc + u0, xb0 / 24, v0
          );
        } else {
          pushQuad(
            xa0, y0, zc + u0, xa0 / 24, v0,
            xb0, y0, zc + u0, xb0 / 24, v0,
            xb1, y1, zc + u1, xb1 / 24, v1,
            xa1, y1, zc + u1, xa1 / 24, v1
          );
        }
      }
    }
  };

  addBarrelArmZ(zNorth, -1);
  addBarrelArmZ(zSouth, 1);
  addBarrelArmX(xEast, 1);
  addBarrelArmX(xWest, -1);

  // Close the east cross-vault end at x = xEast with the great arched glass window above the entrance
  for (let i = 0; i < arcSegs; i++) {
    const t0 = (i / arcSegs) * Math.PI;
    const t1 = ((i + 1) / arcSegs) * Math.PI;
    const u0 = profileU(t0), y0 = profileY(t0);
    const u1 = profileU(t1), y1 = profileY(t1);
    glassPos.push(
      xEast, ySpring, zc,
      xEast, y0, zc + u0,
      xEast, y1, zc + u1
    );
    glassUv.push(0.5, 0, 0.5 + u0 / (2 * R), (y0 - ySpring) / yRise, 0.5 + u1 / (2 * R), (y1 - ySpring) / yRise);
  }

  // Close the west middle-wing glass roof (Part 3: pyramidal/octagonal hip from x = -50 to -69.5)
  const wApseLen = 19.5;
  const wRings = isLite ? 3 : 5;
  for (let j = 0; j < wRings; j++) {
    const p0 = (j / wRings) * (Math.PI * 0.5);
    const p1 = ((j + 1) / wRings) * (Math.PI * 0.5);
    const c0 = Math.cos(p0), s0 = Math.sin(p0);
    const c1 = Math.cos(p1), s1 = Math.sin(p1);
    for (let i = 0; i < arcSegs; i++) {
      const t0 = (i / arcSegs) * Math.PI;
      const t1 = ((i + 1) / arcSegs) * Math.PI;
      const u0 = profileU(t0), u1 = profileU(t1);
      const h0 = Math.pow(Math.sin(t0), 0.88), h1 = Math.pow(Math.sin(t1), 0.88);
      const ax = xWest - wApseLen * s0, ay = ySpring + yRise * h0 * c0, az = zc + u0 * c0;
      const bx = xWest - wApseLen * s0, by = ySpring + yRise * h1 * c0, bz = zc + u1 * c0;
      const cx = xWest - wApseLen * s1, cy = ySpring + yRise * h1 * c1, cz = zc + u1 * c1;
      const dx = xWest - wApseLen * s1, dy = ySpring + yRise * h0 * c1, dz = zc + u0 * c1;
      const v0 = (i / arcSegs) * 2.5, v1 = ((i + 1) / arcSegs) * 2.5;
      pushQuad(ax, ay, az, j * 0.3, v0, dx, dy, dz, (j + 1) * 0.3, v0, cx, cy, cz, (j + 1) * 0.3, v1, bx, by, bz, j * 0.3, v1);
    }
  }

  const glassGeo = new THREE.BufferGeometry();
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(glassPos, 3));
  glassGeo.setAttribute('uv', new THREE.Float32BufferAttribute(glassUv, 2));
  glassGeo.computeVertexNormals();
  const glassMesh = new THREE.Mesh(glassGeo, glassVaultMat);
  glassMesh.receiveShadow = true;
  root.add(glassMesh);

  // Stepped Central Crossing Dome (rising smoothly from vault crossing to 50 m + lantern + flagpole)
  const domeTiers = [
    [16.2, 39.2],
    [15.6, 42.2], // lower glazed drum step
    [13.4, 44.8], // mid step
    [10.2, 47.4], // upper cupola
    [6.2,  49.2],
    [3.0,  50.0], // apex at 50 m
  ];
  const domeProfile = domeTiers.map(([r, y]) => new THREE.Vector2(r, y));
  const steppedDomeGeo = new THREE.LatheGeometry(domeProfile, domeSegs);
  const steppedDome = new THREE.Mesh(steppedDomeGeo, glassVaultMat);
  steppedDome.position.set(x0, 0, zc);
  root.add(steppedDome);

  // Réséda-green steel cornice rings on the stepped dome + lantern + flagpole
  for (const [rr, ry] of [[15.9, 42.2], [13.5, 44.8], [10.3, 47.4], [3.2, 50.0]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.32, 4, domeSegs), ironGreenMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x0, ry, zc);
    root.add(ring);
  }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.7, 3.6, 8), ironGreenMat);
  lantern.position.set(x0, 51.8, zc);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.8, 8), ironGreenMat);
  lanternCap.position.set(x0, 54.4, zc);
  const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 6.5, 5), goldMat);
  flagpole.position.set(x0, 58.0, zc);
  root.add(lantern, lanternCap, flagpole);

  // Bold 3D Réséda-green exterior steel arch ribs (proud +0.30 m to avoid z-fighting)
  const addArchRibZ = (rz) => {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * Math.PI;
      pts.push(new THREE.Vector3(x0 + profileU(t) * 1.015, profileY(t) + 0.28, rz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.36, 4, false), ironGreenMat);
    root.add(tube);
  };
  for (const rz of (isLite ? [-84, -56, -28, 30, 58, 86] : [-88, -68, -48, -28, 30, 50, 70, 90])) {
    addArchRibZ(rz);
  }
  // East arched gable rim & radial mullions above the entrance
  const eastRimPts = [];
  for (let i = 0; i <= 14; i++) {
    const t = (i / 14) * Math.PI;
    eastRimPts.push(new THREE.Vector3(xEast + 0.25, profileY(t) + 0.25, zc + profileU(t) * 1.012));
  }
  root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(eastRimPts), 14, 0.42, 4, false), ironGreenMat));
  // Radial steel spokes on the great east arched window
  for (let s = 1; s < 6; s++) {
    const t = (s / 6) * Math.PI;
    const tx = xEast + 0.22;
    const ty = profileY(t);
    const tz = zc + profileU(t);
    const spoke = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(tx, ySpring, zc), new THREE.Vector3(tx, ty, tz)), 1, 0.22, 4, false),
      ironGreenMat
    );
    root.add(spoke);
  }
  // Longitudinal steel ridge spine on north, south, east, west arms
  const addSpine = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, len), ironGreenMat);
    m.position.set((x1 + x2) * 0.5, ySpring + yRise + 0.32, (z1 + z2) * 0.5);
    m.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    root.add(m);
  };
  addSpine(x0, zNorth, x0, zc - 15.8);
  addSpine(x0, zc + 15.8, x0, zSouth);
  addSpine(x0 + 15.8, zc, xEast, zc);
  addSpine(xWest, zc, x0 - 15.8, zc);
  // The steelwork carries on down the three rounded glass ends
  const addEndRib = (t, at) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const p = (i / 8) * Math.PI * 0.5;
      pts.push(at(profileU(t) * Math.cos(p), ySpring + (profileY(t) - ySpring) * Math.cos(p) + 0.25, Math.sin(p)));
    }
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.3, 4, false), ironGreenMat));
  };
  for (const t of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
    addEndRib(t, (u, y, s) => new THREE.Vector3(x0 + u, y, zNorth - s * 10.15));
    addEndRib(t, (u, y, s) => new THREE.Vector3(x0 + u, y, zSouth + s * 10.15));
    addEndRib(t, (u, y, s) => new THREE.Vector3(xWest - s * 19.7, y, zc + u));
  }

  // =========================================================================
  // 4. REAR WING (Palais de la Découverte, exact GP_REAR_RING, turned ~6.38°)
  // =========================================================================
  addExtrudedRing(root, GP_REAR_RING, -6.0, 1.8, stoneMat, { uScale: 1 / 12 });
  addExtrudedRing(root, GP_REAR_RING, 1.8, 19.6, galleryMat, { uScale: 1 / 18 });
  addExtrudedRing(root, GP_REAR_RING, 19.6, 20.6, stoneMat, { roofMat: slateMat, uScale: 1 / 14 });

  // Rotated rear-wing roof & architectural pavilions aligned to Avenue Franklin D. Roosevelt (+6.38° from Z)
  const rwTurn = (-6.38 * Math.PI) / 180;
  const rwGroup = new THREE.Group();
  rwGroup.position.set(-121.8, 0, 7.5);
  rwGroup.rotation.y = rwTurn;

  // Sloped slate mansard roof over rear wing
  const rwMansardGeo = new THREE.CylinderGeometry(1, 1, 3.4, 4, 1);
  rwMansardGeo.rotateY(Math.PI / 4);
  const rp = rwMansardGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const cut = rp.getY(i) > 0 ? 5.6 : 0.4;
    rp.setX(i, (rp.getX(i) * (46.0 - cut)) / Math.SQRT2);
    rp.setZ(i, (rp.getZ(i) * (138.0 - cut)) / Math.SQRT2);
  }
  rwMansardGeo.computeVertexNormals();
  const rwMansard = new THREE.Mesh(rwMansardGeo, slateMat);
  rwMansard.position.set(0, 22.3, 0);
  rwMansard.castShadow = true;
  rwGroup.add(rwMansard);

  // Avenue Franklin D. Roosevelt central entrance pavilion (west front, local x = -27)
  const rwEntBlock = new THREE.Mesh(new THREE.BoxGeometry(8.5, 23.4, 34.0), stoneMat);
  rwEntBlock.position.set(-25.6, 11.7, 0);
  rwEntBlock.castShadow = true;
  rwGroup.add(rwEntBlock);
  // Three arched entrance openings on the rear wing front
  for (const ez of [-9.5, 0, 9.5]) {
    const aBody = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.2, 5.0), recessMat);
    aBody.position.set(-29.5, 4.5, ez);
    const aTop = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 1.6, 12), recessMat);
    aTop.rotation.z = Math.PI / 2;
    aTop.position.set(-29.5, 8.6, ez);
    rwGroup.add(aBody, aTop);
  }
  // Engaged Ionic columns & classical pediment on rear entrance
  for (const ez of [-14.0, -5.0, 5.0, 14.0]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 16.5, colSegs), stoneMat);
    col.position.set(-30.0, 10.0, ez);
    rwGroup.add(col);
  }
  const rwPedShape = new THREE.Shape([new THREE.Vector2(-15, 0), new THREE.Vector2(15, 0), new THREE.Vector2(0, 4.2)]);
  const rwPedGeo = new THREE.ExtrudeGeometry(rwPedShape, { depth: 3.4, bevelEnabled: false });
  rwPedGeo.rotateY(-Math.PI / 2);
  const rwPed = new THREE.Mesh(rwPedGeo, stoneMat);
  rwPed.position.set(-26.4, 23.3, 0);
  rwGroup.add(rwPed);
  // Entrance steps resting on ground
  for (let s = 0; s < 2; s++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 28 + s * 3), stoneMat);
    st.position.set(-30.6 - s * 1.6, -0.4 - s * 0.4, 0);
    rwGroup.add(st);
  }

  // Central Palais de la Découverte rotunda drum & ribbed dome
  const rwDrum = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 14.6, 5.2, domeSegs), stoneMat);
  rwDrum.position.set(-3.0, 23.4, 0);
  const rwDome = new THREE.Mesh(
    new THREE.SphereGeometry(13.6, domeSegs, isLite ? 6 : 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    slateMat
  );
  rwDome.position.set(-3.0, 25.8, 0);
  const rwLantern = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 3.6, 8), slateMat);
  rwLantern.position.set(-3.0, 40.5, 0);
  const rwFinial = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 6), goldMat);
  rwFinial.position.set(-3.0, 43.4, 0);
  rwGroup.add(rwDrum, rwDome, rwLantern, rwFinial);

  // Smaller domed corner pavilions at NW and SW corners of the rear wing
  for (const sz of [-1, 1]) {
    const pavZ = sz * 64.0;
    const pavAttic = new THREE.Mesh(new THREE.BoxGeometry(19.0, 3.2, 19.0), stoneMat);
    pavAttic.position.set(-14.5, 21.8, pavZ);
    const pavDome = new THREE.Mesh(
      new THREE.SphereGeometry(8.6, isLite ? 8 : 12, isLite ? 5 : 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      slateMat
    );
    pavDome.scale.set(1.0, 0.82, 1.0);
    pavDome.position.set(-14.5, 23.3, pavZ);
    const pavTop = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.3, 2.2, 6), goldMat);
    pavTop.position.set(-14.5, 31.0, pavZ);
    rwGroup.add(pavAttic, pavDome, pavTop);
  }

  root.add(rwGroup);

  return { galleryMat, glassVaultMat };
}
