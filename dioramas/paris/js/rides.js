import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Verified Parisian sightseeing boat dimensions (no company name or logo):
// 34.0 m long x 6.8 m wide; max local height <= 3.66 m (world y <= 4.34 m at water 0.68 m),
// clearing Pont d'Arcole's lowest steel rib (y = 5.02 m) and Pont Neuf's narrow 14.7 m arch.
const BOAT_WATER_Y = 0.68;

// Exact arch-centered Grand Bras spine (West -> East), matching bridges.js & Pont Alexandre III
export const BOAT_SPINE = [
  [-2311.6, 714.3],  // Pont de Bir-Hakeim
  [-2220.0, 610.0],
  [-2100.0, 460.0],
  [-1958.0, 293.7],  // Pont d'Iéna
  [-1810.0, 125.0],
  [-1601.6, -13.6],  // Passerelle Debilly
  [-1420.0, -75.0],
  [-1243.1, -80.0],  // Pont de l'Alma
  [-950.0, -105.0],
  [-611.7, -104.4],  // Pont des Invalides
  [-381.3, -127.15], // Pont Alexandre III
  [-150.0, -132.0],
  [63.9, -100.0],    // Pont de la Concorde
  [250.0, -15.0],
  [439.1, 69.7],     // Passerelle Léopold-Sédar-Senghor
  [640.0, 175.0],
  [818.3, 263.6],    // Pont Royal
  [1037.4, 351.6],   // Pont du Carrousel
  [1210.0, 408.0],
  [1378.0, 451.7],   // Pont des Arts
  [1540.0, 490.0],
  [1695.5, 524.6],   // Pont Neuf
  [1880.0, 585.0],
  [2057.3, 652.7],   // Pont au Change
  [2186.3, 711.6],   // Pont Notre-Dame
  [2328.8, 783.9],   // Pont d'Arcole
];

// Smooth semicircular 180-degree turnaround arcs wholly inside open river basins
export const BOAT_EAST_TURN = { cx: 2472, cz: 912, tx: 0.80, tz: 0.60, r: 24 };
export const BOAT_WEST_TURN = { cx: -2448, cz: 862, tx: -0.66, tz: 0.75, r: 20 };

function makeTurnArc({ cx, cz, tx, tz, r }, steps = 6) {
  const rx = -tz;
  const rz = tx;
  const pts = [];
  for (let k = 0; k <= steps; k++) {
    const a = (k / steps) * Math.PI;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pts.push([cx + (rx * ca + tx * sa) * r, cz + (rz * ca + tz * sa) * r]);
  }
  return pts;
}

/**
 * Closed, centripetal Catmull-Rom Seine cruise loop with smooth 180-degree curves
 * at both ends (zero teleporting or single-frame flips).
 */
export function buildBoatLoop() {
  const eastArc = makeTurnArc(BOAT_EAST_TURN, 6);
  const westArc = makeTurnArc(BOAT_WEST_TURN, 6);
  const ctrl = [...BOAT_SPINE, ...eastArc, ...[...BOAT_SPINE].reverse(), ...westArc];
  const curve = new THREE.CatmullRomCurve3(
    ctrl.map(([x, z]) => new THREE.Vector3(x, BOAT_WATER_Y, z)),
    true,
    'centripetal'
  );

  // The default of 200 divisions is too coarse for an 11 km loop with tight ends: the boat would surge to
  // nearly twice its speed where a long reach meets a turn
  curve.arcLengthDivisions = 8000;
  const count = 2400;
  const pts = curve.getSpacedPoints(count); // count + 1 points, last === first
  const totalLen = curve.getLength();
  const stepLen = totalLen / count;

  // Find starting distance on the eastbound leg near (-480, -115), approaching Pont Alexandre III
  let startDist = totalLen * 0.17;
  let bestD2 = Infinity;
  const halfCount = Math.floor(count * 0.5);
  for (let i = 0; i < halfCount; i++) {
    const p = pts[i];
    const d2 = (p.x + 480) ** 2 + (p.z + 115) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      startDist = i * stepLen;
    }
  }

  function samplePoint(dist, out) {
    let d = dist % totalLen;
    if (d < 0) d += totalLen;
    const f = d / stepLen;
    const i0 = Math.floor(f) % count;
    const i1 = (i0 + 1) % count;
    const t = f - Math.floor(f);
    const a = pts[i0];
    const b = pts[i1];
    return out.set(a.x + (b.x - a.x) * t, BOAT_WATER_Y, a.z + (b.z - a.z) * t);
  }

  const pPrev = new THREE.Vector3();
  const pAhead = new THREE.Vector3();
  const t0 = new THREE.Vector3();
  const t1 = new THREE.Vector3();

  function sample(dist, outPos, outNext) {
    samplePoint(dist, outPos);
    samplePoint(dist + 2.8, outNext);
    // Instantaneous signed curvature (left/right turn rate per metre) for wake bend & speed easing
    samplePoint(dist - 6.0, pPrev);
    samplePoint(dist + 6.0, pAhead);
    t0.subVectors(outPos, pPrev).normalize();
    t1.subVectors(pAhead, outPos).normalize();
    const crossY = t0.x * t1.z - t0.z * t1.x; // > 0 turns right (+X) in local lookAt(+Z) frame
    const dot = THREE.MathUtils.clamp(t0.dot(t1), -1, 1);
    const angle = Math.atan2(crossY, dot);
    return angle / 6.0;
  }

  return { length: totalLen, startDist, sample };
}

// ---- Shared vertex-colour geometry helper (keeps each vehicle to minimal draw calls) ----

const _tmpColor = new THREE.Color();

function pushPart(list, geo, hex, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  if (!g.attributes.normal) g.computeVertexNormals();
  _tmpColor.setHex(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = _tmpColor.r;
    col[i * 3 + 1] = _tmpColor.g;
    col[i * 3 + 2] = _tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  list.push(g);
}

function makeHullShape(scale = 1, bowZ = 17.0, sternZ = -17.0, halfBeam = 3.4) {
  const hb = halfBeam * scale;
  const bTip = bowZ * scale;
  const sTip = sternZ * scale;
  const sh = new THREE.Shape();
  sh.moveTo(0, sTip);
  sh.bezierCurveTo(hb * 0.56, sTip, hb * 0.94, sTip + 2.6 * scale, hb, sTip + 6.8 * scale);
  sh.lineTo(hb, bTip - 8.2 * scale);
  sh.bezierCurveTo(hb, bTip - 3.6 * scale, hb * 0.56, bTip - 0.55 * scale, 0.36 * scale, bTip);
  sh.quadraticCurveTo(0, bTip + 0.14 * scale, -0.36 * scale, bTip);
  sh.bezierCurveTo(-hb * 0.56, bTip - 0.55 * scale, -hb, bTip - 3.6 * scale, -hb, bTip - 8.2 * scale);
  sh.lineTo(-hb, sTip + 6.8 * scale);
  sh.bezierCurveTo(-hb * 0.94, sTip + 2.6 * scale, -hb * 0.56, sTip, 0, sTip);
  return sh;
}

function makeHullPath(scale = 1, bowZ = 17.0, sternZ = -17.0, halfBeam = 3.4) {
  const hb = halfBeam * scale;
  const bTip = bowZ * scale;
  const sTip = sternZ * scale;
  const path = new THREE.Path();
  path.moveTo(0, sTip);
  path.bezierCurveTo(hb * 0.56, sTip, hb * 0.94, sTip + 2.6 * scale, hb, sTip + 6.8 * scale);
  path.lineTo(hb, bTip - 8.2 * scale);
  path.bezierCurveTo(hb, bTip - 3.6 * scale, hb * 0.56, bTip - 0.55 * scale, 0.36 * scale, bTip);
  path.quadraticCurveTo(0, bTip + 0.14 * scale, -0.36 * scale, bTip);
  path.bezierCurveTo(-hb * 0.56, bTip - 0.55 * scale, -hb, bTip - 3.6 * scale, -hb, bTip - 8.2 * scale);
  path.lineTo(-hb, sTip + 6.8 * scale);
  path.bezierCurveTo(-hb * 0.94, sTip + 2.6 * scale, -hb * 0.56, sTip, 0, sTip);
  return path;
}

function extrudeXZ(shape, height, yBottom, curveSegments) {
  // Rotate +PI/2 around X so shape (x, y) maps to world (x, z), and extrusion runs from yBottom to yBottom+height
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, yBottom + height, 0);
  return geo;
}

