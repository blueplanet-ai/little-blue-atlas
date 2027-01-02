import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';
import { isLite } from './device.js';
import { towerStyle, PATTERN } from './tower_styles.js';

/**
 * Exclusions for hero landmarks built in js/landmarks/*.js.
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

// Approximate wall tones of each painted sheet, used for cornices, plant bands and shopfronts
const WALL_TONES = [
  [0.42, 0.50, 0.57], // 0: CBD curtain glass fallback
  [0.78, 0.75, 0.70], // 1: concrete/steel commercial
  [0.78, 0.65, 0.45], // 2: The Rocks sandstone/brick
  [0.85, 0.82, 0.76], // 3: Kirribilli / Millers Point terraces
  [0.49, 0.36, 0.26], // 4: timber wharf shed
].map((c) => new THREE.Vector3(...c));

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

function seeded(a, b, c = 0) {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123;
  return v - Math.floor(v);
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

// Walls closer together than this, facing the same way, count as one wall
const SHARED_WALL = 0.2;
// Corners closer to a taller shape's wall than this are moved onto it
const SNAP_TO_WALL = 0.45;

/**
 * The stretches [t0, t1] of the wall p -> q that stand inside ring, or on one of its walls that faces the same way.
 * A third value says whether it is on a wall. Both rings run in the same direction. A wall that only touches from outside (a party wall) is not covered.
 */
function coveredStretches(p, q, ring) {
  const dx = q[0] - p[0], dz = q[1] - p[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-3) return [];
  const ux = dx / len, uz = dz / len;
  const cuts = [0, len];
  const same = [];
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const el = Math.hypot(ex, ez);
    if (el < 1e-3) continue;
    const ta = (a[0] - p[0]) * ux + (a[1] - p[1]) * uz, sa = (a[1] - p[1]) * ux - (a[0] - p[0]) * uz;
    const tb = (b[0] - p[0]) * ux + (b[1] - p[1]) * uz, sb = (b[1] - p[1]) * ux - (b[0] - p[0]) * uz;
    if (sa > 0 !== sb > 0) cuts.push(ta + ((tb - ta) * sa) / (sa - sb));
    if ((ex * ux + ez * uz) / el > 0.98 && tb > 0 && ta < len) {
      same.push([ta, sa, tb, sb]);
      cuts.push(ta, tb);
    }
  }
  const ts = cuts.filter((t) => t >= 0 && t <= len).sort((m, n) => m - n);
  const out = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1] - ts[k] < 0.02) continue;
    const t = (ts[k] + ts[k + 1]) * 0.5;
    const onWall = same.some(([ta, sa, tb, sb]) => t >= ta && t <= tb && Math.abs(sa + ((sb - sa) * (t - ta)) / (tb - ta)) < SHARED_WALL);
    if (!onWall && !pointInPoly2D(p[0] + ux * t, p[1] + uz * t, ring)) continue;
    const last = out[out.length - 1];
    if (last && last[2] === onWall && ts[k] - last[1] < 0.03) last[1] = ts[k + 1];
    else out.push([ts[k], ts[k + 1], onWall]);
  }
  return out;
}

/** Moves corners that stand almost on a wall of ring onto that wall, so no sliver of roof sticks out. */
function snapToWalls(pts, ring) {
  return pts.map(([x, z]) => {
    let best = SNAP_TO_WALL, to = [x, z];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const ex = b[0] - a[0], ez = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
      const d = Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z);
      if (d < best) { best = d; to = [a[0] + ex * t, a[1] + ez * t]; }
    }
    return to;
  });
}

/** Share of a ring's outline that lies in or on another ring. */
function coveredShare(ring, other) {
  let all = 0, covered = 0;
  for (let j = 0; j < ring.length; j++) {
    const p = ring[j], q = ring[(j + 1) % ring.length];
    all += Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const [t0, t1] of coveredStretches(p, q, other)) covered += t1 - t0;
  }
  return all > 0 ? covered / all : 0;
}

/**
 * What is left of a wall (len wide, y0 to y1) after taking away the hidden rectangles { t0, t1, y0, y1 }.
 * Returns [t0, t1, y0, y1] pieces.
 */
function visiblePieces(len, y0, y1, hidden) {
  if (!hidden.length) return [[0, len, y0, y1]];
  const ts = [0, len];
  for (const h of hidden) ts.push(Math.max(0, h.t0), Math.min(len, h.t1));
  ts.sort((m, n) => m - n);
  const out = [];
  let open = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1] - ts[k] < 0.02) continue;
    const t = (ts[k] + ts[k + 1]) * 0.5;
    const next = [];
    let y = y0;
    const over = hidden.filter((h) => h.t0 < t && h.t1 > t).sort((m, n) => m.y0 - n.y0);
    for (const h of over) {
      if (h.y0 - y > 0.05) next.push([ts[k], ts[k + 1], y, Math.min(h.y0, y1)]);
      y = Math.max(y, h.y1);
    }
    if (y1 - y > 0.05) next.push([ts[k], ts[k + 1], y, y1]);
    // Widen the pieces next to this one instead of starting new ones
    for (const piece of next) {
      const same = open.find((o) => o[2] === piece[2] && o[3] === piece[3]);
      if (same) { piece[0] = same[0]; out.splice(out.indexOf(same), 1); }
      out.push(piece);
    }
    open = next;
  }
  return out;
}

export function preloadIllustratedTextures() {
  return Promise.resolve([
    makeFacadeTexture(0), // 0: CBD curtain-wall glass fallback
    makeFacadeTexture(1), // 1: Concrete & steel commercial
    makeFacadeTexture(2), // 2: The Rocks golden sandstone & heritage brick
    makeFacadeTexture(3), // 3: Kirribilli / Millers Point terrace & residential
    makeFacadeTexture(4), // 4: Timber wharf shed (weathered jarrah/ironbark)
  ]);
}

