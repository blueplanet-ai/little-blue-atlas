import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Seine bridges. Each one is a single deck from bank to bank, measured from its parallel OpenStreetMap ways:
 * a and b are the ends of the centre line, w the full width with pavements, walk the width of each pavement.
 * spans holds the arches for each stretch of water the bridge crosses, in order.
 * Pont Alexandre III is a landmark of its own, in landmarks/pont_alexandre_iii.js.
 */
export const BRIDGES = [
  { name: 'Pont de Bir-Hakeim', a: [-2348, 658], b: [-2219.7, 856.3], w: 25, walk: 3, tier: 2, style: 'steel', spans: [3, 3] },
  { name: "Pont d'Iéna", a: [-2008.8, 244.1], b: [-1897, 353.3], w: 35, walk: 6, tier: 1, style: 'stone', spans: [5] },
  { name: 'Passerelle Debilly', a: [-1565.4, 55.5], b: [-1630.6, -69.1], w: 8, style: 'steel', spans: [3] },
  { name: "Pont de l'Alma", a: [-1240.2, -36], b: [-1249.5, -175.9], w: 42, walk: 7, tier: 1, style: 'girder', spans: [2] },
  { name: 'Pont des Invalides', a: [-610, -45.2], b: [-614.2, -194], w: 19, walk: 2.5, tier: 2, style: 'stone', spans: [4] },
  { name: 'Pont de la Concorde', a: [28.6, -27.1], b: [96.2, -166.9], w: 35, walk: 6, tier: 1, style: 'stone', spans: [5] },
  { name: 'Passerelle Léopold-Sédar-Senghor', a: [404.7, 142.5], b: [465.1, 14.8], w: 12, style: 'steel', spans: [1] },
  { name: 'Pont Royal', a: [793.2, 314.8], b: [843.1, 213], w: 17, walk: 2.5, tier: 2, style: 'stone', spans: [5] },
  { name: 'Pont du Carrousel', a: [1011.8, 419.4], b: [1062.3, 285.7], w: 32, walk: 5, tier: 2, style: 'stone', spans: [3] },
  { name: 'Pont des Arts', a: [1354.5, 521.9], b: [1402.6, 378], w: 11, style: 'steel', spans: [7] },
  { name: 'Pont Neuf', a: [1730.5, 458.8], b: [1667.6, 576.9], w: 20, walk: 4, tier: 2, style: 'stone', spans: [7], bastions: true },
  { name: 'Pont Neuf', a: [1632, 637.5], b: [1594, 697.5], w: 20, walk: 4, tier: 2, style: 'stone', spans: [5], bastions: true },
  { name: 'Pont Saint-Michel', a: [1879.3, 961.2], b: [1909.7, 915.3], w: 29, walk: 5, tier: 1, style: 'stone', spans: [3] },
  { name: 'Petit-Pont', a: [2072.4, 1004.6], b: [2058.7, 1041.6], w: 19, walk: 3.5, tier: 2, style: 'stone', spans: [1] },
  { name: 'Pont au Double', a: [2166.5, 1119.2], b: [2182.6, 1086], w: 18, style: 'steel', spans: [1] },
  { name: "Pont de l'Archevêché", a: [2388.4, 1254.7], b: [2414.7, 1191.4], w: 15, walk: 3, tier: 3, style: 'stone', spans: [3] },
  { name: 'Pont Saint-Louis', a: [2457.8, 1094.6], b: [2524.7, 1072.2], w: 15, style: 'girder', spans: [1] },
  { name: 'Pont Notre-Dame', a: [2208.3, 653.6], b: [2169.6, 755.5], w: 20, walk: 3.5, tier: 2, style: 'stone', spans: [3] },
  { name: 'Pont au Change', a: [2039.3, 696.7], b: [2079.1, 599.4], w: 30, walk: 6, tier: 1, style: 'stone', spans: [3] },
  { name: "Pont d'Arcole", a: [2311.9, 819.1], b: [2348.1, 743.7], w: 20, walk: 3.5, tier: 2, style: 'steel', spans: [1] },
];

