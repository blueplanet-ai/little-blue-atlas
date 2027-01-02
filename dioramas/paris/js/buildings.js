import * as THREE from 'three';
import { QUALITY, isLite } from './device.js';
import { WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/**
 * Paris IGN BD TOPO V3 building builder:
 * - Preserves inner courtyards (holes in roof triangulation + courtyard interior walls)
 * - Uses IGN `hauteur` as wall gutter height and crowns blocks with 3D zinc mansard roofs,
 *   dormer windows (lucarnes), and instanced terracotta chimney stacks
 * - 5 procedural Parisian facade styles (Haussmann cream limestone, warm Marais plaster,
 *   Grand Boulevard Beaux-Arts ashlar, buff brick & stone, modern institutional)
 * - Night window illumination + seasonal tint hooks, merged into 8 draw calls total
 */

// Landmark exclusion zones populated as each hero landmark is added in Phase 3.
// Supports circular zones { lat, lon, r } and oriented rectangles { lat, lon, hw, hd, rot }.
export const LANDMARK_EXCLUSIONS = [
  { lat: 48.85826, lon: 2.29448, r: 94 }, // Eiffel Tower
  { lat: 48.85298, lon: 2.35003, hw: 70, hd: 34, rot: (-26.2 * Math.PI) / 180 }, // Notre-Dame de Paris
  { lat: 48.85259, lon: 2.34974, hw: 52, hd: 20, rot: (-26.2 * Math.PI) / 180 }, // Notre-Dame Sacristy & Square Jean XXIII
  { lat: 48.86077, lon: 2.33709, hw: 212, hd: 154, rot: (-18.8 * Math.PI) / 180 }, // Louvre Cour Carrée, Denon & Richelieu
  { lat: 48.86256, lon: 2.33503, hw: 246, hd: 24, rot: (-25.7 * Math.PI) / 180 }, // Louvre range along the Rue de Rivoli
  { lat: 48.85923, lon: 2.33195, hw: 138, hd: 34, rot: (-18.8 * Math.PI) / 180 }, // Louvre Flore western south arm
  { lat: 48.86071, lon: 2.33232, r: 10 }, // Louvre, mapped river gallery inside our Flore arm
  { lat: 48.86100, lon: 2.33055, r: 10 }, // Louvre, mapped Pavillon de Flore tower
  { lat: 48.86169, lon: 2.33285, r: 22 }, // Arc de Triomphe du Carrousel
  { lat: 48.87379, lon: 2.29503, r: 44 }, // Arc de Triomphe
  { lat: 48.86222, lon: 2.28836, hw: 175, hd: 25, rot: Math.PI / 4 }, // Trocadéro / Palais de Chaillot (four outlines)
  { lat: 48.86070, lon: 2.29019, r: 3 }, // Trocadéro, mapped plinths of two statues by the pool
  { lat: 48.86103, lon: 2.29069, r: 3 },
  { lat: 48.86618, lon: 2.31222, hw: 135, hd: 128, rot: (-4.5 * Math.PI) / 180 }, // Grand Palais
  { lat: 48.86600, lon: 2.31479, hw: 62, hd: 72, rot: (-4.5 * Math.PI) / 180 }, // Petit Palais
  { lat: 48.86364, lon: 2.31355, hw: 30, hd: 84, rot: (-4.5 * Math.PI) / 180 }, // Pont Alexandre III abutments
  { lat: 48.85596, lon: 2.31261, hw: 138, hd: 150, rot: (-4.5 * Math.PI) / 180 }, // Les Invalides & Dôme
  { lat: 48.86547, lon: 2.32113, hw: 112, hd: 118, rot: (-18.5 * Math.PI) / 180 }, // Place de la Concorde
  { lat: 48.85994, lon: 2.32673, hw: 94, hd: 44, rot: (-24.1 * Math.PI) / 180 }, // Musée d'Orsay
  { lat: 48.87196, lon: 2.33172, hw: 58, hd: 84, rot: (15.0 * Math.PI) / 180 }, // Palais Garnier
  { lat: 48.85537, lon: 2.34507, r: 16 }, // Sainte-Chapelle
  { lat: 48.86774, lon: 2.31089, r: 24 }, // Théâtre du Rond-Point (entry 12193)
];

function seeded(i, a, b) {
  const s = Math.sin(i * a + b) * 43758.5453;
  return s - Math.floor(s);
}

function signedAreaXZ(pts) {
  let sa = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    sa += x1 * z2 - x2 * z1;
  }
  return sa * 0.5;
}