function makeFacadeTexture(style) {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = w; rc.height = h;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#c8c800'; // rough masonry, blue=0 (not glass)
  rctx.fillRect(0, 0, w, h);

  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const hash = (a, b) => seeded(a, b, style * 19 + 5);

  let cols = 4, rows = 8;
  if (style === 0) {
    cols = 4; rows = 8;
    ctx.fillStyle = '#33485b';
    ctx.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#1f2e3b';
      ctx.fillRect(0, r * rh, w, 6);
      ctx.fillStyle = '#536d84';
      ctx.fillRect(0, r * rh + 6, w, 1.5);
      for (let k = 0; k < cols; k++) {
        const rv = hash(k, r);
        ctx.fillStyle = rv > 0.72 ? '#4d7490' : rv > 0.38 ? '#365670' : '#263a4b';
        ctx.fillRect(k * cw + 2, r * rh + 7, cw - 4, rh - 8);
        rctx.fillStyle = '#2828ff';
        rctx.fillRect(k * cw + 3, r * rh + 8, cw - 6, rh - 10);
        if (rv > 0.66) {
          ectx.fillStyle = rv > 0.88 ? '#dcebff' : '#ffc978';
          ectx.fillRect(k * cw + 5, r * rh + 11, cw - 10, rh - 15);
        }
      }
    }
  } else if (style === 1) {
    cols = 4; rows = 8;
    ctx.fillStyle = '#d3cdc2';
    ctx.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#b4aea2';
      ctx.fillRect(0, r * rh, w, 3);
      for (let k = 0; k < cols; k++) {
        const rv = hash(k, r);
        ctx.fillStyle = '#3c4d5b';
        ctx.fillRect(k * cw + 5, r * rh + 9, cw - 10, rh - 14);
        rctx.fillStyle = '#2828ff';
        rctx.fillRect(k * cw + 6, r * rh + 10, cw - 12, rh - 16);
        if (rv > 0.68) {
          ectx.fillStyle = rv > 0.88 ? '#ffecc0' : '#ffc874';
          ectx.fillRect(k * cw + 7, r * rh + 11, cw - 14, rh - 18);
        }
      }
    }
  } else if (style === 2) {
    cols = 3; rows = 6;
    ctx.fillStyle = '#c8a774';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = 'rgba(105,74,38,0.18)';
      ctx.fillRect(0, y, w, 1);
    }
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
        rctx.fillStyle = '#3232ff';
        rctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        if (hash(k, r) > 0.56) {
          ectx.fillStyle = '#ffbe66';
          ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        }
      }
    }
  } else if (style === 3) {
    cols = 4; rows = 7;
    ctx.fillStyle = '#e0d9cc';
    ctx.fillRect(0, 0, w, h);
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
        rctx.fillStyle = '#3232ff';
        rctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        if (hash(k, r) > 0.58) {
          ectx.fillStyle = hash(r, k) > 0.72 ? '#ffdc96' : '#ffb85c';
          ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 5);
        }
      }
    }
  } else {
    // Weathered Australian hardwood vertical board-and-batten timber wharf cladding (Walsh Bay & Finger Wharf)
    cols = 4; rows = 3;
    ctx.fillStyle = '#6d4c34';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(28,16,9,0.34)' : 'rgba(218,178,132,0.12)';
      ctx.fillRect(x, 0, 1.5, h);
    }
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      // Heavy horizontal timber stringcourse beam
      ctx.fillStyle = '#473020';
      ctx.fillRect(0, r * rh, w, 5);
      ctx.fillStyle = 'rgba(220,188,148,0.18)';
      ctx.fillRect(0, r * rh + 5, w, 1.5);
      for (let k = 0; k < cols; k++) {
        const isCargo = r === 0 && k % 2 === 0;
        const wx = k * cw + (isCargo ? 6 : 10);
        const wy = r * rh + (isCargo ? 14 : 16);
        const ww = cw - (isCargo ? 12 : 20);
        const wh = rh - (isCargo ? 16 : 28);
        ctx.fillStyle = isCargo ? '#3b2b20' : '#25282c';
        ctx.fillRect(wx, wy, ww, wh);
        // Timber sash framing & diagonal cargo braces
        ctx.strokeStyle = '#9b7b56';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(wx, wy, ww, wh);
        if (isCargo) {
          ctx.beginPath();
          ctx.moveTo(wx, wy); ctx.lineTo(wx + ww, wy + wh);
          ctx.moveTo(wx + ww, wy); ctx.lineTo(wx, wy + wh);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#9b7b56';
          ctx.fillRect(wx, wy + wh * 0.5, ww, 1.5);
          ctx.fillRect(wx + ww * 0.5, wy, 1.5, wh);
          rctx.fillStyle = '#3636ff';
          rctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          if (hash(k, r) > 0.58) {
            ectx.fillStyle = '#ffbe6e';
            ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          }
        }
      }
    }
  }

  const mk = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return {
    map: mk(c, true),
    roughnessMap: mk(rc, false),
    emissiveMap: mk(ec, true),
    cols,
    rows,
  };
}

function createRoofKitTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  // Left half: side louvres
  ctx.fillStyle = '#b4b8ba';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#5c6266';
  for (let y = 4; y < 28; y += 5) ctx.fillRect(3, y, 26, 2.5);
  // Right half: top exhaust fans
  ctx.fillStyle = '#c4c7c9';
  ctx.fillRect(32, 0, 32, 32);
  ctx.fillStyle = '#3e4449';
  ctx.beginPath(); ctx.arc(48, 16, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#9aa0a6';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(48, 16, 11, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#7b8288';
  for (let k = 0; k < 4; k++) {
    ctx.save(); ctx.translate(48, 16); ctx.rotate((k * Math.PI) / 2);
    ctx.fillRect(-1.5, -9, 3, 18); ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural GLSL facade shader driven by tower_styles.js:
 * - Distinct pier, ribbon, curtain-glass, punched, pinstripe and braced-diagrid towers
 * - Rounded per-building seed (zero window speckle)
 * - Sub-pixel stripes fade smoothly to their average (zero shimmering)
 * - Street-level shopfronts/lobbies, louvred mechanical plant bands, street AO & soft night rooms
 */
function enhanceFacadeMaterial(mat, bays, floors, streetAoMin, wallTone, styleIdx) {
  mat.customProgramCacheKey = () => `sydney-facade-pbr1-${styleIdx}-${bays}x${floors}-${streetAoMin.toFixed(2)}`;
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
varying vec3 vFacade; // metres along wall, above street, below rim
varying vec4 vKind;   // wall length, shopfront height, glass*10 + pattern, building seed
float facadeGlow = 0.0;
float facadeLit = 1.0;
float facadeKeep = 1.0;
float facadeSmooth = 0.0;
vec3 facadeRooms = vec3( 0.0 );
// Soft-edged stripe from a to b; fades to average (b-a) once thinner than a pixel to prevent shimmer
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
diffuseColor.rgb = mix( diffuseColor.rgb, plinthStone, plinthMask * 0.90 );
// Round per-building seed before hashing so floating interpolation drift never speckles windows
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
  vec3 glassTone = glassKind < 0.5 ? vec3( 0.04, 0.06, 0.08 )
    : glassKind < 1.5 ? vec3( 0.05, 0.105, 0.11 )
    : glassKind < 2.5 ? vec3( 0.16, 0.24, 0.29 )
    : glassKind < 3.5 ? vec3( 0.09, 0.07, 0.052 )
    : glassKind < 4.5 ? vec3( 0.065, 0.17, 0.175 ) : vec3( 0.065, 0.14, 0.23 );
  glassTone *= mix( 1.0, 0.74 + 0.56 * room, near1 );
  float glass;
  vec3 solid = wallTone;
  if ( pat < 1.5 ) {        // stone/granite piers with spandrels
    float pier = stripe( cellF.x, 0.0, 0.18, gridW.x ) + stripe( cellF.x, 0.82, 1.0, gridW.x ) + stripe( cellF.x, 0.455, 0.545, gridW.x );
    glass = 1.0 - clamp( pier, 0.0, 1.0 );
    glassTone = mix( glassTone, wallTone * 0.54, stripe( cellF.y, 0.0, 0.27, gridW.y ) );
  } else if ( pat < 2.5 ) { // ribbon windows
    glass = 1.0 - stripe( cellF.y, 0.0, 0.46, gridW.y );
    glassTone = mix( glassTone, glassTone * 1.85, stripe( fract( cellF.x * 2.0 ), 0.0, 0.07, gridW.x * 2.0 ) );
  } else if ( pat < 3.5 ) { // curtain wall
    glass = 1.0 - 0.76 * max( stripe( cellF.y, 0.0, 0.065, gridW.y ), stripe( fract( cellF.x * 2.0 ), 0.0, 0.07, gridW.x * 2.0 ) );
    glassTone = mix( glassTone * 1.15, glassTone * 0.72, stripe( cellF.y, 0.065, 0.30, gridW.y ) );
  } else if ( pat > 4.5 && pat < 5.5 ) { // punched windows
    glass = stripe( cellF.x, 0.18, 0.82, gridW.x ) * stripe( cellF.y, 0.26, 0.82, gridW.y );
    solid = wallTone * mix( 1.0, 0.82, stripe( cellF.y, 0.82, 0.88, gridW.y ) );
  } else if ( pat > 5.5 && pat < 6.5 ) { // vertical fins / pinstripe
    glass = 1.0 - stripe( fract( cellF.x * 2.0 ), 0.0, 0.45, gridW.x * 2.0 );
    glassTone = mix( glassTone, wallTone * 0.36, stripe( cellF.y, 0.0, 0.24, gridW.y ) );
  } else if ( pat > 6.5 ) { // diagonal steel bracing (e.g. 8 Chifley)
    vec2 brace = vec2( vFacade.x / 14.4 + vFacade.z / 28.8, vFacade.x / 14.4 - vFacade.z / 28.8 );
    vec2 bw = fwidth( brace ) * 1.1 + 1e-3;
    float steel = max( stripe( fract( brace.x ), 0.0, 0.10, bw.x ), stripe( fract( brace.y ), 0.0, 0.10, bw.y ) );
    steel = max( steel, 0.7 * stripe( cellF.y, 0.0, 0.20, gridW.y ) );
    glass = 1.0 - steel;
  } else {                  // louvred mechanical plant room
    glass = 0.0;
    float lW = fwidth( vFacade.y * 1.6 ) * 0.75 + 1e-3;
    solid = wallTone * mix( 0.62, 0.40, stripe( fract( vFacade.y * 1.6 ), 0.0, 0.5, lW ) );
  }
  diffuseColor.rgb = mix( solid, glassTone, glass );
  facadeSmooth = glass;
  // Smaller, warmer, uneven office lighting (from far away the average, a little brighter: towers glow and don't turn into white dots)
  float litRow = 0.08 + 0.26 * hash2( vec2( cellId.y, bSeed * 19.0 ) );
  float lit = mix( litRow * 1.9, 1.0 - step( litRow, hash2( cellId * 1.7 + bSeed * 31.0 ) ), near1 );
  float above = pat < 1.5 || pat > 5.5 ? 1.0 - stripe( cellF.y, 0.0, 0.34, gridW.y ) : pat < 2.5 || pat > 4.5 ? 1.0 : 1.0 - stripe( cellF.y, 0.0, 0.36, gridW.y );
  float paneW = stripe( cellF.x, 0.14, 0.86, gridW.x );
  vec3 warmCol = mix( vec3( 1.0, 0.71, 0.35 ), vec3( 0.90, 0.94, 1.0 ), step( 0.82, room ) * near1 + 0.16 * ( 1.0 - near1 ) );
  facadeRooms = warmCol * lit * glass * above * paneW * ( 0.26 + 0.42 * room );
  facadeKeep = 0.0;
  paneMask = 0.0;
} else {
  diffuseColor.rgb *= mix( 1.0, 0.70 + 0.58 * room, paneMask * near1 );
}
facadeLit = mix( 0.52, step( 0.58, hash2( cellId * 1.7 + bSeed * 31.0 ) ) * 1.05, near1 );

// Plant floor or cornice under the rim
if ( pat < 3.5 || pat > 4.5 ) {
  float tall = step( 42.0, vFacade.y + vFacade.z );
  float bandH = mix( 1.1, 5.2, tall );
  float band = 1.0 - step1( bandH, vFacade.z, mW );
  float slat = stripe( fract( vFacade.x / 1.2 ), 0.0, 0.42, fwidth( vFacade.x / 1.2 ) * 1.1 + 1e-3 );
  vec3 slatCol = mix( wallTone * 0.50, wallTone * 0.92, slat );
  vec3 bandCol = mix( wallTone * 1.15, slatCol, tall );
  bandCol = mix( bandCol, wallTone * 1.12, tall * ( 1.0 - step1( 1.3, vFacade.z, mW ) ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, bandCol, band );
  diffuseColor.rgb *= 1.0 - 0.32 * ( 1.0 - band ) * ( 1.0 - smoothstep( bandH, bandH + 1.3, vFacade.z ) );
  facadeKeep *= 1.0 - band;
  facadeRooms *= 1.0 - band;
  facadeSmooth *= 1.0 - band;
}

// Shopfronts and ground-floor lobbies
if ( vKind.y > 0.5 && vFacade.y < vKind.y + 1.6 && vFacade.y > -1.0 ) {
  float n = max( 1.0, floor( vKind.x / 5.4 + 0.5 ) );
  float sx = vFacade.x / vKind.x * n;
  float sw = fwidth( sx ) * 1.1 + 1e-3;
  float fx = fract( sx );
  float shop = hash2( vec2( floor( sx ), bSeed * 53.0 ) );
  float open = stripe( fx, 0.09, 0.91, sw ) * stripe( vFacade.y / vKind.y, 0.09, 0.76, mW / vKind.y );
  float mull = stripe( fract( fx * 3.0 ), 0.0, 0.08, sw * 3.0 );
  vec3 pane = mix( vec3( 0.07, 0.10, 0.12 ), vec3( 0.21, 0.19, 0.16 ), shop );
  pane = mix( pane, vec3( 0.32, 0.33, 0.33 ), mull );
  vec3 sign = shop < 0.3 ? vec3( 0.10, 0.22, 0.20 ) : shop < 0.55 ? vec3( 0.36, 0.12, 0.08 ) : shop < 0.75 ? vec3( 0.09, 0.14, 0.23 ) : wallTone * 0.72;
  if ( vKind.y > 5.0 ) sign = wallTone * 0.62;
  vec3 front = mix( wallTone * 0.90, pane, open );
  front = mix( front, sign, stripe( fx, 0.09, 0.91, sw ) * stripe( vFacade.y / vKind.y, 0.79, 0.93, mW / vKind.y ) );
  float inFront = 1.0 - step1( vKind.y, vFacade.y, mW );
  diffuseColor.rgb = mix( diffuseColor.rgb, front, inFront );
  diffuseColor.rgb = mix( diffuseColor.rgb, wallTone * 1.16, stripe( vFacade.y - vKind.y, 0.0, 0.55, mW ) );
  facadeKeep *= 1.0 - inFront;
  facadeRooms *= 1.0 - inFront;
  facadeSmooth *= 1.0 - inFront;
  facadeGlow = open * inFront * ( 1.0 - mull ) * ( 0.16 + 0.72 * shop * shop );
  paneMask *= 1.0 - inFront;
}
float groundAo = mix( uStreetAoMin * 0.84, 1.0, smoothstep( 0.0, 10.5, vHeightAboveBase ) );
float skyLift = mix( 0.94, 1.07, smoothstep( 6.0, 85.0, vHeightAboveBase ) );
diffuseColor.rgb *= groundAo * skyLift;
#ifdef USE_ROUGHNESSMAP
  float winMask = paneMask * step( 0.5, facadeKeep );
  if ( winMask > 0.5 && plinthMask < 0.25 ) {
    vec3 wNorm = normalize( vWallNorm );
    vec3 viewDir = normalize( cameraPosition - vWallPos );
    float ndotv = clamp( abs( dot( viewDir, wNorm ) ), 0.15, 1.0 );
    float fresnel = pow( 1.0 - ndotv, 2.6 );
    vec3 skyGlint = vec3( 0.72, 0.84, 0.96 );
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, skyGlint, 0.42 ), fresnel * 0.72 );
  }
#endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor *= max( facadeKeep, facadeSmooth );
roughnessFactor = facadeSmooth > 0.0 ? mix( 0.82, 0.22, facadeSmooth ) : mix( 0.82, roughnessFactor, facadeKeep );`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float plinthEmissiveMask = 1.0 - smoothstep( -1.4, -0.35, vHeightAboveBase );
totalEmissiveRadiance *= ( 1.0 - plinthEmissiveMask ) * facadeKeep * facadeLit;
totalEmissiveRadiance += emissive * vec3( 1.0, 0.78, 0.48 ) * facadeGlow * 0.62 + emissive * facadeRooms;`
      );
  };
}

