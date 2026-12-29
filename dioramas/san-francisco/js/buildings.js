import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY, isLite } from './device.js';
import { mergeStatic } from './batch.js';
import { towerStyle, PATTERN } from './tower_styles.js';
import { LANDMARKS, clampX, clampZ, inMap, latLonToXZ } from './config.js';

const ILLUSTRATED_STYLE_FILES = {
  0: './assets/textures/facade_victorian.webp',
  1: './assets/textures/facade_fidi_glass.webp',
  2: './assets/textures/facade_brick_nb.webp',
  3: './assets/textures/facade_concrete.webp',
  4: './assets/textures/facade_pier.webp',
  5: './assets/textures/facade_chinatown.webp',
  6: './assets/textures/facade_fidi_granite.webp',
  7: './assets/textures/facade_fidi_precast.webp',
  8: './assets/textures/facade_fidi_diagrid.webp',
  9: './assets/textures/facade_fidi_artdeco.webp',
};
const ILLUSTRATED_ROOF_TILE_FILE = './assets/textures/roof_tile.webp';
const HIGH_RISE_STYLES = [1, 6, 7, 8, 9];
const isHighRiseStyle = (s) => s === 1 || s >= 6;

function pickHighRiseStyle(b, cx, cz, idx) {
  const n = (b.n || '').toLowerCase();
  if (n) {
    if (
      n.includes('555 california') ||
      n.includes('44 montgomery') ||
      n.includes('one california') ||
      n.includes('50 california') ||
      n.includes('mckesson')
    ) return 6;
    if (
      n.includes('embarcadero center') ||
      n.includes('one sansome') ||
      n.includes('one front') ||
      n.includes('333 bush') ||
      n.includes('650 california') ||
      n.includes('one montgomery') ||
      n.includes('chevron')
    ) return 7;
    if (
      n.includes('181 fremont') ||
      n.includes('park tower') ||
      n.includes('555 mission') ||
      n.includes('50 fremont') ||
      n.includes('45 fremont') ||
      n.includes('500 folsom') ||
      n.includes('333 market')
    ) return 8;
    if (
      n.includes('pacific gas') ||
      n.includes('russ') ||
      n.includes('flood') ||
      n.includes('phelan') ||
      n.includes('hills brothers') ||
      n.includes('clocktower') ||
      n.includes('shell') ||
      n.includes('mills') ||
      n.includes('hobart') ||
      n.includes('merchants exchange') ||
      n.includes('providian') ||
      n.includes('standard oil') ||
      n.includes('225 bush')
    ) return 9;
    if (
      n.includes('millennium') ||
      n.includes('101 california') ||
      n.includes('first market') ||
      n.includes('425 market')
    ) return 1;
  }
  const hash = Math.abs(Math.floor(cx / 45) * 7 + Math.floor(cz / 45) * 13 + idx);
  return HIGH_RISE_STYLES[hash % HIGH_RISE_STYLES.length];
}

// The wall colour of each painted sheet, so cornices and shopfronts match the wall above them
const WALL_TONES = [
  [0.80, 0.76, 0.66], [0.42, 0.50, 0.57], [0.47, 0.21, 0.13], [0.70, 0.67, 0.56], [0.62, 0.61, 0.55],
  [0.72, 0.56, 0.32], [0.30, 0.13, 0.10], [0.68, 0.59, 0.43], [0.60, 0.67, 0.72], [0.66, 0.54, 0.38],
].map((c) => new THREE.Vector3(...c));

