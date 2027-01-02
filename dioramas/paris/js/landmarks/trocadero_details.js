import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { APPEARANCES } from '../config.js';
import { isLite, prefersCalm } from '../device.js';
import { FIGURES, FORECOURT_LIFT, LEVELS, fromTrocadero, pavedLevel } from '../trocadero_ground.js';

const L = LEVELS;

/**
 * Smooth-shaded organic loft along an array of elliptical cross-sections.
 * Each ring: [cx, cy, cz, rx, rz] (optional 6th arg: rotY in radians).
 * Returns a non-indexed BufferGeometry with smooth vertex normals.
 */
function loft(rings, segs, closedCaps = true) {
  const ringVerts = rings.map(([cx, cy, cz, rx, rz, ry = 0]) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const lz = Math.sin(a) * rz;
      pts.push([cx + lx * c - lz * s, cy, cz + lx * s + lz * c]);
    }
    return pts;
  });

  const positions = [];
  const indices = [];
  for (let r = 0; r < ringVerts.length; r++) {
    for (let i = 0; i < segs; i++) {
      positions.push(...ringVerts[r][i]);
    }
  }
  for (let r = 0; r < ringVerts.length - 1; r++) {
    const a0 = r * segs;
    const b0 = (r + 1) * segs;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      indices.push(a0 + i, a0 + j, b0 + j, a0 + i, b0 + j, b0 + i);
    }
  }
  if (closedCaps && ringVerts.length >= 2) {
    // Bottom cap
    const bc = positions.length / 3;
    positions.push(rings[0][0], rings[0][1], rings[0][2]);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      indices.push(bc, j, i);
    }
    // Top cap
    const last = ringVerts.length - 1;
    const tc = positions.length / 3;
    positions.push(rings[last][0], rings[last][1], rings[last][2]);
    const t0 = last * segs;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      indices.push(tc, t0 + i, t0 + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  return nonIdx;
}

/** Smooth-shaded tapered limb/tube along a 3D polyline of [x, y, z, radius]. */
function limb(pts, segs = 4) {
  const vs = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const positions = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);
  const tan = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let k = 0; k < vs.length; k++) {
    if (k === 0) tan.subVectors(vs[1], vs[0]);
    else if (k === vs.length - 1) tan.subVectors(vs[k], vs[k - 1]);
    else tan.subVectors(vs[k + 1], vs[k - 1]);
    if (tan.lengthSq() < 1e-8) tan.set(0, 1, 0);
    else tan.normalize();
    const ref = Math.abs(tan.dot(up)) > 0.92 ? alt : up;
    u.crossVectors(ref, tan).normalize();
    v.crossVectors(tan, u).normalize();
    const r = pts[k][3];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      positions.push(
        vs[k].x + u.x * ca + v.x * sa,
        vs[k].y + u.y * ca + v.y * sa,
        vs[k].z + u.z * ca + v.z * sa
      );
    }
  }
  for (let k = 0; k < vs.length - 1; k++) {
    const a0 = k * segs, b0 = (k + 1) * segs;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      indices.push(a0 + i, b0 + j, a0 + j, a0 + i, b0 + i, b0 + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  return nonIdx;
}

function boxGeo(w, h, d, cx = 0, cy = 0, cz = 0) {
  const g = new THREE.BoxGeometry(w, h, d).translate(cx, cy, cz);
  const out = g.toNonIndexed();
  g.dispose();
  out.deleteAttribute('uv');
  return out;
}

function placeGeos(geos, x, y, z, yaw = 0, scale = 1) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y - L.terrace, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(scale, scale, scale)
  );
  return geos.map((g) => {
    const c = g.index ? g.toNonIndexed() : g;
    c.deleteAttribute('uv');
    c.applyMatrix4(m);
    return c;
  });
}

/** Stepped classical stone plinth from world `yBase` to `yTop`. */
function steppedPlinth(x, z, yBase, yTop, w, d, yaw = 0) {
  const h = Math.max(0.2, yTop - yBase);
  const baseH = Math.min(0.32, h * 0.25);
  const capH = Math.min(0.22, h * 0.18);
  const dieH = Math.max(0.1, h - baseH - capH);
  const parts = isLite
    ? [
        boxGeo(w + 0.30, baseH, d + 0.30, 0, baseH * 0.5, 0),
        boxGeo(w + 0.08, dieH + capH, d + 0.08, 0, baseH + (dieH + capH) * 0.5, 0),
      ]
    : [
        boxGeo(w + 0.34, baseH, d + 0.34, 0, baseH * 0.5, 0),
        boxGeo(w, dieH, d, 0, baseH + dieH * 0.5, 0),
        boxGeo(w + 0.22, capH, d + 0.22, 0, baseH + dieH + capH * 0.5, 0),
      ];
  return placeGeos(parts, x, yBase, z, yaw, 1);
}

/**
 * Sculpted standing classical figure (~1.0 unit = 1 m, default ~2.75 m tall before scale).
 * Facing +Z. Smooth-shaded lofted torso/head/drapery + posed tapered limbs.
 * Desktop ~210 tris, lite ~68 tris.
 */
function buildFigure(pose = {}) {
  const {
    draped = false,
    male = false,
    sway = 0,          // hip contrapposto X offset
    headTurn = 0,
    leftArm = [[-0.25, 2.08, 0, 0.08], [-0.36, 1.72, 0.08, 0.068], [-0.32, 1.38, 0.18, 0.055]],
    rightArm = [[0.25, 2.08, 0, 0.08], [0.36, 1.72, 0.08, 0.068], [0.32, 1.38, 0.18, 0.055]],
    leftLeg = [[-0.14, 1.24, 0, 0.115], [-0.15, 0.65, 0.04, 0.085], [-0.14, 0.05, 0.02, 0.065]],
    rightLeg = [[0.14, 1.24, 0, 0.115], [0.16, 0.65, -0.02, 0.085], [0.16, 0.05, -0.04, 0.065]],
    prop = null,       // optional extra geometry array
  } = pose;

  const segT = isLite ? 4 : 6;
  const segL = isLite ? 3 : 4;
  const parts = [];

  // Torso + neck + sculpted head
  const shW = male ? 0.30 : 0.24;
  const wW = male ? 0.19 : 0.155;
  const hipW = male ? 0.22 : 0.23;
  const chestD = male ? 0.16 : 0.155;

  const torsoRings = isLite
    ? [
        [sway, 1.18, 0, hipW, 0.15],
        [sway * 0.5, 1.56, 0.01, wW, 0.125],
        [0, 2.06, 0.02, shW, chestD],
        [0, 2.24, 0.01, 0.08, 0.08],
        [0, 2.48, 0.02, 0.135, 0.15, headTurn],
        [0, 2.66, 0.0, 0.07, 0.08, headTurn],
      ]
    : [
        [sway, 1.14, -0.01, hipW, 0.155],
        [sway * 0.8, 1.36, 0.0, hipW * 0.92, 0.14],
        [sway * 0.35, 1.58, 0.01, wW, 0.12],
        [0, 1.88, 0.04, shW * 0.88, chestD],
        [0, 2.09, 0.01, shW, 0.135],
        [0, 2.22, 0.0, 0.082, 0.082],
        [0, 2.34, 0.02, 0.11, 0.125, headTurn],
        [0, 2.50, 0.02, 0.135, 0.155, headTurn],
        [0, 2.67, -0.02, 0.085, 0.10, headTurn],
      ];
  parts.push(loft(torsoRings, segT, true));

  // Lower body: draped skirt OR articulated legs
  if (draped) {
    const skirtRings = isLite
      ? [
          [0.02, 0.04, 0.02, 0.30, 0.24],
          [sway * 0.5, 0.62, 0.02, 0.26, 0.20],
          [sway, 1.20, 0.0, hipW * 1.04, 0.17],
        ]
      : [
          [0.02, 0.02, 0.02, 0.33, 0.26],
          [0.01, 0.36, 0.03, 0.28, 0.22],
          [sway * 0.5, 0.78, 0.02, 0.25, 0.19],
          [sway, 1.18, 0.0, hipW * 1.05, 0.17],
        ];
    parts.push(loft(skirtRings, segT, true));
  } else {
    parts.push(limb(isLite ? [leftLeg[0], leftLeg[2]] : leftLeg, segL));
    parts.push(limb(isLite ? [rightLeg[0], rightLeg[2]] : rightLeg, segL));
  }

  // Arms
  parts.push(limb(isLite ? [leftArm[0], leftArm[leftArm.length - 1]] : leftArm, segL));
  parts.push(limb(isLite ? [rightArm[0], rightArm[rightArm.length - 1]] : rightArm, segL));

  if (prop && !isLite) parts.push(...prop);
  return parts;
}