/** The centre line of a bridge. Some map lines stop short of the bank: both ends are carried on until they stand on land. */
export function bridgeLine(spec, isWater) {
  let [ax, az] = spec.a;
  let [bx, bz] = spec.b;
  const len = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / len, uz = (bz - az) / len;
  for (let i = 0; i < 25 && (isWater(ax, az) || isWater(ax - ux * 3, az - uz * 3)); i++) { ax -= ux; az -= uz; }
  for (let i = 0; i < 25 && (isWater(bx, bz) || isWater(bx + ux * 3, bz + uz * 3)); i++) { bx += ux; bz += uz; }
  return { a: [ax, az], b: [bx, bz], dir: [ux, uz] };
}

const BED_Y = -2.2;
const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** Collects loose quads and boxes, then hands them over as one mesh. */
export function createBatch() {
  const pos = [];
  const extras = [];
  return {
    quad(a, b, c, d) { pos.push(...a, ...b, ...c, ...a, ...c, ...d); },
    add(geo, x, y, z, rotY = 0) {
      if (rotY) geo.rotateY(rotY);
      geo.translate(x, y, z);
      const flat = geo.index ? geo.toNonIndexed() : geo;
      flat.deleteAttribute('uv');
      extras.push(flat);
    },
    mesh(name, material) {
      const parts = extras.slice();
      if (pos.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        parts.push(g);
      }
      if (!parts.length) return null;
      const m = new THREE.Mesh(mergeGeometries(parts, false), material);
      parts.forEach((g) => g.dispose());
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    },
  };
}

/** Is this point on (or right beside) a modelled bridge deck? */
export function isOnBridge(x, z, pad = 0) {
  return BRIDGES.some(({ a, b, w }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const along = ((x - a[0]) * dx + (z - a[1]) * dz) / len;
    const side = Math.abs((x - a[0]) * -dz + (z - a[1]) * dx) / len;
    return along > -pad && along < len + pad && side < w / 2 + pad;
  });
}

/**
 * Builds every bridge. groundY gives the street level on land, pushRoad(tier, corners, v0, v1) lays asphalt.
 * Returns the group and a drivable path for each road bridge.
 */