function loadImageOptional(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Preloads hand-illustrated gouache facade & roof textures in parallel.
 * Missing/failed images resolve to null so procedural canvases remain clean fallbacks.
 */
export async function preloadIllustratedTextures() {
  const styleKeys = Object.keys(ILLUSTRATED_STYLE_FILES).map(Number);
  const [styleResults, roofTile] = await Promise.all([
    Promise.allSettled(styleKeys.map((k) => loadImageOptional(ILLUSTRATED_STYLE_FILES[k]))),
    loadImageOptional(ILLUSTRATED_ROOF_TILE_FILE),
  ]);
  const styles = {};
  styleKeys.forEach((k, idx) => {
    styles[k] = styleResults[idx].status === 'fulfilled' ? styleResults[idx].value : null;
  });
  return { styles, roofTile };
}

function pointInPoly2D(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polygonSignedAreaXZ(pts) {
  let sa = 0;
  for (let j = 0; j < pts.length; j++) {
    const [x1, z1] = pts[j];
    const [x2, z2] = pts[(j + 1) % pts.length];
    sa += x1 * z2 - x2 * z1;
  }
  return sa * 0.5;
}

/**
 * Offsets a CCW-in-XZ polygon (signedArea <= 0, outward edge normal (-dz, dx)) outward by `dist` meters.
 */
function outsetPolygonCCW(pts, dist) {
  const n = pts.length;
  const edgeNormals = new Array(n);
  for (let j = 0; j < n; j++) {
    const [x1, z1] = pts[j];
    const [x2, z2] = pts[(j + 1) % n];
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len > 1e-4) {
      edgeNormals[j] = [-(z2 - z1) / len, (x2 - x1) / len];
    } else {
      edgeNormals[j] = null;
    }
  }
  const out = new Array(n);
  for (let k = 0; k < n; k++) {
    const prevN = edgeNormals[(k - 1 + n) % n];
    const nextN = edgeNormals[k];
    const n1 = prevN || nextN || [0, 0];
    const n2 = nextN || prevN || n1;
    let mx = n1[0] + n2[0];
    let mz = n1[1] + n2[1];
    const mLen = Math.hypot(mx, mz);
    if (mLen > 1e-4) {
      mx /= mLen;
      mz /= mLen;
      const denom = Math.max(0.5, mx * n1[0] + mz * n1[1]);
      const scale = Math.min(dist * 2.0, dist / denom);
      out[k] = [pts[k][0] + mx * scale, pts[k][1] + mz * scale];
    } else {
      out[k] = [pts[k][0] + n1[0] * dist, pts[k][1] + n1[1] * dist];
    }
  }
  return out;
}

/**
 * Architectural 3D city builder from real OpenStreetMap building footprints:
 * - True per-wall edge-length UVs (eliminates diagonal stretching)
 * - 6 neighborhood-aware hand-illustrated gouache PBR facades (with pixel-aligned
 *   normal, roughness, glass-mask & night-emissive maps + procedural fallback)
 * - Dual normal-mapped roofs (bitumen membrane vs. illustrated Mediterranean clay tile)
 * - Instanced rooftop mechanical details (penthouses, HVAC units, solar panels, water tanks)
 */
export function buildOSMBuildings(buildingsData, getElevation, illustratedAssets = null, pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'OSMBuildingsGroup';

  const heroExclusions = [
    { id: 'salesforce-tower', r: 36 },
    { id: 'transamerica-pyramid', r: 36 },
    { id: 'ferry-building', r: 52 },
    { id: 'coit-tower', r: 22 },
    { id: 'nob-hill', r: 38 },
    { id: 'pier-39', r: 74 },
    { id: 'union-square', r: 58 },
    { id: 'city-hall', r: 72 },
    { id: 'ghirardelli-square', r: 64 },
  ].map((ex) => {
    const lm = LANDMARKS.find((l) => l.id === ex.id);
    const pt = latLonToXZ(lm.lat, lm.lon);
    return { x: pt.x, z: pt.z, r2: ex.r * ex.r };
  });

  const excludedNames = new Set([
    'Grace Cathedral',
    'Salesforce Transit Center',
    '555 California Street',
    '181 Fremont Tower',
    '101 California',
    "Macy's",
    'The Westin St. Francis',
    'Neiman Marcus',
    'Saks Fifth Avenue',
    'Tiffany & Company',
    'Apple Union Square',
    'Williams-Sonoma',
    'Beacon Grand',
    'Grand Hyatt San Francisco',
    'San Francisco City Hall',
    'War Memorial Opera House',
    'War Memorial Veterans Building Herbst Theatre',
    'Louise M. Davies Symphony Hall',
    'Bill Graham Civic Auditorium',
    'Asian Art Museum of San Francisco',
    'San Francisco Public Library - Main Library',
    'Earl Warren Building',
    'San Francisco Civic Center Courthouse',
    'Civic Center Plaza Garage Kiosk',
    'Limoncello',
    'San Francisco Belle',
    'Santa Rosa',
    "SS Jeremiah O'Brien",
    'USS Pampanito',
    'Aquarium of the Bay',
    'Fog Harbor Fish House',
    'San Francisco Carousel',
    'Building A',
    'Building B',
    'Building C',
    'Building D',
    'Building E',
    'Building F',
    'Building G',
    'Building H',
    'Building I',
    'Building J',
    'Building K',
    'Building L',
    'Building M',
    'Building N',
    'Building O',
    'Building P',
    'Building Q',
    'Chocolate Building',
    'Cocoa Building',
    'Clock Tower Building',
    'Mustard Building',
    'Woolen Mill Building',
    'Wurster Building',
    'Plaza Building',
    'Power House Building',
    'Apartment House',
    'Carousel Building',
    'Infill Building',
    'National Maritime Museum',
    'Alma',
    'Balclutha',
    'Eureka',
    'C.A. Thayer',
    'Hercules',
    'Eppleton Hall',
  ]);
  const p39CenterPt = latLonToXZ(37.80979, -122.41024);
  const p39Cos = Math.cos(0.3009);
  const p39Sin = Math.sin(0.3009);
  const bgEntryPt = latLonToXZ(37.77832, -122.41736);
  const aamShedPt = latLonToXZ(37.78049, -122.41554);

  // Neighborhood anchors for district-aware palette & facade assignment
  const chinatownPt = latLonToXZ(37.7942, -122.4058);
  const fidiPt = latLonToXZ(37.7920, -122.3990);
  const northBeachPt = latLonToXZ(37.8005, -122.4095);
  const fidiEastX = latLonToXZ(37.7985, -122.400589).x;
  const waterfrontEastX = latLonToXZ(37.7985, -122.398543).x;
  const christmasOutlineGroup = new THREE.Group();
  christmasOutlineGroup.name = 'EmbarcaderoHolidayOutlines';
  christmasOutlineGroup.visible = false;
  const ecEdgeRecords = [];
  const maritimeRecords = [];

  const wallBuckets = {
    0: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    1: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    2: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    3: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    4: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    5: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    6: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    7: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    8: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
    9: { pos: [], uv: [], col: [], height: [], facade: [], kind: [] },
  };
  const membraneRoofs = { pos: [], uv: [], col: [] };
  const tileRoofs = { pos: [], uv: [], col: [] };
  const parapetPositions = [];
  const parapetColors = [];
  const autoPierGeoms = [];
  const autoPilingGeoms = [];
  const rooftopCandidates = [];
  const roofKit = [];

  const palettes = {
    // 0: SF Victorian / Edwardian Painted Ladies pastel palette
    0: [0xf2e8d8, 0xe5d4c2, 0xcadfcf, 0xefc9c4, 0xc5d8e8, 0xefe0b6, 0xd8c8e2, 0xdccbb4, 0xcddfdb, 0xedd6c8],
    // 1: FiDi Glass / Steel High-Rises
    1: [0x9eb8cc, 0x84a2ba, 0xb6cad8, 0x7692aa, 0xc2d0d8, 0x9fb0bf, 0x89a6a4, 0xb0bcc4],
    // 2: Brick & North Beach Mixed-Use Storefronts
    2: [0xd4967d, 0xc47b62, 0xdeb99b, 0xc49472, 0xd8a88d, 0xbf8074, 0xe2c4a6],
    // 3: Mid-Century Concrete & Stone Apartments
    3: [0xdad5cc, 0xcfc9bf, 0xe3ded5, 0xc5c1b8, 0xd2d6d0, 0xddd0c2, 0xc9cbd0],
    // 4: Waterfront Piers & Industrial
    4: [0xc9c3b8, 0xbab6ad, 0xd4cec4, 0xbec5c9],
    // 5: Chinatown Heritage Mixed-Use (ochre, terracotta, jade-cream, vermilion-sand)
    5: [0xe3c39b, 0xdba07e, 0xcddbc0, 0xe8cfb0, 0xd08e72, 0xe0ba92],
    // 6: 555 California Carnelian Granite & Bronze
    6: [0xa66e5e, 0x996456, 0xb27968, 0x8f5e50],
    // 7: Embarcadero Center Warm Travertine Precast
    7: [0xe2d8c5, 0xd9ceba, 0xe8dfd0, 0xcfc6b6],
    // 8: 181 Fremont Silver Diagrid & Ice-Blue Glass
    8: [0xd6e2ec, 0xc5d6e4, 0xe0e8f0, 0xcbd8e2],
    // 9: Historic SF Art Deco Limestone
    9: [0xded0b6, 0xd4c4a8, 0xe4d7c0, 0xcabca4],
  };

  // Curated watercolor/architectural tints preserve hand-painted gouache artwork while adding authentic SF variety
  const illustratedPalettes = {
    0: [0xf7efe0, 0xead4c8, 0xcfe2d4, 0xf2d2d0, 0xcbdce8, 0xf3e4bd, 0xded2e6, 0xdfccb8, 0xd4e2e0, 0xf0dcd0],
    1: [0xd8e8f5, 0xc2d8ea, 0xe8eff5, 0xb8cfdf, 0xcbe0dd, 0xd9d4cc, 0xc8d8e6, 0xe2e8ee],
    2: [0xebc6b2, 0xdeb098, 0xf0d6be, 0xd8a894, 0xe5be9e, 0xd4a498, 0xf2dfd0],
    3: [0xefeae0, 0xe0dbd0, 0xd8dfe0, 0xe8dfd0, 0xd9dfd6, 0xe6d8cc, 0xd4d6da],
    4: [0xe8e3da, 0xdad5cc, 0xd4dce0, 0xe2dcd0],
    5: [0xf0d7b4, 0xe8b89c, 0xd7e3cb, 0xf2dfc0, 0xe0b098, 0xebcca4],
    6: [0xe6c8be, 0xdcbcb2, 0xecd4ca, 0xd6b8aa],
    7: [0xf2eadc, 0xe6dccb, 0xede4d4, 0xdcd4c6],
    8: [0xe6f0f8, 0xd8e8f2, 0xf0f4f8, 0xdce6ec],
    9: [0xf2e6d0, 0xe8d9be, 0xefe3cb, 0xe2d4ba],
  };
  const illustratedTileRoofs = [0xf0e0d4, 0xe0d6ce, 0xcad0d6, 0xdeccc0];
  const hasStyleImg = (s) => Boolean(illustratedAssets?.styles?.[s]);
  const hasTileImg = Boolean(illustratedAssets?.roofTile);

  const flatRoofPalette = [0x6f7377, 0xa9a59c, 0x8b8a86, 0xc2bdb2, 0x7d776f, 0x9a9c9d];
  const roofPalettes = [0x5b6168, 0x9b9992, 0xb8745c, 0xaba9a3, 0x686b70, 0xbab0a2];

  const list = buildingsData?.buildings || [];
  let builtCount = 0;
  const EDGE = 2.5; // metres kept clear along the slab edge

  // Phase 1: Collect valid OSM building records with normalized CCW orientation & edge tuples
  const records = [];
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const pts = b.p;
    if (!pts || pts.length < 3) continue;

    let cx = 0;
    let cz = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const px = pts[j][0];
      const pz = pts[j][1];
      cx += px;
      cz += pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    cx /= pts.length;
    cz /= pts.length;

    // Courtyards run the other way round from the outside wall, so their walls face the open middle
    const holes = (b.i || []).map((ring) => (polygonSignedAreaXZ(ring) > 0 ? ring : ring.slice().reverse()));

    // Exclude buildings that overhang the cut diorama slab perimeter
    if (!inMap(minX, minZ, EDGE) || !inMap(maxX, maxZ, EDGE)) {
      continue;
    }

    if (b.n && excludedNames.has(b.n)) continue;

    let excluded = false;
    for (const ex of heroExclusions) {
      const dx = cx - ex.x;
      const dz = cz - ex.z;
      if (dx * dx + dz * dz < ex.r2) {
        excluded = true;
        break;
      }
    }
    if (!excluded) {
      // Oriented box matching real chamfered Pier 39 footprint (catches unnamed pier stub #9912 without affecting Pier 41 or Embarcadero)
      const relX = cx - p39CenterPt.x;
      const relZ = cz - p39CenterPt.z;
      const localX = relX * p39Cos - relZ * p39Sin;
      const localZ = relX * p39Sin + relZ * p39Cos;
      if (Math.abs(localX) < 54 && localZ > -176 && localZ < 145) {
        excluded = true;
      }
      // Stray unnamed OSM building:part artifacts in front of Bill Graham Civic Auditorium & Asian Art Museum NE corner
      if (!b.n && Math.hypot(cx - bgEntryPt.x, cz - bgEntryPt.z) < 30.0) {
        excluded = true;
      }
      if (!b.n && Math.hypot(cx - aamShedPt.x, cz - aamShedPt.z) < 14.0) {
        excluded = true;
      }
    }
    if (excluded) continue;

    // Ensure consistent winding (CCW in XZ -> outward normals)
    const sa = polygonSignedAreaXZ(pts);
    const ordered = sa > 0 ? pts.slice().reverse() : pts;
    const area = Math.abs(sa);
    if (area < 1.0) continue;

    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const dFidi = Math.hypot(cx - fidiPt.x, cz - fidiPt.z);

    const baseElev = getElevation(cx, cz);
    let minElev = baseElev;
    let maxElev = baseElev;
    for (let j = 0; j < ordered.length; j++) {
      const pe = getElevation(ordered[j][0], ordered[j][1]);
      if (pe < minElev) minElev = pe;
      if (pe > maxElev) maxElev = pe;
    }

    const onPier = Boolean(pierIndex && (pierIndex.isOnPier(cx, cz) || ordered.some(([px, pz]) => pierIndex.isOnPier(px, pz))));
    const hasUncoveredWaterVert = ordered.some(([px, pz]) => getElevation(px, pz) < 0.45 && !(pierIndex && pierIndex.isOnPier(px, pz)));
    const centerUncoveredWater = baseElev < 0.45 && !(pierIndex && pierIndex.isOnPier(cx, cz));
    // Skip open-water floating vessels / stray unnamed docks not seated on any pier deck
    if (baseElev <= 0.15 && maxElev <= 0.45 && !onPier) continue;
    if (!b.n && area < 90.0 && maxElev <= 0.45 && !onPier) continue;

    // Clamp tiny parking-lot kiosks, ticket booths & detached 1-story waterfront sheds to realistic heights
    const bNameLow = (b.n || '').toLowerCase();
    const isBooth =
      bNameLow.includes('admissions') ||
      bNameLow.includes('education office') ||
      bNameLow.includes('ticket') ||
      bNameLow.includes('kiosk') ||
      bNameLow.includes('restroom') ||
      bNameLow.includes('speaker tower') ||
      bNameLow.includes('booth');
    const isKiosk = isBooth || area < 22.0 || Math.min(spanX, spanZ) < 4.2;
    const isSmallFlatShed = !isKiosk && area < 50.0 && Math.abs((b.h || 12.0) - 13.5) < 0.1 && (cx > fidiEastX || dFidi < 650);
    let height = Math.max(4.5, b.h || 12.0);
    if (isKiosk) {
      height = Math.min(Math.max(2.8, b.h || 3.2), isBooth ? 3.6 : 3.4);
    } else if (isSmallFlatShed) {
      height = 4.8;
    }

    // Anchor pier-mounted and shoreline-straddling buildings cleanly to the 2.40 m pier deck
    const straddlesWater = minElev < 0.65;
    const needsPierDeck = onPier || straddlesWater;
    const effectiveBase = needsPierDeck ? Math.max(baseElev, 2.40) : baseElev;
    const yBot = needsPierDeck ? Math.min(minElev - 1.5, 0.25) : minElev - 3.5;
    // Neighbours differ by a few centimetres, so roofs and rims that overlap on the map never share one plane
    const yTop = Math.max(effectiveBase + height, maxElev + Math.min(height, isKiosk ? 2.8 : 4.5)) + (i % 5) * 0.09;
    const parapetH = isKiosk ? 0.22 : (height >= 16 ? 1.15 : 0.65);
    const yRim = yTop + parapetH;

    const edges = [];
    for (let j = 0; j < ordered.length; j++) {
      const [x1, z1] = ordered[j];
      const [x2, z2] = ordered[(j + 1) % ordered.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const L = Math.hypot(dx, dz);
      if (L < 0.4) continue;
      edges.push({ x1, z1, x2, z2, ux: dx / L, uz: dz / L, nx: -dz / L, nz: dx / L, L });
    }

    records.push({
      rawIdx: i,
      b,
      ordered,
      holes,
      edges,
      area,
      minX, maxX, minZ, maxZ,
      spanX, spanZ,
      cx, cz,
      baseElev, effectiveBase, minElev, maxElev,
      height, yBot, yTop, parapetH, yRim,
      dFidi,
      isKiosk,
      onPier,
      needsAutoPier: straddlesWater && minElev < 0.45 && (!onPier || hasUncoveredWaterVert || centerUncoveredWater),
      skip: false,
      outset: 0,
    });
  }

  // Phase 2: Spatial hash (60 m cells) to drop subsumed duplicates & separate same-normal coplanar walls
  const grid = new Map();
  const cellSize = 60.0;
  for (let rIdx = 0; rIdx < records.length; rIdx++) {
    const rec = records[rIdx];
    const gx0 = Math.floor(rec.minX / cellSize);
    const gx1 = Math.floor(rec.maxX / cellSize);
    const gz0 = Math.floor(rec.minZ / cellSize);
    const gz1 = Math.floor(rec.maxZ / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let cell = grid.get(key);
        if (!cell) {
          cell = [];
          grid.set(key, cell);
        }
        cell.push(rIdx);
      }
    }
  }

  const isRoofAt = (x, z, rec) => pointInPoly2D(x, z, rec.ordered) && !rec.holes.some((ring) => pointInPoly2D(x, z, ring));
  const isUnderRoof = (inner, outer) => {
    if (!isRoofAt(inner.cx, inner.cz, outer)) return false;
    if (isRoofAt(inner.cx, inner.cz, inner)) return true;
    // The middle of an L-shaped building can lie on its neighbour, so look just inside its walls instead
    const under = inner.edges.filter((e) => isRoofAt((e.x1 + e.x2) / 2 - e.nx * 0.5, (e.z1 + e.z2) / 2 - e.nz * 0.5, outer));
    return under.length > inner.edges.length / 2;
  };

  // Pass 2A: Drop subsumed / duplicate polygons (e.g. MIRA duplicate, interior boxes inside podiums)
  const seenPairsA = new Set();
  for (const cell of grid.values()) {
    for (let aK = 0; aK < cell.length; aK++) {
      const aIdx = cell[aK];
      const a = records[aIdx];
      if (a.skip) continue;
      for (let bK = aK + 1; bK < cell.length; bK++) {
        const bIdx = cell[bK];
        const b = records[bIdx];
        if (b.skip) continue;
        const pairKey = aIdx < bIdx ? aIdx * 65536 + bIdx : bIdx * 65536 + aIdx;
        if (seenPairsA.has(pairKey)) continue;
        seenPairsA.add(pairKey);

        if (a.maxX < b.minX || b.maxX < a.minX || a.maxZ < b.minZ || b.maxZ < a.minZ) continue;

        if (b.area <= a.area * 1.02 && b.yTop <= a.yTop + 0.5 && isUnderRoof(b, a)) {
          b.skip = true;
        } else if (a.area <= b.area * 1.02 && a.yTop <= b.yTop + 0.5 && isUnderRoof(a, b)) {
          a.skip = true;
          break;
        }
      }
    }
  }

  // Pass 2B: Separate same-normal coplanar outer walls (e.g. tower-on-podium sharing facade plane)
  const seenPairsB = new Set();
  for (const cell of grid.values()) {
    for (let aK = 0; aK < cell.length; aK++) {
      const aIdx = cell[aK];
      const a = records[aIdx];
      if (a.skip) continue;
      for (let bK = aK + 1; bK < cell.length; bK++) {
        const bIdx = cell[bK];
        const b = records[bIdx];
        if (b.skip) continue;
        const pairKey = aIdx < bIdx ? aIdx * 65536 + bIdx : bIdx * 65536 + aIdx;
        if (seenPairsB.has(pairKey)) continue;
        seenPairsB.add(pairKey);

        if (a.maxX + 0.7 < b.minX || b.maxX + 0.7 < a.minX || a.maxZ + 0.7 < b.minZ || b.maxZ + 0.7 < a.minZ) {
          continue;
        }

        let foundCoplanar = false;
        for (let ei = 0; ei < a.edges.length && !foundCoplanar; ei++) {
          const ea = a.edges[ei];
          for (let ej = 0; ej < b.edges.length; ej++) {
            const eb = b.edges[ej];
            if (ea.nx * eb.nx + ea.nz * eb.nz <= 0.94) continue;
            const d1 = Math.abs((eb.x1 - ea.x1) * ea.nx + (eb.z1 - ea.z1) * ea.nz);
            const d2 = Math.abs((eb.x2 - ea.x1) * ea.nx + (eb.z2 - ea.z1) * ea.nz);
            if (d1 > 0.65 || d2 > 0.65) continue;
            const t1 = (eb.x1 - ea.x1) * ea.ux + (eb.z1 - ea.z1) * ea.uz;
            const t2 = (eb.x2 - ea.x1) * ea.ux + (eb.z2 - ea.z1) * ea.uz;
            const ov = Math.min(ea.L, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
            if (ov >= 1.0) {
              foundCoplanar = true;
              break;
            }
          }
        }
        if (foundCoplanar) {
          const winner = a.yTop > b.yTop + 0.2 ? a : (b.yTop > a.yTop + 0.2 ? b : (a.area >= b.area ? a : b));
          winner.outset = Math.max(winner.outset, 0.4);
        }
      }
    }
  }

  for (const rec of records) {
    if (!rec.skip && rec.outset > 0) {
      rec.ordered = outsetPolygonCCW(rec.ordered, rec.outset);
      let nMinX = Infinity, nMaxX = -Infinity, nMinZ = Infinity, nMaxZ = -Infinity;
      for (let j = 0; j < rec.ordered.length; j++) {
        const [px, pz] = rec.ordered[j];
        if (px < nMinX) nMinX = px;
        if (px > nMaxX) nMaxX = px;
        if (pz < nMinZ) nMinZ = pz;
        if (pz > nMaxZ) nMaxZ = pz;
      }
      rec.minX = nMinX;
      rec.maxX = nMaxX;
      rec.minZ = nMinZ;
      rec.maxZ = nMaxZ;
    }
  }

  // Ground and roof heights by map index, for picking a building with a click
  const extents = new Map(records.filter((rec) => !rec.skip).map((rec) => [rec.rawIdx, { bottom: rec.baseElev, top: rec.yRim }]));

  // Phase 3: Build merged wall, parapet, and roof geometry for non-skipped buildings
  for (const rec of records) {
    if (rec.skip) continue;
    const i = rec.rawIdx;
    const {
      b, ordered, holes, area, minX, maxX, minZ, maxZ, spanX, spanZ,
      cx, cz, baseElev, effectiveBase, height, yBot, yTop, yRim, dFidi, isKiosk, needsAutoPier,
    } = rec;

    // Auto-generate timber pier apron + pilings under any partially or fully water-straddling building lacking a pier deck
    if (needsAutoPier) {
      const apronPts = outsetPolygonCCW(ordered, 3.0).map(([ax, az]) => [
        clampX(ax, EDGE),
        clampZ(az, EDGE),
      ]);
      const shape = new THREE.Shape();
      shape.moveTo(apronPts[0][0], -apronPts[0][1]);
      for (let k = 1; k < apronPts.length; k++) {
        shape.lineTo(apronPts[k][0], -apronPts[k][1]);
      }
      shape.closePath();
      try {
        const g = new THREE.ExtrudeGeometry(shape, { depth: 4.18, bevelEnabled: false });
        g.rotateX(-Math.PI / 2);
        g.translate(0, -1.80, 0); // top sits at 2.38 m (0.02 m below existing 2.40 m piers -> zero z-fighting!)
        const nonIdx = g.index ? g.toNonIndexed() : g;
        if (g.index) g.dispose();
        autoPierGeoms.push(nonIdx);

        // Dark creosote fender pilings along water-exposed perimeter edges
        for (let k = 0; k < apronPts.length; k++) {
          const [ax, az] = apronPts[k];
          const [bx, bz] = apronPts[(k + 1) % apronPts.length];
          const elen = Math.hypot(bx - ax, bz - az);
          const pCount = Math.max(1, Math.floor(elen / 16.0));
          for (let pi = 0; pi < pCount; pi++) {
            const f = pi / pCount;
            const px = ax + (bx - ax) * f;
            const pz = az + (bz - az) * f;
            if (getElevation(px, pz) < 0.45) {
              const pg = new THREE.CylinderGeometry(0.45, 0.50, 4.5, 6);
              pg.translate(px, 0.25, pz);
              const pni = pg.index ? pg.toNonIndexed() : pg;
              if (pg.index) pg.dispose();
              autoPilingGeoms.push(pni);
            }
          }
        }
      } catch {
        // skip degenerate apron
      }
    }

    // Choose architectural style based on district + height + building type/name
    const dChina = Math.hypot(cx - chinatownPt.x, cz - chinatownPt.z);
    const dNB = Math.hypot(cx - northBeachPt.x, cz - northBeachPt.z);
    const lowerName = (b.n || '').toLowerCase();

    let style = 0;
    if (height >= 42 || (b.c === 1 && dFidi < 550)) {
      style = pickHighRiseStyle(b, cx, cz, i); // 5 real-world SF high-rise styles (1, 6, 7, 8, 9)
    } else if (
      lowerName.includes('cable car powerhouse') ||
      lowerName.includes('folger') ||
      lowerName.includes('audiffred') ||
      lowerName.includes('fire station') ||
      lowerName.includes('ymca') ||
      lowerName.includes('the cannery') ||
      lowerName.includes('argonaut hotel') ||
      lowerName.includes('boudin bakery')
    ) {
      style = 2; // Historic SF brick
    } else if (
      b.c === 3 ||
      baseElev < 2.2 ||
      lowerName.includes('pier ') ||
      lowerName.includes('ferry terminal') ||
      lowerName.includes('gate b')
    ) {
      style = 4; // Pier / Waterfront
    } else if (isKiosk) {
      style = 3; // Clean single-story modern concrete & glass booth
    } else if (dChina < 300) {
      style = 5; // Chinatown Heritage Mixed-Use
    } else if (
      lowerName.includes('hiram w. johnson') ||
      area >= 2000 ||
      (cx > waterfrontEastX && baseElev < 8.0) ||
      lowerName.includes('gateway') ||
      lowerName.includes('garage') ||
      lowerName.includes('plaza') ||
      lowerName.includes('station')
    ) {
      style = 3; // Modernist concrete podiums, garages & Embarcadero waterfront structures (flat membrane roof)
    } else if (dChina < 360 || (dNB < 340 && i % 2 === 0)) {
      style = 2; // North Beach Brick & Storefronts
    } else if (height >= 20 || b.c === 2) {
      style = 3; // Mid-Century Concrete / Civic
    } else {
      style = i % 5 === 0 ? 2 : 0; // SF Victorian / Edwardian + occasional brick
    }

    const useIll = hasStyleImg(style);
    const pal = useIll ? illustratedPalettes[style] : palettes[style];
    const tint = new THREE.Color(pal[i % pal.length]);
    // Per-building deterministic brightness & subtle warmth micro-variation
    const brightVar = 0.94 + seeded(i, 11, 23) * 0.12;
    const warmVar = (seeded(i, 17, 29) - 0.5) * 0.05;
    tint.r = Math.min(1, Math.max(0, tint.r * brightVar + warmVar));
    tint.g = Math.min(1, Math.max(0, tint.g * brightVar));
    tint.b = Math.min(1, Math.max(0, tint.b * brightVar - warmVar));
    const bucket = wallBuckets[style];

    const isHR = isHighRiseStyle(style);
    const seed = Math.floor(seeded(i, 71, 83) * 1000) / 1000;
    const tower = isHR ? towerStyle(b.n, style, seed) : { pattern: PATTERN.PAINTED, stone: null, glass: 0, stepped: false };
    if (tower.stone !== null) tint.setHex(tower.stone);
    // The shader reads the pattern from the units and the glass from the tens
    const pattern = tower.pattern + tower.glass * 10;
    const bays = useIll ? (isHR ? 6 : 4) : (isHR ? 8 : 6);
    const floors = useIll ? (isHR ? 6 : 4) : 8;
    const uScale = useIll ? (isHR ? 1 / 21.6 : 1 / 14.4) : (isHR ? 1 / 20.8 : 1 / 18.0);
    const vScale = useIll ? (isHR ? 1 / 21.6 : 1 / 14.4) : (1 / 28.8);
    const uOff = ((i * 37) % bays) / bays;
    const vTop = Math.max(0.25, (yTop - yBot) * vScale);
    const vOff = style === 2 || style === 4 || style === 5 ? 0 : ((i * 17) % floors) / floors;
    const vBotUV = isKiosk ? ((yBot - effectiveBase) / Math.max(1.5, yRim - effectiveBase)) * 0.25 : vOff;
    const vTopUV = isKiosk ? 0.25 : vOff + vTop;
    const hBot = yBot - effectiveBase;
    const hTop = yRim - effectiveBase;
    // Shops and lobbies at street level, except on houses, piers and booths
    const streetFront = isKiosk || style === 0 || style === 4 ? 0 : (height >= 42 ? 6.2 : 4.2);

    const walls = [ordered, ...holes].flatMap((ring) => ring.map((p, j) => [p, ring[(j + 1) % ring.length]]));
    for (const [[x1, z1], [x2, z2]] of walls) {
      const edgeLen = Math.hypot(x2 - x1, z2 - z1);
      if (edgeLen < 0.4) continue;

      const uSpan = Math.max(1 / bays, Math.round(edgeLen * uScale * bays) / bays);

      // Subtle directional face shading baked into vertex colors for crisp architectural edges
      const nx = -(z2 - z1) / edgeLen;
      const nz = (x2 - x1) / edgeLen;
      const faceShade = 0.93 + 0.07 * Math.max(-1, nx * 0.6 + nz * 0.8);
      const rTop = tint.r * faceShade;
      const gTop = tint.g * faceShade;
      const bTop = tint.b * faceShade;
      // Full-height street darkening replaced by physically scaled street-contact AO in shader
      const rBot = rTop * 0.95;
      const gBot = gTop * 0.95;
      const bBot = bTop * 0.95;

      // Two triangles per wall quad (rising to yRim to form outer parapet face)
      bucket.pos.push(
        x1, yBot, z1,  x2, yBot, z2,  x2, yRim, z2,
        x1, yBot, z1,  x2, yRim, z2,  x1, yRim, z1
      );
      bucket.uv.push(
        uOff, vBotUV,        uOff + uSpan, vBotUV,  uOff + uSpan, vTopUV,
        uOff, vBotUV,        uOff + uSpan, vTopUV,  uOff, vTopUV
      );
      bucket.col.push(
        rBot, gBot, bBot,  rBot, gBot, bBot,  rTop, gTop, bTop,
        rBot, gBot, bBot,  rTop, gTop, bTop,  rTop, gTop, bTop
      );
      bucket.height.push(hBot, hBot, hTop, hBot, hTop, hTop);
      // On a hill the shopfront starts at the higher end of the wall, so it never sinks into the street
      const street = needsAutoPier || rec.onPier ? effectiveBase : Math.max(getElevation(x1, z1), getElevation(x2, z2));
      const gBotS = yBot - street;
      const gTopS = yRim - street;
      const dBot = yRim - yBot;
      bucket.facade.push(
        0, gBotS, dBot,  edgeLen, gBotS, dBot,  edgeLen, gTopS, 0,
        0, gBotS, dBot,  edgeLen, gTopS, 0,     0, gTopS, 0
      );
      for (let q = 0; q < 6; q++) bucket.kind.push(edgeLen, streetFront, pattern, seed);

      // 3D raised perimeter parapet coping + inner parapet drop around recessed roof
      if (maxX - minX > 5.0 && maxZ - minZ > 5.0 && edgeLen > 1.2) {
        const rimW = Math.min(0.55, Math.min(maxX - minX, maxZ - minZ) * 0.14);
        const inx = -nx;
        const inz = -nz;
        const x1i = x1 + inx * rimW;
        const z1i = z1 + inz * rimW;
        const x2i = x2 + inx * rimW;
        const z2i = z2 + inz * rimW;

        const copR = Math.min(1, tint.r * 0.68 + 0.31);
        const copG = Math.min(1, tint.g * 0.68 + 0.30);
        const copB = Math.min(1, tint.b * 0.68 + 0.28);
        const inR = copR * 0.62;
        const inG = copG * 0.62;
        const inB = copB * 0.62;

        // Top coping cap (+Y normal)
        parapetPositions.push(
          x1, yRim, z1,   x2, yRim, z2,   x2i, yRim, z2i,
          x1, yRim, z1,   x2i, yRim, z2i, x1i, yRim, z1i
        );
        parapetColors.push(
          copR, copG, copB,  copR, copG, copB,  copR, copG, copB,
          copR, copG, copB,  copR, copG, copB,  copR, copG, copB
        );

        // Inner parapet wall (inward normal)
        parapetPositions.push(
          x1i, yRim, z1i,  x2i, yRim, z2i,  x2i, yTop, z2i,
          x1i, yRim, z1i,  x2i, yTop, z2i,  x1i, yTop, z1i
        );
        parapetColors.push(
          inR, inG, inB,  inR, inG, inB,  inR, inG, inB,
          inR, inG, inB,  inR, inG, inB,  inR, inG, inB
        );
      }
    }

    // 2. Triangulate roof cap into membrane vs. historic tile roof bucket (guaranteed +Y upward normal)
    const pitchedRoofPal = [0x706c68, 0x9c6250, 0x5c6670, 0x866d5c];
    const addPitchedHippedRoof =
      style === 0 &&
      height >= 6 &&
      height <= 17 &&
      ordered.length === 4 &&
      spanX >= 6 &&
      spanX <= 22 &&
      spanZ >= 6 &&
      spanZ <= 22 &&
      seeded(i, 53, 67) < 0.42;

    if (addPitchedHippedRoof) {
      const ridgeH = Math.min(3.0, Math.max(1.5, Math.min(spanX, spanZ) * 0.16));
      const apexY = yTop + ridgeH;
      const rc = new THREE.Color(pitchedRoofPal[i % pitchedRoofPal.length]);
      const uvDiv = 10.0;
      for (let j = 0; j < 4; j++) {
        const [x1, z1] = ordered[j];
        const [x2, z2] = ordered[(j + 1) % 4];
        const ex = x2 - x1;
        const ez = z2 - z1;
        const fx = cx - x1;
        const fz = cz - z1;
        const ny = ez * fx - ex * fz;
        const fShade = 0.88 + 0.18 * Math.max(0, Math.min(1, (-(ez) * 0.6 + ex * 0.8) / Math.max(1, Math.hypot(ex, ez))));
        const rr = rc.r * fShade;
        const rg = rc.g * fShade;
        const rb = rc.b * fShade;
        if (ny >= 0) {
          tileRoofs.pos.push(x1, yTop + 0.05, z1, x2, yTop + 0.05, z2, cx, apexY, cz);
          tileRoofs.uv.push(x1 / uvDiv, z1 / uvDiv, x2 / uvDiv, z2 / uvDiv, cx / uvDiv, cz / uvDiv);
        } else {
          tileRoofs.pos.push(x1, yTop + 0.05, z1, cx, apexY, cz, x2, yTop + 0.05, z2);
          tileRoofs.uv.push(x1 / uvDiv, z1 / uvDiv, cx / uvDiv, cz / uvDiv, x2 / uvDiv, z2 / uvDiv);
        }
        tileRoofs.col.push(rr, rg, rb, rr, rg, rb, rr, rg, rb);
      }
    } else {
      const toShape = (ring) => ring.map(([px, pz]) => new THREE.Vector2(px, -pz));
      const tris = THREE.ShapeUtils.triangulateShape(toShape(ordered), holes.map(toShape));
      const corners = holes.length ? [...ordered, ...holes.flat()] : ordered;
      if (tris.length > 0) {
        const useTileRoof = (style === 0 || style === 2 || style === 5) && i % 2 === 1;
        const rBucket = useTileRoof ? tileRoofs : membraneRoofs;
        const uvDiv = useTileRoof ? 12.0 : 22.0;
        const roofHex = useTileRoof
          ? (hasTileImg ? illustratedTileRoofs[i % illustratedTileRoofs.length] : (i % 3 === 0 ? roofPalettes[5] : roofPalettes[2]))
          : flatRoofPalette[i % flatRoofPalette.length];
        const rc = new THREE.Color(roofHex);
        const ry = yTop + 0.05;

        for (let t = 0; t < tris.length; t++) {
          const [ia, ib, ic] = tris[t];
          const ax = corners[ia][0], az = corners[ia][1];
          const bx = corners[ib][0], bz = corners[ib][1];
          const cxp = corners[ic][0], czp = corners[ic][1];
          const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
          if (ny >= 0) {
            rBucket.pos.push(ax, ry, az, bx, ry, bz, cxp, ry, czp);
            rBucket.uv.push(ax / uvDiv, az / uvDiv, bx / uvDiv, bz / uvDiv, cxp / uvDiv, czp / uvDiv);
          } else {
            rBucket.pos.push(ax, ry, az, cxp, ry, czp, bx, ry, bz);
            rBucket.uv.push(ax / uvDiv, az / uvDiv, cxp / uvDiv, czp / uvDiv, bx / uvDiv, bz / uvDiv);
          }
          rBucket.col.push(rc.r, rc.g, rc.b, rc.r, rc.g, rc.b, rc.r, rc.g, rc.b);
        }
      }
    }

    // 2B. Stepped upper-tier architectural tower crowns for tall FiDi/SoMa towers
    let detailTopY = yTop;
    let detailSpanX = spanX;
    let detailSpanZ = spanZ;
    if (
      height >= 55 &&
      style !== 4 &&
      ordered.length >= 4 &&
      ordered.length <= 16 &&
      holes.length === 0 &&
      (tower.stepped || ordered.length <= 10)
    ) {
      // Art Deco towers step back; the others carry a low plant room, as the real ones do
      const { stepped } = tower;
      const crownScale = (stepped ? 0.66 : 0.52) + seeded(i, 43, 59) * 0.12;
      const crownH = stepped ? 6.0 + seeded(i, 47, 61) * 8.5 : 3.6 + seeded(i, 47, 61) * 2.4;
      const cPts = new Array(ordered.length);
      let cMinX = Infinity, cMaxX = -Infinity, cMinZ = Infinity, cMaxZ = -Infinity;
      for (let j = 0; j < ordered.length; j++) {
        const ix = cx + (ordered[j][0] - cx) * crownScale;
        const iz = cz + (ordered[j][1] - cz) * crownScale;
        cPts[j] = [ix, iz];
        if (ix < cMinX) cMinX = ix;
        if (ix > cMaxX) cMaxX = ix;
        if (iz < cMinZ) cMinZ = iz;
        if (iz > cMaxZ) cMaxZ = iz;
      }
      const cSpanX = cMaxX - cMinX;
      const cSpanZ = cMaxZ - cMinZ;
      if (cSpanX >= 10 && cSpanZ >= 10) {
        const crownBot = yTop - 0.5;
        const crownTop = yTop + crownH;
        const crownRim = crownTop + 0.75;
        const cTintR = Math.min(1, tint.r * 1.03);
        const cTintG = Math.min(1, tint.g * 1.03);
        const cTintB = Math.min(1, tint.b * 1.03);
        const chBotAttr = height - 0.5;
        const chTopAttr = height + crownH + 0.75;
        const cvSpan = Math.max(0.25, (crownRim - crownBot) * vScale);
        for (let j = 0; j < cPts.length; j++) {
          const [x1, z1] = cPts[j];
          const [x2, z2] = cPts[(j + 1) % cPts.length];
          const edgeLen = Math.hypot(x2 - x1, z2 - z1);
          if (edgeLen < 0.4) continue;
          const uSpan = Math.max(1 / bays, Math.round(edgeLen * uScale * bays) / bays);
          const nx = -(z2 - z1) / edgeLen;
          const nz = (x2 - x1) / edgeLen;
          const faceShade = 0.94 + 0.06 * Math.max(-1, nx * 0.6 + nz * 0.8);
          const cr = cTintR * faceShade;
          const cg = cTintG * faceShade;
          const cb = cTintB * faceShade;
          bucket.pos.push(
            x1, crownBot, z1,  x2, crownBot, z2,  x2, crownRim, z2,
            x1, crownBot, z1,  x2, crownRim, z2,  x1, crownRim, z1
          );
          bucket.uv.push(
            uOff, vOff,          uOff + uSpan, vOff,          uOff + uSpan, vOff + cvSpan,
            uOff, vOff,          uOff + uSpan, vOff + cvSpan, uOff, vOff + cvSpan
          );
          bucket.col.push(
            cr, cg, cb,  cr, cg, cb,  cr, cg, cb,
            cr, cg, cb,  cr, cg, cb,  cr, cg, cb
          );
          bucket.height.push(chBotAttr, chBotAttr, chTopAttr, chBotAttr, chTopAttr, chTopAttr);
          const cd = crownRim - crownBot;
          bucket.facade.push(
            0, chBotAttr, cd,  edgeLen, chBotAttr, cd,  edgeLen, chTopAttr, 0,
            0, chBotAttr, cd,  edgeLen, chTopAttr, 0,   0, chTopAttr, 0
          );
          for (let q = 0; q < 6; q++) bucket.kind.push(edgeLen, 0, stepped ? pattern : PATTERN.LOUVRES, seed);

          if (edgeLen > 1.2) {
            const rimW = Math.min(0.45, Math.min(cSpanX, cSpanZ) * 0.1);
            const x1i = x1 - nx * rimW;
            const z1i = z1 - nz * rimW;
            const x2i = x2 - nx * rimW;
            const z2i = z2 - nz * rimW;
            const copR = Math.min(1, cTintR * 0.72 + 0.27);
            const copG = Math.min(1, cTintG * 0.72 + 0.26);
            const copB = Math.min(1, cTintB * 0.72 + 0.25);
            const inR = copR * 0.6;
            const inG = copG * 0.6;
            const inB = copB * 0.6;
            parapetPositions.push(
              x1, crownRim, z1,  x2, crownRim, z2,  x2i, crownRim, z2i,
              x1, crownRim, z1,  x2i, crownRim, z2i, x1i, crownRim, z1i,
              x1i, crownRim, z1i, x2i, crownRim, z2i, x2i, crownTop, z2i,
              x1i, crownRim, z1i, x2i, crownTop, z2i, x1i, crownTop, z1i
            );
            parapetColors.push(
              copR, copG, copB, copR, copG, copB, copR, copG, copB,
              copR, copG, copB, copR, copG, copB, copR, copG, copB,
              inR, inG, inB, inR, inG, inB, inR, inG, inB,
              inR, inG, inB, inR, inG, inB, inR, inG, inB
            );
          }
        }
        const cContour = cPts.map((p) => new THREE.Vector2(p[0], -p[1]));
        const cTris = THREE.ShapeUtils.triangulateShape(cContour, []);
        if (cTris.length > 0) {
          const crc = new THREE.Color(roofPalettes[0]).multiplyScalar(0.86);
          const cry = crownTop + 0.05;
          for (let t = 0; t < cTris.length; t++) {
            const [ia, ib, ic] = cTris[t];
            const ax = cPts[ia][0], az = cPts[ia][1];
            const bx = cPts[ib][0], bz = cPts[ib][1];
            const cxp = cPts[ic][0], czp = cPts[ic][1];
            const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
            if (ny >= 0) {
              membraneRoofs.pos.push(ax, cry, az, bx, cry, bz, cxp, cry, czp);
              membraneRoofs.uv.push(ax / 20.0, az / 20.0, bx / 20.0, bz / 20.0, cxp / 20.0, czp / 20.0);
            } else {
              membraneRoofs.pos.push(ax, cry, az, cxp, cry, czp, bx, cry, bz);
              membraneRoofs.uv.push(ax / 20.0, az / 20.0, cxp / 20.0, czp / 20.0, bx / 20.0, bz / 20.0);
            }
            membraneRoofs.col.push(crc.r, crc.g, crc.b, crc.r, crc.g, crc.b, crc.r, crc.g, crc.b);
          }
        }
        detailTopY = crownTop;
        detailSpanX = cSpanX;
        detailSpanZ = cSpanZ;
      }
    }

    // Collect Embarcadero Center 1–4 & One Maritime Plaza for Christmas holiday outline tubes
    if (lowerName.includes('embarcadero center') && height >= 45) {
      ecEdgeRecords.push({ ordered, yBot: effectiveBase, yRim });
    } else if (lowerName.includes('one maritime plaza') && height >= 45) {
      maritimeRecords.push({ ordered, yBot: effectiveBase, yRim });
    }

    if (!addPitchedHippedRoof && !isKiosk && style !== 4 && (area > 420 || height >= 42) && height > 9) {
      addRoofKit(roofKit, rec, detailTopY > yTop + 1 ? Math.min(detailSpanX, detailSpanZ) * 0.5 : 0, i);
    }

    // Collect rooftop mechanical detail candidates (skip pitched roofs so HVAC never pokes through!)
    if (!addPitchedHippedRoof && holes.length === 0 && area <= 420 && height < 42 && detailSpanX > 10 && detailSpanZ > 10 && height > 9 && i % 3 === 0) {
      rooftopCandidates.push({ cx, yTop: detailTopY, cz, spanX: detailSpanX, spanZ: detailSpanZ, seed: i, style, height });
    }

    builtCount++;
  }

  // Build crisp 3D glowing holiday outline tubes on Embarcadero Center 1–4 & One Maritime Plaza
  // (3D boxes rather than LineSegments because Metal/WebGL clamps gl.lineWidth to 1px!)
  if (ecEdgeRecords.length > 0 || maritimeRecords.length > 0) {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: 0xd8eeff,
      emissiveIntensity: 3.0,
      roughness: 0.2,
      metalness: 0.1,
    });
    const xBraceCyanMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x2dd4bf,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    });
    const xBraceGreenMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const upAxis = new THREE.Vector3(0, 1, 0);
    const tubeThick = 0.85;
    const addEdgeBeam = (p0, p1, thick, mat) => {
      const dir = p1.clone().sub(p0);
      const len = dir.length();
      if (len < 1.0) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), mat);
      mesh.position.copy(p0).add(p1).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
      christmasOutlineGroup.add(mesh);
    };

    for (const r of ecEdgeRecords) {
      const { ordered, yBot, yRim } = r;
      const n = ordered.length;
      const vTop = new THREE.Vector3();
      for (let j = 0; j < n; j++) {
        const [x1, z1] = ordered[j];
        const [x2, z2] = ordered[(j + 1) % n];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const elen = Math.hypot(dx, dz);
        const nx = elen > 0.1 ? -dz / elen : 0;
        const nz = elen > 0.1 ? dx / elen : 0;
        const ox1 = x1 + nx * 0.42;
        const oz1 = z1 + nz * 0.42;
        const ox2 = x2 + nx * 0.42;
        const oz2 = z2 + nz * 0.42;
        // Top rim light strip
        addEdgeBeam(new THREE.Vector3(ox1, yRim + 0.45, oz1), new THREE.Vector3(ox2, yRim + 0.45, oz2), tubeThick, iceMat);
        // Vertical corner light strips (skip interior collinear vertices)
        const [xp, zp] = ordered[(j - 1 + n) % n];
        const pdx = x1 - xp, pdz = z1 - zp;
        const plen = Math.hypot(pdx, pdz);
        if (elen > 0.5 && plen > 0.5) {
          const dot = (pdx * dx + pdz * dz) / (plen * elen);
          if (dot < 0.85) {
            vTop.set(ox1, yRim + 0.45, oz1);
            addEdgeBeam(new THREE.Vector3(ox1, yBot + 6, oz1), vTop.clone(), tubeThick, iceMat);
          }
        }
      }
    }

    for (const r of maritimeRecords) {
      const { ordered, yBot, yRim } = r;
      const n = ordered.length;
      const hSpan = yRim - (yBot + 8);
      if (hSpan < 30) continue;
      for (let j = 0; j < n; j++) {
        const [x1, z1] = ordered[j];
        const [x2, z2] = ordered[(j + 1) % n];
        const elen = Math.hypot(x2 - x1, z2 - z1);
        if (elen < 18) continue;
        const nx = -(z2 - z1) / elen;
        const nz = (x2 - x1) / elen;
        const tiers = 4;
        for (let t = 0; t < tiers; t++) {
          const ty0 = yBot + 8 + (t / tiers) * hSpan;
          const ty1 = yBot + 8 + ((t + 1) / tiers) * hSpan;
          const pA = new THREE.Vector3(x1 + nx * 0.45, ty0, z1 + nz * 0.45);
          const pB = new THREE.Vector3(x2 + nx * 0.45, ty1, z2 + nz * 0.45);
          const pC = new THREE.Vector3(x2 + nx * 0.45, ty0, z2 + nz * 0.45);
          const pD = new THREE.Vector3(x1 + nx * 0.45, ty1, z1 + nz * 0.45);
          const mat = t % 2 === 0 ? xBraceCyanMat : xBraceGreenMat;
          addEdgeBeam(pA, pB, 0.55, mat);
          addEdgeBeam(pC, pD, 0.55, mat);
        }
      }
    }
    group.add(christmasOutlineGroup);
  }

  // Merge auto-generated pier aprons under shoreline-straddling buildings (1 draw call)
  if (autoPierGeoms.length > 0) {
    const mergedAprons = mergeGeometries(autoPierGeoms, false);
    autoPierGeoms.forEach((g) => g.dispose());
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x9b8e7c,
      roughness: 0.91,
      metalness: 0.04,
    });
    const apronMesh = new THREE.Mesh(mergedAprons, apronMat);
    apronMesh.receiveShadow = true;
    apronMesh.name = 'AutoPierAprons';
    group.add(apronMesh);
  }
  if (autoPilingGeoms.length > 0) {
    const mergedPilings = mergeGeometries(autoPilingGeoms, false);
    autoPilingGeoms.forEach((g) => g.dispose());
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x3a2e25, roughness: 0.94 });
    const pilingMesh = new THREE.Mesh(mergedPilings, pilingMat);
    pilingMesh.name = 'AutoPierPilings';
    group.add(pilingMesh);
  }

  // Create 10 distinct procedural/illustrated PBR architectural facade materials (5 SF high-rise styles!)
  const wallMaterials = [];
  const styleProps = {
    0: { metalness: 0.05, emissive: 0xffd594, normalScale: 0.85, nightMax: 0.85, bays: 6, aoMin: 0.72 }, // Victorian / Edwardian
    1: { metalness: 0.62, emissive: 0xffffff, normalScale: 0.55, nightMax: 0.55, bays: 8, aoMin: 0.62 }, // FiDi Blue-Teal Glass
    2: { metalness: 0.04, emissive: 0xffffff, normalScale: 0.95, nightMax: 0.85, bays: 6, aoMin: 0.62 }, // North Beach Brick
    3: { metalness: 0.08, emissive: 0xffe2ab, normalScale: 0.85, nightMax: 0.85, bays: 6, aoMin: 0.72 }, // Mid-Century Concrete
    4: { metalness: 0.14, emissive: 0xffd699, normalScale: 0.75, nightMax: 0.85, bays: 6, aoMin: 0.72 }, // Piers
    5: { metalness: 0.04, emissive: 0xffffff, normalScale: 0.95, nightMax: 0.88, bays: 6, aoMin: 0.62 }, // Chinatown Heritage
    6: { metalness: 0.24, emissive: 0xffffff, normalScale: 0.85, nightMax: 0.58, bays: 6, aoMin: 0.60 }, // 555 CA Carnelian Granite
    7: { metalness: 0.18, emissive: 0xffffff, normalScale: 0.90, nightMax: 0.56, bays: 6, aoMin: 0.60 }, // Embarcadero Precast
    8: { metalness: 0.54, emissive: 0xffffff, normalScale: 0.68, nightMax: 0.58, bays: 6, aoMin: 0.62 }, // 181 Fremont Diagrid
    9: { metalness: 0.10, emissive: 0xffffff, normalScale: 0.90, nightMax: 0.62, bays: 6, aoMin: 0.60 }, // SF Art Deco Limestone
  };

  for (let s = 0; s <= 9; s++) {
    const bucket = wallBuckets[s];
    if (!bucket.pos.length) continue;
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(bucket.col, 3));
    merged.setAttribute('aHeightAboveBase', new THREE.Float32BufferAttribute(bucket.height, 1));
    merged.setAttribute('aFacade', new THREE.Float32BufferAttribute(bucket.facade, 3));
    merged.setAttribute('aKind', new THREE.Float32BufferAttribute(bucket.kind, 4));
    merged.computeVertexNormals();

    const illImg = illustratedAssets?.styles?.[s] || null;
    const fallbackStyle = s >= 6 ? 1 : s;
    const { diffuseTex, emissiveTex, roughnessTex, normalTex } = illImg
      ? createIllustratedFacadePBR(illImg, s)
      : createFacadeAtlas(fallbackStyle);
    const p = styleProps[s];
    const isHR = isHighRiseStyle(s);
    const gridBays = illImg ? (isHR ? 6 : 4) : p.bays;
    const gridFloors = illImg ? (isHR ? 6 : 4) : 8;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: diffuseTex,
      roughness: 1.0,
      roughnessMap: roughnessTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(p.normalScale, p.normalScale),
      metalness: p.metalness,
      emissive: new THREE.Color(p.emissive),
      emissiveMap: emissiveTex,
      emissiveIntensity: 0.0,
    });
    enhanceFacadeMaterial(mat, gridBays, gridFloors, p.aoMin, WALL_TONES[s]);
    wallMaterials.push({ mat, max: p.nightMax });

    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `BuildingsStyle${s}`;
    group.add(mesh);
  }

  // Build merged normal-mapped membrane roofs (1 draw call)
  if (membraneRoofs.pos.length > 0) {
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(membraneRoofs.pos, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(membraneRoofs.uv, 2));
    rGeo.setAttribute('color', new THREE.Float32BufferAttribute(membraneRoofs.col, 3));
    rGeo.computeVertexNormals();
    const { diffuseTex: roofDiffuse, normalTex: roofNormal } = createRoofAtlas();
    const roofMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: roofDiffuse,
      normalMap: roofNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.9,
      metalness: 0.06,
    });
    const roofMesh = new THREE.Mesh(rGeo, roofMat);
    roofMesh.receiveShadow = true;
    roofMesh.name = 'BuildingRoofsMembrane';
    group.add(roofMesh);
  }

  // Build merged normal-mapped terracotta/slate tile roofs (1 draw call)
  if (tileRoofs.pos.length > 0) {
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tileRoofs.pos, 3));
    tGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tileRoofs.uv, 2));
    tGeo.setAttribute('color', new THREE.Float32BufferAttribute(tileRoofs.col, 3));
    tGeo.computeVertexNormals();
    const { diffuseTex: tileDiffuse, normalTex: tileNormal } = hasTileImg
      ? createIllustratedRoofPBR(illustratedAssets.roofTile)
      : createTileRoofAtlas();
    const tileMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tileDiffuse,
      normalMap: tileNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.84,
      metalness: 0.05,
    });
    const tileMesh = new THREE.Mesh(tGeo, tileMat);
    tileMesh.receiveShadow = true;
    tileMesh.name = 'BuildingRoofsTile';
    group.add(tileMesh);
  }

  // Merge 3D perimeter parapet rims into 1 draw call
  if (parapetPositions.length > 0) {
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(parapetPositions, 3));
    pGeo.setAttribute('color', new THREE.Float32BufferAttribute(parapetColors, 3));
    pGeo.computeVertexNormals();
    const pMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.05,
    });
    const pMesh = new THREE.Mesh(pGeo, pMat);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pMesh.name = 'BuildingParapetRims';
    group.add(pMesh);
  }

  if (roofKit.length > 0) {
    const kitMat = new THREE.MeshStandardMaterial({ map: createRoofKitTexture(), roughness: 0.8, metalness: 0.1 });
    const kitGeo = new THREE.BoxGeometry(1, 1, 1);
    kitGeo.setIndex([...kitGeo.index.array].filter((_, n) => n < 18 || n >= 24)); // no underside
    // The top face shows the fans, the sides show the louvres
    const uv = kitGeo.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setX(v, (v >= 8 && v < 12 ? 0.5 : 0) + uv.getX(v) * 0.5);
    const kit = new THREE.InstancedMesh(kitGeo, kitMat, roofKit.length);
    const kd = new THREE.Object3D();
    const kc = new THREE.Color();
    roofKit.forEach((k, idx) => {
      kd.position.set(k.x, k.y + k.h / 2 - 0.05, k.z);
      kd.scale.set(k.w, k.h, k.d);
      kd.rotation.y = k.ry;
      kd.updateMatrix();
      kit.setMatrixAt(idx, kd.matrix);
      kit.setColorAt(idx, kc.setHex(k.c));
    });
    kit.receiveShadow = true;
    kit.castShadow = !isLite;
    kit.name = 'RoofKit';
    group.add(kit);
  }

  // 3. Instanced Rooftop Mechanical & Architectural Details (penthouses, solar, tanks, skylights, chimneys, cedar towers)
  const capCount = Math.min(900, rooftopCandidates.length);
  if (capCount > 0) {
    const phGeo = new THREE.BoxGeometry(4.2, 2.8, 3.6);
    const phMat = new THREE.MeshStandardMaterial({ color: 0xc8c5be, roughness: 0.85 });
    const phInst = new THREE.InstancedMesh(phGeo, phMat, capCount);
    phInst.castShadow = true;

    const solarGeo = new THREE.BoxGeometry(3.6, 0.25, 2.2);
    const solarMat = new THREE.MeshStandardMaterial({ color: 0x244a75, roughness: 0.25, metalness: 0.65 });
    const solarInst = new THREE.InstancedMesh(solarGeo, solarMat, Math.ceil(capCount / 2));

    const tankGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.8, 8);
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x3a84bd, roughness: 0.45 });
    const tankInst = new THREE.InstancedMesh(tankGeo, tankMat, Math.ceil(capCount / 3));

    const skylightSpots = [];
    const chimneySpots = [];
    const cedarTowerSpots = [];

    const dummy = new THREE.Object3D();
    let si = 0;
    let ti = 0;

    for (let i = 0; i < capCount; i++) {
      const c = rooftopCandidates[i];
      const sc = Math.min(1.5, Math.max(0.6, Math.min(c.spanX, c.spanZ) / 18));
      dummy.position.set(c.cx, c.yTop + 1.4 * sc, c.cz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, (c.seed % 4) * (Math.PI / 2), 0);
      dummy.updateMatrix();
      phInst.setMatrixAt(i, dummy.matrix);

      if (i % 2 === 0 && si < solarInst.count) {
        dummy.position.set(c.cx + 3.2 * sc, c.yTop + 0.5, c.cz - 2.4 * sc);
        dummy.scale.set(sc, 1, sc);
        dummy.rotation.set(0.28, 0, 0);
        dummy.updateMatrix();
        solarInst.setMatrixAt(si++, dummy.matrix);
      }
      if (i % 3 === 0 && ti < tankInst.count) {
        dummy.position.set(c.cx - 2.8 * sc, c.yTop + 0.9, c.cz + 2.6 * sc);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tankInst.setMatrixAt(ti++, dummy.matrix);
      }
      if (i % 3 === 1) {
        skylightSpots.push({ x: c.cx - 2.6 * sc, y: c.yTop + 0.28, z: c.cz - 2.2 * sc, sc, ry: (c.seed % 2) * (Math.PI / 2) });
      }
      if ((c.style === 0 || c.style === 2 || c.style === 5) && i % 2 === 1) {
        chimneySpots.push({ x: c.cx + 3.4 * sc, y: c.yTop + 1.05, z: c.cz + 2.4 * sc, sc: Math.min(1.25, sc) });
      }
      if (c.height >= 16 && c.height <= 58 && i % 5 === 0) {
        cedarTowerSpots.push({ x: c.cx - 3.6 * sc, y: c.yTop, z: c.cz - 3.0 * sc, sc: Math.min(1.2, sc) });
      }
    }
    group.add(phInst, solarInst, tankInst);

    if (skylightSpots.length > 0) {
      const skyMat = new THREE.MeshStandardMaterial({
        color: 0x456b86,
        emissive: 0xffd28c,
        emissiveIntensity: 0.0,
        roughness: 0.16,
        metalness: 0.58,
      });
      wallMaterials.push({ mat: skyMat, max: 0.45 });
      const skyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.55, 2.4), skyMat, skylightSpots.length);
      skylightSpots.forEach((s, idx) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.set(s.sc, 1, s.sc);
        dummy.updateMatrix();
        skyInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(skyInst);
    }

    if (chimneySpots.length > 0) {
      const chimMat = new THREE.MeshStandardMaterial({ color: 0x9b5a44, roughness: 0.9 });
      const chimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 2.1, 0.95), chimMat, chimneySpots.length);
      chimInst.castShadow = true;
      chimneySpots.forEach((s, idx) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s.sc, s.sc, s.sc);
        dummy.updateMatrix();
        chimInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(chimInst);
    }

    if (cedarTowerSpots.length > 0) {
      const cedarMat = new THREE.MeshStandardMaterial({ color: 0x8f6644, roughness: 0.88 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x48423c, roughness: 0.78 });
      const barrelInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.35, 1.45, 2.6, 10), cedarMat, cedarTowerSpots.length);
      const coneInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1.55, 1.1, 10), capMat, cedarTowerSpots.length);
      const baseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 1.4, 2.1), capMat, cedarTowerSpots.length);
      barrelInst.castShadow = true;
      cedarTowerSpots.forEach((s, idx) => {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s.sc, s.sc, s.sc);
        dummy.position.set(s.x, s.y + 0.7 * s.sc, s.z);
        dummy.updateMatrix();
        baseInst.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(s.x, s.y + 2.7 * s.sc, s.z);
        dummy.updateMatrix();
        barrelInst.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(s.x, s.y + 4.55 * s.sc, s.z);
        dummy.updateMatrix();
        coneInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(baseInst, barrelInst, coneInst);
    }
  }

  function setAppearance(themeId) {
    christmasOutlineGroup.visible = themeId === 'christmas';
  }

  function updateNightLights(nightFactor) {
    for (const item of wallMaterials) {
      item.mat.emissiveIntensity = nightFactor * item.max;
    }
  }

  mergeStatic(group);

  return { group, builtCount, extents, updateNightLights, setAppearance };
}