/** Seated classical female figure (Flore & Pomone at foot of terrace wall). */
function buildSeatedFigure(mirror = 1) {
  const segT = isLite ? 4 : 6;
  const segL = isLite ? 3 : 4;
  const parts = [];
  // Stone bench/seat block beneath drapery
  parts.push(boxGeo(1.15, 0.78, 0.85, 0, 0.39, -0.08));
  // Torso leaning gently forward/aside
  const torso = isLite
    ? [
        [0, 0.76, -0.02, 0.28, 0.22],
        [0.04 * mirror, 1.38, 0.04, 0.24, 0.16],
        [0.05 * mirror, 1.88, 0.06, 0.135, 0.15],
      ]
    : [
        [0, 0.74, -0.02, 0.30, 0.24],
        [0.02 * mirror, 1.06, 0.02, 0.21, 0.15],
        [0.04 * mirror, 1.44, 0.05, 0.26, 0.17],
        [0.05 * mirror, 1.62, 0.04, 0.09, 0.09],
        [0.05 * mirror, 1.84, 0.06, 0.14, 0.16],
        [0.04 * mirror, 2.02, 0.04, 0.08, 0.09],
      ];
  parts.push(loft(torso, segT, true));
  // Draped lap & knees extending forward
  parts.push(loft([
    [0.05 * mirror, 0.06, 0.56, 0.32, 0.22],
    [0.03 * mirror, 0.56, 0.44, 0.34, 0.28],
    [0, 0.86, 0.08, 0.32, 0.26],
  ], segT, true));
  // Arms: one resting on lap/fruit, one raised slightly
  parts.push(limb([
    [-0.25 * mirror, 1.42, 0.04, 0.08],
    [-0.32 * mirror, 1.12, 0.24, 0.07],
    [-0.14 * mirror, 0.96, 0.42, 0.06],
  ], segL));
  parts.push(limb([
    [0.26 * mirror, 1.42, 0.04, 0.08],
    [0.42 * mirror, 1.24, 0.16, 0.07],
    [0.36 * mirror, 1.50, 0.28, 0.06],
  ], segL));
  return parts;
}

/** Smooth-shaded quadruped (bull, horse, stag, hound) oriented facing +Z. */
function buildQuadruped(opts) {
  const {
    len = 2.6, h = 1.5, chestR = 0.48, hipR = 0.40,
    neckUp = 0.65, headLen = 0.55, headR = 0.20,
    rearing = 0, horns = false, antlers = false,
  } = opts;
  const segB = isLite ? 4 : 6;
  const segL = isLite ? 3 : 4;
  const parts = [];

  const yRear = h * 0.72;
  const yFront = yRear + rearing;
  // Barrel torso along Z (use limb with varying radius or custom loft along Y? Use limb for smooth spine!)
  const spine = isLite
    ? [
        [0, yRear, -len * 0.42, hipR * 0.85],
        [0, (yRear + yFront) * 0.5, 0, (hipR + chestR) * 0.5],
        [0, yFront, len * 0.42, chestR],
      ]
    : [
        [0, yRear - 0.06, -len * 0.48, hipR * 0.72],
        [0, yRear, -len * 0.26, hipR],
        [0, (yRear + yFront) * 0.5 - 0.04, 0.05, (hipR + chestR) * 0.48],
        [0, yFront, len * 0.36, chestR],
        [0, yFront + 0.05, len * 0.50, chestR * 0.78],
      ];
  parts.push(limb(spine, segB));

  // Neck + head + muzzle
  const neckTopY = yFront + neckUp;
  const neckTopZ = len * 0.52 + (rearing > 0 ? 0.10 : 0.24);
  parts.push(limb([
    [0, yFront + 0.02, len * 0.36, chestR * 0.68],
    [0, neckTopY, neckTopZ, headR * 1.15],
    [0, neckTopY - 0.12, neckTopZ + headLen, headR * 0.58],
  ], segB));

  // 4 Legs
  const lx = hipR * 0.68;
  const fx = chestR * 0.68;
  for (const s of [-1, 1]) {
    // Hind leg
    parts.push(limb([
      [s * lx, yRear, -len * 0.36, hipR * 0.34],
      [s * lx, yRear * 0.48, -len * 0.42, hipR * 0.22],
      [s * lx, 0.04, -len * 0.34, hipR * 0.16],
    ], segL));
    // Front leg (lifted if rearing)
    if (rearing > 0.2) {
      parts.push(limb([
        [s * fx, yFront - 0.06, len * 0.34, chestR * 0.30],
        [s * fx * 1.05, yFront - 0.35, len * 0.68, chestR * 0.20],
        [s * fx, yFront - 0.72, len * 0.52, chestR * 0.14],
      ], segL));
    } else {
      parts.push(limb([
        [s * fx, yFront - 0.04, len * 0.34, chestR * 0.32],
        [s * fx, yFront * 0.48, len * 0.38, chestR * 0.21],
        [s * fx, 0.04, len * 0.36, chestR * 0.15],
      ], segL));
    }
  }

  // Horns (bull) or antlers (stag)
  if (horns) {
    for (const s of [-1, 1]) {
      parts.push(limb([
        [s * headR * 0.7, neckTopY + 0.06, neckTopZ + 0.10, 0.055],
        [s * (headR + 0.28), neckTopY + 0.14, neckTopZ + 0.22, 0.04],
        [s * (headR + 0.24), neckTopY + 0.36, neckTopZ + 0.26, 0.015],
      ], 3));
    }
  }
  if (antlers && !isLite) {
    for (const s of [-1, 1]) {
      parts.push(limb([
        [s * 0.08, neckTopY + 0.10, neckTopZ + 0.04, 0.032],
        [s * 0.28, neckTopY + 0.45, neckTopZ - 0.06, 0.022],
        [s * 0.38, neckTopY + 0.74, neckTopZ + 0.06, 0.012],
      ], 3));
    }
  }
  return parts;
}