export function buildBridges({ isWater, groundY, pushRoad }) {
  const group = new THREE.Group();
  group.name = 'SeineBridges';
  const stone = createBatch();
  const trim = createBatch();
  const steel = createBatch();
  const floor = createBatch();
  const paths = [];

  for (const spec of BRIDGES) {
    const { style, w } = spec;
    const half = w / 2;
    const { a: [ax, az], b: [bx, bz], dir: [ux, uz] } = bridgeLine(spec, isWater);
    const len = Math.hypot(bx - ax, bz - az);
    const at = (s, side, y) => [ax + ux * s - uz * side, y, az + uz * s + ux * side];

    // Street level at both ends, rising to a deck that clears the boats
    const yA = groundY(ax, az) + 0.32;
    const yB = groundY(bx, bz) + 0.32;
    const yMid = Math.max(len > 90 ? 8.0 : 6.8, (yA + yB) / 2 + 0.4);
    const ramp = Math.min(42, len * 0.42);
    const deckY = (s) => {
      const base = yA + (yB - yA) * (s / len);
      return base + (yMid - base) * smooth(Math.min(s, len - s) / ramp);
    };
    const thick = style === 'girder' ? 1.3 : 0.8;

    // Stretches of water under the centre line, each split into its arches
    const wet = [];
    for (let s = 0; s <= len; s += 1) {
      const [x, , z] = at(s, 0, 0);
      if (!isWater(x, z)) continue;
      const last = wet[wet.length - 1];
      if (last && s - last[1] <= 2) last[1] = s;
      else wet.push([s, s]);
    }
    const pier = style === 'stone' ? 3.4 : 1.8;
    const spans = [];
    const piers = [];
    wet.filter(([s0, s1]) => s1 - s0 > 8).forEach(([s0, s1], i) => {
      const n = spec.spans[i] ?? 1;
      const clear = (s1 - s0 - (n - 1) * pier) / n;
      for (let k = 0; k < n; k++) {
        const from = s0 + k * (clear + pier);
        spans.push({ from, to: from + clear, mid: from + clear / 2, r: clear / 2 });
        if (k < n - 1) piers.push(from + clear + pier / 2);
      }
    });
    const spanAt = (s) => spans.find((p) => s >= p.from && s <= p.to);
    const archY = (p, s) => {
      const crown = deckY(p.mid) - thick - 0.25;
      const spring = style === 'steel' ? 2.6 : 1.3;
      const t = Math.min(1, Math.abs(s - p.mid) / p.r);
      const rise = style === 'steel' ? 1 - t * t : Math.sqrt(1 - t * t);
      return Math.min(spring + (crown - spring) * rise, deckY(s) - thick);
    };

    const cuts = [0, len];
    for (let s = 5; s < len; s += 5) cuts.push(s);
    for (const p of spans) for (let k = 0; k <= 12; k++) cuts.push(p.mid - p.r * Math.cos((k / 12) * Math.PI));
    cuts.sort((a, b) => a - b);

    const walk = spec.walk ?? 0;
    for (let i = 0; i < cuts.length - 1; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1];
      if (s1 - s0 < 0.05) continue;
      const y0 = deckY(s0), y1 = deckY(s1);
      const span = spanAt((s0 + s1) / 2);

      if (style === 'stone') {
        const b0 = span ? archY(span, s0) : BED_Y;
        const b1 = span ? archY(span, s1) : BED_Y;
        for (const side of [-half, half]) stone.quad(at(s0, side, b0), at(s1, side, b1), at(s1, side, y1), at(s0, side, y0));
        if (span) stone.quad(at(s0, -half, b0), at(s1, -half, b1), at(s1, half, b1), at(s0, half, b0));
      } else {
        for (const side of [-half, half]) steel.quad(at(s0, side, y0 - thick), at(s1, side, y1 - thick), at(s1, side, y1), at(s0, side, y0));
        steel.quad(at(s0, -half, y0 - thick), at(s1, -half, y1 - thick), at(s1, half, y1 - thick), at(s0, half, y0 - thick));
        // Solid approach walls where the deck runs over the bank
        if (!span) for (const side of [-half, half]) stone.quad(at(s0, side * 0.98, BED_Y), at(s1, side * 0.98, BED_Y), at(s1, side * 0.98, y1 - thick), at(s0, side * 0.98, y0 - thick));
        if (span && style === 'steel') {
          const a0 = archY(span, s0), a1 = archY(span, s1);
          for (const side of [-half * 0.94, -half * 0.32, half * 0.32, half * 0.94]) {
            for (const d of [-0.25, 0.25]) steel.quad(at(s0, side + d, a0 - 0.7), at(s1, side + d, a1 - 0.7), at(s1, side + d, a1), at(s0, side + d, a0));
            steel.quad(at(s0, side - 0.25, a0 - 0.7), at(s1, side - 0.25, a1 - 0.7), at(s1, side + 0.25, a1 - 0.7), at(s0, side + 0.25, a0 - 0.7));
            if (Math.abs(side) > half * 0.9 && y0 - thick - a0 > 0.6) {
              const [x, , z] = at(s0, side, 0);
              steel.add(new THREE.BoxGeometry(0.3, y0 - thick - a0, 0.3), x, (y0 - thick + a0) / 2, z);
            }
          }
        }
      }

      // Roadway between two raised pavements, or one walking surface
      if (walk) {
        const r = half - walk;
        pushRoad(spec.tier, [at(s0, -r, y0 + 0.05), at(s0, r, y0 + 0.05), at(s1, r, y1 + 0.05), at(s1, -r, y1 + 0.05)], s0 / 14, s1 / 14);
        for (const e of [-1, 1]) {
          floor.quad(at(s0, e * r, y0 + 0.2), at(s1, e * r, y1 + 0.2), at(s1, e * half, y1 + 0.2), at(s0, e * half, y0 + 0.2));
          floor.quad(at(s0, e * r, y0), at(s1, e * r, y1), at(s1, e * r, y1 + 0.2), at(s0, e * r, y0 + 0.2));
        }
      } else {
        floor.quad(at(s0, -half, y0 + 0.08), at(s1, -half, y1 + 0.08), at(s1, half, y1 + 0.08), at(s0, half, y0 + 0.08));
      }

      for (const e of [-1, 1]) {
        if (style === 'steel') {
          for (const h of [0.45, 1.1]) steel.quad(at(s0, e * half, y0 + h), at(s1, e * half, y1 + h), at(s1, e * half, y1 + h + 0.12), at(s0, e * half, y0 + h + 0.12));
        } else {
          const o = e * (half + 0.15), n = e * (half - 0.35);
          trim.quad(at(s0, o, y0 - 0.35), at(s1, o, y1 - 0.35), at(s1, o, y1 + 1.15), at(s0, o, y0 + 1.15));
          trim.quad(at(s0, n, y0), at(s1, n, y1), at(s1, n, y1 + 1.15), at(s0, n, y0 + 1.15));
          trim.quad(at(s0, o, y0 + 1.15), at(s1, o, y1 + 1.15), at(s1, n, y1 + 1.15), at(s0, n, y0 + 1.15));
        }
      }
    }

    if (style === 'steel') {
      for (let s = 2; s < len; s += 4) {
        for (const e of [-1, 1]) { const [x, , z] = at(s, e * half, 0); steel.add(new THREE.BoxGeometry(0.1, 1.2, 0.1), x, deckY(s) + 0.6, z); }
      }
    }

    // Jambs under the stone arches, and piers with rounded cutwaters
    if (style === 'stone') {
      for (const p of spans) for (const s of [p.from, p.to]) stone.quad(at(s, -half, BED_Y), at(s, half, BED_Y), at(s, half, 1.3), at(s, -half, 1.3));
    }
    const heading = Math.atan2(ux, uz);
    for (const s of piers) {
      const top = style === 'stone' ? 5.0 : archY(spans[0], spans[0].from) + (style === 'girder' ? 0 : 0.2);
      const pierTop = style === 'girder' ? deckY(s) - thick : top;
      if (style !== 'stone') { const [x, , z] = at(s, 0, 0); stone.add(new THREE.BoxGeometry(w * 0.94, pierTop - BED_Y, pier), x, (pierTop + BED_Y) / 2, z, heading); }
      for (const e of [-1, 1]) {
        const [x, , z] = at(s, e * half * (style === 'stone' ? 1 : 0.94), 0);
        const r = pier / 2;
        stone.add(new THREE.CylinderGeometry(r, r * 1.1, pierTop - BED_Y, 10), x, (pierTop + BED_Y) / 2, z);
        stone.add(new THREE.ConeGeometry(r * 1.1, 1.0, 10), x, pierTop + 0.5, z);
        if (spec.bastions) {
          // Pont Neuf's half-round refuges, carried up from every pier
          const y = deckY(s);
          stone.add(new THREE.CylinderGeometry(3.1, 1.7, y - 4.4, 12), x, (y + 4.4) / 2, z);
          trim.add(new THREE.CylinderGeometry(3.3, 3.3, 1.15, 12, 1, true), x, y + 0.57, z);
          floor.add(new THREE.CylinderGeometry(3.2, 3.2, 0.1, 12), x, y + 0.14, z);
        }
      }
    }

    if (walk) {
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const s = (len * k) / 16;
        const [x, , z] = at(s, 0, 0); pts.push({ x, y: deckY(s) + 0.08, z }); }
      paths.push({ points: pts, halfW: half - walk });
    }
  }

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xb5a991, roughness: 0.9, metalness: 0.03, side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffc978), emissiveIntensity: 0.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc4b9a3, roughness: 0.84, metalness: 0.03, side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffd28c), emissiveIntensity: 0.0,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x55665f, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffca7a), emissiveIntensity: 0.0,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xb4ab99, roughness: 0.92, metalness: 0.03, side: THREE.DoubleSide,
  });
  for (const m of [
    stone.mesh('SeineBridgeStone', stoneMat),
    trim.mesh('SeineBridgeParapets', trimMat),
    steel.mesh('SeineBridgeSteel', steelMat),
    floor.mesh('SeineBridgePavements', floorMat),
  ]) if (m) group.add(m);

  function updateNight(nightFactor) {
    const g = Math.pow(nightFactor, 1.3);
    stoneMat.emissiveIntensity = g * 0.22;
    trimMat.emissiveIntensity = g * 0.14;
    steelMat.emissiveIntensity = g * 0.12;
  }

  return { group, paths, updateNight };
}