/** Plant, ducts, vents and stair huts, each placed wholly on the roof and square to its longest wall. */
function addRoofKit(out, rec, keepClear, i) {
  const { ordered, holes, edges, cx, cz, minX, maxX, minZ, maxZ, yTop, area } = rec;
  const long = edges.reduce((a, e) => (e.L > a.L ? e : a), edges[0]);
  if (!long) return;
  const { ux, uz } = long;
  const ry = -Math.atan2(uz, ux);
  const want = Math.min(8, 2 + Math.floor(area / 420));
  const placed = [];
  for (let t = 0; t < 26 && placed.length < want; t++) {
    const r1 = seeded(i, t * 3 + 1, 7);
    const r2 = seeded(i, t * 3 + 2, 7);
    const r3 = seeded(i, t * 3 + 3, 7);
    const kind = placed.length === 0 ? 0 : r3 < 0.5 ? 1 : r3 < 0.72 ? 2 : 3;
    const [w, h, d, c] = [
      [5.5 + r3 * 3, 3.1, 4.2, 0xa8a296],     // stair and lift hut
      [3.4, 1.7, 2.4, 0xaab0b1],              // cooling unit
      [7 + r1 * 5, 0.8, 0.9, 0x8f9598],       // duct
      [1.5, 1.2, 1.5, 0x767d82],              // vent
    ][kind];
    const x = minX + (maxX - minX) * r1;
    const z = minZ + (maxZ - minZ) * r2;
    const rad = Math.hypot(w, d) / 2;
    if (keepClear && Math.hypot(x - cx, z - cz) < keepClear * 1.42 + rad) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.rad + rad + 0.4)) continue;
    let ok = true;
    for (const [a, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
      const lx = a * (w / 2 + 1);
      const lz = q * (d / 2 + 1);
      const px = x + lx * ux - lz * uz;
      const pz = z + lx * uz + lz * ux;
      if (!pointInPoly2D(px, pz, ordered) || holes.some((h) => pointInPoly2D(px, pz, h))) { ok = false; break; }
    }
    if (!ok) continue;
    placed.push({ x, z, rad });
    out.push({ x, y: yTop, z, w, h, d, c, ry });
  }
}