/**
 * Direct-carved Art Deco limestone relief monolith (`La Joie de vivre` / `La Jeunesse`).
 * Length runs along local X; front carved high-relief faces +Z.
 */
function buildReliefBlock(length, height, depth, seed = 1) {
  const parts = [];
  // Main architectural stone monolith with slight stepped crown
  parts.push(boxGeo(length, height, depth, 0, height * 0.5, 0));
  parts.push(boxGeo(length * 0.88, 0.28, depth * 0.86, 0, height + 0.14, 0));

  // Carved high-relief classical figures emerging from the +Z front face
  const nFigs = isLite ? 2 : 3;
  const seg = isLite ? 4 : 5;
  for (let k = 0; k < nFigs; k++) {
    const fx = ((k / (nFigs - 1 || 1)) - 0.5) * (length * 0.62);
    const lean = ((k % 2 === 0 ? 1 : -1) * 0.18) * seed;
    const fz = depth * 0.5 + 0.12;
    parts.push(loft([
      [fx - lean * 0.5, 0.18, fz - 0.06, 0.32, 0.22],
      [fx, height * 0.42, fz + 0.04, 0.28, 0.24],
      [fx + lean * 0.4, height * 0.70, fz + 0.06, 0.34, 0.24],
      [fx + lean * 0.5, height * 0.86, fz + 0.04, 0.17, 0.18],
    ], seg, true));
    if (!isLite) {
      parts.push(limb([
        [fx + lean * 0.3, height * 0.66, fz + 0.08, 0.09],
        [fx + lean * 0.3 + 0.42 * (k % 2 === 0 ? 1 : -1), height * 0.78, fz + 0.12, 0.075],
      ], 3));
    }
  }
  return parts;
}

/**
 * Builds the detailed Trocadéro statues, plinths, paving accents, planting, fountain jets and life.
 * Returns { group, update, setAppearance }.
 */