/**
 * Safe inward inset of a CCW-in-XZ polygon by `dist` meters, clamped per-vertex so
 * short edges or sharp corners never fold or self-intersect.
 */
function safeInsetCCW(pts, dist) {
  const n = pts.length;
  const edgeN = new Array(n);
  const edgeL = new Array(n);
  for (let j = 0; j < n; j++) {
    const [x1, z1] = pts[j];
    const [x2, z2] = pts[(j + 1) % n];
    const L = Math.hypot(x2 - x1, z2 - z1);
    edgeL[j] = L;
    edgeN[j] = L > 1e-4 ? [-(z2 - z1) / L, (x2 - x1) / L] : [0, 0];
  }
  const out = new Array(n);
  for (let k = 0; k < n; k++) {
    const prevIdx = (k - 1 + n) % n;
    const n1 = edgeN[prevIdx];
    const n2 = edgeN[k];
    let mx = -(n1[0] + n2[0]);
    let mz = -(n1[1] + n2[1]);
    const mLen = Math.hypot(mx, mz);
    const localMax = Math.min(dist, Math.min(edgeL[prevIdx], edgeL[k]) * 0.28);
    if (mLen > 0.25 && localMax > 0.15) {
      mx /= mLen;
      mz /= mLen;
      const denom = Math.max(0.55, -(mx * n1[0] + mz * n1[1]));
      const sc = Math.min(localMax * 1.4, localMax / denom);
      out[k] = [pts[k][0] + mx * sc, pts[k][1] + mz * sc];
    } else {
      out[k] = [pts[k][0], pts[k][1]];
    }
  }
  return out;
}

function isExcludedByLandmark(cx, cz, resolvedExclusions) {
  for (let i = 0; i < resolvedExclusions.length; i++) {
    const ex = resolvedExclusions[i];
    const dx = cx - ex.x;
    const dz = cz - ex.z;
    if (ex.r2 !== undefined) {
      if (dx * dx + dz * dz < ex.r2) return true;
    } else {
      const lx = dx * ex.cos - dz * ex.sin;
      const lz = dx * ex.sin + dz * ex.cos;
      if (Math.abs(lx) <= ex.hw && Math.abs(lz) <= ex.hd) return true;
    }
  }
  return false;
}

export async function preloadIllustratedTextures() {
  return null;
}