/** Left half: louvred side. Right half: two fans, seen from above. */
function createRoofKitTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f2f0';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#8d9296';
  for (let y = 22; y < 108; y += 12) g.fillRect(12, y, 104, 6);
  for (const x of [160, 224]) {
    g.fillStyle = '#6b7176';
    g.beginPath();
    g.arc(x, 64, 24, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#c9cdcf';
    g.lineWidth = 5;
    for (let a = 0; a < 3; a++) {
      const t = (a / 3) * Math.PI;
      g.beginPath();
      g.moveTo(x - Math.cos(t) * 22, 64 - Math.sin(t) * 22);
      g.lineTo(x + Math.cos(t) * 22, 64 + Math.sin(t) * 22);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function seeded(a, b, c = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Converts a grayscale height field (0-255, w * h) into seamless tangent-space normal map
 * pixels via 3x3 Sobel.
 */
function heightFieldToNormalImage(height, w, h, strength) {
  const out = new ImageData(w, h);
  const dst = out.data;
  const k = strength / 255.0;

  for (let y = 0; y < h; y++) {
    const up = ((y - 1 + h) % h) * w;
    const row = y * w;
    const down = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const xl = x === 0 ? w - 1 : x - 1;
      const xr = x === w - 1 ? 0 : x + 1;
      const tl = height[up + xl];
      const tr = height[up + xr];
      const bl = height[down + xl];
      const br = height[down + xr];

      const nx = -(tr + 2 * height[row + xr] + br - tl - 2 * height[row + xl] - bl) * k;
      const ny = (bl + 2 * height[down + x] + br - tl - 2 * height[up + x] - tr) * k;
      const half = 127.5 / Math.sqrt(nx * nx + ny * ny + 1.0);

      const idx = (row + x) * 4;
      dst[idx] = Math.round(nx * half + 127.5);
      dst[idx + 1] = Math.round(ny * half + 127.5);
      dst[idx + 2] = Math.round(half + 127.5);
      dst[idx + 3] = 255;
    }
  }
  return out;
}

/** Tiling texture from a canvas or ImageData; linear color space unless `isSrgb`. */
function tilingTexture(image, isSrgb = false) {
  const tex = new THREE.Texture(image);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightCanvasToNormalTexture(heightCanvas, strength = 2.4) {
  const { width: w, height: h } = heightCanvas;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const height = new Uint8Array(w * h);
  for (let i = 0; i < height.length; i++) height[i] = src[i * 4];
  return tilingTexture(heightFieldToNormalImage(height, w, h, strength));
}

/** Decoded pixels of an image, scaled to size * size. */
function readImagePixels(img, size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

/**
 * Injects physically scaled street-contact AO, analytic interior window parallax,
 * and subtle Fresnel sky glint onto a building MeshStandardMaterial.
 * Window mask is read from roughnessMap.b (1.0 strictly inside glass panes).
 */
function enhanceFacadeMaterial(mat, bays, floors, streetAoMin, wallTone) {
  mat.customProgramCacheKey = () => `sf-facade-pbr2-${bays}x${floors}-${streetAoMin.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBays = { value: bays };
    shader.uniforms.uFloors = { value: floors };
    shader.uniforms.uStreetAoMin = { value: streetAoMin };
    shader.uniforms.uWallTone = { value: wallTone };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aHeightAboveBase;
attribute vec3 aFacade;
attribute vec4 aKind;
varying vec3 vFacade;
varying vec4 vKind;
varying float vHeightAboveBase;
varying vec3 vWallPos;
varying vec3 vWallNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vHeightAboveBase = aHeightAboveBase;
vFacade = aFacade;
vKind = aKind;
vWallPos = position;
vWallNorm = normal;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uBays;
uniform float uFloors;
uniform float uStreetAoMin;
uniform vec3 uWallTone;
varying float vHeightAboveBase;
varying vec3 vWallPos;
varying vec3 vWallNorm;
varying vec3 vFacade; // metres along the wall, above the street, below the rim
varying vec4 vKind;   // wall length, shopfront height, pattern, building seed
float facadeGlow = 0.0;
float facadeLit = 1.0;
float facadeKeep = 1.0;
float facadeSmooth = 0.0;
vec3 facadeRooms = vec3( 0.0 );
// A soft-edged stripe from a to b. Once a stripe is thinner than a pixel it settles on its average, so it can't shimmer
float stripe( float x, float a, float b, float w ) {
  float s = smoothstep( a - w, a + w, x ) - smoothstep( b - w, b + w, x );
  return mix( clamp( s, 0.0, 1.0 ), b - a, smoothstep( 0.2, 0.7, w ) );
}
float step1( float a, float x, float w ) { return smoothstep( a - w, a + w, x ); }
float hash2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float plinthMask = 1.0 - smoothstep( -1.4, -0.35, vHeightAboveBase );
vec3 plinthStone = vec3( 0.58, 0.56, 0.52 ) * ( 0.90 + 0.10 * clamp( vWallNorm.y + 0.5, 0.0, 1.0 ) );
diffuseColor.rgb = mix( diffuseColor.rgb, plinthStone, plinthMask * 0.92 );
// Rounded, because the tiniest drift between pixels would turn the random picks below into speckle
float bSeed = floor( vKind.w * 1000.0 + 0.5 ) / 1000.0;
vec2 grid = vMapUv * vec2( uBays, uFloors );
vec2 gridW = fwidth( grid ) * 1.1 + 1e-4;
vec2 cellF = fract( grid );
vec2 cellId = floor( grid );
float near1 = 1.0 - smoothstep( 0.16, 0.5, max( gridW.x, gridW.y ) );
float room = hash2( cellId + bSeed * 97.0 );
float mW = fwidth( vFacade.y ) * 1.1 + 1e-3;
float paneMask = 0.0;
#ifdef USE_ROUGHNESSMAP
  paneMask = texture2D( roughnessMap, vRoughnessMapUv ).b;
#endif
float code = floor( vKind.z + 0.5 );
float glassKind = floor( code / 10.0 );
float pat = code - glassKind * 10.0;
vec3 wallTone = pat > 0.5 ? vColor : vColor * uWallTone;
if ( pat > 0.5 ) {
  vec3 glassTone = glassKind < 0.5 ? vec3( 0.035, 0.055, 0.075 )
    : glassKind < 1.5 ? vec3( 0.045, 0.095, 0.10 )
    : glassKind < 2.5 ? vec3( 0.14, 0.22, 0.27 )
    : glassKind < 3.5 ? vec3( 0.075, 0.06, 0.048 )
    : glassKind < 4.5 ? vec3( 0.06, 0.16, 0.165 ) : vec3( 0.06, 0.13, 0.21 );
  glassTone *= mix( 1.0, 0.72 + 0.6 * room, near1 );
  float glass;
  vec3 solid = wallTone;
  if ( pat < 1.5 ) {        // tall piers with dark spandrels between them
    float pier = stripe( cellF.x, 0.0, 0.17, gridW.x ) + stripe( cellF.x, 0.83, 1.0, gridW.x ) + stripe( cellF.x, 0.455, 0.545, gridW.x );
    glass = 1.0 - clamp( pier, 0.0, 1.0 );
    glassTone = mix( glassTone, wallTone * 0.52, stripe( cellF.y, 0.0, 0.27, gridW.y ) );
  } else if ( pat < 2.5 ) { // ribbon windows
    glass = 1.0 - stripe( cellF.y, 0.0, 0.46, gridW.y );
    glassTone = mix( glassTone, glassTone * 1.9, stripe( fract( cellF.x * 2.0 ), 0.0, 0.07, gridW.x * 2.0 ) );
  } else if ( pat < 3.5 ) { // dark curtain wall
    glass = 1.0 - 0.75 * max( stripe( cellF.y, 0.0, 0.06, gridW.y ), stripe( fract( cellF.x * 2.0 ), 0.0, 0.07, gridW.x * 2.0 ) );
    solid = wallTone;
    glassTone = mix( glassTone * 1.15, glassTone * 0.72, stripe( cellF.y, 0.06, 0.30, gridW.y ) );
  } else if ( pat > 4.5 && pat < 5.5 ) { // square windows in a solid wall
    glass = stripe( cellF.x, 0.18, 0.82, gridW.x ) * stripe( cellF.y, 0.26, 0.82, gridW.y );
    solid = wallTone * mix( 1.0, 0.82, stripe( cellF.y, 0.82, 0.88, gridW.y ) );
  } else if ( pat > 5.5 && pat < 6.5 ) { // thin ribs, lobby to roof
    glass = 1.0 - stripe( fract( cellF.x * 2.0 ), 0.0, 0.46, gridW.x * 2.0 );
    glassTone = mix( glassTone, wallTone * 0.34, stripe( cellF.y, 0.0, 0.24, gridW.y ) );
  } else if ( pat > 6.5 ) { // diagonal steel in front of the glass
    vec2 brace = vec2( vFacade.x / 14.4 + vFacade.z / 28.8, vFacade.x / 14.4 - vFacade.z / 28.8 );
    vec2 bw = fwidth( brace ) * 1.1 + 1e-3;
    float steel = max( stripe( fract( brace.x ), 0.0, 0.09, bw.x ), stripe( fract( brace.y ), 0.0, 0.09, bw.y ) );
    steel = max( steel, 0.7 * stripe( cellF.y, 0.0, 0.2, gridW.y ) );
    glass = 1.0 - steel;
  } else {                  // louvred plant room
    glass = 0.0;
    float lW = fwidth( vFacade.y * 1.6 ) * 0.75 + 1e-3;
    solid = wallTone * mix( 0.62, 0.40, stripe( fract( vFacade.y * 1.6 ), 0.0, 0.5, lW ) );
  }
  diffuseColor.rgb = mix( solid, glassTone, glass );
  facadeSmooth = glass;
  // Lit offices, drawn cleanly instead of read from the painted sheet. Far away they settle on the average
  float litRow = 0.16 + 0.34 * hash2( vec2( cellId.y, bSeed * 19.0 ) );
  float lit = mix( litRow, 1.0 - step( litRow, hash2( cellId * 1.7 + bSeed * 31.0 ) ), near1 );
  float above = pat < 1.5 || pat > 5.5 ? 1.0 - stripe( cellF.y, 0.0, 0.29, gridW.y ) : pat < 2.5 || pat > 4.5 ? 1.0 : 1.0 - stripe( cellF.y, 0.0, 0.32, gridW.y );
  facadeRooms = mix( vec3( 1.0, 0.74, 0.42 ), vec3( 0.84, 0.92, 1.0 ), step( 0.6, room ) * near1 + 0.4 * ( 1.0 - near1 ) ) * lit * glass * above * stripe( cellF.x, 0.05, 0.95, gridW.x ) * ( 0.35 + 0.45 * room );
  facadeKeep = 0.0;
  paneMask = 0.0;
} else {
  // Blinds and curtains: no two windows of the painted sheet read the same
  diffuseColor.rgb *= mix( 1.0, 0.68 + 0.62 * room, paneMask * near1 );
}
facadeLit = mix( 1.0, step( 0.42, hash2( cellId * 1.7 + bSeed * 31.0 ) ) * 1.35, near1 );

// Plant floor or cornice under the rim
if ( pat < 3.5 || pat > 4.5 ) {
  float tall = step( 42.0, vFacade.y + vFacade.z );
  float bandH = mix( 1.1, 5.2, tall );
  float band = 1.0 - step1( bandH, vFacade.z, mW );
  float slat = stripe( fract( vFacade.x / 1.2 ), 0.0, 0.42, fwidth( vFacade.x / 1.2 ) * 1.1 + 1e-3 );
  vec3 louvre = mix( wallTone * 0.50, wallTone * 0.92, slat );
  vec3 bandCol = mix( wallTone * 1.16, louvre, tall );
  bandCol = mix( bandCol, wallTone * 1.12, tall * ( 1.0 - step1( 1.3, vFacade.z, mW ) ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, bandCol, band );
  // Shadow the rim drops on the wall below
  diffuseColor.rgb *= 1.0 - 0.34 * ( 1.0 - band ) * ( 1.0 - smoothstep( bandH, bandH + 1.3, vFacade.z ) );
  facadeKeep *= 1.0 - band;
  facadeRooms *= 1.0 - band;
  facadeSmooth *= 1.0 - band;
}

// Shopfronts and lobbies
if ( vKind.y > 0.5 && vFacade.y < vKind.y + 1.6 && vFacade.y > -1.0 ) {
  float n = max( 1.0, floor( vKind.x / 5.4 + 0.5 ) );
  float sx = vFacade.x / vKind.x * n;
  float sw = fwidth( sx ) * 1.1 + 1e-3;
  float fx = fract( sx );
  float shop = hash2( vec2( floor( sx ), bSeed * 53.0 ) );
  float open = stripe( fx, 0.09, 0.91, sw ) * stripe( vFacade.y / vKind.y, 0.09, 0.76, mW / vKind.y );
  float mull = stripe( fract( fx * 3.0 ), 0.0, 0.08, sw * 3.0 );
  vec3 pane = mix( vec3( 0.07, 0.10, 0.12 ), vec3( 0.20, 0.19, 0.16 ), shop );
  pane = mix( pane, vec3( 0.30, 0.31, 0.31 ), mull );
  vec3 sign = shop < 0.3 ? vec3( 0.10, 0.22, 0.20 ) : shop < 0.55 ? vec3( 0.36, 0.11, 0.08 ) : shop < 0.75 ? vec3( 0.08, 0.13, 0.22 ) : wallTone * 0.7;
  if ( vKind.y > 5.0 ) sign = wallTone * 0.62;
  vec3 front = mix( wallTone * 0.9, pane, open );
  front = mix( front, sign, stripe( fx, 0.09, 0.91, sw ) * stripe( vFacade.y / vKind.y, 0.79, 0.93, mW / vKind.y ) );
  float inFront = 1.0 - step1( vKind.y, vFacade.y, mW );
  diffuseColor.rgb = mix( diffuseColor.rgb, front, inFront );
  diffuseColor.rgb = mix( diffuseColor.rgb, wallTone * 1.18, stripe( vFacade.y - vKind.y, 0.0, 0.55, mW ) );
  facadeKeep *= 1.0 - inFront;
  facadeRooms *= 1.0 - inFront;
  facadeSmooth *= 1.0 - inFront;
  facadeGlow = open * inFront * ( 1.0 - mull ) * ( 0.18 + 0.82 * shop * shop );
  paneMask *= 1.0 - inFront;
}
float groundAo = mix( uStreetAoMin * 0.84, 1.0, smoothstep( 0.0, 10.5, vHeightAboveBase ) );
float skyLift = mix( 0.94, 1.08, smoothstep( 6.0, 85.0, vHeightAboveBase ) );
diffuseColor.rgb *= groundAo * skyLift;
#ifdef USE_ROUGHNESSMAP
  float winMask = paneMask * step( 0.5, facadeKeep );
  if ( winMask > 0.5 && plinthMask < 0.25 ) {
    vec3 wNorm = normalize( vWallNorm );
    vec3 viewDir = normalize( cameraPosition - vWallPos );
    float ndotv = clamp( abs( dot( viewDir, wNorm ) ), 0.15, 1.0 );
    vec3 wallT = normalize( vec3( -wNorm.z, 0.0, wNorm.x ) + vec3( 1e-5, 0.0, 0.0 ) );
    float pDepth = 0.014 / max( 0.35, ndotv );
    vec2 pUv = vMapUv - vec2( dot( viewDir, wallT ) * pDepth, viewDir.y * pDepth * 1.15 );
    vec2 cell = fract( pUv * vec2( uBays, uFloors ) );
    float vRoom = mix( 0.62, 1.18, smoothstep( 0.12, 0.88, cell.y ) );
    float hRoom = mix( 0.80, 1.06, sin( cell.x * 3.14159 ) );
    vec3 interiorCol = diffuseColor.rgb * ( vRoom * hRoom );
    float fresnel = pow( 1.0 - ndotv, 2.6 );
    vec3 skyGlint = vec3( 0.72, 0.84, 0.96 );
    diffuseColor.rgb = mix( interiorCol, mix( diffuseColor.rgb, skyGlint, 0.42 ), fresnel * 0.78 );
  }
#endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor *= max( facadeKeep, facadeSmooth );
roughnessFactor = facadeSmooth > 0.0 ? mix( 0.82, 0.24, facadeSmooth ) : mix( 0.82, roughnessFactor, facadeKeep );`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float plinthEmissiveMask = 1.0 - smoothstep( -1.4, -0.35, vHeightAboveBase );
totalEmissiveRadiance *= ( 1.0 - plinthEmissiveMask ) * facadeKeep * facadeLit;
totalEmissiveRadiance += emissive * vec3( 1.0, 0.80, 0.52 ) * facadeGlow * 0.7 + emissive * facadeRooms;`
      );
  };
}

/**
 * Derives pixel-aligned PBR maps (diffuse, emissive, roughness+glassMask, Sobel normal)
 * from a hand-illustrated orthographic gouache facade image.
 */
function createIllustratedFacadePBR(img, style) {
  const size = QUALITY.facadeSize;
  const scale = size / 1024;
  const diffuse = readImagePixels(img, size);
  const src = diffuse.data;

  // 1. Compute mean luminance & detect raw dark slate-blue glass pixels
  let lumSum = 0;
  const total = size * size;
  const lumArr = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const lum = (0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2]) / 255.0;
    lumArr[i] = lum;
    lumSum += lum;
  }
  const meanLum = lumSum / total;

  const isHR = isHighRiseStyle(style);
  const isRawGlass = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = src[p];
    const b = src[p + 2];
    const lum = lumArr[i];
    if (style === 1) {
      isRawGlass[i] = lum < meanLum * 0.96 && (b >= r - 8 || lum < 0.44) ? 1 : 0;
    } else if (style === 6) {
      // 555 California Carnelian Granite: exclude warm reddish-brown stone piers (high r-b)
      isRawGlass[i] = lum < Math.min(0.46, meanLum * 0.88) && (r - b) < 34 ? 1 : 0;
    } else if (style === 7) {
      // Embarcadero Center Precast: dark recessed bronze-slate windows vs bright cream concrete
      isRawGlass[i] = lum < Math.min(0.48, meanLum * 0.78) && (r - b) < 30 ? 1 : 0;
    } else if (style === 8) {
      // 181 Fremont Diagrid: luminous ice-blue faceted glass vs neutral silver-white steel braces
      isRawGlass[i] = (b - r) > 10 && lum < meanLum * 1.02 ? 1 : 0;
    } else if (style === 9) {
      // Historic SF Art Deco Limestone: dark slate-blue paired windows vs bright warm limestone
      isRawGlass[i] = lum < Math.min(0.49, meanLum * 0.78) && (r - b) < 32 ? 1 : 0;
    } else {
      isRawGlass[i] = lum < Math.min(0.47, meanLum * 0.70) && (r - b) < 48 ? 1 : 0;
    }
  }

  // 2. Erosion check (5px at full size) isolates actual window panes & discards thin dark ink lines / mortar
  const erode = Math.round(5 * scale);
  const isGlassInterior = (x, y) => {
    if (x < erode || x >= size - erode || y < erode || y >= size - erode) return false;
    return (
      isRawGlass[y * size + x] === 1 &&
      isRawGlass[y * size + (x - erode)] === 1 &&
      isRawGlass[y * size + (x + erode)] === 1 &&
      isRawGlass[(y - erode) * size + x] === 1 &&
      isRawGlass[(y + erode) * size + x] === 1
    );
  };

  const height = new Uint8Array(total);
  const rImg = new ImageData(size, size);
  const eImg = new ImageData(size, size);
  const rDst = rImg.data;
  const eDst = eImg.data;

  const wallRough = style === 1 ? 95 : style === 8 ? 110 : style === 6 ? 155 : isHR ? 210 : 220;
  const grid = isHR ? 6 : 4;
  const cellSize = size / grid;
  const officePalette = [
    [255, 217, 144], // #ffd990 warm gold
    [255, 231, 186], // #ffe7ba warm white
    [240, 245, 255], // #f0f5ff soft daylight
    [204, 226, 255], // #cce2ff cool office blue
  ];

  // Precompute deterministic per-cell lit state & color tint
  const cellLit = new Uint8Array(grid * grid);
  const cellRGB = new Array(grid * grid);
  for (let cy = 0; cy < grid; cy++) {
    const floorBias = seeded(cy, 99, style + 5) > 0.45 ? 0.50 : 0.70;
    for (let cx = 0; cx < grid; cx++) {
      const idx = cy * grid + cx;
      const frac = seeded(cy, cx, style * 17 + 13);
      const frac2 = seeded(cy * 3, cx * 5, style * 23 + 7);
      const thresh = isHR ? floorBias : 0.46;
      cellLit[idx] = frac > thresh ? 1 : 0;
      if (isHR) {
        cellRGB[idx] = officePalette[Math.floor(frac2 * officePalette.length) % officePalette.length];
      } else {
        cellRGB[idx] = frac2 > 0.45 ? [255, 213, 136] : [255, 191, 104];
      }
    }
  }

  for (let y = 0; y < size; y++) {
    const cy = Math.min(grid - 1, Math.floor(y / cellSize));
    const cellY = (y % cellSize) / cellSize;
    const vGrad = 0.65 + 0.35 * (1.0 - cellY); // slightly brighter near ceiling
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const p = i * 4;
      const glass = isGlassInterior(x, y);

      // Height map for tangent-space normal
      height[i] = glass ? 38 : Math.min(255, Math.round(92 + lumArr[i] * 158));

      // Roughness map (G = roughness, B = parallax/Fresnel glass mask)
      if (glass) {
        rDst[p] = 40;
        rDst[p + 1] = 40;
        rDst[p + 2] = 255;
      } else {
        rDst[p] = wallRough;
        rDst[p + 1] = wallRough;
        rDst[p + 2] = 0;
      }
      rDst[p + 3] = 255;

      // Night emissive strictly inside glass panes of lit cells
      const cx = Math.min(grid - 1, Math.floor(x / cellSize));
      const cIdx = cy * grid + cx;
      if (glass && cellLit[cIdx] === 1) {
        const rgb = cellRGB[cIdx];
        eDst[p] = Math.round(rgb[0] * vGrad);
        eDst[p + 1] = Math.round(rgb[1] * vGrad);
        eDst[p + 2] = Math.round(rgb[2] * vGrad);
      } else {
        eDst[p] = 0;
        eDst[p + 1] = 0;
        eDst[p + 2] = 0;
      }
      eDst[p + 3] = 255;
    }
  }

  return {
    diffuseTex: tilingTexture(diffuse, true),
    emissiveTex: tilingTexture(eImg, true),
    roughnessTex: tilingTexture(rImg),
    normalTex: tilingTexture(
      heightFieldToNormalImage(height, size, size, (style === 1 || style === 8 ? 1.5 : 2.1) * scale)
    ),
  };
}

/**
 * Derives pixel-aligned diffuse + Sobel tangent-space normal map from an illustrated clay tile roof image.
 */
function createIllustratedRoofPBR(img) {
  const size = 512;
  const diffuse = readImagePixels(img, size);
  const src = diffuse.data;
  const height = new Uint8Array(size * size);
  for (let i = 0; i < height.length; i++) {
    const p = i * 4;
    height[i] = Math.round(0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2]);
  }
  return {
    diffuseTex: tilingTexture(diffuse, true),
    normalTex: tilingTexture(heightFieldToNormalImage(height, size, size, 2.2)),
  };
}

/**
 * Generates crisp 1024x1024 procedural PBR architectural facade textures
 * (diffuse, night-emissive, roughness+windowMask, tangent-space normal) per SF district style.
 */
function createFacadeAtlas(style) {
  const size = 1024;
  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return [c, c.getContext('2d')];
  };

  const [dCanvas, d] = makeCanvas();
  const [eCanvas, e] = makeCanvas();
  const [rCanvas, r] = makeCanvas();
  const [bCanvas, b] = makeCanvas();

  // Emissive black base
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  // Neutral diffuse base (tinted cleanly by vertex colors)
  d.fillStyle =
    style === 1
      ? '#d7e2eb'
      : style === 2
      ? '#e6d8cc'
      : style === 5
      ? '#e8dfd0'
      : style === 3
      ? '#e8e5de'
      : style === 4
      ? '#dfdcdc'
      : '#f2efe9';
  d.fillRect(0, 0, size, size);

  // Linear roughness base (G = roughness, B = 0 non-glass wall mask)
  const baseRough = style === 1 ? 95 : style === 0 ? 215 : 235;
  r.fillStyle = `rgb(${baseRough},${baseRough},0)`;
  r.fillRect(0, 0, size, size);

  // Linear height/bump mid-gray base (converted to tangent-space normal map)
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  const floors = 8;
  const bays = style === 1 ? 8 : 6;
  const fh = size / floors;
  const bw = size / bays;

  // Background architectural surface courses & deterministic micro-grain
  if (style === 0) {
    // SF Victorian/Edwardian clapboard siding relief
    for (let y = 0; y < size; y += 8) {
      d.fillStyle = y % 16 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.06)';
      d.fillRect(0, y, size, 2);
      b.fillStyle = y % 16 === 0 ? '#747474' : '#8c8c8c';
      b.fillRect(0, y, size, 2);
    }
  } else if (style === 2) {
    // Staggered running-bond brickwork with mortar lines in diffuse, bump & roughness
    const brickH = 12;
    const brickW = 28;
    for (let row = 0; row < size / brickH; row++) {
      const y = row * brickH;
      const offset = (row % 2) * (brickW * 0.5);
      for (let col = -1; col <= size / brickW; col++) {
        const x = col * brickW + offset;
        const t = seeded(row, col, 2);
        const shade = Math.floor(215 + (t - 0.5) * 34);
        d.fillStyle = `rgb(${Math.min(255, shade + 10)},${shade - 8},${shade - 20})`;
        d.fillRect(x + 1, y + 1, brickW - 2, brickH - 2);
        b.fillStyle = `rgb(${132 + Math.floor(t * 24)},${132 + Math.floor(t * 24)},${132 + Math.floor(t * 24)})`;
        b.fillRect(x + 1, y + 1, brickW - 2, brickH - 2);
      }
      // Mortar joints
      d.fillStyle = 'rgba(195, 186, 174, 0.42)';
      d.fillRect(0, y, size, 1.5);
      b.fillStyle = '#585858';
      b.fillRect(0, y, size, 1.5);
    }
  } else if (style === 3) {
    // Fluted precast concrete panels with seam reveals
    for (let x = 0; x < size; x += 32) {
      d.fillStyle = 'rgba(60, 66, 72, 0.09)';
      d.fillRect(x, 0, 2, size);
      b.fillStyle = '#626262';
      b.fillRect(x, 0, 2, size);
    }
  } else if (style === 4) {
    // Waterfront corrugated metal / pilaster bays
    for (let x = 0; x < size; x += 12) {
      d.fillStyle = x % 24 === 0 ? 'rgba(0,0,0,0.055)' : 'rgba(255,255,255,0.055)';
      d.fillRect(x, 0, 4, size);
      b.fillStyle = x % 24 === 0 ? '#6e6e6e' : '#969696';
      b.fillRect(x, 0, 4, size);
    }
    // Subtle lower-base weathering
    const wg = d.createLinearGradient(0, size * 0.78, 0, size);
    wg.addColorStop(0, 'rgba(68, 66, 60, 0)');
    wg.addColorStop(1, 'rgba(68, 66, 60, 0.22)');
    d.fillStyle = wg;
    d.fillRect(0, size * 0.78, size, size * 0.22);
  }

  // Deterministic plaster/masonry micro-grain (subtle tactile surface)
  if (style !== 1) {
    for (let g = 0; g < 1600; g++) {
      const gx = Math.floor(seeded(g, style, 11) * size);
      const gy = Math.floor(seeded(g, style, 23) * size);
      const dark = seeded(g, style, 37) > 0.5;
      d.fillStyle = dark ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.04)';
      d.fillRect(gx, gy, 3, 3);
      b.fillStyle = dark ? 'rgba(90,90,90,0.35)' : 'rgba(170,170,170,0.35)';
      b.fillRect(gx, gy, 2, 2);
    }
  }

  const officeColors = ['#ffe6b8', '#f0f5ff', '#cce2ff'];
  const awningCols = ['#b83b32', '#1f6a56', '#c98a32', '#2c587c'];
  const chinaAwningCols = ['#b82c24', '#1e6e58', '#c9932e', '#9e2620'];

  // Subtle horizontal masonry coursing on Style 5 Chinatown heritage facades
  if (style === 5) {
    for (let y = 0; y < size; y += 16) {
      d.fillStyle = y % 32 === 0 ? 'rgba(130, 88, 60, 0.08)' : 'rgba(255, 245, 225, 0.07)';
      d.fillRect(0, y, size, 2);
      b.fillStyle = y % 32 === 0 ? '#6e6e6e' : '#8a8a8a';
      b.fillRect(0, y, size, 2);
    }
  }

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const isGround = f === floors - 1;
    const isTop = f === 0;

    // Horizontal cornice / spandrel / stringcourse
    if (style === 1) {
      // Curtain wall aluminum spandrel band
      d.fillStyle = '#536778';
      d.fillRect(0, y0, size, 24);
      d.fillStyle = 'rgba(220, 236, 248, 0.28)';
      d.fillRect(0, y0 + 2, size, 3);
      r.fillStyle = 'rgb(95,95,0)';
      r.fillRect(0, y0, size, 24);
      b.fillStyle = '#d4d4d4';
      b.fillRect(0, y0, size, 24);
    } else if (style === 5) {
      // Chinatown decorative upturned jade/vermilion cornice frieze
      const ch = isTop ? 22 : 12;
      d.fillStyle = isTop ? '#246b54' : f % 2 === 0 ? '#a83128' : '#dfd4be';
      d.fillRect(0, y0, size, ch);
      d.fillStyle = isTop ? '#e6be58' : 'rgba(230, 190, 88, 0.65)';
      d.fillRect(0, y0 + ch - 4, size, 3);
      b.fillStyle = '#ececec';
      b.fillRect(0, y0, size, ch);
    } else {
      const ch = isTop && style === 0 ? 18 : 10;
      d.fillStyle = style === 2 ? '#e6ded2' : 'rgba(255, 255, 255, 0.78)';
      d.fillRect(0, y0, size, ch);
      d.fillStyle = 'rgba(30, 38, 46, 0.22)';
      d.fillRect(0, y0 + ch, size, 4);
      b.fillStyle = '#e8e8e8';
      b.fillRect(0, y0, size, ch);
      // Bracketed cornice dentils on Victorian top & floor ledges
      if (style === 0 && (isTop || f % 2 === 0)) {
        for (let dx = 6; dx < size; dx += 20) {
          d.fillStyle = 'rgba(255,255,255,0.88)';
          d.fillRect(dx, y0 + ch, 8, 7);
          b.fillStyle = '#e2e2e2';
          b.fillRect(dx, y0 + ch, 8, 7);
        }
      }
    }

    for (let bay = 0; bay < bays; bay++) {
      const x0 = bay * bw;
      const frac = seeded(f, bay, style * 17 + 3);
      const frac2 = seeded(f * 3, bay * 5, style * 29 + 7);

      if (style === 1) {
        // FiDi Glass Curtain Wall: reflective glass, crisp aluminum mullions, varied floor-banded lights
        const padX = 6;
        const padY = 26;
        const wx = x0 + padX;
        const wy = y0 + padY;
        const ww = bw - padX * 2;
        const wh = fh - padY - 6;

        // Vertical glass sheen gradient
        const gg = d.createLinearGradient(wx, wy, wx + ww, wy + wh);
        gg.addColorStop(0, frac > 0.5 ? '#6d8ba3' : '#58758e');
        gg.addColorStop(0.45, '#466178');
        gg.addColorStop(1, '#395066');
        d.fillStyle = gg;
        d.fillRect(wx, wy, ww, wh);

        // Diagonal sky reflection stripe
        d.fillStyle = 'rgba(220, 240, 255, 0.14)';
        d.beginPath();
        d.moveTo(wx + ww * 0.15, wy);
        d.lineTo(wx + ww * 0.52, wy);
        d.lineTo(wx + ww * 0.25, wy + wh);
        d.lineTo(wx, wy + wh);
        d.closePath();
        d.fill();

        // Subtle interior ceiling slab / blind line
        d.fillStyle = 'rgba(255, 255, 255, 0.10)';
        d.fillRect(wx + 2, wy + wh * 0.22, ww - 4, 2);
        if (frac2 > 0.6) {
          d.fillStyle = 'rgba(210, 222, 232, 0.20)';
          d.fillRect(wx + 2, wy + 2, ww - 4, wh * 0.34);
        }

        // Smooth glossy glass in roughness.g + window mask in roughness.b, recessed in bump
        r.fillStyle = 'rgb(38,38,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#242424';
        b.fillRect(wx, wy, ww, wh);

        // Floor-banded office lighting (~38% lit occupancy)
        const floorBias = seeded(f, 99, 5) > 0.45 ? 0.52 : 0.72;
        if (frac > floorBias) {
          const eg = e.createLinearGradient(wx, wy, wx, wy + wh);
          const col = officeColors[(f + bay + Math.floor(frac2 * 3)) % officeColors.length];
          eg.addColorStop(0, col);
          eg.addColorStop(1, '#6c7a88');
          e.fillStyle = eg;
          e.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        }
      } else if ((style === 2 || style === 5) && isGround) {
        // North Beach / Chinatown ground-floor shopfront strictly on bottom floor
        const wx = x0 + 12;
        const wy = y0 + 44;
        const ww = bw - 24;
        const wh = fh - 48;

        // Recessed shopfront glass (G=roughness, B=window mask)
        d.fillStyle = '#32414f';
        d.fillRect(wx, wy, ww, wh);
        r.fillStyle = 'rgb(40,40,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#262626';
        b.fillRect(wx, wy, ww, wh);

        // Vibrant striped canvas awning
        const palAw = style === 5 ? chinaAwningCols : awningCols;
        const awCol = palAw[(bay + 1) % palAw.length];
        d.fillStyle = awCol;
        d.fillRect(x0 + 6, y0 + 22, bw - 12, 22);
        d.fillStyle = style === 5 ? 'rgba(245,205,95,0.28)' : 'rgba(255,255,255,0.22)';
        for (let sx = x0 + 10; sx < x0 + bw - 10; sx += 16) {
          d.fillRect(sx, y0 + 22, 6, 22);
        }
        b.fillStyle = '#ebebeb';
        b.fillRect(x0 + 6, y0 + 22, bw - 12, 22);

        // Warm glowing shop window at night
        e.fillStyle = '#ffd584';
        e.fillRect(wx + 2, wy + 3, ww - 4, wh - 5);
      } else if (style === 5) {
        // Chinatown Heritage upper floors: balcony loggias, jade/red railings & vertical red/gold signs
        const wx = x0 + 24;
        const wy = y0 + 22;
        const ww = bw - 48;
        const wh = fh - 42;

        // Carved cream/jade lintel & surround
        d.fillStyle = '#ede3cf';
        d.fillRect(wx - 5, wy - 6, ww + 10, wh + 10);
        b.fillStyle = '#e8e8e8';
        b.fillRect(wx - 5, wy - 6, ww + 10, wh + 10);

        // Recessed window/loggia glass
        d.fillStyle = frac > 0.6 ? '#4f6478' : '#354654';
        d.fillRect(wx, wy, ww, wh);
        r.fillStyle = 'rgb(38,38,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#242424';
        b.fillRect(wx, wy, ww, wh);

        // Jade or vermilion balcony railing across lower third on alternating floors
        if (f % 2 === 1) {
          const railCol = bay % 2 === 0 ? '#1f6e56' : '#a82c24';
          d.fillStyle = railCol;
          d.fillRect(wx - 6, wy + wh * 0.66, ww + 12, 5);
          for (let rx = wx - 4; rx <= wx + ww + 4; rx += 10) {
            d.fillRect(rx, wy + wh * 0.66, 3, wh * 0.34);
          }
          r.fillStyle = `rgb(185,185,0)`;
          r.fillRect(wx - 6, wy + wh * 0.66, ww + 12, wh * 0.34);
          b.fillStyle = '#d4d4d4';
          b.fillRect(wx - 6, wy + wh * 0.66, ww + 12, 6);
        }

        // Vertical red-and-gold Chinatown signboard plaque on select bays
        if ((f === 3 || f === 5) && (bay === 1 || bay === 4)) {
          const sx = x0 + bw - 18;
          const sy = y0 + 18;
          d.fillStyle = '#b82c24';
          d.fillRect(sx, sy, 14, 72);
          d.strokeStyle = '#f2c95a';
          d.lineWidth = 2;
          d.strokeRect(sx + 1, sy + 1, 12, 70);
          // Stylized gold calligraphic glyph strokes
          d.fillStyle = '#f7d87c';
          for (let gy = sy + 10; gy < sy + 62; gy += 14) {
            d.fillRect(sx + 4, gy, 6, 3);
            d.fillRect(sx + 6, gy + 3, 2, 6);
          }
          e.fillStyle = '#ff9852';
          e.fillRect(sx + 2, sy + 2, 10, 68);
          b.fillStyle = '#f0f0f0';
          b.fillRect(sx, sy, 14, 72);
        }

        if (frac > 0.48) {
          const lum = Math.floor(185 + (frac - 0.48) * 150);
          e.fillStyle = `rgb(${lum},${Math.floor(lum * 0.85)},${Math.floor(lum * 0.56)})`;
          e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      } else if (style === 3) {
        // Mid-Century Concrete: wide ribbon windows + balcony shadow band
        const wx = x0 + 8;
        const wy = y0 + 24;
        const ww = bw - 16;
        const wh = fh - 46;

        d.fillStyle = '#485663';
        d.fillRect(wx, wy, ww, wh);
        if (frac2 > 0.48) {
          d.fillStyle = 'rgba(220, 214, 198, 0.30)';
          d.fillRect(wx + 2, wy + 2, ww - 4, wh * 0.42);
        }
        // Bronze/charcoal ribbon mullions
        d.fillStyle = '#2f353a';
        d.fillRect(wx + ww * 0.33, wy, 3, wh);
        d.fillRect(wx + ww * 0.66, wy, 3, wh);
        // Recessed balcony shadow rail
        d.fillStyle = 'rgba(25, 32, 38, 0.25)';
        d.fillRect(wx - 4, wy + wh + 4, ww + 8, 12);

        r.fillStyle = 'rgb(42,42,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#242424';
        b.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#dcdcdc';
        b.fillRect(wx - 4, wy + wh + 2, ww + 8, 4);

        if (frac > 0.56) {
          const lum = Math.floor(175 + (frac - 0.56) * 180);
          e.fillStyle = `rgb(${lum},${Math.floor(lum * 0.9)},${Math.floor(lum * 0.68)})`;
          e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      } else if (style === 4) {
        // Pier Sheds / Industrial: tall pilasters & multi-pane clerestory windows
        const wx = x0 + 14;
        const wy = y0 + 26;
        const ww = bw - 28;
        const wh = fh - 48;

        // Concrete bay pilasters
        d.fillStyle = 'rgba(240, 238, 232, 0.72)';
        d.fillRect(x0, y0, 8, fh);
        b.fillStyle = '#dcdcdc';
        b.fillRect(x0, y0, 8, fh);

        d.fillStyle = '#3f4f5c';
        d.fillRect(wx, wy, ww, wh);
        d.fillStyle = 'rgba(215, 224, 230, 0.55)';
        for (let px = 1; px < 4; px++) d.fillRect(wx + (ww * px) / 4, wy, 2, wh);
        d.fillRect(wx, wy + wh * 0.5, ww, 2);

        r.fillStyle = 'rgb(48,48,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#282828';
        b.fillRect(wx, wy, ww, wh);

        if (frac > 0.62) {
          e.fillStyle = '#ffd592';
          e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      } else {
        // Style 0 (Victorian/Edwardian paired sash bay windows) & Style 2 upper Brick windows
        const padX = style === 0 ? 22 : 28;
        const wx = x0 + padX;
        const wy = y0 + 24;
        const ww = bw - padX * 2;
        const wh = fh - 46;

        // Crisper bevelled bay-window shadow border on Style 0
        if (style === 0 && bay % 2 === 1) {
          d.fillStyle = 'rgba(28, 36, 44, 0.11)';
          d.fillRect(x0 + 8, y0 + 12, bw - 16, fh - 16);
          b.fillStyle = '#b8b8b8';
          b.fillRect(x0 + 8, y0 + 12, bw - 16, fh - 16);
        }

        // Raised white trim / arched stone lintel (brick)
        d.fillStyle = style === 2 ? '#dfd5c5' : '#ffffff';
        d.fillRect(wx - 5, wy - 6, ww + 10, wh + 12);
        b.fillStyle = '#e8e8e8';
        b.fillRect(wx - 5, wy - 6, ww + 10, wh + 12);

        // Soft interior vertical gradient behind glass
        const ig = d.createLinearGradient(wx, wy, wx, wy + wh);
        ig.addColorStop(0, frac > 0.6 ? '#5a7185' : '#40505f');
        ig.addColorStop(1, '#26323e');
        d.fillStyle = ig;
        d.fillRect(wx, wy, ww, wh);

        // Half-drawn cream/tan blinds or curtains inside panes
        if (frac2 > 0.42) {
          const blindH = wh * (0.28 + (frac2 - 0.42) * 0.45);
          d.fillStyle = frac2 > 0.72 ? 'rgba(232, 224, 206, 0.46)' : 'rgba(196, 186, 168, 0.36)';
          d.fillRect(wx + 2, wy + 2, ww - 4, blindH);
        }

        // Crisp sash & transom mullions
        d.fillStyle = 'rgba(248, 246, 240, 0.88)';
        d.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
        d.fillRect(wx, wy + wh * 0.46, ww, 3);
        d.fillRect(wx, wy + wh * 0.20, ww, 2);

        // Projecting sill shadow
        d.fillStyle = 'rgba(20, 28, 34, 0.34)';
        d.fillRect(wx - 6, wy + wh + 6, ww + 12, 5);
        r.fillStyle = 'rgb(38,38,255)';
        r.fillRect(wx, wy, ww, wh);
        b.fillStyle = '#242424';
        b.fillRect(wx, wy, ww, wh);

        // Subtle Victorian window-box greenery + tiny flower dots on select sills
        if (style === 0 && !isGround && frac > 0.68 && (f + bay) % 3 === 0) {
          const boxY = wy + wh + 1;
          d.fillStyle = '#4d8848';
          d.fillRect(wx + 2, boxY - 5, ww - 4, 8);
          const flCol = (f + bay) % 2 === 0 ? '#f295b0' : '#f7d86a';
          d.fillStyle = flCol;
          for (let fx = wx + 8; fx < wx + ww - 8; fx += 18) {
            d.fillRect(fx, boxY - 4, 4, 4);
          }
          r.fillStyle = 'rgb(220,220,0)';
          r.fillRect(wx + 2, boxY - 5, ww - 4, 8);
          b.fillStyle = '#f0f0f0';
          b.fillRect(wx + 2, boxY - 5, ww - 4, 8);
        }

        // Optional dark iron fire-escape balcony rail on select brick upper floors
        if (style === 2 && !isGround && f % 2 === 1 && bay === 2) {
          d.strokeStyle = '#24292e';
          d.lineWidth = 3;
          d.strokeRect(wx - 6, wy + wh * 0.68, ww + 12, wh * 0.32);
          b.fillStyle = '#d0d0d0';
          b.fillRect(wx - 6, wy + wh * 0.68, ww + 12, 3);
        }

        if (frac > 0.52) {
          const lum = Math.floor(175 + (frac - 0.52) * 165);
          e.fillStyle = `rgb(${lum},${Math.floor(lum * 0.88)},${Math.floor(lum * 0.64)})`;
          e.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
  }

  const configure = (canvas, isSrgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    diffuseTex: configure(dCanvas, true),
    emissiveTex: configure(eCanvas, true),
    roughnessTex: configure(rCanvas, false),
    normalTex: heightCanvasToNormalTexture(bCanvas, style === 1 ? 1.8 : 2.6),
  };
}

/**
 * Generates a tileable 512x512 tar-and-gravel / membrane roof atlas (diffuse + normal map).
 */
function createRoofAtlas() {
  const size = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size;
  dCanvas.height = size;
  const d = dCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const b = bCanvas.getContext('2d');

  d.fillStyle = '#e4e3df';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  // Subtle bitumen membrane seams
  d.strokeStyle = 'rgba(70, 72, 76, 0.14)';
  d.lineWidth = 2;
  b.strokeStyle = '#626262';
  b.lineWidth = 2;
  for (let y = 0; y <= size; y += 64) {
    d.beginPath();
    d.moveTo(0, y);
    d.lineTo(size, y);
    d.stroke();
    b.beginPath();
    b.moveTo(0, y);
    b.lineTo(size, y);
    b.stroke();
  }

  // Fine gravel speckle
  for (let i = 0; i < 3200; i++) {
    const x = Math.floor(seeded(i, 1, 91) * size);
    const y = Math.floor(seeded(i, 2, 97) * size);
    const v = seeded(i, 3, 101);
    d.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(65,62,58,0.14)';
    d.fillRect(x, y, 2, 2);
    b.fillStyle = v > 0.5 ? '#969696' : '#6c6c6c';
    b.fillRect(x, y, 2, 2);
  }

  // Subtle roof access hatches / skylights
  for (let h = 0; h < 3; h++) {
    const hx = 68 + h * 158;
    const hy = 96 + (h % 2) * 190;
    d.fillStyle = 'rgba(195, 200, 206, 0.85)';
    d.fillRect(hx, hy, 22, 16);
    d.strokeStyle = 'rgba(60, 68, 76, 0.4)';
    d.lineWidth = 2;
    d.strokeRect(hx, hy, 22, 16);
    b.fillStyle = '#c4c4c4';
    b.fillRect(hx, hy, 22, 16);
  }

  const diffuseTex = new THREE.CanvasTexture(dCanvas);
  diffuseTex.wrapS = THREE.RepeatWrapping;
  diffuseTex.wrapT = THREE.RepeatWrapping;
  diffuseTex.colorSpace = THREE.SRGBColorSpace;
  diffuseTex.anisotropy = 4;

  return {
    diffuseTex,
    normalTex: heightCanvasToNormalTexture(bCanvas, 1.8),
  };
}

/**
 * Generates a tileable 512x512 overlapping Spanish terracotta / slate shingle roof atlas.
 */
function createTileRoofAtlas() {
  const size = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size;
  dCanvas.height = size;
  const d = dCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const b = bCanvas.getContext('2d');

  d.fillStyle = '#dcd6cf';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, size, size);

  const rowH = 32;
  const tileW = 32;
  const rows = size / rowH;
  const cols = size / tileW;

  for (let row = 0; row < rows; row++) {
    const y = row * rowH;
    const xOff = (row % 2) * (tileW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * tileW + xOff;
      const v = seeded(row, col, 131);
      const lum = Math.floor(214 + (v - 0.5) * 32);

      // Neutral tile body (tinted cleanly by vertex color terracotta/slate)
      d.fillStyle = `rgb(${lum},${lum - 3},${lum - 6})`;
      d.fillRect(x + 1, y + 1, tileW - 2, rowH - 3);

      // Subtle barrel-tile vertical ridge highlight + shadow edge
      const tg = d.createLinearGradient(x, 0, x + tileW, 0);
      tg.addColorStop(0, 'rgba(0,0,0,0.14)');
      tg.addColorStop(0.42, 'rgba(255,255,255,0.14)');
      tg.addColorStop(1, 'rgba(0,0,0,0.16)');
      d.fillStyle = tg;
      d.fillRect(x + 1, y + 1, tileW - 2, rowH - 3);

      // Height ridge for Sobel normal map
      const bg = b.createLinearGradient(x, 0, x + tileW, 0);
      bg.addColorStop(0, '#4a4a4a');
      bg.addColorStop(0.48, '#dadada');
      bg.addColorStop(1, '#4a4a4a');
      b.fillStyle = bg;
      b.fillRect(x + 1, y + 1, tileW - 2, rowH - 3);
    }

    // Soft overlapping horizontal row shadow
    d.fillStyle = 'rgba(25, 22, 20, 0.24)';
    d.fillRect(0, y + rowH - 4, size, 4);
    b.fillStyle = '#383838';
    b.fillRect(0, y + rowH - 3, size, 3);
  }

  const diffuseTex = new THREE.CanvasTexture(dCanvas);
  diffuseTex.wrapS = THREE.RepeatWrapping;
  diffuseTex.wrapT = THREE.RepeatWrapping;
  diffuseTex.colorSpace = THREE.SRGBColorSpace;
  diffuseTex.anisotropy = 4;

  return {
    diffuseTex,
    normalTex: heightCanvasToNormalTexture(bCanvas, 2.5),
  };
}