export function buildTrocaderoDetails(getElevation, sharedMats) {
  const group = new THREE.Group();
  group.name = 'TrocaderoDetails';

  const groundY = (lx, lz) => {
    const p = pavedLevel(lx, lz);
    if (p !== null) return p;
    const [wx, wz] = fromTrocadero(lx, lz);
    return getElevation(wx, wz);
  };

  const goldParts = [];
  const bronzeParts = [];
  const stoneParts = [];

  // ---- STEP 2: STATUES ----

  // 2A. Eight gilded bronze figures along the Parvis des Droits de l'Homme (replaces simple placeholders)
  // Order matches FIGURES in trocadero_ground.js:
  // West row (x = -24.5): Les oiseaux, Les jardins, Le Printemps, Les fruits
  // East row (x =  21.0): La Jeunesse, Flore, Le Matin, La Campagne
  const terracePoses = [
    // 0: Les oiseaux (-24.5, -41) — right arm raised holding bird aloft, draped
    {
      draped: true, sway: -0.05, headTurn: 0.22,
      rightArm: [[0.24, 2.06, 0, 0.08], [0.42, 2.28, 0.14, 0.068], [0.46, 2.58, 0.24, 0.055]],
      leftArm: [[-0.24, 2.06, 0, 0.08], [-0.34, 1.70, 0.06, 0.068], [-0.26, 1.38, 0.14, 0.055]],
      prop: [loft([[0.46, 2.62, 0.26, 0.14, 0.08], [0.48, 2.74, 0.30, 0.09, 0.12]], 4, true)],
    },
    // 1: Les jardins (-24.5, -30) — contrapposto nude holding floral garland at hip
    {
      draped: false, sway: 0.06, headTurn: -0.18,
      leftArm: [[-0.24, 2.06, 0, 0.075], [-0.36, 1.68, 0.12, 0.065], [-0.18, 1.42, 0.24, 0.055]],
      rightArm: [[0.24, 2.06, 0, 0.075], [0.34, 1.68, 0.10, 0.065], [0.18, 1.42, 0.22, 0.055]],
      prop: [limb([[-0.22, 1.40, 0.24, 0.07], [0, 1.28, 0.28, 0.085], [0.22, 1.40, 0.24, 0.07]], 4)],
    },
    // 2: Le Printemps (-24.5, -19) — graceful standing figure, both hands near chest/shoulder
    {
      draped: false, sway: -0.06, headTurn: 0.15,
      leftArm: [[-0.23, 2.06, 0, 0.075], [-0.34, 1.82, 0.16, 0.065], [-0.16, 1.98, 0.24, 0.052]],
      rightArm: [[0.23, 2.06, 0, 0.075], [0.36, 1.96, 0.16, 0.065], [0.20, 2.22, 0.20, 0.052]],
    },
    // 3: Les fruits (-24.5, -8.5) — draped figure carrying fruit bowl on left shoulder
    {
      draped: true, sway: 0.04, headTurn: 0.18,
      leftArm: [[-0.24, 2.06, 0, 0.08], [-0.42, 2.18, 0.10, 0.068], [-0.28, 2.38, 0.14, 0.055]],
      rightArm: [[0.24, 2.06, 0, 0.08], [0.38, 1.72, 0.04, 0.068], [0.24, 1.46, 0.10, 0.055]],
      prop: [loft([[-0.24, 2.38, 0.12, 0.18, 0.16], [-0.24, 2.54, 0.12, 0.22, 0.20]], 5, true)],
    },
    // 4: La Jeunesse (21, -42) — poised nude, right arm raised behind head
    {
      draped: false, sway: 0.06, headTurn: -0.22,
      rightArm: [[0.23, 2.06, 0, 0.075], [0.42, 2.28, 0.04, 0.065], [0.16, 2.58, -0.02, 0.052]],
      leftArm: [[-0.23, 2.06, 0, 0.075], [-0.30, 1.66, 0.06, 0.065], [-0.26, 1.28, 0.12, 0.052]],
    },
    // 5: Flore (21, -31) — serene draped figure holding flowers at waist/chest
    {
      draped: true, sway: -0.05, headTurn: -0.16,
      rightArm: [[0.24, 2.06, 0, 0.078], [0.36, 1.78, 0.14, 0.066], [0.18, 1.88, 0.24, 0.054]],
      leftArm: [[-0.24, 2.06, 0, 0.078], [-0.34, 1.68, 0.08, 0.066], [-0.24, 1.38, 0.16, 0.054]],
    },
    // 6: Le Matin (21, -20) — both arms lifted wide greeting the dawn
    {
      draped: false, sway: 0.03, headTurn: 0.10,
      leftArm: [[-0.24, 2.06, 0, 0.075], [-0.46, 2.24, 0.10, 0.065], [-0.54, 2.56, 0.18, 0.052]],
      rightArm: [[0.24, 2.06, 0, 0.075], [0.46, 2.24, 0.10, 0.065], [0.54, 2.56, 0.18, 0.052]],
    },
    // 7: La Campagne (21, -9.5) — draped figure holding sheaf of wheat against right side
    {
      draped: true, sway: -0.04, headTurn: -0.15,
      rightArm: [[0.24, 2.06, 0, 0.08], [0.38, 1.76, 0.14, 0.068], [0.24, 1.56, 0.22, 0.056]],
      leftArm: [[-0.24, 2.06, 0, 0.08], [-0.36, 1.74, 0.06, 0.068], [-0.22, 1.48, 0.12, 0.056]],
      prop: [limb([[0.28, 1.05, 0.20, 0.10], [0.26, 1.60, 0.22, 0.07], [0.32, 2.18, 0.22, 0.12]], 4)],
    },
  ];

  FIGURES.forEach(([fx, fz], idx) => {
    const gy = L.terrace;
    const plinthTop = gy + 1.45;
    // Face inward toward terrace center, angled slightly toward the Eiffel Tower
    const yaw = fx < 0 ? Math.PI * 0.40 : -Math.PI * 0.40;
    stoneParts.push(...steppedPlinth(fx, fz, gy - 0.1, plinthTop, 1.4, 1.4, yaw));
    goldParts.push(...placeGeos(buildFigure(terracePoses[idx]), fx, plinthTop, fz, yaw, 1.08));
  });

  // 2B. Apollon musagète (Henri Bouchard) — Bronze, in front of east pavilion (47.5, 10)
  {
    const [ax, az] = [47.5, 10];
    const gy = L.terrace;
    const pTop = gy + 1.9;
    stoneParts.push(...steppedPlinth(ax, az, gy - 0.1, pTop, 3.4, 2.4, 0));
    const apollo = buildFigure({
      male: true, draped: false, sway: 0.04,
      leftArm: [[-0.30, 2.08, 0, 0.09], [-0.46, 2.22, 0.18, 0.075], [-0.32, 2.46, 0.26, 0.06]],
      rightArm: [[0.30, 2.08, 0, 0.09], [0.50, 2.38, 0.14, 0.075], [0.56, 2.74, 0.20, 0.06]],
    });
    bronzeParts.push(...placeGeos(apollo, ax, pTop, az, 0, 1.45));
    // Two flanking muses in tight Art Deco pyramidal composition
    for (const s of [-1, 1]) {
      const muse = buildFigure({
        draped: true, sway: -s * 0.06, headTurn: -s * 0.3,
        leftArm: [[-0.22, 2.04, 0, 0.07], [-0.32, 1.72, 0.12, 0.06], [-0.18, 1.54, 0.20, 0.05]],
        rightArm: [[0.22, 2.04, 0, 0.07], [0.32, 1.72, 0.12, 0.06], [0.18, 1.54, 0.20, 0.05]],
      });
      bronzeParts.push(...placeGeos(muse, ax + s * 0.92, pTop, az - 0.15, -s * 0.25, 1.15));
    }
  }

  // 2C. Hercule et le taureau de Crète (Albert Pommier) — Bronze, in front of west pavilion (-50.6, 11)
  {
    const [hx, hz] = [-50.6, 11];
    const gy = L.terrace;
    const pTop = gy + 1.9;
    stoneParts.push(...steppedPlinth(hx, hz, gy - 0.1, pTop, 3.6, 2.5, 0));
    const bull = buildQuadruped({ len: 2.5, h: 1.55, chestR: 0.54, hipR: 0.42, neckUp: 0.42, headLen: 0.52, headR: 0.24, horns: true });
    bronzeParts.push(...placeGeos(bull, hx - 0.22, pTop, hz + 0.10, 0.32, 1.15));
    const hercules = buildFigure({
      male: true, draped: false, sway: -0.08, headTurn: -0.35,
      leftArm: [[-0.30, 2.08, 0, 0.10], [-0.52, 1.96, 0.28, 0.085], [-0.62, 1.82, 0.52, 0.07]],
      rightArm: [[0.30, 2.08, 0, 0.10], [0.48, 2.26, 0.18, 0.085], [0.22, 2.32, 0.42, 0.07]],
      leftLeg: [[-0.18, 1.24, 0, 0.13], [-0.36, 0.65, 0.22, 0.095], [-0.46, 0.04, 0.34, 0.075]],
      rightLeg: [[0.18, 1.24, 0, 0.13], [0.34, 0.65, -0.18, 0.095], [0.42, 0.04, -0.30, 0.075]],
    });
    bronzeParts.push(...placeGeos(hercules, hx + 0.68, pTop, hz + 0.15, -0.45, 1.38));
  }

  // 2D. Flore (-22.7, 57.2) & Pomone (20.6, 57) — Seated carved stone at foot of terrace wall (clear of stairs)
  {
    const gy = L.foot;
    const pTop = gy + 1.55;
    stoneParts.push(...steppedPlinth(-22.7, 57.0, gy - 0.6, pTop, 2.2, 2.0, 0));
    stoneParts.push(...placeGeos(buildSeatedFigure(1), -22.7, pTop, 57.0, 0, 1.28));

    stoneParts.push(...steppedPlinth(20.6, 57.0, gy - 0.6, pTop, 2.2, 2.0, 0));
    stoneParts.push(...placeGeos(buildSeatedFigure(-1), 20.6, pTop, 57.0, 0, 1.28));
  }

  // 2E. L'Homme (Pierre Traverse) & La Femme (Daniel Bacqué) — Stone, standing just outside stair (-14..12)
  {
    const pBase = L.fountain - 1.2;
    const pTop = L.fountain + 3.1;
    // L'Homme just west of stair parapet (x = -14)
    stoneParts.push(...steppedPlinth(-15.8, 91.5, pBase, pTop, 2.1, 2.1, 0));
    const homme = buildFigure({
      male: true, draped: false, sway: -0.04,
      leftArm: [[-0.29, 2.08, 0, 0.095], [-0.40, 1.72, 0.08, 0.08], [-0.30, 1.38, 0.16, 0.065]],
      rightArm: [[0.29, 2.08, 0, 0.095], [0.42, 1.82, 0.16, 0.08], [0.24, 1.98, 0.28, 0.065]],
    });
    stoneParts.push(...placeGeos(homme, -15.8, pTop, 91.5, 0, 1.34));

    // La Femme just east of stair parapet (x = 12)
    stoneParts.push(...steppedPlinth(13.8, 91.5, pBase, pTop, 2.1, 2.1, 0));
    const femme = buildFigure({
      draped: true, sway: 0.05, headTurn: -0.14,
      leftArm: [[-0.24, 2.06, 0, 0.08], [-0.36, 1.76, 0.14, 0.068], [-0.18, 1.86, 0.24, 0.056]],
      rightArm: [[0.24, 2.06, 0, 0.08], [0.34, 1.68, 0.08, 0.068], [0.26, 1.36, 0.14, 0.056]],
    });
    stoneParts.push(...placeGeos(femme, 13.8, pTop, 91.5, 0, 1.34));
  }

  // 2F. Taureau et daim (Paul Jouve, -17, 105) & Chevaux et chien (Georges Guyot, 15.7, 105) — Gilded, in square basins
  {
    const waterY = L.fountain + 0.5;
    const pTop = waterY + 0.95;

    // West basin: Taureau et daim
    stoneParts.push(...steppedPlinth(-17.0, 105.0, L.fountain - 0.5, pTop, 3.4, 2.6, 0));
    const bull = buildQuadruped({ len: 2.3, h: 1.45, chestR: 0.52, hipR: 0.40, neckUp: 0.35, headLen: 0.48, headR: 0.24, horns: true });
    const stag = buildQuadruped({ len: 1.6, h: 1.35, chestR: 0.26, hipR: 0.24, neckUp: 0.62, headLen: 0.38, headR: 0.13, rearing: 0.35, antlers: true });
    goldParts.push(...placeGeos(bull, -17.4, pTop, 105.0, 0.25, 1.08));
    goldParts.push(...placeGeos(stag, -16.1, pTop, 105.2, -0.35, 1.0));

    // East basin: Chevaux et chien
    stoneParts.push(...steppedPlinth(15.7, 105.0, L.fountain - 0.5, pTop, 3.6, 2.8, 0));
    const horse1 = buildQuadruped({ len: 2.3, h: 1.55, chestR: 0.40, hipR: 0.38, neckUp: 0.72, headLen: 0.48, headR: 0.17, rearing: 0.55 });
    const horse2 = buildQuadruped({ len: 2.1, h: 1.45, chestR: 0.36, hipR: 0.34, neckUp: 0.68, headLen: 0.44, headR: 0.16, rearing: 0.25 });
    goldParts.push(...placeGeos(horse1, 15.2, pTop, 105.0, -0.18, 1.10));
    goldParts.push(...placeGeos(horse2, 16.3, pTop, 104.8, 0.22, 1.02));
    if (!isLite) {
      const hound = buildQuadruped({ len: 1.15, h: 0.78, chestR: 0.19, hipR: 0.16, neckUp: 0.30, headLen: 0.28, headR: 0.10 });
      goldParts.push(...placeGeos(hound, 15.8, pTop, 105.9, 0.10, 0.95));
    }
  }

  // 2G. La Joie de vivre (-24.5, 214, ~6 m) & La Jeunesse (26.2, 214.5, ~7 m) — Carved stone relief blocks beside pool end
  for (const [rx, rz, len, yaw, seed] of [
    [-24.5, 214.0, 6.0, Math.PI / 2, 1],
    [26.2, 214.5, 7.0, -Math.PI / 2, -1],
  ]) {
    // Sample ground across the full length so the plinth never hovers on the slope
    let minY = Infinity, maxY = -Infinity;
    for (const dz of [-len * 0.45, 0, len * 0.45]) {
      const y = groundY(rx, rz + dz);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const pBase = minY - 1.6;
    const pTop = maxY + 0.85;
    stoneParts.push(...steppedPlinth(rx, rz, pBase, pTop, len + 0.6, 1.85, yaw));
    stoneParts.push(...placeGeos(buildReliefBlock(len, 2.75, 1.35, seed), rx, pTop, rz, yaw, 1));
  }

  // ---- STEP 3: PAVING ACCENTS, TERRACE LAWNS, GOLD LETTERING & LAMPS ----
  const lawnParts = [];

  // 3A. Two small lawn strips on the terrace near the front edge: x -38..-24 and x 21..35, z 31..36
  for (const [x0, x1] of [[-38, -24], [21, 35]]) {
    const z0 = 31, z1 = 36;
    const w = x1 - x0, d = z1 - z0;
    const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
    const curbW = 0.36, curbH = 0.24;
    // Low stone curbs framing the four sides of each lawn strip
    stoneParts.push(
      ...placeGeos([
        boxGeo(w, curbH, curbW, 0, curbH * 0.5, -d * 0.5 + curbW * 0.5),
        boxGeo(w, curbH, curbW, 0, curbH * 0.5, d * 0.5 - curbW * 0.5),
        boxGeo(curbW, curbH, d - curbW * 2, -w * 0.5 + curbW * 0.5, curbH * 0.5, 0),
        boxGeo(curbW, curbH, d - curbW * 2, w * 0.5 - curbW * 0.5, curbH * 0.5, 0),
      ], cx, L.terrace, cz, 0, 1)
    );
    // Lush lawn bed inside the stone curb
    const g = new THREE.PlaneGeometry(w - curbW * 1.8, d - curbW * 1.8).rotateX(-Math.PI / 2);
    g.translate(cx, 0.13, cz);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    lawnParts.push(nonIdx);
  }

  // 3B. Gold lettering on the pavilions (Paul Valéry's 5-line quintils, reading as rows of gilded letters)
  function createLetteringTexture() {
    const w = 512, h = 128;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    // 5 crisp horizontal rows of Art Deco gilded letter glyphs (varying word spans, no long texts)
    const rows = [
      [0.06, 0.94],
      [0.10, 0.90],
      [0.04, 0.96],
      [0.12, 0.88],
      [0.09, 0.91],
    ];
    ctx.fillStyle = '#e8bc48';
    rows.forEach(([xStart, xEnd], rIdx) => {
      const y = 14 + rIdx * 22;
      let x = xStart * w;
      const limit = xEnd * w;
      let seed = (rIdx + 1) * 37;
      while (x < limit - 10) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const wordLen = 18 + (seed % 44);
        const end = Math.min(limit, x + wordLen);
        for (let gx = x; gx < end - 3; gx += 7) {
          // Crisp vertical letter stems + horizontal bar hints so mipmaps read cleanly as rows of letters
          ctx.fillRect(gx, y, 4.2, 11);
          if (((gx + rIdx * 5) % 14) < 7) ctx.fillRect(gx, y, 5.5, 2.5);
        }
        x = end + 11;
      }
    });
    const tex = new THREE.CanvasTexture(c);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const letterGeos = [];
  function addLetterPanel(ax, az, bx, bz, y0, y1, offsetOut = 0.14) {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    // Outward normal (to the right of a->b in XZ, facing viewer)
    const nx = -dz / len, nz = dx / len;
    const p0 = [ax + nx * offsetOut, y0 - L.terrace, az + nz * offsetOut];
    const p1 = [bx + nx * offsetOut, y0 - L.terrace, bz + nz * offsetOut];
    const p2 = [bx + nx * offsetOut, y1 - L.terrace, bz + nz * offsetOut];
    const p3 = [ax + nx * offsetOut, y1 - L.terrace, az + nz * offsetOut];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p0, ...p2, ...p3], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.computeVertexNormals();
    letterGeos.push(g);
  }
  // Place du Trocadéro (north-west) pavilion fronts, facing -Z
  addLetterPanel(55.4, -55.95, 38.0, -55.95, L.terrace + 21.1, L.terrace + 23.3, 0.72);
  addLetterPanel(-42.4, -55.35, -59.6, -55.35, L.terrace + 21.1, L.terrace + 23.3, 0.72);
  // Garden / Eiffel Tower (south-east) pavilion fronts: follow the exact concave curve from PALACE_RINGS
  function addCurvedLetterPanel(pts, y0, y1, offsetOut = 0.62) {
    const segLens = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      segLens.push(l);
      total += l;
    }
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const l = segLens[i] || 1;
      const nx = -(bz - az) / l, nz = (bx - ax) / l;
      const u0 = acc / total, u1 = (acc + l) / total;
      acc += l;
      const p0 = [ax + nx * offsetOut, y0 - L.terrace, az + nz * offsetOut];
      const p1 = [bx + nx * offsetOut, y0 - L.terrace, bz + nz * offsetOut];
      const p2 = [bx + nx * offsetOut, y1 - L.terrace, bz + nz * offsetOut];
      const p3 = [ax + nx * offsetOut, y1 - L.terrace, az + nz * offsetOut];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p0, ...p2, ...p3], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1], 2));
      g.computeVertexNormals();
      letterGeos.push(g);
    }
  }
  addCurvedLetterPanel([[39.5, 4.3], [43.5, 0.9], [48.8, 0.2], [52.0, 1.3], [55.3, 4.0]], L.terrace + 21.1, L.terrace + 23.3, 0.62);
  addCurvedLetterPanel([[-58.1, 5.0], [-54.9, 2.1], [-50.7, 0.9], [-45.5, 1.9], [-42.2, 4.8]], L.terrace + 21.1, L.terrace + 23.3, 0.62);

  const letterTex = createLetteringTexture();
  const letterMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf64,
    map: letterTex,
    roughness: 0.34,
    metalness: 0.76,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
    transparent: true,
    alphaTest: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const letterMesh = new THREE.Mesh(mergeGeometries(letterGeos, false), letterMat);
  letterMesh.name = 'TrocaderoLettering';
  letterMesh.castShadow = false;
  letterMesh.receiveShadow = false;

  // 3C. Slender Art Deco bronze lamp standards on terrace & court parapet corners (merged into bronze + gold, 0 extra calls)
  const lampSpots = [
    [-44.0, 30.2, L.terrace + 0.95], [41.4, 30.2, L.terrace + 0.95],
    [-44.0, 44.8, L.terrace + 0.95], [41.4, 44.8, L.terrace + 0.95],
    [-38.0, 61.2, L.court],          [36.0, 61.2, L.court],
    [-31.6, 93.4, L.fountain],       [30.6, 93.4, L.fountain],
  ];
  const lampSeg = isLite ? 3 : 6;
  for (const [lx, lz, ly] of lampSpots) {
    const postH = ly > L.terrace ? 3.2 : 4.2;
    const pole = loft([
      [0, 0, 0, 0.16, 0.16],
      [0, 0.55, 0, 0.10, 0.10],
      [0, postH, 0, 0.065, 0.065],
      [0, postH + 0.18, 0, 0.16, 0.16],
    ], lampSeg, true);
    bronzeParts.push(...placeGeos([pole], lx, ly, lz, 0, 1));
    const globe = loft([
      [0, postH + 0.16, 0, 0.14, 0.14],
      [0, postH + 0.42, 0, 0.22, 0.22],
      [0, postH + 0.68, 0, 0.10, 0.10],
    ], lampSeg, true);
    goldParts.push(...placeGeos([globe], lx, ly, lz, 0, 1));
  }

  // ---- STEP 4: PLANTING (BASIN FRAMES, WALK HEDGES & BANK HEDGE FIX) ----
  const hedgeParts = [];

  function addFlatLawnRect(x0, x1, z0, z1, wy) {
    const w = x1 - x0, d = z1 - z0;
    if (w <= 0.1 || d <= 0.1) return;
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    g.translate((x0 + x1) * 0.5, wy - L.terrace, (z0 + z1) * 0.5);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    lawnParts.push(nonIdx);
  }

  /** Ground-following trimmed boxwood hedge ribbon along local (x, z0..z1) or (x0..x1, z). */
  function addHedgeRun(ax, az, bx, bz, { width = 0.72, height = 0.72, skirt = 0.35, lift = 0, flatY = null } = {}) {
    const len = Math.hypot(bx - ax, bz - az);
    const step = flatY !== null ? len : (isLite ? 12 : 7);
    const segs = Math.max(1, Math.ceil(len / step));
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const nx = -dz * (width * 0.5), nz = dx * (width * 0.5);

    const pos = [];
    const quad = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };
    const sampleH = (x, z) => {
      if (flatY !== null) return flatY;
      // Take max across hedge width + 0.18 m (lawn sheet lift) so sloping banks never swallow the hedge
      return Math.max(groundY(x - nx, z - nz), groundY(x, z), groundY(x + nx, z + nz)) + lift;
    };

    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const y0 = sampleH(x0, z0) - L.terrace;
      const y1 = sampleH(x1, z1) - L.terrace;
      const b0 = y0 - skirt, b1 = y1 - skirt;
      const top0 = y0 + height, top1 = y1 + height;

      // Left, right, top faces
      quad([x0 + nx, b0, z0 + nz], [x1 + nx, b1, z1 + nz], [x1 + nx, top1, z1 + nz], [x0 + nx, top0, z0 + nz]);
      quad([x1 - nx, b1, z1 - nz], [x0 - nx, b0, z0 - nz], [x0 - nx, top0, z0 - nz], [x1 - nx, top1, z1 - nz]);
      quad([x0 + nx, top0, z0 + nz], [x1 + nx, top1, z1 + nz], [x1 - nx, top1, z1 - nz], [x0 - nx, top0, z0 - nz]);
      if (i === 0) {
        quad([x0 - nx, b0, z0 - nz], [x0 + nx, b0, z0 + nz], [x0 + nx, top0, z0 + nz], [x0 - nx, top0, z0 - nz]);
      }
      if (i === segs - 1) {
        quad([x1 + nx, b1, z1 + nz], [x1 - nx, b1, z1 - nz], [x1 - nx, top1, z1 - nz], [x1 + nx, top1, z1 + nz]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    hedgeParts.push(g);
  }

  // 4A. Grass strip & low hedge framing each square basin (x -28..-9 and x 7..26, z 94..113)
  // Leaves out the inner-south corner that the round upper basin (center -0.6, 121, r 12.1) covers.
  const fy = L.fountain + 0.06;
  // West basin frame (hole: basin rim -24.2..-12.2, z 97.9..109.8)
  addFlatLawnRect(-28.0, -9.0, 94.0, 97.9, fy);   // north
  addFlatLawnRect(-28.0, -24.2, 97.9, 113.0, fy); // west
  addFlatLawnRect(-12.2, -9.0, 97.9, 109.8, fy);  // east (stops before round basin)
  addFlatLawnRect(-28.0, -12.2, 109.8, 113.0, fy);// south (stops before round basin)
  // Low boxwood border along outer edges of west grass frame
  addHedgeRun(-27.5, 94.4, -9.4, 94.4, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(-27.5, 94.4, -27.5, 112.6, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(-27.5, 112.6, -12.6, 112.6, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(-9.4, 94.4, -9.4, 109.4, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });

  // East basin frame (hole: basin rim 10.8..22.9, z 97.5..109.5)
  addFlatLawnRect(7.0, 26.0, 94.0, 97.5, fy);     // north
  addFlatLawnRect(22.9, 26.0, 97.5, 113.0, fy);   // east
  addFlatLawnRect(7.0, 10.8, 97.5, 109.5, fy);    // west (stops before round basin)
  addFlatLawnRect(10.8, 26.0, 109.5, 113.0, fy);  // south (stops before round basin)
  // Low boxwood border along outer edges of east grass frame
  addHedgeRun(7.4, 94.4, 25.5, 94.4, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(25.5, 94.4, 25.5, 112.6, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(11.2, 112.6, 25.5, 112.6, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });
  addHedgeRun(7.4, 94.4, 7.4, 109.1, { width: 0.6, height: 0.65, skirt: 0.1, flatY: L.fountain });

  // 4B. Trimmed hedges along the two walks beside the pool: x = -56 (z 59..165) & x = 56 (z 76..164)
  addHedgeRun(-56.0, 59.0, -56.0, 165.0, { width: 1.05, height: 1.05, skirt: 0.45, lift: 0.16 });
  addHedgeRun(56.0, 76.0, 56.0, 164.0, { width: 1.05, height: 1.05, skirt: 0.45, lift: 0.16 });

  // 4C. Fix for the mapped hedge at x = -46, z 75..103 (previously half sunk in the bank)
  addHedgeRun(-46.0, 75.0, -46.0, 103.0, { width: 1.05, height: 1.15, skirt: 0.65, lift: 0.22 });

  // ---- STEP 5: FONTAINE DE VARSOVIE JETS & WATER SHADER ----
  const jetGeos = [];
  const jetSeg = isLite ? 3 : 5;
  const poolTop = L.pool + 0.5;
  function addJet(x, wy, z, height, lean, rBot, rTop, phase) {
    // Thin at nozzle (uv.y = 0, rBot), wider & broken at tip (uv.y = 1, rTop)
    const g = new THREE.CylinderGeometry(rTop, rBot, height, jetSeg, 1, true)
      .translate(0, height * 0.5, 0)
      .rotateX(lean)
      .translate(x, wy - L.terrace, z);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    const count = nonIdx.attributes.position.count;
    const ph = new Float32Array(count).fill(phase);
    nonIdx.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    jetGeos.push(nonIdx);
  }

  let jetIdx = 0;
  // 5A. Twenty water cannons in four groups, aimed over the long pool toward the Eiffel Tower
  for (const cx of [-24, -16.5, 15.5, 23]) {
    for (let k = -2; k <= 2; k++) {
      addJet(cx + k * 1.2, L.fountain + 0.8, 123.4, 12.2, 0.96, 0.11, 0.54, (jetIdx++ * 1.37) % 6.28);
    }
  }
  // 5B. Long pool upright jets spaced ~7.7 m apart from z = 129 to 214, at x ≈ -6, 6 and outer -8.5, 9
  for (let i = 0; i < 12; i++) {
    const z = 129 + i * 7.72;
    if (z > 214.5) break;
    addJet(-6.0, poolTop, z, 6.8, 0, 0.10, 0.50, (jetIdx++ * 0.93) % 6.28);
    addJet(6.2, poolTop, z, 6.8, 0, 0.10, 0.50, (jetIdx++ * 1.11) % 6.28);
    if (!isLite || i % 2 === 0) {
      addJet(-8.5, poolTop, z, 4.5, 0, 0.08, 0.36, (jetIdx++ * 1.57) % 6.28);
      addJet(9.0, poolTop, z, 4.5, 0, 0.08, 0.36, (jetIdx++ * 0.71) % 6.28);
    }
  }
  // 5C. Small upright jets on both sides of the round upper basin at z = 119, x -29..-14 and x 13..27
  const upperN = isLite ? 5 : 7;
  for (let i = 0; i < upperN; i++) {
    const t = i / (upperN - 1);
    const xw = -29 + t * 15; // -29..-14
    const xe = 13 + t * 14;  //  13..27
    addJet(xw, L.fountain + 0.65, 119.0, 3.1, 0, 0.06, 0.27, (jetIdx++ * 1.21) % 6.28);
    addJet(xe, L.fountain + 0.65, 119.0, 3.1, 0, 0.06, 0.27, (jetIdx++ * 0.89) % 6.28);
  }

  const jetUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uDayColor: { value: new THREE.Color(0xeef7fc) },
    uNightGlow: { value: new THREE.Color(0xffe2b0) },
    uWinter: { value: 0 },
  };
  const jetMat = new THREE.ShaderMaterial({
    uniforms: jetUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      uniform float uWinter;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec3 p = position;
        // Subtle live surge along the jet (frozen when uTime == 0 under Reduce Motion)
        float surge = sin(uTime * 2.8 + aPhase) * 0.14 * uv.y * (1.0 - 0.5 * uWinter);
        p.y += surge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      uniform vec3 uDayColor;
      uniform vec3 uNightGlow;
      uniform float uWinter;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float h = vUv.y;
        // Upward-flowing water streaks & frothy mist near the broken tip
        float flow = h * 7.5 - uTime * 3.4 + vPhase;
        float streak = 0.5 + 0.5 * sin(vUv.x * 18.8495 + sin(flow) * 1.4);
        float mist = 0.5 + 0.5 * sin(flow * 2.3 + vUv.x * 12.566);
        // Solid translucent core at base, broken foamy white spray near top, soft fadeout at tip
        float baseFade = smoothstep(0.0, 0.08, h);
        float tipFade = 1.0 - smoothstep(0.55, 1.0, h);
        float breakup = mix(0.88, 0.42 + 0.58 * (streak * 0.6 + mist * 0.4), smoothstep(0.25, 0.85, h));
        float alpha = baseFade * tipFade * breakup * mix(0.68, 0.52, uWinter);
        if (alpha < 0.02) discard;

        // Crisp pale cyan-white core at start -> bright aerated white foam at tip
        vec3 coreCol = mix(vec3(0.76, 0.90, 0.96), uDayColor, smoothstep(0.12, 0.55, h));
        vec3 dayCol = mix(coreCol, vec3(0.86, 0.94, 1.0), uWinter * 0.45);
        // Soft underwater uplight glow at night (strongest near base, fading gracefully up the plume)
        float glowGrad = mix(1.0, 0.35, h);
        vec3 col = mix(dayCol, uNightGlow * (0.78 + 0.45 * glowGrad), uNight * 0.82);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const jetsMesh = new THREE.Mesh(mergeGeometries(jetGeos, false), jetMat);
  jetsMesh.name = 'TrocaderoWaterJets';
  jetsMesh.renderOrder = 3;

  // ---- STEP 6: LIFE (SOUVENIR CLOTHS ON TERRACE & TWO SMALL STALLS BY THE SQUARE) ----
  const stallParts = [];
  function colorBox(w, h, d, cx, cy, cz, hex) {
    const g = boxGeo(w, h, d, cx, cy, cz);
    const col = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  }

  // 6A. Four souvenir cloths on the ground near the front of the terrace (middle left completely open)
  const cloths = [
    [-34.5, 40.5, 0.08, 0x263854],
    [-23.5, 40.8, -0.06, 0x7c2d38],
    [22.5, 40.6, 0.05, 0x2e4a3b],
    [33.0, 40.4, -0.09, 0x3b344c],
  ];
  for (const [cx, cz, yaw, hex] of cloths) {
    const parts = [colorBox(1.85, 0.04, 1.30, 0, 0.02, 0, hex)];
    // Miniature Eiffel Tower souvenirs arranged on the cloth (desktop only)
    const miniCount = isLite ? 0 : 5;
    for (let k = 0; k < miniCount; k++) {
      const mx = -0.58 + (k / (miniCount - 1)) * 1.16;
      const mz = (k % 2 === 0 ? -0.22 : 0.22);
      const mh = 0.24 + (k % 3) * 0.06;
      const cone = new THREE.ConeGeometry(0.065, mh, 4, 1, false).translate(mx, 0.04 + mh * 0.5, mz);
      const nonIdx = cone.toNonIndexed();
      cone.dispose();
      nonIdx.deleteAttribute('uv');
      const tc = new THREE.Color(k % 2 === 0 ? 0xd9b85c : 0x9aa2aa);
      const n = nonIdx.attributes.position.count;
      const carr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) tc.toArray(carr, i * 3);
      nonIdx.setAttribute('color', new THREE.BufferAttribute(carr, 3));
      parts.push(nonIdx);
    }
    stallParts.push(...placeGeos(parts, cx, L.terrace, cz, yaw, 1));
  }

  // 6B. Two small Parisian souvenir/crêpe stalls by Place du Trocadéro (grounded on forecourt)
  for (const [sx, sz, yaw, awningHex] of [
    [-38.0, -64.5, 0.14, 0x8f2d32],
    [34.0, -64.5, -0.14, 0x264b6e],
  ]) {
    const sy = groundY(sx, sz) + FORECOURT_LIFT;
    const parts = [
      // Dark green Parisian kiosk counter base (skirted -0.5 m so it never hovers on forecourt slope)
      colorBox(3.1, 1.55, 1.7, 0, 0.275, 0, 0x274234),
      // Pale wooden counter top
      colorBox(3.25, 0.10, 1.85, 0, 1.08, 0, 0xd8c8a8),
      // Back display board
      colorBox(2.9, 1.35, 0.14, 0, 1.75, -0.76, 0x344a3c),
      // Four slender corner awning posts
      colorBox(0.09, 1.45, 0.09, -1.45, 1.80, 0.78, 0x222a26),
      colorBox(0.09, 1.45, 0.09, 1.45, 1.80, 0.78, 0x222a26),
      colorBox(0.09, 1.45, 0.09, -1.45, 1.80, -0.78, 0x222a26),
      colorBox(0.09, 1.45, 0.09, 1.45, 1.80, -0.78, 0x222a26),
      // Canvas awning canopy + cream trim fascia
      colorBox(3.5, 0.18, 2.25, 0, 2.55, 0.05, awningHex),
      colorBox(3.52, 0.16, 0.08, 0, 2.40, 1.15, 0xf2ead8),
    ];
    stallParts.push(...placeGeos(parts, sx, sy, sz, yaw, 1));
  }

  const stallMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.08,
  });
  const stallsMesh = new THREE.Mesh(mergeGeometries(stallParts, false), stallMat);
  stallsMesh.name = 'TrocaderoStalls';
  stallsMesh.castShadow = true;
  stallsMesh.receiveShadow = true;

  // ---- MATERIALS & MERGED MESHES ----
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4039,
    roughness: 0.42,
    metalness: 0.78,
    emissive: new THREE.Color(0x6b5c42),
    emissiveIntensity: 0.0,
  });

  const detailStoneMat = new THREE.MeshStandardMaterial({
    color: 0xdfd5c2,
    roughness: 0.86,
    metalness: 0.02,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });

  const lawnMat = new THREE.MeshStandardMaterial({
    color: APPEARANCES.normal.parkColor,
    roughness: 0.92,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x3f6e36,
    roughness: 0.90,
    metalness: 0.02,
  });

  const goldMesh = new THREE.Mesh(mergeGeometries(goldParts, false), sharedMats.goldMat);
  goldMesh.name = 'TrocaderoStatuesGold';
  goldMesh.castShadow = true;
  goldMesh.receiveShadow = true;

  const bronzeMesh = new THREE.Mesh(mergeGeometries(bronzeParts, false), bronzeMat);
  bronzeMesh.name = 'TrocaderoStatuesBronze';
  bronzeMesh.castShadow = true;
  bronzeMesh.receiveShadow = true;

  const stoneMesh = new THREE.Mesh(mergeGeometries(stoneParts, false), detailStoneMat);
  stoneMesh.name = 'TrocaderoDetailStone';
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;

  const lawnMesh = new THREE.Mesh(mergeGeometries(lawnParts, false), lawnMat);
  lawnMesh.name = 'TrocaderoLawns';
  lawnMesh.castShadow = false;
  lawnMesh.receiveShadow = true;

  const hedgeMesh = new THREE.Mesh(mergeGeometries(hedgeParts, false), hedgeMat);
  hedgeMesh.name = 'TrocaderoHedges';
  hedgeMesh.castShadow = true;
  hedgeMesh.receiveShadow = true;

  group.add(goldMesh, bronzeMesh, stoneMesh, letterMesh, lawnMesh, hedgeMesh, jetsMesh, stallsMesh);

  function setAppearance(id) {
    const app = APPEARANCES[id] || APPEARANCES.normal;
    if (app.parkColor != null) lawnMat.color.setHex(app.parkColor);
    if (id === 'autumn') hedgeMat.color.setHex(0x6c6830);
    else if (id === 'christmas') hedgeMat.color.setHex(0x3a543c);
    else if (id === 'spring') hedgeMat.color.setHex(0x477a3c);
    else hedgeMat.color.setHex(0x3f6e36);

    jetUniforms.uWinter.value = id === 'christmas' ? 1.0 : 0.0;
    if (id === 'spring') jetUniforms.uNightGlow.value.setHex(0xffd2e0);
    else if (id === 'bastille') jetUniforms.uNightGlow.value.setHex(0x98ccff);
    else if (id === 'christmas') jetUniforms.uNightGlow.value.setHex(0xa8e2ff);
    else jetUniforms.uNightGlow.value.setHex(0xffe2b0);
  }

  function update(elapsed, nightFactor, gain = 1.0) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    bronzeMat.emissiveIntensity = g * 0.16;
    detailStoneMat.emissiveIntensity = g * 0.22;
    letterMat.emissiveIntensity = g * 0.85;
    jetUniforms.uTime.value = prefersCalm ? 0.0 : elapsed;
    jetUniforms.uNight.value = Math.min(1.0, g);
  }

  return { group, update, setAppearance };
}