// Parisian wardrobe colours matching pedestrians.js & people.js
const SKINS = [0xf6d3b8, 0xeec09c, 0xdba27a, 0xc68a5f, 0xa56b45, 0x7d4e33, 0x5b3826];
const HAIRS = [0x1d1a1a, 0x2f2320, 0x4a3226, 0x74492c, 0xa8713c, 0xd6b06a, 0x9b9a98, 0x8c3b22];
const TOPS = [0x2c3748, 0x8f3338, 0xc7a77b, 0x3a4d3f, 0x4c445c, 0xe8e2d8, 0x252b34, 0xb85c6b, 0x6b5140, 0x3b607a];
const BOTTOMS = [0x2c3440, 0x1e222a, 0x3a4c66, 0x8b7a62, 0x55565c];
const ACCENTS = [0xb3262e, 0x1d2230, 0xd8b46a, 0x7a4a2e, 0xe5ded0, 0x35566e];

function addSeatedPassenger(list, x, seatY, z, rotY, seed, lowDetail) {
  const pick = (arr, k) => arr[(seed * 7 + k * 13) % arr.length];
  const skin = pick(SKINS, 1);
  const hair = pick(HAIRS, 2);
  const top = pick(TOPS, 3);
  const bottom = pick(BOTTOMS, 4);
  const accent = pick(ACCENTS, 5);
  const s = 0.34; // yields ~0.78 m seated height (head top at seatY + 0.76 = 3.48 m local)

  const parts = [];
  const seg = lowDetail ? 4 : 6;
  // Thighs + calves resting in front of bench
  for (const side of [-1, 1]) {
    pushPart(parts, new THREE.BoxGeometry(0.18 * s, 0.16 * s, 0.56 * s), bottom, { x: side * 0.14 * s, y: 0.10 * s, z: 0.22 * s });
    pushPart(parts, new THREE.BoxGeometry(0.16 * s, 0.50 * s, 0.17 * s), bottom, { x: side * 0.14 * s, y: -0.14 * s, z: 0.44 * s });
  }
  // Torso
  pushPart(parts, new THREE.CylinderGeometry(0.32 * s, 0.30 * s, 0.92 * s, seg, 1, false), top, { x: 0, y: 0.62 * s, z: 0, sz: 0.72 });
  // Arms resting forward
  for (const side of [-1, 1]) {
    pushPart(parts, new THREE.BoxGeometry(0.15 * s, 0.52 * s, 0.15 * s), top, { x: side * 0.35 * s, y: 0.60 * s, z: 0.14 * s, rx: -0.45 });
  }
  // Head & hair dome
  pushPart(parts, new THREE.SphereGeometry(0.28 * s, lowDetail ? 5 : 7, lowDetail ? 4 : 5), skin, { x: 0, y: 1.38 * s, z: 0.02 * s, sy: 1.06 });
  pushPart(parts, new THREE.SphereGeometry(0.305 * s, lowDetail ? 5 : 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, { x: 0, y: 1.44 * s, z: -0.02 * s, rx: -0.5 });
  // Occasional Parisian scarf or beret
  if (seed % 3 === 0) {
    pushPart(parts, new THREE.SphereGeometry(0.34 * s, 6, 3), accent, { x: 0.04 * s, y: 1.62 * s, z: -0.03 * s, sy: 0.38, rz: -0.18 });
  } else if (seed % 3 === 1) {
    pushPart(parts, new THREE.CylinderGeometry(0.20 * s, 0.23 * s, 0.14 * s, 6), accent, { x: 0, y: 1.09 * s, z: 0.02 * s });
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.rotateY(rotY);
  merged.translate(x, seatY, z);
  list.push(merged);
}

function createBoatGlassTextures() {
  const w = 256;
  const h = 64;
  const dC = document.createElement('canvas');
  dC.width = w;
  dC.height = h;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas');
  eC.width = w;
  eC.height = h;
  const e = eC.getContext('2d');

  // Cool river-reflective glass gradient with subtle warm ceiling strip inside
  const dg = d.createLinearGradient(0, 0, 0, h);
  dg.addColorStop(0, '#5a8399');
  dg.addColorStop(0.38, '#36586b');
  dg.addColorStop(0.85, '#253f4e');
  dg.addColorStop(1, '#1d313d');
  d.fillStyle = dg;
  d.fillRect(0, 0, w, h);

  const eg = e.createLinearGradient(0, 0, 0, h);
  eg.addColorStop(0, '#fff0c4');
  eg.addColorStop(0.22, '#ffda8c');
  eg.addColorStop(0.7, '#d89f4e');
  eg.addColorStop(1, '#6d4c24');
  e.fillStyle = eg;
  e.fillRect(0, 0, w, h);

  // Faint vertical pane joints and seat silhouettes for interior depth
  for (let i = 0; i < 8; i++) {
    const x = i * (w / 8);
    d.fillStyle = 'rgba(20, 34, 44, 0.35)';
    d.fillRect(x, 0, 2, h);
    e.fillStyle = 'rgba(20, 14, 8, 0.35)';
    e.fillRect(x, 0, 2, h);
    // Warm recessed ceiling lamp glint per bay
    d.fillStyle = 'rgba(235, 246, 255, 0.16)';
    d.fillRect(x + 6, 4, w / 8 - 12, 5);
    e.fillStyle = 'rgba(255, 248, 224, 0.9)';
    e.fillRect(x + 6, 4, w / 8 - 12, 6);
    // Subtle lower passenger seat shade
    e.fillStyle = 'rgba(30, 20, 12, 0.38)';
    e.fillRect(x + 5, 42, w / 8 - 10, 20);
  }

  const wrap = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC), emissiveMap: wrap(eC) };
}