export function buildOSMBuildings(buildingsData, getElevation, _assets = null, _pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisBuildingsGroup';

  const resolvedExclusions = LANDMARK_EXCLUSIONS.map((ex) => {
    const pt = latLonToXZ(ex.lat, ex.lon);
    if (ex.r !== undefined) {
      return { x: pt.x, z: pt.z, r2: ex.r * ex.r };
    }
    const rot = ex.rot || 0;
    return { x: pt.x, z: pt.z, hw: ex.hw, hd: ex.hd, cos: Math.cos(rot), sin: Math.sin(rot) };
  });

  // 5 Parisian wall style buckets
  const wallBuckets = [0, 1, 2, 3, 4].map(() => ({ pos: [], uv: [], col: [] }));
  const mansardSlope = { pos: [], uv: [], col: [] };
  const roofDeck = { pos: [], uv: [], col: [] };
  const chimneySpots = [];

  // Authentic Parisian cream limestone, warm ochre plaster, Beaux-Arts pale stone, buff brick & modern stone
  const wallPalettes = [
    // 0: Classic Haussmann cream Lutetian limestone
    [0xf0e8d8, 0xebe2d0, 0xf3ecde, 0xe7decb, 0xeee5d4, 0xe4dac6],
    // 1: Warm Marais / Saint-Germain stone & ochre plaster
    [0xe9dcc2, 0xe2d2b6, 0xecdcc0, 0xdecbb0, 0xe6d6bc],
    // 2: Grand Boulevard Beaux-Arts pale ashlar
    [0xf4efe4, 0xeee8da, 0xf6f1e8, 0xe9e2d2],
    // 3: Early 20th-century Parisian buff/terracotta brick & limestone trim
    [0xdcc2a8, 0xd4b296, 0xe2ccb4, 0xcfa88d, 0xdec0a4],
    // 4: Modern institutional / courtyard annexes
    [0xdcd9d1, 0xd2cfc8, 0xe2dfd8, 0xcbc9c3],
  ];

  // Parisian zinc & slate roof tones
  const zincPalettes = [0x606b76, 0x6c7782, 0x55606b, 0x76818c, 0x5c6670, 0x677079];
  const flatRoofPalettes = [0x828486, 0x73777a, 0x8d8a84, 0x6a7076];

  const list = buildingsData?.buildings || [];
  const maxBoundX = WORLD_WIDTH / 2 - 2.5;
  const maxBoundZ = WORLD_DEPTH / 2 - 2.5;
  let builtCount = 0;

  const pushWallRing = (ring, bucket, yBot, yTop, tint, uScale, vScale, uOff, isInner) => {
    const bays = 6;
    const vTop = Math.max(0.2, (yTop - yBot) * vScale);
    for (let j = 0; j < ring.length; j++) {
      const [x1, z1] = ring[j];
      const [x2, z2] = ring[(j + 1) % ring.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.35) continue;
      const uSpan = Math.max(1 / bays, Math.round(len * uScale * bays) / bays);
      const nx = -(z2 - z1) / len;
      const nz = (x2 - x1) / len;
      const faceShade = (isInner ? 0.84 : 0.93) + 0.07 * Math.max(-1, nx * 0.55 + nz * 0.83);
      const rT = tint.r * faceShade;
      const gT = tint.g * faceShade;
      const bT = tint.b * faceShade;
      const rB = rT * 0.93;
      const gB = gT * 0.93;
      const bB = bT * 0.93;

      bucket.pos.push(
        x1, yBot, z1,  x2, yBot, z2,  x2, yTop, z2,
        x1, yBot, z1,  x2, yTop, z2,  x1, yTop, z1
      );
      bucket.uv.push(
        uOff, 0,  uOff + uSpan, 0,  uOff + uSpan, vTop,
        uOff, 0,  uOff + uSpan, vTop,  uOff, vTop
      );
      bucket.col.push(
        rB, gB, bB,  rB, gB, bB,  rT, gT, bT,
        rB, gB, bB,  rT, gT, bT,  rT, gT, bT
      );
    }
  };

  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const pts = b.p;
    if (!pts || pts.length < 3) continue;

    let cx = 0, cz = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const px = pts[j][0], pz = pts[j][1];
      cx += px; cz += pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    cx /= pts.length;
    cz /= pts.length;

    if (minX < -maxBoundX || maxX > maxBoundX || minZ < -maxBoundZ || maxZ > maxBoundZ) continue;
    if (isExcludedByLandmark(cx, cz, resolvedExclusions)) continue;

    const sa = signedAreaXZ(pts);
    const area = Math.abs(sa);
    if (area < (isLite ? 62.0 : 14.0)) continue;

    const outer = sa > 0 ? pts.slice().reverse() : pts;
    const baseElev = getElevation(cx, cz);
    if (baseElev < 0.65) continue;

    let minElev = baseElev;
    let maxElev = baseElev;
    for (let j = 0; j < outer.length; j++) {
      const [x1, z1] = outer[j];
      const [x2, z2] = outer[(j + 1) % outer.length];
      // Long walls are checked along their length too, or they would stand clear of a dip between two corners
      const steps = Math.min(12, Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 15)));
      for (let k = 0; k < steps; k++) {
        const pe = getElevation(x1 + ((x2 - x1) * k) / steps, z1 + ((z2 - z1) * k) / steps);
        if (pe < minElev) minElev = pe;
        if (k === 0 && pe > maxElev) maxElev = pe;
      }
    }
    if (minElev < 0.25 && maxElev < 1.2) continue;

    const gutterH = Math.max(3.0, b.h || 17.0);
    const yBot = Math.max(0.8, minElev) - 2.6;
    const yGutter = Math.max(baseElev + gutterH, maxElev + Math.min(gutterH, 3.5));

    // Pick Parisian facade style (heavily Haussmann cream limestone & warm stone)
    const cat = b.c || 0;
    let style = 0;
    if (cat === 3 || gutterH < 6.0) {
      style = 4;
    } else if (cat === 2) {
      style = 2;
    } else {
      const r = seeded(i, 19.7, 3.1);
      if (r < 0.50) style = 0;
      else if (r < 0.72) style = 1;
      else if (r < 0.87) style = 2;
      else if (r < 0.95) style = 3;
      else style = 4;
    }

    const pal = wallPalettes[style];
    const tint = new THREE.Color(pal[i % pal.length]);
    const bVar = 0.94 + seeded(i, 11.3, 23.7) * 0.12;
    const wVar = (seeded(i, 17.1, 7.9) - 0.5) * 0.04;
    tint.r = Math.min(1, Math.max(0, tint.r * bVar + wVar));
    tint.g = Math.min(1, Math.max(0, tint.g * bVar));
    tint.b = Math.min(1, Math.max(0, tint.b * bVar - wVar));

    const uScale = style === 4 ? 1 / 18.0 : 1 / 16.5;
    const vScale = 1 / 20.4; // ~6 Parisian floors per texture tile (3.4 m/floor)
    const uOff = ((i * 29) % 6) / 6;

    // 1. Outer facade walls up to gutter height
    pushWallRing(outer, wallBuckets[style], yBot, yGutter, tint, uScale, vScale, uOff, false);

    // 2. Inner courtyard walls (CW orientation -> inward normals facing into courtyard!)
    const inners = [];
    if (b.i && b.i.length > 0) {
      for (let hIdx = 0; hIdx < b.i.length; hIdx++) {
        const rawHole = b.i[hIdx];
        if (!rawHole || rawHole.length < 3) continue;
        const hsa = signedAreaXZ(rawHole);
        if (Math.abs(hsa) < 4.0) continue;
        const holeCW = hsa < 0 ? rawHole.slice().reverse() : rawHole;
        inners.push(holeCW);
        pushWallRing(holeCW, wallBuckets[style], yBot, yGutter, tint, uScale, vScale, uOff, true);
      }
    }

    // 3. Mansard roof (grey zinc slope with dormers) + open-courtyard roof deck
    const spanMin = Math.min(maxX - minX, maxZ - minZ);
    const hasMansard =
      style !== 4 &&
      gutterH >= 7.5 &&
      area >= (isLite ? 260.0 : 68.0) &&
      spanMin >= 5.5;

    const roofCol = new THREE.Color(
      hasMansard ? zincPalettes[i % zincPalettes.length] : flatRoofPalettes[i % flatRoofPalettes.length]
    );
    const rBright = 0.92 + seeded(i, 31.1, 5.3) * 0.16;
    roofCol.multiplyScalar(rBright);

    let yDeck = yGutter;
    let deckOuter = outer;

    if (hasMansard) {
      const mansardH = Math.min(3.8, Math.max(2.3, gutterH * 0.16 + 0.4));
      const insetDist = Math.min(1.65, spanMin * 0.16);
      const insetOuter = safeInsetCCW(outer, insetDist);
      yDeck = yGutter + mansardH;

      // Validate inset ring area stays positive & sane before using for flat cap
      const insetSA = signedAreaXZ(insetOuter);
      const useInsetCap = insetSA < -area * 0.25 && inners.length === 0;
      if (useInsetCap) deckOuter = insetOuter;

      // Sloped zinc mansard skirt around outer perimeter
      const targetTopRing = useInsetCap ? insetOuter : insetOuter;
      for (let j = 0; j < outer.length; j++) {
        const [x1, z1] = outer[j];
        const [x2, z2] = outer[(j + 1) % outer.length];
        const [tx1, tz1] = targetTopRing[j];
        const [tx2, tz2] = targetTopRing[(j + 1) % targetTopRing.length];
        const edgeLen = Math.hypot(x2 - x1, z2 - z1);
        if (edgeLen < 0.4) continue;
        const nx = -(z2 - z1) / edgeLen;
        const nz = (x2 - x1) / edgeLen;
        const shade = 0.90 + 0.10 * Math.max(-1, nx * 0.55 + nz * 0.83);
        const rr = roofCol.r * shade;
        const rg = roofCol.g * shade;
        const rb = roofCol.b * shade;
        const uS = Math.max(0.25, Math.round(edgeLen / 4.2) * 0.25);

        mansardSlope.pos.push(
          x1, yGutter, z1,  x2, yGutter, z2,  tx2, yDeck, tz2,
          x1, yGutter, z1,  tx2, yDeck, tz2,  tx1, yDeck, tz1
        );
        mansardSlope.uv.push(0, 0, uS, 0, uS, 1, 0, 0, uS, 1, 0, 1);
        mansardSlope.col.push(
          rr, rg, rb,  rr, rg, rb,  rr, rg, rb,
          rr, rg, rb,  rr, rg, rb,  rr, rg, rb
        );
      }

      // If courtyards exist, close thin zinc cornice collar between outer edge and deck at yDeck
      if (!useInsetCap) {
        // Keep deck at yDeck using outer ring (with inner courtyard holes), and raise inner courtyard walls to yDeck
        for (let hIdx = 0; hIdx < inners.length; hIdx++) {
          const hole = inners[hIdx];
          for (let j = 0; j < hole.length; j++) {
            const [x1, z1] = hole[j];
            const [x2, z2] = hole[(j + 1) % hole.length];
            mansardSlope.pos.push(
              x1, yGutter, z1,  x2, yGutter, z2,  x2, yDeck, z2,
              x1, yGutter, z1,  x2, yDeck, z2,    x1, yDeck, z1
            );
            mansardSlope.uv.push(0, 0, 0.5, 0, 0.5, 1, 0, 0, 0.5, 1, 0, 1);
            for (let k = 0; k < 6; k++) mansardSlope.col.push(roofCol.r * 0.85, roofCol.g * 0.85, roofCol.b * 0.85);
          }
        }
      }

      // Scatter iconic Parisian chimney stacks along larger mansard roofs
      const chimStride = isLite ? 6 : 3;
      if (i % chimStride === 0 && area >= 120 && chimneySpots.length < (isLite ? 1400 : 4200)) {
        const edgeIdx = i % deckOuter.length;
        const [ex1, ez1] = deckOuter[edgeIdx];
        const [ex2, ez2] = deckOuter[(edgeIdx + 1) % deckOuter.length];
        const emx = (ex1 + ex2) * 0.5;
        const emz = (ez1 + ez2) * 0.5;
        const ang = Math.atan2(ex2 - ex1, ez2 - ez1);
        chimneySpots.push([emx, yDeck, emz, ang, 1.4 + seeded(i, 7.3, 1.9) * 1.1]);
      }
    }

    // 4. Triangulate upper roof cap with inner courtyard holes preserved!
    try {
      const contour2D = deckOuter.map(([px, pz]) => new THREE.Vector2(px, -pz));
      const holes2D = inners.map((hole) => hole.map(([px, pz]) => new THREE.Vector2(px, -pz)));
      const allPts = deckOuter.concat(...inners);
      const tris = THREE.ShapeUtils.triangulateShape(contour2D, holes2D);
      const deckColR = roofCol.r * 1.04;
      const deckColG = roofCol.g * 1.04;
      const deckColB = roofCol.b * 1.04;

      for (let t = 0; t < tris.length; t++) {
        const [ia, ib, ic] = tris[t];
        const pa = allPts[ia], pb = allPts[ib], pc = allPts[ic];
        if (!pa || !pb || !pc) continue;
        const ny = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]);
        if (ny >= 0) {
          roofDeck.pos.push(pa[0], yDeck, pa[1], pb[0], yDeck, pb[1], pc[0], yDeck, pc[1]);
          roofDeck.uv.push(pa[0] * 0.08, pa[1] * 0.08, pb[0] * 0.08, pb[1] * 0.08, pc[0] * 0.08, pc[1] * 0.08);
        } else {
          roofDeck.pos.push(pa[0], yDeck, pa[1], pc[0], yDeck, pc[1], pb[0], yDeck, pb[1]);
          roofDeck.uv.push(pa[0] * 0.08, pa[1] * 0.08, pc[0] * 0.08, pc[1] * 0.08, pb[0] * 0.08, pb[1] * 0.08);
        }
        roofDeck.col.push(
          deckColR, deckColG, deckColB,
          deckColR, deckColG, deckColB,
          deckColR, deckColG, deckColB
        );
      }
    } catch {
      // skip degenerate roof polygon
    }

    builtCount++;
  }

  // Build 5 merged wall meshes with procedural Parisian facade + night-emissive textures
  const nightMaterials = [];
  const facadeSize = QUALITY.facadeSize || 1024;

  for (let s = 0; s < 5; s++) {
    const b = wallBuckets[s];
    if (b.pos.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.computeVertexNormals();

    const maps = createParisFacadeMaps(s, facadeSize);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: maps.diffuseMap,
      bumpMap: maps.bumpMap,
      bumpScale: 0.35,
      emissive: new THREE.Color(0xffe0a0),
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: s === 4 ? 0.72 : 0.84,
      metalness: s === 4 ? 0.12 : 0.04,
    });
    nightMaterials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `ParisWallsStyle${s}`;
    group.add(mesh);
  }

  // Merged Mansard zinc slope mesh with dormer windows & standing seams
  if (mansardSlope.pos.length > 0) {
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mansardSlope.pos, 3));
    mGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mansardSlope.uv, 2));
    mGeo.setAttribute('color', new THREE.Float32BufferAttribute(mansardSlope.col, 3));
    mGeo.computeVertexNormals();

    const mMaps = createMansardMaps(Math.min(512, facadeSize));
    const mMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: mMaps.diffuseMap,
      bumpMap: mMaps.bumpMap,
      bumpScale: 0.3,
      emissive: new THREE.Color(0xffdfa0),
      emissiveMap: mMaps.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.62,
      metalness: 0.28,
      side: THREE.DoubleSide,
    });
    nightMaterials.push(mMat);
    const mMesh = new THREE.Mesh(mGeo, mMat);
    mMesh.castShadow = true;
    mMesh.receiveShadow = true;
    mMesh.name = 'ParisMansardRoofs';
    group.add(mMesh);
  }

  // Merged upper zinc roof deck mesh
  if (roofDeck.pos.length > 0) {
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofDeck.pos, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofDeck.uv, 2));
    rGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofDeck.col, 3));
    rGeo.computeVertexNormals();

    const rTex = createZincDeckTexture();
    const rMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: rTex,
      roughness: 0.68,
      metalness: 0.22,
    });
    const rMesh = new THREE.Mesh(rGeo, rMat);
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    rMesh.name = 'ParisRoofDecks';
    group.add(rMesh);
  }

  // Instanced Parisian brick/terracotta chimneys (1 draw call)
  if (chimneySpots.length > 0) {
    const cGeo = new THREE.BoxGeometry(1.1, 1.0, 2.2);
    cGeo.translate(0, 0.5, 0);
    const cMat = new THREE.MeshStandardMaterial({ color: 0xb97c5e, roughness: 0.9, metalness: 0.02 });
    const cInst = new THREE.InstancedMesh(cGeo, cMat, chimneySpots.length);
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    const chimColors = [0xc28567, 0xb87658, 0xc89a78, 0x9e7d69];
    for (let i = 0; i < chimneySpots.length; i++) {
      const [x, y, z, ang, h] = chimneySpots[i];
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(chimColors[i % chimColors.length]);
      cInst.setColorAt(i, tmpCol);
    }
    if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
    cInst.castShadow = false;
    cInst.receiveShadow = true;
    cInst.name = 'ParisChimneys';
    group.add(cInst);
  }

  function updateNightLights(nightFactor) {
    const intensity = Math.pow(nightFactor, 1.35) * 1.45;
    for (let i = 0; i < nightMaterials.length; i++) {
      nightMaterials[i].emissiveIntensity = intensity;
    }
  }

  function setAppearance(_id) {
    // Hook preserved for seasonal facade lighting adjustments
  }

  return { group, builtCount, updateNightLights, setAppearance };
}