function makeBucket() {
  return { pos: [], norm: [], uv: [], col: [], height: [], facade: [], kind: [] };
}

function makeRoofBucket() {
  return { pos: [], norm: [], uv: [], col: [] };
}

function pushWallQuad(b, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1, col, hBot, hTop, edgeLen, gBot, gTop, dBot, streetFront, code, bSeed, s0 = 0, s1 = edgeLen, dTop = 0) {
  b.pos.push(
    p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
    p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
  );
  for (let i = 0; i < 6; i++) {
    b.norm.push(nx, ny, nz);
    b.col.push(col[0], col[1], col[2]);
    b.kind.push(edgeLen, streetFront, code, bSeed);
  }
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  b.height.push(hBot, hBot, hTop, hBot, hTop, hTop);
  b.facade.push(
    s0, gBot, dBot, s1, gBot, dBot, s1, gTop, dTop,
    s0, gBot, dBot, s1, gTop, dTop, s0, gTop, dTop
  );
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

function buildWallMesh(b, mat, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  geo.setAttribute('aHeightAboveBase', new THREE.Float32BufferAttribute(b.height, 1));
  geo.setAttribute('aFacade', new THREE.Float32BufferAttribute(b.facade, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(b.kind, 4));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

function buildRoofMesh(b, mat, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

export function buildOSMBuildings(buildingsData, getElevation, assets, pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'SydneyBuildingsGroup';

  const styleBuckets = [makeBucket(), makeBucket(), makeBucket(), makeBucket(), makeBucket()];
  const roofFlatBucket = makeRoofBucket();
  const roofTileBucket = makeRoofBucket();
  const parapetPos = [];
  const parapetCol = [];
  const roofKit = [];
  const extents = new Map(); // rawIdx -> { bottom, top } for explore.js

  const hw = WORLD_WIDTH * 0.5 - 2;
  const hd = WORLD_DEPTH * 0.5 - 2;
  const list = buildingsData?.buildings || [];
  let builtCount = 0;

  const tmpCol = new THREE.Color();
  const wallTints = [
    [0xa8b8c8, 0x94a8bc, 0xb6c0ca, 0x899eb2, 0xc2c8ce],
    [0xf0ece4, 0xe2dcd0, 0xd8d2c6, 0xebe6dc],
    [0xecd4ab, 0xdcb48a, 0xc99672, 0xe4c694],
    [0xf2ece1, 0xe6dfd3, 0xd8d0c4, 0xebd9c8],
    [0xccb59a, 0xb89e82, 0xd4c0a8, 0xa89078],
  ];
  const tileRoofs = [0xb3523a, 0xa44832, 0xc06246, 0x8e4a38, 0x61676e];
  const flatRoofs = [0x6f757c, 0x5c646d, 0x85898c, 0x4d555e];

  // Phase 1: Collect valid records in CCW-in-XZ order with outward normals
  const records = [];
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const pts = b.p;
    if (!pts || pts.length < 3) continue;

    let cx = 0, cz = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let out = false;
    for (let j = 0; j < pts.length; j++) {
      const [px, pz] = pts[j];
      cx += px; cz += pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      if (Math.abs(px) > hw || Math.abs(pz) > hd) out = true;
    }
    if (out) continue;
    cx /= pts.length;
    cz /= pts.length;
    if (isExcluded(cx, cz)) continue;

    let baseY = getElevation(cx, cz);
    for (let j = 0; j < pts.length; j++) {
      const gy = getElevation(pts[j][0], pts[j][1]);
      if (gy > 0.5 && gy < baseY) baseY = gy;
    }
    const onPier = Boolean(pierIndex && pierIndex.isOnPier(cx, cz));
    if (baseY < 0.8) {
      if (onPier) baseY = 2.6;
      else continue;
    }

    const rawH = Math.max(3.2, Number(b.h) || 10.0);
    const mh = Math.max(0, Number(b.mh) || 0);
    const yBot = mh > 0.5 ? baseY + mh : baseY - 0.8;
    // Small stagger keeps the roofs of neighbours apart
    const yTop = baseY + rawH + (i % 7) * 0.14;
    if (yTop - yBot < 1.2) continue;

    const sa = polygonSignedAreaXZ(pts);
    const ordered = sa > 0 ? pts.slice().reverse() : pts;
    const area = Math.abs(sa);
    if (area < 1.0) continue;

    const isWalshBayWharf = cx >= -965 && cx <= -475 && cz >= -620 && cz <= -240 && rawH <= 16.5;
    const isWalshShoreBond = i === 2491;
    const isFingerWharf = (i === 1542 || i === 1543) || (cx >= 685 && cx <= 915 && cz >= 715 && cz <= 1105 && rawH <= 16.5);
    const forcedStyle = (isWalshBayWharf || isWalshShoreBond || isFingerWharf) ? 4 : Math.max(0, Math.min(4, b.c ?? 1));

    records.push({
      rawIdx: i, b, ordered, area,
      minX, maxX, minZ, maxZ,
      spanX: maxX - minX, spanZ: maxZ - minZ,
      cx, cz, baseY, rawH, mh, yBot, yTop,
      style: forcedStyle,
      parapetH: 0,
      taller: [], // records that overlap this one and rise higher
      over: [], // records that hide part of this one's walls
      look: null, // the record whose colours and windows this one takes
      skip: false,
    });
  }

  // Phase 2: The map often stacks several shapes in one place (terraces, podiums, building parts).
  // Their shared walls are drawn once. Moving the shapes apart instead makes the walls meet again elsewhere.
  for (const r of records) {
    r.parapetH = r.rawH >= 45 ? 1.1 : r.rawH >= 16 && r.style <= 2 ? 0.65 : 0;
    r.look = r;
  }
  const cellSize = 60.0;
  const grid = new Map();
  const pairs = [];
  const lookOf = (r) => { while (r.look !== r) r = r.look; return r; };
  for (let rIdx = 0; rIdx < records.length; rIdx++) {
    const a = records[rIdx];
    const near = new Set();
    for (let gx = Math.floor(a.minX / cellSize); gx <= Math.floor(a.maxX / cellSize); gx++) {
      for (let gz = Math.floor(a.minZ / cellSize); gz <= Math.floor(a.maxZ / cellSize); gz++) {
        const key = `${gx},${gz}`;
        const cell = grid.get(key);
        if (!cell) grid.set(key, [a]);
        else {
          for (const b of cell) near.add(b);
          cell.push(a);
        }
      }
    }
    for (const b of near) {
      if (a.minX > b.maxX || a.maxX < b.minX || a.minZ > b.maxZ || a.maxZ < b.minZ) continue;
      // Of two shapes of about the same height the larger one is drawn whole
      const dTop = a.yTop - b.yTop;
      const [low, high] = (Math.abs(dTop) < 0.6 ? a.area < b.area : dTop < 0) ? [a, b] : [b, a];
      const lowIn = coveredShare(low.ordered, high.ordered);
      const highIn = coveredShare(high.ordered, low.ordered);
      if (lowIn === 0 && highIn === 0) continue;
      low.taller.push(high);
      pairs.push([low, high, highIn > 0.9 && lowIn < 0.9]);
      if (lowIn > 0.995 && high.yBot <= low.yBot + 0.6 && low.yTop + low.parapetH <= high.yTop + high.parapetH + 0.6) low.skip = true;
      // Terraces of one building: each a little higher than the one it stands in
      if (highIn > 0.9 && high.rawH < low.rawH * 1.3 && high.mh < 0.5 && low.mh < 0.5 && high.area > low.area * 0.6) {
        const la = lookOf(low), lb = lookOf(high);
        if (la !== lb) {
          // A named tower sets the look, otherwise the terrace at street level
          const [keep, give] = lb.b.n || (!la.b.n && lb.rawH < la.rawH) ? [lb, la] : [la, lb];
          if (!(keep.b.n && give.b.n)) give.look = keep;
        }
      }
    }
  }
  // The taller shape draws a shared wall, except a tower that rises out of a wider building of another look:
  // that one starts at the wider building's roof.
  for (const [low, high, rises] of pairs) {
    if (rises && !low.skip && lookOf(low) !== lookOf(high)) high.over.push(low);
    else low.over.push(high);
  }
  for (const r of records.filter((q) => q.taller.length).sort((p, q) => q.yTop - p.yTop)) {
    for (const o of r.taller) r.ordered = snapToWalls(r.ordered, o.ordered);
  }
  /** True where a taller shape stands on the roof of rec. */
  const isBuiltOver = (rec, x, z) => rec.taller.some((o) => o.yTop > rec.yTop + 0.6 && pointInPoly2D(x, z, o.ordered));

  // Phase 3: Emit walls, roofs, parapets, stepped tower crowns, and RoofKit plant
  const emitRingWalls = (bucket, ring, y0, y1, hBot, hTop, streetY, style, wCol, uScale, vScale, streetFront, code, bSeed, rimCheck, over = []) => {
    const dBot = y1 - y0;
    for (let j = 0; j < ring.length; j++) {
      const [x1, z1] = ring[j];
      const [x2, z2] = ring[(j + 1) % ring.length];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.35) continue;
      // Outward normal for CCW ring in (x, z)
      const nx = -dz / len;
      const nz = dx / len;
      const faceShade = 0.93 + 0.07 * Math.max(-1, nx * 0.55 - nz * 0.78);
      const cShade = [wCol[0] * faceShade, wCol[1] * faceShade, wCol[2] * faceShade];
      const hidden = [];
      for (const o of over) {
        for (const [t0, t1, onWall] of coveredStretches(ring[j], ring[(j + 1) % ring.length], o.ordered)) {
          const top = onWall ? o.yTop + o.parapetH : o.yTop; // inside, the rim of o does not reach this wall
          hidden.push({ t0, t1, y0: o.yBot <= y0 + 0.6 ? y0 : o.yBot, y1: Math.abs(top - y1) < 0.6 ? y1 : top });
        }
      }
      const pieces = visiblePieces(len, y0, y1, hidden);
      for (const [t0, t1, ya, yb] of pieces) {
        const xa = x1 + (dx * t0) / len, za = z1 + (dz * t0) / len;
        const xb = x1 + (dx * t1) / len, zb = z1 + (dz * t1) / len;
        pushWallQuad(
          bucket,
          [xa, ya, za], [xb, ya, zb], [xb, yb, zb], [xa, yb, za],
          nx, 0, nz,
          t0 * uScale, (ya - y0) * vScale, t1 * uScale, (yb - y0) * vScale,
          cShade, hBot + ya - y0, hBot + yb - y0, len,
          ya - streetY, yb - streetY, y1 - ya,
          streetFront, code, bSeed, t0, t1, y1 - yb
        );
      }
      // The rim belongs only where the top of the wall is in the open
      if (rimCheck && len > 1.2) for (const [t0, t1, , yb] of pieces) {
        if (yb < y1 - 0.05 || t1 - t0 < 0.3) continue;
        const rimW = rimCheck.rimW;
        const xa = x1 + (dx * t0) / len, za = z1 + (dz * t0) / len;
        const xb = x1 + (dx * t1) / len, zb = z1 + (dz * t1) / len;
        const x1i = xa - nx * rimW, z1i = za - nz * rimW;
        const x2i = xb - nx * rimW, z2i = zb - nz * rimW;
        const copR = Math.min(1, wCol[0] * 0.68 + 0.30);
        const copG = Math.min(1, wCol[1] * 0.68 + 0.29);
        const copB = Math.min(1, wCol[2] * 0.68 + 0.27);
        const inR = copR * 0.62, inG = copG * 0.62, inB = copB * 0.62;
        parapetPos.push(
          xa, y1, za, xb, y1, zb, x2i, y1, z2i,
          xa, y1, za, x2i, y1, z2i, x1i, y1, z1i,
          x1i, y1, z1i, x2i, y1, z2i, x2i, rimCheck.yTop, z2i,
          x1i, y1, z1i, x2i, rimCheck.yTop, z2i, x1i, rimCheck.yTop, z1i
        );
        for (let k = 0; k < 6; k++) parapetCol.push(copR, copG, copB);
        for (let k = 0; k < 6; k++) parapetCol.push(inR, inG, inB);
      }
    }
  };

  for (let rIdx = 0; rIdx < records.length; rIdx++) {
    const rec = records[rIdx];
    if (rec.skip) continue;
    const { rawIdx: i, cx, cz, baseY, rawH, mh, yBot, yTop, spanX, spanZ, parapetH } = rec;
    const ring = rec.ordered;
    const look = lookOf(rec);
    const { style } = look;
    const bSeed = Math.floor(seeded(look.rawIdx, 19, 31) * 999) / 1000;
    const tower = towerStyle(look.b.n, style, bSeed, look.rawH);

    // Tall towers and procedural overrides route into style 0 (glass shader) or 1 (concrete/pier shader)
    const bucketIdx = tower.pattern !== PATTERN.PAINTED && style > 1 ? 1 : style;
    const bucket = styleBuckets[bucketIdx];
    const tintHex = tower.stone !== null
      ? tower.stone
      : wallTints[style][(look.rawIdx * 7) % wallTints[style].length];
    tmpCol.setHex(tintHex);
    const wCol = [tmpCol.r, tmpCol.g, tmpCol.b];

    const uScale = bucketIdx === 0 ? 1 / 14 : bucketIdx === 1 ? 1 / 13 : 1 / 11;
    const vScale = bucketIdx === 0 ? 1 / 28 : bucketIdx === 1 ? 1 / 26 : 1 / 18;
    const code = tower.glass * 10 + tower.pattern;
    const streetFront = mh < 0.5 && rawH >= 10 && style <= 2
      ? (rawH >= 48 ? 6.2 : 4.2)
      : 0;
    const yRim = yTop + parapetH;
    const rimCheck = parapetH > 0 && spanX > 6 && spanZ > 6
      ? { rimW: Math.min(0.55, Math.min(spanX, spanZ) * 0.14), yTop }
      : null;

    emitRingWalls(
      bucket, ring, yBot, yRim,
      yBot - baseY, yRim - baseY, baseY,
      bucketIdx, wCol, uScale, vScale, streetFront, code, bSeed, rimCheck, rec.over
    );

    const c2d = ring.map(([px, pz]) => new THREE.Vector2(px, -pz));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(c2d, []); } catch { tris = []; }

    const usePitchedTile = (style === 3 && rawH < 18.0 && ring.length <= 10) || (style === 2 && rawH < 15.0 && i % 3 === 0);
    let topY = yRim;
    if (usePitchedTile) {
      tmpCol.setHex(tileRoofs[(i * 11) % (tileRoofs.length - 1)]);
      const rCol = [tmpCol.r, tmpCol.g, tmpCol.b];
      const ridgeH = Math.min(3.6, Math.max(1.8, rawH * 0.22));
      topY = yTop + ridgeH;
      for (let j = 0; j < ring.length; j++) {
        const [x1, z1] = ring[j];
        const [x2, z2] = ring[(j + 1) % ring.length];
        pushTri(roofTileBucket, [x1, yTop, z1], [x2, yTop, z2], [cx, topY, cz], rCol);
      }
    } else {
      const targetRoof = style === 4 ? roofTileBucket : roofFlatBucket;
      tmpCol.setHex(style === 4 ? 0x626b72 : flatRoofs[(look.rawIdx * 5) % flatRoofs.length]);
      const rCol = [tmpCol.r, tmpCol.g, tmpCol.b];
      const ry = yTop + 0.04;
      for (const [ia, ib, ic] of tris) {
        const [ax, az] = ring[ia];
        const [bx, bz] = ring[ib];
        const [cxp, czp] = ring[ic];
        const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
        if (ny >= 0) targetRoof.pos.push(ax, ry, az, bx, ry, bz, cxp, ry, czp);
        else targetRoof.pos.push(ax, ry, az, cxp, ry, czp, bx, ry, bz);
        for (let k = 0; k < 3; k++) {
          targetRoof.norm.push(0, 1, 0);
          targetRoof.col.push(rCol[0], rCol[1], rCol[2]);
        }
        targetRoof.uv.push(ax * 0.05, az * 0.05, bx * 0.05, bz * 0.05, cxp * 0.05, czp * 0.05);
      }
    }

    // Stepped setbacks & louvred mechanical rooftop penthouses for towers >= 55 m
    let kitBaseY = yTop;
    let kitSpanX = spanX;
    let kitSpanZ = spanZ;
    if (
      !usePitchedTile &&
      rawH >= 55 &&
      style !== 4 &&
      ring.length >= 4 &&
      ring.length <= 16 &&
      (tower.stepped || ring.length <= 10) &&
      !rec.taller.some((o) => o.yTop > yTop + 0.6 && (isBuiltOver(rec, cx, cz) || coveredShare(o.ordered, ring) > 0.5))
    ) {
      const crownScale = (tower.stepped ? 0.66 : 0.50) + seeded(i, 43, 59) * 0.12;
      const crownH = tower.stepped ? 7.5 + seeded(i, 47, 61) * 9.5 : 3.8 + seeded(i, 47, 61) * 3.0;
      const cPts = ring.map(([px, pz]) => [cx + (px - cx) * crownScale, cz + (pz - cz) * crownScale]);
      const cSpanX = spanX * crownScale;
      const cSpanZ = spanZ * crownScale;
      if (cSpanX >= 9 && cSpanZ >= 9) {
        const crownTop = yTop + crownH;
        const crownCode = tower.stepped ? code : tower.glass * 10 + PATTERN.LOUVRES;
        const cCol = [Math.min(1, wCol[0] * 1.02), Math.min(1, wCol[1] * 1.02), Math.min(1, wCol[2] * 1.02)];
        emitRingWalls(
          bucket, cPts, yTop - 0.25, crownTop,
          rawH - 0.25, rawH + crownH, baseY,
          bucketIdx, cCol, uScale, vScale, 0, crownCode, bSeed, null
        );
        const cFlat = cPts.map(([px, pz]) => new THREE.Vector2(px, -pz));
        let cTris;
        try { cTris = THREE.ShapeUtils.triangulateShape(cFlat, []); } catch { cTris = []; }
        tmpCol.setHex(flatRoofs[(i * 7 + 1) % flatRoofs.length]);
        const crCol = [tmpCol.r, tmpCol.g, tmpCol.b];
        for (const [ia, ib, ic] of cTris) {
          const [ax, az] = cPts[ia];
          const [bx, bz] = cPts[ib];
          const [cxp, czp] = cPts[ic];
          const ny = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
          if (ny >= 0) roofFlatBucket.pos.push(ax, crownTop + 0.03, az, bx, crownTop + 0.03, bz, cxp, crownTop + 0.03, czp);
          else roofFlatBucket.pos.push(ax, crownTop + 0.03, az, cxp, crownTop + 0.03, czp, bx, crownTop + 0.03, bz);
          for (let k = 0; k < 3; k++) {
            roofFlatBucket.norm.push(0, 1, 0);
            roofFlatBucket.col.push(crCol[0], crCol[1], crCol[2]);
          }
          roofFlatBucket.uv.push(ax * 0.05, az * 0.05, bx * 0.05, bz * 0.05, cxp * 0.05, czp * 0.05);
        }
        kitBaseY = crownTop;
        kitSpanX = cSpanX;
        kitSpanZ = cSpanZ;
        topY = crownTop;
      }
    }

    // Collect rooftop mechanical plant units (HVAC, lift overrun, vents) — instanced in 1 draw call
    const maxKit = isLite ? 380 : 880;
    if (!usePitchedTile && style !== 4 && roofKit.length < maxKit && rawH >= 14 && kitSpanX >= 10 && kitSpanZ >= 10) {
      const nUnits = rawH >= 60 ? 2 : 1;
      for (let u = 0; u < nUnits && roofKit.length < maxKit; u++) {
        const r1 = seeded(i, 7 + u * 13, 29);
        const r2 = seeded(i, 11 + u * 17, 43);
        const kind = Math.floor(seeded(i, 3 + u, 61) * 4);
        const spec = [
          [4.8 + r1 * 2.5, 2.8, 3.8, 0xb2aca0], // stair/lift overrun
          [3.6, 1.8, 2.6, 0xb4babd],            // cooling unit
          [5.4 + r1 * 3.0, 1.1, 1.3, 0x989fa3], // duct run
          [1.8, 1.4, 1.8, 0x7c848a],            // exhaust vent
        ][kind];
        const ox = (r1 - 0.5) * kitSpanX * 0.42;
        const oz = (r2 - 0.5) * kitSpanZ * 0.42;
        // Not over a courtyard or a notch in the outline, nor inside a taller shape
        if (!pointInPoly2D(cx + ox, cz + oz, ring) || isBuiltOver(rec, cx + ox, cz + oz)) continue;
        roofKit.push({
          x: cx + ox, y: kitBaseY, z: cz + oz,
          w: Math.min(spec[0], kitSpanX * 0.48),
          h: spec[1],
          d: Math.min(spec[2], kitSpanZ * 0.48),
          ry: (Math.floor(r1 * 4) * Math.PI) / 2,
          c: spec[3],
        });
      }
    }

    extents.set(i, { bottom: yBot, top: topY });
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
      roughnessMap: tex.roughnessMap,
      emissive: new THREE.Color(s === 0 ? 0xffffff : 0xffdfab),
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: s === 0 ? 0.45 : s === 1 ? 0.65 : 0.85,
      metalness: s === 0 ? 0.28 : s === 1 ? 0.16 : 0.04,
      envMapIntensity: s === 0 ? 0.52 : 0.68,
      side: THREE.DoubleSide,
    });
    enhanceFacadeMaterial(mat, tex.cols, tex.rows, s <= 1 ? 0.64 : 0.72, WALL_TONES[s], s);
    nightMats.push({ mat, gain: s === 0 ? 1.18 : s === 1 ? 1.05 : 0.62 });
    const mesh = buildWallMesh(styleBuckets[s], mat, wallNames[s]);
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
  const rfMesh = buildRoofMesh(roofFlatBucket, flatMat, 'BuildingRoofsMembrane');
  const rtMesh = buildRoofMesh(roofTileBucket, tileMat, 'BuildingRoofsTile');
  if (rfMesh) group.add(rfMesh);
  if (rtMesh) group.add(rtMesh);

  if (parapetPos.length > 0) {
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(parapetPos, 3));
    pGeo.setAttribute('color', new THREE.Float32BufferAttribute(parapetCol, 3));
    pGeo.computeVertexNormals();
    const pMesh = new THREE.Mesh(
      pGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 })
    );
    pMesh.castShadow = !isLite;
    pMesh.receiveShadow = true;
    pMesh.name = 'BuildingParapetRims';
    group.add(pMesh);
  }

  if (roofKit.length > 0) {
    const kitMat = new THREE.MeshStandardMaterial({ map: createRoofKitTexture(), roughness: 0.80, metalness: 0.12 });
    const kitGeo = new THREE.BoxGeometry(1, 1, 1);
    kitGeo.setIndex([...kitGeo.index.array].filter((_, n) => n < 18 || n >= 24));
    const uv = kitGeo.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setX(v, (v >= 8 && v < 12 ? 0.5 : 0) + uv.getX(v) * 0.5);
    const kit = new THREE.InstancedMesh(kitGeo, kitMat, roofKit.length);
    const kd = new THREE.Object3D();
    const kc = new THREE.Color();
    roofKit.forEach((k, idx) => {
      kd.position.set(k.x, k.y + k.h * 0.5 - 0.05, k.z);
      kd.scale.set(k.w, k.h, k.d);
      kd.rotation.y = k.ry;
      kd.updateMatrix();
      kit.setMatrixAt(idx, kd.matrix);
      kit.setColorAt(idx, kc.setHex(k.c));
    });
    kit.instanceMatrix.needsUpdate = true;
    if (kit.instanceColor) kit.instanceColor.needsUpdate = true;
    kit.receiveShadow = true;
    kit.castShadow = !isLite;
    kit.name = 'RoofKit';
    group.add(kit);
  }

  let _nightFactor = 0;
  let _appearanceMult = 1.0;
  function updateNightLights(nightFactor, lamps = 0) {
    _nightFactor = nightFactor;
    const eff = Math.max(nightFactor, lamps * 0.72);
    for (let i = 0; i < nightMats.length; i++) {
      nightMats[i].mat.emissiveIntensity = eff * nightMats[i].gain * _appearanceMult;
    }
  }

  function setAppearance(id) {
    _appearanceMult = id === 'vivid' ? 1.12 : id === 'nye' ? 1.18 : 1.0;
    updateNightLights(_nightFactor);
  }

  return { group, builtCount, extents, updateNightLights, setAppearance };
}