function createBoatWake() {
  const geo = new THREE.PlaneGeometry(16, 32, 1, 14);
  geo.rotateX(-Math.PI / 2);
  // Span z from -14.5 (just inside stern) back to -46.5 at y=0.19 (world 0.87 m, above +/-0.17 m wave crests)
  geo.translate(0, 0.19, -30.5);

  const uniforms = {
    uPhase: { value: 0 },
    uStrength: { value: 0 },
    uCurve: { value: 0 },
    uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uCurve;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float dist = max(0.0, -14.5 - p.z);
        // Bend wake smoothly opposite the boat's forward turn so it stays on the water arc
        p.x -= 0.5 * clamp(uCurve, -0.045, 0.045) * dist * dist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPhase;
      uniform float uStrength;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        // PlaneGeometry rotated -PI/2 around X: uv.y=0 is z=-14.5 (stern), uv.y=1 is z=-46.5 (far trail)
        float t = vUv.y;
        float x = (vUv.x - 0.5) * 2.0; // -1..+1 across width

        // Soft feathered Kelvin V-arms widening behind the stern
        float armPos = 0.24 + t * 0.52;
        float armW = 0.14 + t * 0.16;
        float vArm = exp(-pow((abs(x) - armPos) / armW, 2.0));

        // Central foaming prop wash with subtle scrolling ripples
        float ripple = 0.72 + 0.28 * sin(t * 28.0 - uPhase * 2.6 + abs(x) * 4.0);
        float rippleSide = 0.78 + 0.22 * sin(t * 20.0 - uPhase * 2.1);
        float wash = exp(-pow(x / (0.24 + t * 0.28), 2.0)) * pow(1.0 - t, 1.75) * ripple;

        // Smooth fade to ZERO on all 4 edges (never a hard rectangle)
        float envStart = smoothstep(0.0, 0.10, t);
        float envEnd = pow(max(0.0, 1.0 - t), 1.65);
        float envSide = pow(sin(vUv.x * 3.14159265), 1.8);

        float alpha = (vArm * 0.52 * rippleSide + wash * 0.56) * envStart * envEnd * envSide * uStrength;
        vec3 dayCol = vec3(0.93, 0.97, 1.0);
        vec3 nightCol = vec3(0.42, 0.50, 0.60);
        vec3 col = mix(dayCol, nightCol, uNight);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SeineBoatWake';
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

function createSoftBoatNightGlow() {
  // Soft, curved, open light-wash ribbons extending outward from bow floodlamps.
  // Every UV border and grazing view angle fades smoothly to 0 -> zero hard cones or rims.
  const parts = [];
  for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(11.0, 18.0, 8, 8);
    // Curve slightly across X so it has soft volume from multiple camera angles
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const t = (py + 9.0) / 18.0; // 0 at lamp -> 1 far out
      // Fan width gently from narrow at lamp to broad ahead
      const wScale = 0.25 + t * 1.15;
      pos.setX(i, px * wScale);
      pos.setZ(i, -(px * px) * 0.045);
    }
    geo.rotateX(Math.PI / 2);
    // Translate so lamp sits at t=0 (uv.y=0), stretching outward and slightly upward toward quays
    geo.translate(0, 0, 9.0);
    geo.rotateY(side * 0.84);
    geo.rotateX(-0.04);
    geo.translate(side * 3.15, 2.32, 12.0);
    geo.computeVertexNormals();
    parts.push(geo);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());

  const uniforms = {
    uAlpha: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        float edgeX = pow(sin(vUv.x * 3.14159265), 3.4);
        float nearY = smoothstep(0.0, 0.14, vUv.y);
        float farY = pow(max(0.0, 1.0 - vUv.y), 2.8);
        float facing = smoothstep(0.08, 0.52, abs(dot(normalize(vNormalW), normalize(vViewDirW))));
        float a = edgeX * nearY * farY * facing * uAlpha;
        vec3 col = vec3(1.0, 0.90, 0.70);
        gl_FragColor = vec4(col * a, a);
      }
    `,
  });

  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'SeineBoatNightGlow';
  mesh.visible = false;
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

/**
 * Builds the Seine sightseeing boat (34 m x 6.8 m, no branding/logo):
 * - Rounded bow and stern hull, boot-top, teak foredeck & stern terrace
 * - Glass saloon with visible 3D mullions
 * - Open upper deck with perimeter railings, rows of benches, wheelhouse & seated passengers
 * - Rippling French Tricolore flag at the stern
 * - Soft curving wake and night-only quayside floodlights (no hard cones)
 */
export function createSeineBoat(nightMats, isLite = false) {
  const g = new THREE.Group();
  g.name = 'SeineRiverBoat';

  const curveSegs = isLite ? 10 : 16;
  const opaqueParts = [];

  // 1. Multi-tone hull: dark marine waterline + cream-white sides + navy sheer stripe + teak decks
  pushPart(opaqueParts, extrudeXZ(makeHullShape(0.985, 16.9, -16.9, 3.36), 0.66, -0.34, curveSegs), 0x1b3048);
  pushPart(opaqueParts, extrudeXZ(makeHullShape(1.0, 17.0, -17.0, 3.4), 0.76, 0.32, curveSegs), 0xf4f1ea);
  pushPart(opaqueParts, extrudeXZ(makeHullShape(1.012, 17.0, -17.0, 3.4), 0.16, 0.80, curveSegs), 0x223c59);
  pushPart(opaqueParts, extrudeXZ(makeHullShape(0.96, 16.7, -16.7, 3.25), 0.06, 1.04, curveSegs), 0x9b744f);

  // White perimeter bulwark coaming around foredeck & stern terrace
  const bulwark = makeHullShape(1.0, 17.0, -17.0, 3.4);
  bulwark.holes.push(makeHullPath(0.935, 16.5, -16.5, 3.16));
  pushPart(opaqueParts, extrudeXZ(bulwark, 0.44, 1.08, curveSegs), 0xf4f1ea);
  // Bow cap post & 4 mooring bollards
  pushPart(opaqueParts, new THREE.CylinderGeometry(0.11, 0.14, 0.55, 6), 0x2a3d52, { x: 0, y: 1.50, z: 16.4 });
  for (const [bx, bz] of [[-2.4, 12.6], [2.4, 12.6], [-2.5, -13.6], [2.5, -13.6]]) {
    pushPart(opaqueParts, new THREE.CylinderGeometry(0.10, 0.12, 0.28, 6), 0x2e353d, { x: bx, y: 1.24, z: bz });
  }

  // 2. Main saloon framing & 3D window mullions (glass sits recessed at ±2.80 m)
  const salShape = new THREE.Shape();
  salShape.moveTo(-2.78, -11.5);
  salShape.lineTo(2.78, -11.5);
  salShape.lineTo(2.78, 9.6);
  salShape.quadraticCurveTo(2.78, 11.4, 1.4, 12.05);
  salShape.lineTo(-1.4, 12.05);
  salShape.quadraticCurveTo(-2.78, 11.4, -2.78, 9.6);
  salShape.closePath();

  // Lower white saloon dado & upper deck fascia cornice
  pushPart(opaqueParts, extrudeXZ(salShape, 0.36, 1.08, 8), 0xf4f1ea);
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-2.96, -11.6);
  deckShape.lineTo(2.96, -11.6);
  deckShape.lineTo(2.96, 9.8);
  deckShape.quadraticCurveTo(2.96, 11.55, 1.55, 12.22);
  deckShape.lineTo(-1.55, 12.22);
  deckShape.quadraticCurveTo(-2.96, 11.55, -2.96, 9.8);
  deckShape.closePath();
  pushPart(opaqueParts, extrudeXZ(deckShape, 0.16, 2.28, 8), 0xf4f1ea);
  // Thin navy trim band around upper deck edge
  const deckTrim = new THREE.Shape();
  deckTrim.moveTo(-2.99, -11.62);
  deckTrim.lineTo(2.99, -11.62);
  deckTrim.lineTo(2.99, 9.8);
  deckTrim.quadraticCurveTo(2.99, 11.58, 1.56, 12.25);
  deckTrim.lineTo(-1.56, 12.25);
  deckTrim.quadraticCurveTo(-2.99, 11.58, -2.99, 9.8);
  deckTrim.closePath();
  pushPart(opaqueParts, extrudeXZ(deckTrim, 0.06, 2.38, 8), 0x223c59);
  // Teak plank floor on open upper deck
  const upperTeak = new THREE.Shape();
  upperTeak.moveTo(-2.72, -11.35);
  upperTeak.lineTo(2.72, -11.35);
  upperTeak.lineTo(2.72, 9.5);
  upperTeak.quadraticCurveTo(2.72, 11.15, 1.4, 11.75);
  upperTeak.lineTo(-1.4, 11.75);
  upperTeak.quadraticCurveTo(-2.72, 11.15, -2.72, 9.5);
  upperTeak.closePath();
  pushPart(opaqueParts, extrudeXZ(upperTeak, 0.05, 2.41, 8), 0xa57e58);

  // Visible 3D saloon window mullions (every ~1.85 m along port & starboard + bow & stern frames)
  const mullionStep = isLite ? 2.6 : 1.85;
  for (let z = -11.2; z <= 9.65; z += mullionStep) {
    for (const side of [-1, 1]) {
      pushPart(opaqueParts, new THREE.BoxGeometry(0.11, 0.90, 0.13), 0xeeece6, { x: side * 2.79, y: 1.86, z });
    }
  }
  for (const [bx, bz, ang] of [
    [-2.52, 11.05, -0.55], [-1.72, 11.82, -1.15], [0, 12.02, 0], [1.72, 11.82, 1.15], [2.52, 11.05, 0.55],
  ]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.12, 0.90, 0.12), 0xeeece6, { x: bx, y: 1.86, z: bz, ry: ang });
  }
  // Stern saloon framing & entry door surround
  for (const sx of [-2.76, -1.0, 1.0, 2.76]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.14, 0.90, 0.12), 0xeeece6, { x: sx, y: 1.86, z: -11.5 });
  }
  pushPart(opaqueParts, new THREE.BoxGeometry(1.15, 1.12, 0.10), 0x2a4561, { x: 0, y: 1.72, z: -11.54 });

  // Aft companionway stairs descending from upper deck (z=-11.5) to stern terrace (z=-13.8)
  const stairSteps = isLite ? 4 : 6;
  for (let i = 0; i < stairSteps; i++) {
    const f = (i + 0.5) / stairSteps;
    pushPart(opaqueParts, new THREE.BoxGeometry(1.15, 0.10, 0.36), 0x9b744f, {
      x: 1.55,
      y: 2.38 - f * 1.24,
      z: -11.55 - f * 2.1,
    });
  }
  for (const sx of [0.95, 2.15]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.06, 0.08, 2.55), 0xe6e4de, {
      x: sx,
      y: 2.30,
      z: -12.6,
      rx: 0.53,
    });
  }

  // 3. Upper deck perimeter safety railings (y = 2.44 -> 3.22 m)
  const railPosts = [];
  for (let z = -11.2; z <= 9.6; z += isLite ? 3.2 : 2.3) {
    railPosts.push([-2.84, z], [2.84, z]);
  }
  railPosts.push([-2.84, 9.8], [2.84, 9.8], [-2.05, 11.45], [2.05, 11.45], [-0.95, 11.98], [0.95, 11.98]);
  railPosts.push([-2.84, -11.35], [-1.5, -11.35], [-0.2, -11.35], [0.85, -11.35], [2.84, -11.35]);
  for (const [px, pz] of railPosts) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.06, 0.78, 0.06), 0xd8dce0, { x: px, y: 2.83, z: pz });
  }
  // Side horizontal rails (top teak-capped, two slim metal mid-rails)
  for (const side of [-1, 1]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.09, 0.06, 21.3), 0x8f6641, { x: side * 2.84, y: 3.22, z: -0.75 });
    pushPart(opaqueParts, new THREE.BoxGeometry(0.04, 0.04, 21.3), 0xd8dce0, { x: side * 2.84, y: 2.94, z: -0.75 });
    pushPart(opaqueParts, new THREE.BoxGeometry(0.04, 0.04, 21.3), 0xd8dce0, { x: side * 2.84, y: 2.68, z: -0.75 });
  }
  // Stern upper-deck rail (leaving gap at x=0.95..2.15 for companionway stairs)
  for (const [x0, x1] of [[-2.84, 0.90], [2.20, 2.84]]) {
    const cx = (x0 + x1) * 0.5;
    const len = x1 - x0;
    pushPart(opaqueParts, new THREE.BoxGeometry(len, 0.06, 0.09), 0x8f6641, { x: cx, y: 3.22, z: -11.35 });
    pushPart(opaqueParts, new THREE.BoxGeometry(len, 0.04, 0.04), 0xd8dce0, { x: cx, y: 2.94, z: -11.35 });
    pushPart(opaqueParts, new THREE.BoxGeometry(len, 0.04, 0.04), 0xd8dce0, { x: cx, y: 2.68, z: -11.35 });
  }
  // Bow upper-deck railing segments wrapping ahead of wheelhouse
  const bowSegs = [
    [[-2.84, 9.8], [-2.05, 11.45]],
    [[-2.05, 11.45], [-0.95, 11.98]],
    [[-0.95, 11.98], [0.95, 11.98]],
    [[0.95, 11.98], [2.05, 11.45]],
    [[2.05, 11.45], [2.84, 9.8]],
  ];
  for (const [[x0, z0], [x1, z1]] of bowSegs) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const ry = Math.atan2(dx, dz);
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    pushPart(opaqueParts, new THREE.BoxGeometry(0.08, 0.06, len), 0x8f6641, { x: cx, y: 3.22, z: cz, ry });
    pushPart(opaqueParts, new THREE.BoxGeometry(0.04, 0.04, len), 0xd8dce0, { x: cx, y: 2.94, z: cz, ry });
    pushPart(opaqueParts, new THREE.BoxGeometry(0.04, 0.04, len), 0xd8dce0, { x: cx, y: 2.68, z: cz, ry });
  }

  // 4. Paired rows of open-top sightseeing benches (central aisle 1.1 m wide)
  const benchRows = isLite ? [-9.0, -5.8, -2.6, 0.6, 3.8] : [-9.4, -7.2, -5.0, -2.8, -0.6, 1.6, 3.8];
  for (const bz of benchRows) {
    for (const side of [-1, 1]) {
      const bx = side * 1.50;
      pushPart(opaqueParts, new THREE.BoxGeometry(1.88, 0.07, 0.48), 0x2c4a6b, { x: bx, y: 2.74, z: bz });
      pushPart(opaqueParts, new THREE.BoxGeometry(1.88, 0.36, 0.07), 0xf0ede6, { x: bx, y: 2.94, z: bz - 0.22, rx: -0.14 });
      pushPart(opaqueParts, new THREE.BoxGeometry(1.76, 0.05, 0.05), 0x223c59, { x: bx, y: 3.12, z: bz - 0.25 });
      for (const lx of [-0.75, 0.75]) {
        pushPart(opaqueParts, new THREE.BoxGeometry(0.08, 0.30, 0.38), 0x3b444e, { x: bx + lx, y: 2.57, z: bz });
      }
    }
  }

  // 5. Compact forward wheelhouse (max height 3.66 m local -> world 4.34 m, well under every bridge)
  pushPart(opaqueParts, new THREE.BoxGeometry(2.36, 0.48, 2.95), 0xf4f1ea, { x: 0, y: 2.66, z: 8.35 });
  pushPart(opaqueParts, new THREE.BoxGeometry(2.40, 0.12, 3.00), 0x223c59, { x: 0, y: 2.48, z: 8.35 });
  // Corner mullions around wheelhouse glazing
  for (const [mx, mz] of [[-1.12, 9.65], [1.12, 9.65], [-1.12, 7.05], [1.12, 7.05], [-1.12, 8.35], [1.12, 8.35], [0, 9.72]]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.10, 0.56, 0.10), 0xeeece6, { x: mx, y: 3.14, z: mz });
  }
  pushPart(opaqueParts, new THREE.BoxGeometry(2.58, 0.11, 3.25), 0xf4f1ea, { x: 0, y: 3.43, z: 8.38 });
  pushPart(opaqueParts, new THREE.CylinderGeometry(0.16, 0.20, 0.18, 8), 0xd8dce0, { x: 0, y: 3.57, z: 8.45 });

  // 6. Angled stainless stern flagstaff (top y = 3.55 m local -> world 4.23 m)
  pushPart(opaqueParts, new THREE.CylinderGeometry(0.04, 0.055, 2.55, 6), 0xd0d6dc, { x: 0, y: 2.34, z: -15.55, rx: -0.28 });

  // Bow floodlamp housings
  for (const side of [-1, 1]) {
    pushPart(opaqueParts, new THREE.BoxGeometry(0.32, 0.22, 0.28), 0x2e353d, { x: side * 2.0, y: 2.26, z: 10.95, ry: side * 0.45 });
  }

  const opaqueGeo = mergeGeometries(opaqueParts, false);
  opaqueParts.forEach((p) => p.dispose());
  const opaqueMesh = new THREE.Mesh(
    opaqueGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.14 })
  );
  opaqueMesh.name = 'SeineBoatHull';
  opaqueMesh.castShadow = true;
  opaqueMesh.receiveShadow = true;
  g.add(opaqueMesh);

  // 7. Panoramic saloon & wheelhouse glazing (1 draw call, warm glow at night)
  const glassTex = createBoatGlassTextures();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: glassTex.map,
    emissive: 0xffd990,
    emissiveMap: glassTex.emissiveMap,
    emissiveIntensity: 0.12,
    roughness: 0.16,
    metalness: 0.35,
  });
  nightMats.push(glassMat);

  const glassParts = [];
  const salGlassShape = new THREE.Shape();
  salGlassShape.moveTo(-2.71, -11.40);
  salGlassShape.lineTo(2.71, -11.40);
  salGlassShape.lineTo(2.71, 9.55);
  salGlassShape.quadraticCurveTo(2.71, 11.28, 1.35, 11.92);
  salGlassShape.lineTo(-1.35, 11.92);
  salGlassShape.quadraticCurveTo(-2.71, 11.28, -2.71, 9.55);
  salGlassShape.closePath();
  const salGlass = extrudeXZ(salGlassShape, 0.88, 1.42, 8);
  glassParts.push(salGlass.index ? salGlass.toNonIndexed() : salGlass);
  const cabGlass = new THREE.BoxGeometry(2.24, 0.50, 2.74);
  cabGlass.translate(0, 3.13, 8.35);
  glassParts.push(cabGlass.index ? cabGlass.toNonIndexed() : cabGlass);
  // Ensure clean box-projected UVs across side walls for crisp bay repetition
  for (const gp of glassParts) {
    const pos = gp.attributes.position;
    const uv = gp.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const isWheelhouse = py > 2.6;
      if (isWheelhouse) {
        uv.setXY(i, (pz - 7.0) * 0.25 + (px + 1.1) * 0.15, (py - 2.88) / 0.50);
      } else {
        uv.setXY(i, (pz + 11.4) / 14.0 + Math.abs(px) * 0.04, (py - 1.42) / 0.88);
      }
    }
  }
  const glassMesh = new THREE.Mesh(mergeGeometries(glassParts, false), glassMat);
  glassParts.forEach((p) => p.dispose());
  glassMesh.name = 'SeineBoatGlass';
  g.add(glassMesh);

  // 8. Seated passengers on the open upper deck (16 desktop / 8 lite, 1 draw call)
  const paxParts = [];
  const seatSlots = isLite
    ? [
        [-1.85, 3.8, 0.2], [1.15, 0.6, -0.1], [-1.15, 0.6, 0.15],
        [1.85, -2.6, -0.18], [-1.85, -2.6, 0.1], [1.15, -5.8, -0.12],
        [-1.15, -5.8, 0.22], [1.85, -9.0, -0.1],
      ]
    : [
        [-1.85, 3.8, 0.22], [-1.12, 3.8, 0.08], [1.75, 3.8, -0.16],
        [1.15, 1.6, -0.12], [-1.50, 1.6, 0.18],
        [-1.88, -0.6, 0.24], [-1.15, -0.6, -0.05], [1.85, -0.6, -0.20],
        [1.12, -2.8, 0.06], [-1.82, -2.8, 0.16], [1.82, -2.8, -0.14],
        [-1.20, -5.0, 0.12], [1.55, -5.0, -0.18],
        [-1.85, -7.2, 0.20], [1.18, -7.2, -0.08], [1.80, -9.4, -0.22],
      ];
  seatSlots.forEach(([px, pz, rot], i) => addSeatedPassenger(paxParts, px, 2.75, pz, rot, i + 3, isLite));
  const paxMesh = new THREE.Mesh(
    mergeGeometries(paxParts, false),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })
  );
  paxParts.forEach((p) => p.dispose());
  paxMesh.name = 'SeineBoatPassengers';
  paxMesh.castShadow = true;
  g.add(paxMesh);

  // 9. French Tricolore flag at the stern (gentle sinusoidal wave when moving)
  // Not indexed, so each stripe keeps its own colour up to a sharp edge
  const flagGeo = new THREE.PlaneGeometry(1.75, 1.12, 6, 1).toNonIndexed();
  // Shift so leading edge (x = 0) attaches to the angled flagstaff and flies aft (-Z)
  flagGeo.translate(0.875, 0, 0);
  flagGeo.rotateY(Math.PI / 2); // +X -> -Z so the flag trails behind the boat
  const flagPos = flagGeo.attributes.position;
  const flagBaseX = new Float32Array(flagPos.count);
  const flagCols = new Float32Array(flagPos.count * 3);
  const cBlue = new THREE.Color(0x002395);
  const cWhite = new THREE.Color(0xffffff);
  const cRed = new THREE.Color(0xed2939);
  for (let i = 0; i < flagPos.count; i++) {
    const fz = -flagPos.getZ(i); // 0 at staff -> 1.75 at fly edge
    const u = fz / 1.75;
    flagBaseX[i] = flagPos.getX(i) + 0.14 * u;
    flagPos.setX(i, flagBaseX[i]);
    const stripe = Math.floor(i / 12); // 2 columns of 2 triangles each
    const col = stripe === 0 ? cBlue : stripe === 1 ? cWhite : cRed;
    flagCols[i * 3] = col.r;
    flagCols[i * 3 + 1] = col.g;
    flagCols[i * 3 + 2] = col.b;
  }
  flagGeo.computeVertexNormals();
  flagGeo.setAttribute('color', new THREE.BufferAttribute(flagCols, 3));
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide })
  );
  flagMesh.name = 'SeineBoatFlag';
  flagMesh.position.set(0, 2.94, -15.86);
  g.add(flagMesh);

  // 10. Small bow floodlamp lenses & port/starboard/stern nav lights (1 draw call)
  const navParts = [];
  pushPart(navParts, new THREE.SphereGeometry(0.11, 6, 4), 0xff4433, { x: 2.92, y: 2.38, z: 9.8 });  // port (left facing +Z) red
  pushPart(navParts, new THREE.SphereGeometry(0.11, 6, 4), 0x33dd66, { x: -2.92, y: 2.38, z: 9.8 }); // starboard (right facing +Z) green
  pushPart(navParts, new THREE.SphereGeometry(0.09, 6, 4), 0xfff8e4, { x: 0, y: 3.63, z: 8.45 });     // masthead white
  for (const side of [-1, 1]) {
    pushPart(navParts, new THREE.BoxGeometry(0.24, 0.16, 0.08), 0xfff4d4, { x: side * 2.08, y: 2.26, z: 11.08, ry: side * 0.45 });
  }
  const navMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const navMesh = new THREE.Mesh(mergeGeometries(navParts, false), navMat);
  navParts.forEach((p) => p.dispose());
  navMesh.name = 'SeineBoatNavLights';
  g.add(navMesh);

  // 11. Real night-only soft quayside SpotLights positioned outside the bow rail and aimed outward/up
  const spotLights = [];
  for (const side of [-1, 1]) {
    const sl = new THREE.SpotLight(0xffe0a0, 0, 140, 0.74, 1.0, 0.85);
    sl.castShadow = false;
    sl.position.set(side * 3.35, 2.35, 12.2);
    sl.target.position.set(side * 58, 6.5, 42);
    g.add(sl, sl.target);
    spotLights.push(sl);
  }

  // Soft edge-free additive haze matching the SpotLights at night only
  const nightGlow = createSoftBoatNightGlow();
  g.add(nightGlow.mesh);

  // 12. Soft curving Kelvin wake behind the stern
  const wake = createBoatWake();
  g.add(wake.mesh);

  let flagPhase = 0;
  let wakePhase = 0;
  let wakeStrength = 0;

  function update(dt, moving, nightFactor, curvature = 0) {
    // Soft night floodlights + edge-free glow haze (completely off by day)
    const nightOn = nightFactor > 0.02;
    const spotInt = nightOn ? Math.pow(nightFactor, 1.5) * 44 : 0;
    for (let i = 0; i < spotLights.length; i++) {
      spotLights[i].intensity = spotInt;
    }
    nightGlow.mesh.visible = nightOn;
    nightGlow.uniforms.uAlpha.value = nightOn ? Math.pow(nightFactor, 1.6) * 0.085 : 0;

    // Wake fades smoothly down to zero when stopped (or starts at 0 under Reduce Motion)
    const targetStrength = moving ? 1.0 : 0.0;
    if (dt <= 0) wakeStrength = targetStrength;
    else wakeStrength += (targetStrength - wakeStrength) * Math.min(1, dt * 3.5);
    if (moving) wakePhase += dt * 2.8;
    wake.uniforms.uPhase.value = wakePhase;
    wake.uniforms.uStrength.value = wakeStrength;
    wake.uniforms.uCurve.value = curvature;
    wake.uniforms.uNight.value = nightFactor;
    wake.mesh.visible = wakeStrength > 0.01;

    // Gentle French flag ripple only when moving
    if (moving && dt > 0) {
      flagPhase += dt * 4.5;
      for (let i = 0; i < flagPos.count; i++) {
        const u = -flagPos.getZ(i) / 1.75;
        flagPos.setX(i, flagBaseX[i] + Math.sin(flagPhase - u * 4.2) * 0.11 * u);
      }
      flagPos.needsUpdate = true;
    }
  }

  return { group: g, update };
}

// ---- Métro Line 6: 5-car articulated refurbished MP 89 CC on rubber tyres ----
// Real MP 73 fleet was withdrawn from Line 6 on 8 July 2026 (last run train 6545).
// MP 89 CC (S+N+N+N+S, 75 m real / 72.2 m here to fit PLATFORM = 74 m with 0.9 m clearance per end).
const METRO_CAR_PITCH = 14.3;
export const METRO_HALF_TRAIN = 36.1;
const METRO_BOGIE_Z = 4.4;

function addMetroBogie(parts, bogieZ, lowDetail) {
  const seg = lowDetail ? 6 : 8;
  // Dark steel bogie frame & bolster
  pushPart(parts, new THREE.BoxGeometry(1.66, 0.24, 2.30), 0x262b30, { x: 0, y: 0.50, z: bogieZ });
  for (const side of [-1, 1]) {
    pushPart(parts, new THREE.BoxGeometry(0.14, 0.22, 2.60), 0x353b42, { x: side * 0.78, y: 0.44, z: bogieZ });
    // Two thick matte-black rubber tyres per side + metallic hubs
    for (const wz of [-0.90, 0.90]) {
      pushPart(parts, new THREE.CylinderGeometry(0.41, 0.41, 0.26, seg), 0x16181b, {
        x: side * 0.96, y: 0.42, z: bogieZ + wz, rz: Math.PI / 2,
      });
      pushPart(parts, new THREE.CylinderGeometry(0.19, 0.19, 0.28, seg), 0x8a929b, {
        x: side * 0.96, y: 0.42, z: bogieZ + wz, rz: Math.PI / 2,
      });
    }
    // Horizontal rubber guide wheels at bogie corners (characteristic of Paris rubber-tyre bogies)
    if (!lowDetail) {
      for (const gz of [-1.24, 1.24]) {
        pushPart(parts, new THREE.CylinderGeometry(0.16, 0.16, 0.08, 6), 0x1e2226, {
          x: side * 1.04, y: 0.26, z: bogieZ + gz,
        });
      }
    }
  }
}

function buildMetroCarGeometry(isEnd, isLite) {
  const bodyParts = [];
  const winParts = [];
  const zBack = -6.7;
  const zFront = isEnd ? 6.5 : 6.7;
  const bodyLen = zFront - zBack;
  const bodyMidZ = (zBack + zFront) * 0.5;

  // Refurbished IDFM Line 6 livery colours
  const cWhite = 0xf0f2f4;
  const cSilver = 0xb2bac2;
  const cBlue = 0x44b0e6;
  const cBand = 0x1d2228;
  const cRoof = 0x3e454d;
  const cRoofPod = 0x525a63;
  const cCab = 0x171c22;
  const cLine6 = 0x6eca97;

  // Lower chassis beam & recessed centre skirt between bogies (keeps tyres clearly visible)
  pushPart(bodyParts, new THREE.BoxGeometry(1.94, 0.28, bodyLen - 0.1), 0x262b30, { x: 0, y: 0.78, z: bodyMidZ });
  pushPart(bodyParts, new THREE.BoxGeometry(2.44, 0.26, 6.2), cSilver, { x: 0, y: 0.85, z: -0.1 });
  // Main metallic silver lower side skirt above wheel wells
  pushPart(bodyParts, new THREE.BoxGeometry(2.46, 0.76, bodyLen), cSilver, { x: 0, y: 1.36, z: bodyMidZ });
  // White upper side hull & anthracite window band core
  pushPart(bodyParts, new THREE.BoxGeometry(2.46, 1.02, bodyLen), cBand, { x: 0, y: 2.25, z: bodyMidZ });
  pushPart(bodyParts, new THREE.BoxGeometry(2.46, 0.50, bodyLen), cWhite, { x: 0, y: 3.01, z: bodyMidZ });
  // IDFM sky-blue horizontal roof cantrail stripe
  for (const side of [-1, 1]) {
    pushPart(bodyParts, new THREE.BoxGeometry(0.03, 0.16, bodyLen + 0.02), cBlue, { x: side * 1.24, y: 3.16, z: bodyMidZ });
    // Thin white lower sill pinstripe
    pushPart(bodyParts, new THREE.BoxGeometry(0.025, 0.08, bodyLen + 0.02), cWhite, { x: side * 1.24, y: 1.73, z: bodyMidZ });
  }
  // White end bulkheads
  pushPart(bodyParts, new THREE.BoxGeometry(2.42, 2.22, 0.08), cSilver, { x: 0, y: 2.15, z: zBack });
  if (!isEnd) pushPart(bodyParts, new THREE.BoxGeometry(2.42, 2.22, 0.08), cSilver, { x: 0, y: 2.15, z: zFront });

  // Slightly arched charcoal roof + low HVAC/equipment pods (max y = 3.60 m, well below station canopies at 4.42 m)
  pushPart(bodyParts, new THREE.BoxGeometry(2.38, 0.14, bodyLen + 0.04), cRoof, { x: 0, y: 3.33, z: bodyMidZ });
  pushPart(bodyParts, new THREE.BoxGeometry(1.96, 0.09, bodyLen - 0.3), cRoof, { x: 0, y: 3.43, z: bodyMidZ });
  for (const pz of isEnd ? [-3.4, 2.0] : [-3.8, 0, 3.8]) {
    pushPart(bodyParts, new THREE.BoxGeometry(1.32, 0.13, 2.1), cRoofPod, { x: 0, y: 3.53, z: pz });
  }

  // 3 pairs of double sliding doors per side (white leaves, vertical seam, slim blue ticks, door panes)
  const doorZs = isEnd ? [-4.2, 0.0, 4.0] : [-4.2, 0.0, 4.2];
  for (const side of [-1, 1]) {
    const sx = side * 1.245;
    for (const dz of doorZs) {
      pushPart(bodyParts, new THREE.BoxGeometry(0.04, 1.98, 1.38), cWhite, { x: sx, y: 2.01, z: dz });
      pushPart(bodyParts, new THREE.BoxGeometry(0.05, 1.96, 0.04), 0x808892, { x: side * 1.252, y: 2.01, z: dz });
      // Thin vertical IDFM sky-blue door-edge stripes
      for (const ds of [-0.66, 0.66]) {
        pushPart(bodyParts, new THREE.BoxGeometry(0.05, 1.96, 0.08), cBlue, { x: side * 1.250, y: 2.01, z: dz + ds });
      }
      // Twin recessed door window panes
      for (const dw of [-0.34, 0.34]) {
        pushPart(winParts, new THREE.BoxGeometry(0.03, 0.72, 0.44), 0xffffff, { x: side * 1.262, y: 2.26, z: dz + dw });
      }
    }
    // Distinct separated side passenger windows between doors and near ends
    const sideWins = isEnd
      ? [[-5.78, 1.04], [-2.1, 1.88], [2.0, 1.72], [5.48, 0.86]]
      : [[-5.78, 1.04], [-2.1, 1.88], [2.1, 1.88], [5.78, 1.04]];
    for (const [wz, ww] of sideWins) {
      pushPart(winParts, new THREE.BoxGeometry(0.03, 0.82, ww), 0xffffff, { x: side * 1.248, y: 2.25, z: wz });
    }
  }

  // Roger Tallon raked black driver's cab front on S end cars (spans z = +6.5 -> +7.48)
  if (isEnd) {
    // Side transition cheeks (white/silver)
    pushPart(bodyParts, new THREE.BoxGeometry(2.44, 1.04, 0.66), cSilver, { x: 0, y: 1.50, z: 6.80 });
    pushPart(bodyParts, new THREE.BoxGeometry(2.44, 0.46, 0.46), cWhite, { x: 0, y: 3.03, z: 6.70 });
    // Lower dark bumper & Scharfenberg coupler
    pushPart(bodyParts, new THREE.BoxGeometry(2.38, 0.40, 0.56), cCab, { x: 0, y: 0.96, z: 6.96 });
    pushPart(bodyParts, new THREE.BoxGeometry(0.56, 0.24, 0.56), 0x3b4148, { x: 0, y: 0.78, z: 7.36 });
    pushPart(bodyParts, new THREE.CylinderGeometry(0.11, 0.11, 0.30, 6), 0x4f565e, { x: 0, y: 0.78, z: 7.52, rx: Math.PI / 2 });
    // Glossy black raked cab mask + angled panoramic windscreen frame
    pushPart(bodyParts, new THREE.BoxGeometry(2.28, 2.02, 0.44), cCab, { x: 0, y: 2.06, z: 7.00, rx: -0.14 });
    pushPart(bodyParts, new THREE.BoxGeometry(2.28, 0.34, 0.50), cCab, { x: 0, y: 3.16, z: 6.88, rx: 0.22 });
    // Mint-green Line 6 destination & route bar across brow + nose accent
    pushPart(bodyParts, new THREE.BoxGeometry(1.76, 0.15, 0.08), cLine6, { x: 0, y: 3.07, z: 7.15, rx: 0.22 });
    pushPart(bodyParts, new THREE.BoxGeometry(2.26, 0.09, 0.08), cLine6, { x: 0, y: 1.15, z: 7.36 });
    // IDFM sky-blue corner trim strips framing cab face
    for (const side of [-1, 1]) {
      pushPart(bodyParts, new THREE.BoxGeometry(0.11, 1.48, 0.42), cBlue, { x: side * 1.18, y: 2.48, z: 6.72 });
      pushPart(bodyParts, new THREE.BoxGeometry(0.24, 0.22, 0.10), 0x2a3038, { x: side * 0.82, y: 1.38, z: 7.30 });
    }
    // Dark tinted cab windscreen (stays unlit at night so headlights/taillights read cleanly)
    pushPart(bodyParts, new THREE.BoxGeometry(1.94, 0.88, 0.05), 0x243647, { x: 0, y: 2.34, z: 7.20, rx: -0.14 });
    // Driver side cab window
    for (const side of [-1, 1]) {
      pushPart(bodyParts, new THREE.BoxGeometry(0.03, 0.72, 0.52), 0x243647, { x: side * 1.248, y: 2.32, z: 6.32 });
    }
  }

  // Rubber-tyred CL449 bogies (2 per car at z = +/-4.4 m)
  addMetroBogie(bodyParts, -METRO_BOGIE_Z, isLite);
  addMetroBogie(bodyParts, METRO_BOGIE_Z, isLite);

  const bodyGeo = mergeGeometries(bodyParts, false);
  bodyParts.forEach((p) => p.dispose());
  const winGeo = mergeGeometries(winParts, false);
  winParts.forEach((p) => p.dispose());
  return { bodyGeo, winGeo };
}

function buildGangwayGeo(isLite) {
  const parts = [];
  if (isLite) {
    pushPart(parts, new THREE.BoxGeometry(1.88, 2.38, 1.24), 0x2a3038, { x: 0, y: 2.12, z: 0 });
  } else {
    pushPart(parts, new THREE.BoxGeometry(1.82, 2.32, 1.32), 0x22272e, { x: 0, y: 2.12, z: 0 });
    for (const gz of [-0.38, 0, 0.38]) {
      pushPart(parts, new THREE.BoxGeometry(1.96, 2.42, 0.22), 0x323942, { x: 0, y: 2.12, z: gz });
    }
  }
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return geo;
}

/**
 * Builds the 5-car articulated refurbished MP 89 CC Métro Line 6 trainset (72.2 m nose-to-nose,
 * fits PLATFORM = 74 m). Keeps one parent Group (`MetroLine6Train`) centered on the train for
 * follow cameras & ride motors while articulating every car and bellows around viaduct curves.
 */
export function createMetro6Train(nightMats, isLite = false) {
  const g = new THREE.Group();
  g.name = 'MetroLine6Train';

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.16 });
  const midWinMat = new THREE.MeshStandardMaterial({
    color: 0x223344,
    emissive: 0xffdfa0,
    emissiveIntensity: 0.12,
    roughness: 0.18,
    metalness: 0.35,
  });
  const endWinMat = midWinMat.clone();
  nightMats.push(midWinMat, endWinMat);

  const mid = buildMetroCarGeometry(false, isLite);
  const end = buildMetroCarGeometry(true, isLite);
  const gangGeo = buildGangwayGeo(isLite);
  const gangMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.08 });

  const midBodies = new THREE.InstancedMesh(mid.bodyGeo, bodyMat, 3);
  midBodies.name = 'MetroMidBodies';
  const midWins = new THREE.InstancedMesh(mid.winGeo, midWinMat, 3);
  midWins.name = 'MetroMidWindows';
  const endBodies = new THREE.InstancedMesh(end.bodyGeo, bodyMat, 2);
  endBodies.name = 'MetroEndBodies';
  const endWins = new THREE.InstancedMesh(end.winGeo, endWinMat, 2);
  endWins.name = 'MetroEndWindows';
  const gangways = new THREE.InstancedMesh(gangGeo, gangMat, 4);
  gangways.name = 'MetroGangways';

  // Paired cab headlight / tail light lenses (2 separate materials so ends swap cleanly on reversal)
  const lensParts = [];
  for (const side of [-1, 1]) {
    pushPart(lensParts, new THREE.BoxGeometry(0.22, 0.16, 0.08), 0xffffff, { x: side * 0.82, y: 1.38, z: 7.35 });
  }
  const lensGeo = mergeGeometries(lensParts, false);
  lensParts.forEach((p) => p.dispose());
  lensGeo.deleteAttribute('color');

  const cabAMat = new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xff1e1e, emissiveIntensity: 2.0, roughness: 0.2 });
  const cabBMat = new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xfff2cc, emissiveIntensity: 2.2, roughness: 0.2 });
  const cabALights = new THREE.Mesh(lensGeo, cabAMat);
  cabALights.name = 'MetroCabALights';
  const cabBLights = new THREE.Mesh(lensGeo, cabBMat);
  cabBLights.name = 'MetroCabBLights';

  for (const mesh of [midBodies, midWins, endBodies, endWins, gangways, cabALights, cabBLights]) {
    mesh.frustumCulled = false;
    mesh.castShadow = mesh === midBodies || mesh === endBodies;
    mesh.receiveShadow = mesh === midBodies || mesh === endBodies;
    g.add(mesh);
  }

  // Preallocated scratch math (zero allocations per frame)
  const UP = new THREE.Vector3(0, 1, 0);
  const pRear = new THREE.Vector3();
  const pFront = new THREE.Vector3();
  const pCenter = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const vFwd = new THREE.Vector3();
  const vRight = new THREE.Vector3();
  const vUp = new THREE.Vector3();
  const mBasis = new THREE.Matrix4();
  const qInvParent = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const vLocal = new THREE.Vector3();
  const mInst = new THREE.Matrix4();
  const vScale1 = new THREE.Vector3(1, 1, 1);

  const carWorldPos = Array.from({ length: 5 }, () => new THREE.Vector3());
  const carDirS = Array.from({ length: 5 }, () => new THREE.Vector3());
  const carWorldQuat = Array.from({ length: 5 }, () => new THREE.Quaternion());
  const pEndA = new THREE.Vector3();
  const pEndB = new THREE.Vector3();

  function setDirection(dir) {
    // dir >= 0 travels toward +S (Car 4 / cabB leads); dir < 0 toward -S (Car 0 / cabA leads)
    const aLeads = dir < 0;
    cabAMat.color.setHex(aLeads ? 0xfff8e6 : 0xff2b2b);
    cabAMat.emissive.setHex(aLeads ? 0xfff2cc : 0xff1e1e);
    cabAMat.emissiveIntensity = aLeads ? 2.2 : 2.0;
    cabBMat.color.setHex(aLeads ? 0xff2b2b : 0xfff8e6);
    cabBMat.emissive.setHex(aLeads ? 0xff1e1e : 0xfff2cc);
    cabBMat.emissiveIntensity = aLeads ? 2.0 : 2.2;
  }

  function updatePose(metroPath, metroS, metroDir) {
    const total = metroPath.length;
    const tCenter = THREE.MathUtils.clamp(metroS / total, 0, 1);
    metroPath.getSegmentHeadingAt(tCenter, metroDir, pCenter, pNext);
    g.position.copy(pCenter);
    g.lookAt(pNext);
    qInvParent.copy(g.quaternion).invert();

    for (let c = 0; c < 5; c++) {
      const carS = metroS + (c - 2) * METRO_CAR_PITCH;
      const tRear = THREE.MathUtils.clamp((carS - METRO_BOGIE_Z) / total, 0, 1);
      const tFront = THREE.MathUtils.clamp((carS + METRO_BOGIE_Z) / total, 0, 1);
      metroPath.getPointAt(tRear, pRear);
      metroPath.getPointAt(tFront, pFront);

      carWorldPos[c].addVectors(pRear, pFront).multiplyScalar(0.5);
      carDirS[c].subVectors(pFront, pRear).normalize();

      // Car 0's cab faces -S; Cars 1..4 face +S
      if (c === 0) vFwd.copy(carDirS[c]).negate();
      else vFwd.copy(carDirS[c]);
      vRight.crossVectors(UP, vFwd).normalize();
      vUp.crossVectors(vFwd, vRight).normalize();
      mBasis.makeBasis(vRight, vUp, vFwd);
      carWorldQuat[c].setFromRotationMatrix(mBasis);

      vLocal.subVectors(carWorldPos[c], g.position).applyQuaternion(qInvParent);
      qLocal.multiplyQuaternions(qInvParent, carWorldQuat[c]);
      mInst.compose(vLocal, qLocal, vScale1);

      if (c === 0) {
        endBodies.setMatrixAt(0, mInst);
        endWins.setMatrixAt(0, mInst);
        cabALights.position.copy(vLocal);
        cabALights.quaternion.copy(qLocal);
      } else if (c === 4) {
        endBodies.setMatrixAt(1, mInst);
        endWins.setMatrixAt(1, mInst);
        cabBLights.position.copy(vLocal);
        cabBLights.quaternion.copy(qLocal);
      } else {
        midBodies.setMatrixAt(c - 1, mInst);
        midWins.setMatrixAt(c - 1, mInst);
      }
    }

    // Articulated bellows bridging adjacent car inner ends (zero daylight gap on curves)
    for (let i = 0; i < 4; i++) {
      pEndA.copy(carWorldPos[i]).addScaledVector(carDirS[i], 6.65);
      pEndB.copy(carWorldPos[i + 1]).addScaledVector(carDirS[i + 1], -6.65);
      vFwd.subVectors(pEndB, pEndA).normalize();
      vRight.crossVectors(UP, vFwd).normalize();
      vUp.crossVectors(vFwd, vRight).normalize();
      mBasis.makeBasis(vRight, vUp, vFwd);
      qLocal.setFromRotationMatrix(mBasis);
      qLocal.premultiply(qInvParent);
      vLocal.addVectors(pEndA, pEndB).multiplyScalar(0.5).sub(g.position).applyQuaternion(qInvParent);
      mInst.compose(vLocal, qLocal, vScale1);
      gangways.setMatrixAt(i, mInst);
    }

    midBodies.instanceMatrix.needsUpdate = true;
    midWins.instanceMatrix.needsUpdate = true;
    endBodies.instanceMatrix.needsUpdate = true;
    endWins.instanceMatrix.needsUpdate = true;
    gangways.instanceMatrix.needsUpdate = true;
  }

  return { group: g, updatePose, setDirection };
}