/**
 * Procedural Parisian facade texture atlas (diffuse, bump, night emissive).
 * Layout: 6 floors (ground stone shopfront + 5 upper storeys) x 6 tall French window bays.
 */
function createParisFacadeMaps(style, size = 1024) {
  const dC = document.createElement('canvas');
  dC.width = size; dC.height = size;
  const d = dC.getContext('2d');

  const bC = document.createElement('canvas');
  bC.width = size; bC.height = size;
  const b = bC.getContext('2d');

  const eC = document.createElement('canvas');
  eC.width = size; eC.height = size;
  const e = eC.getContext('2d');

  const baseColors = ['#f0ece4', '#ece4d4', '#f4f0e8', '#dfd0be', '#e2e0da'];
  const shutterColors = ['#d8d4c8', '#7d928e', '#dad4c6', '#697278', '#525b64'];
  const glassColors = ['#2e3e4d', '#33424e', '#2b3a4a', '#2c3c4c', '#3b5266'];

  d.fillStyle = baseColors[style];
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#888888';
  b.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  const floors = 6;
  const bays = 6;
  const fh = size / floors;
  const bw = size / bays;

  // Subtle horizontal ashlar stone courses across facade
  for (let y = 0; y < size; y += Math.max(8, Math.round(size / 64))) {
    d.fillStyle = style === 3 ? 'rgba(130,90,68,0.12)' : 'rgba(110,102,88,0.08)';
    d.fillRect(0, y, size, 1.5);
    b.fillStyle = '#6c6c6c';
    b.fillRect(0, y, size, 1.5);
  }

  // Row 5 (bottom of texture, v=0) = Parisian stone ground floor (rez-de-chaussée)
  for (let r = 0; r < floors; r++) {
    const y0 = r * fh;
    const isGround = r === floors - 1;
    const isEntresol = r === floors - 2;
    const isBalconyFloor = (style <= 2) && (r === 1 || r === 3);

    if (isGround) {
      // Rusticated ashlar stone plinth
      d.fillStyle = style === 4 ? '#c9c6be' : '#dcd4c4';
      d.fillRect(0, y0, size, fh);
      for (let sy = y0; sy < y0 + fh; sy += Math.round(fh / 6)) {
        d.fillStyle = 'rgba(72,64,52,0.18)';
        d.fillRect(0, sy, size, 2);
        b.fillStyle = '#555555';
        b.fillRect(0, sy, size, 2);
      }
    }

    // Horizontal stone stringcourse / cornice molding
    d.fillStyle = '#faf7f0';
    d.fillRect(0, y0, size, isBalconyFloor ? 6 : 3);
    d.fillStyle = 'rgba(62,56,46,0.22)';
    d.fillRect(0, y0 + (isBalconyFloor ? 6 : 3), size, 3);
    b.fillStyle = '#d4d4d4';
    b.fillRect(0, y0, size, 5);

    for (let c = 0; c < bays; c++) {
      const x0 = c * bw;
      const winW = isGround ? bw * 0.62 : bw * (style === 4 ? 0.56 : 0.44);
      const winH = isGround ? fh * 0.72 : (isEntresol ? fh * 0.58 : fh * 0.68);
      const wx = x0 + (bw - winW) * 0.5;
      const wy = y0 + (isGround ? fh * 0.16 : fh * 0.16);

      // Stone window surround / pediment
      d.fillStyle = 'rgba(255,252,244,0.65)';
      d.fillRect(wx - 4, wy - 4, winW + 8, winH + 8);
      b.fillStyle = '#383838';
      b.fillRect(wx, wy, winW, winH);

      // Glass recess
      d.fillStyle = glassColors[style];
      d.fillRect(wx, wy, winW, winH);
      if (isGround && style <= 2) {
        // Arched ground-floor shopfront / porte-cochère top
        d.beginPath();
        d.arc(wx + winW * 0.5, wy + winW * 0.35, winW * 0.5, Math.PI, 0);
        d.fill();
      }

      // Crisp French window mullions (white/cream casement crossbars)
      d.fillStyle = 'rgba(242,238,228,0.78)';
      d.fillRect(wx + winW * 0.5 - 1.5, wy, 3, winH);
      d.fillRect(wx, wy + winH * 0.34, winW, 2.5);
      d.fillRect(wx, wy + winH * 0.68, winW, 2.5);

      // Parisian louvered shutters flanking upper windows
      if (!isGround && style <= 3) {
        const sw = bw * 0.14;
        d.fillStyle = shutterColors[style];
        d.fillRect(wx - sw - 2, wy, sw, winH);
        d.fillRect(wx + winW + 2, wy, sw, winH);
        d.fillStyle = 'rgba(40,42,46,0.22)';
        for (let ly = wy + 4; ly < wy + winH - 3; ly += 6) {
          d.fillRect(wx - sw - 1, ly, sw - 2, 1.5);
          d.fillRect(wx + winW + 3, ly, sw - 2, 1.5);
        }
      }

      // Wrought-iron window guard (garde-corps)
      if (!isGround && style <= 3) {
        d.fillStyle = 'rgba(34,38,44,0.82)';
        d.fillRect(wx - 2, wy + winH * 0.72, winW + 4, 2.5);
        for (let bx = wx; bx <= wx + winW; bx += Math.max(5, winW / 6)) {
          d.fillRect(bx, wy + winH * 0.72, 1.5, winH * 0.28);
        }
      }

      // Warm night-lit apartment & shopfront windows (varied deterministic pattern)
      const h = seeded(r * 13 + c * 37 + style * 101, 41.3, 19.7);
      const litProb = isGround ? 0.62 : 0.44;
      if (h < litProb) {
        const warm = 175 + Math.round(seeded(r * 7 + c * 19, 13.1, style) * 80);
        const rC = Math.min(255, warm + 28);
        const gC = Math.min(255, Math.round(warm * 0.88));
        const bC = Math.min(255, Math.round(warm * 0.56));
        e.fillStyle = `rgb(${rC},${gC},${bC})`;
        e.fillRect(wx + 2, wy + 2, winW - 4, winH - 4);
      }
    }

    // Continuous wrought-iron Haussmann balcony line on 2nd and 5th storeys
    if (isBalconyFloor) {
      const by = y0 + fh * 0.72;
      d.fillStyle = 'rgba(30,34,40,0.88)';
      d.fillRect(0, by, size, 3);
      d.fillRect(0, y0 + fh - 6, size, 4);
      for (let bx = 0; bx < size; bx += Math.max(8, Math.round(size / 96))) {
        d.fillRect(bx, by, 2, fh * 0.24);
      }
      b.fillStyle = '#e8e8e8';
      b.fillRect(0, y0 + fh - 6, size, 6);
    }
  }

  const wrap = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    diffuseMap: wrap(dC, true),
    bumpMap: wrap(bC, false),
    emissiveMap: wrap(eC, true),
  };
}

/**
 * Parisian zinc mansard slope texture with vertical standing seams and dormer windows (lucarnes).
 */
function createMansardMaps(size = 512) {
  const dC = document.createElement('canvas');
  dC.width = size; dC.height = size / 2;
  const d = dC.getContext('2d');

  const bC = document.createElement('canvas');
  bC.width = size; bC.height = size / 2;
  const b = bC.getContext('2d');

  const eC = document.createElement('canvas');
  eC.width = size; eC.height = size / 2;
  const e = eC.getContext('2d');

  const h = size / 2;
  d.fillStyle = '#d4dbe0';
  d.fillRect(0, 0, size, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, h);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, h);

  // Standing zinc ribs
  for (let x = 0; x < size; x += Math.max(8, Math.round(size / 36))) {
    d.fillStyle = 'rgba(35,44,52,0.22)';
    d.fillRect(x, 0, 2, h);
    d.fillStyle = 'rgba(255,255,255,0.16)';
    d.fillRect(x + 2, 0, 1.5, h);
    b.fillStyle = '#c8c8c8';
    b.fillRect(x, 0, 2, h);
  }

  // 4 attic dormer windows (lucarnes) across the tile
  const dormers = 4;
  const dw = size / dormers;
  for (let k = 0; k < dormers; k++) {
    const cx = (k + 0.5) * dw;
    const ww = dw * 0.34;
    const wh = h * 0.52;
    const wx = cx - ww * 0.5;
    const wy = h * 0.30;
    // Dormer stone/zinc hood
    d.fillStyle = '#ece8df';
    d.fillRect(wx - 4, wy - 6, ww + 8, wh + 8);
    d.fillStyle = '#2c3a48';
    d.fillRect(wx, wy, ww, wh);
    d.fillStyle = 'rgba(240,236,228,0.75)';
    d.fillRect(cx - 1.5, wy, 3, wh);
    b.fillStyle = '#404040';
    b.fillRect(wx, wy, ww, wh);

    if (k % 2 === 0) {
      e.fillStyle = 'rgb(245,212,148)';
      e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
    }
  }

  const wrap = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    diffuseMap: wrap(dC, true),
    bumpMap: wrap(bC, false),
    emissiveMap: wrap(eC, true),
  };
}

function createZincDeckTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfd6dc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 16) {
    ctx.fillStyle = 'rgba(42,50,58,0.16)';
    ctx.fillRect(i, 0, 1.5, size);
  }
  for (let i = 0; i < 600; i++) {
    const x = seeded(i, 12.9, 1.1) * size;
    const y = seeded(i, 78.2, 4.7) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,36,42,0.08)';
    ctx.fillRect(x, y, 4, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
