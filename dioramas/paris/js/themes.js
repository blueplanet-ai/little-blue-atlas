import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boatWaypoints } from './roads_transit.js';
import { isLite } from './device.js';

/**
 * The dressing for each theme: tulips, flags and a flypast, fallen leaves and river mist, a Christmas market.
 * A theme is built the first time it is picked, so Everyday never pays for it.
 */

// Champs-Élysées, full span from Place Charles-de-Gaulle (Arc de Triomphe) to Place de la Concorde
const CHAMPS = { from: [-1720, -1248], to: [60, -370] };
const MONTAIGNE = { from: [-1231, -251], to: [-650, -708] };
// The Tuileries' round basin, and the gravel terrace along the Rue de Rivoli
const ROUND_BASIN = [768, -45];
const BASIN_TURN = 0.45;
const TERRACE = { from: [520, -322], to: [905, -132] };
const TRICOLOUR = [0x2447a8, 0xf6f6f2, 0xd8322f];

const line = ({ from, to }) => {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [dx, dz] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
  return { len, dx, dz, angle: Math.atan2(dx, dz), at: (d, side = 0) => [from[0] + dx * d - dz * side, from[1] + dz * d + dx * side] };
};
const noise = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function paint(geo, hex) {
  const color = new THREE.Color(hex);
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const count = flat.attributes.position.count;
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => color.toArray()[i % 3]), 3));
  flat.deleteAttribute('uv');
  return flat;
}

function scatter(geo, material, spots) {
  const mesh = new THREE.InstancedMesh(geo, material, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach(({ x, y, z, turn = 0, scale = 1, color }, i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, turn, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (color !== undefined) mesh.setColorAt(i, new THREE.Color(color));
  });
  return mesh;
}

function glowPoints(points, size, texture) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.at), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(points.flatMap((p) => new THREE.Color(p.color).toArray()), 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    size, map: texture, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

/**
 * Custom shimmering shader point-cloud for Parisian Christmas lights & drifting facade snowflakes.
 * Zero triangles, 1 draw call, per-bulb twinkle, cascading waves, and crisp distance scaling.
 * Each point: { at: [x,y,z], color: hex, size?: number, phase?: number, speed?: number, drift?: number }
 */
function createFestiveLights(points) {
  const count = points.length;
  const posArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);
  const metaArr = new Float32Array(count * 4); // [size, phase, speed, driftSpan]
  const tmpCol = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const p = points[i];
    posArr[i * 3] = p.at[0];
    posArr[i * 3 + 1] = p.at[1];
    posArr[i * 3 + 2] = p.at[2];
    tmpCol.setHex(p.color);
    colArr[i * 3] = tmpCol.r;
    colArr[i * 3 + 1] = tmpCol.g;
    colArr[i * 3 + 2] = tmpCol.b;
    metaArr[i * 4] = p.size ?? 5.6;
    metaArr[i * 4 + 1] = p.phase ?? (i * 1.37);
    metaArr[i * 4 + 2] = p.speed ?? 3.4;
    metaArr[i * 4 + 3] = p.drift ?? 0.0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 4));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.3 },
    uHalfHeight: { value: 400 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
attribute vec3 aColor;
attribute vec4 aMeta;
uniform float uTime;
uniform float uOpacity;
uniform float uHalfHeight;
varying vec3 vColor;

void main() {
  vec3 pos = position;
  float driftSpan = aMeta.w;
  if (driftSpan > 0.1) {
    // Gentle downward drifting snowflake curtain across Hôtel de Ville facade
    float fall = fract(aMeta.y * 0.13 + uTime * 0.09);
    pos.y -= fall * driftSpan;
    pos.z += sin(uTime * 1.4 + aMeta.y) * 0.9;
  }
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(-mv.z, 1.0);
  float tw = 0.58 + 0.42 * sin(uTime * aMeta.z + aMeta.y);
  float sparkle = 1.0 + 0.75 * pow(max(0.0, sin(uTime * (aMeta.z * 1.65) + aMeta.y * 2.3)), 8.0);
  vColor = aColor * uOpacity * tw * sparkle;
  // Far bulbs crowd into a few pixels, so dim them or a lit avenue turns into one white glare
  vColor *= min(1.0, 420.0 / dist);
  float sz = aMeta.x * (0.85 + 0.25 * tw);
  gl_PointSize = clamp(sz * projectionMatrix[1][1] * uHalfHeight / dist, 1.6, 26.0);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(1.0 - d, 0.0), 3.6);
  float halo = pow(max(1.0 - d, 0.0), 1.6) * 0.48;
  gl_FragColor = vec4(vColor * (core + halo), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.raycast = () => {};
  const sz = new THREE.Vector2();
  pts.onBeforeRender = (renderer) => {
    uniforms.uHalfHeight.value = renderer.getDrawingBufferSize(sz).y * 0.5;
  };
  return { points: pts, uniforms };
}

export function buildThemes({ trees, heightAt, isOnRoad, isBuilding, dotTexture }) {
  const group = new THREE.Group();
  group.name = 'ParisThemes';
  const painted = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const spark = createSparkTexture();
  const isNearTree = (x, z, gap) => trees.some(([tx, , tz]) => Math.abs(tx - x) < gap && Math.abs(tz - z) < gap);

  const builders = {
    spring() {
      const props = new THREE.Group();
      const tulips = [];
      const colors = [0xe2384d, 0xf5c62f, 0xf08bb4, 0xffffff, 0x8f4bb0];
      const spacing = isLite ? 2.2 : 1.7;
      // Curved beds round the basin, open where the alleys come in
      const beds = 12;
      const [bx, bz] = ROUND_BASIN;
      for (let bed = 0; bed < beds; bed++) {
        for (let row = 0; row < 6; row++) {
          const r = 40 + row * 1.2;
          const from = ((bed + 0.16) / beds) * Math.PI * 2 + BASIN_TURN;
          const sweep = (0.68 / beds) * Math.PI * 2;
          for (let d = 0; d < r * sweep; d += spacing) {
            const a = from + d / r;
            const [x, z] = [bx + Math.cos(a) * r, bz + Math.sin(a) * r];
            tulips.push({ x, y: heightAt(x, z) + 0.1, z, turn: d, scale: 1.15 + noise(d * 3 + row) * 0.35, color: colors[(bed + (row === 2 || row === 3 ? 2 : 0)) % 5] });
          }
        }
      }
      const cup = new THREE.ConeGeometry(0.5, 0.8, 5, 1, true).rotateX(Math.PI).translate(0, 1.05, 0);
      const stem = new THREE.ConeGeometry(0.34, 0.9, 3, 1, true).translate(0, 0.4, 0);
      props.add(scatter(cup, new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), tulips));
      props.add(scatter(stem, new THREE.MeshStandardMaterial({ color: 0x4d8f3c, roughness: 0.9 }), tulips.map(({ color, ...t }) => t)));
      return { props };
    },

    bastille() {
      const props = new THREE.Group();
      const avenue = line(CHAMPS);
      const flags = [];
      for (let d = 75; d < avenue.len - 60; d += 23) {
        for (const side of [-1, 1]) {
          // The first clear spot at the kerb, or none where a side street comes in
          const off = [9, 10, 11, 12, 13, 14, 15, 16].find((o) => !isOnRoad(...avenue.at(d, side * o), 0.5));
          if (!off) continue;
          const [x, z] = avenue.at(d, side * off);
          flags.push({ x, y: heightAt(x, z), z, turn: avenue.angle });
        }
      }
      const cloth = TRICOLOUR.map((hex, i) => paint(new THREE.BoxGeometry(1.7, 3.6, 0.08).translate(1.0 + i * 1.7, 8.6, 0), hex));
      const pole = paint(new THREE.CylinderGeometry(0.1, 0.14, 11, 5).translate(0, 5.5, 0), 0xdfe3e6);
      props.add(scatter(mergeGeometries([pole, ...cloth]), painted(), flags));

      // Nine jets fly down the avenue in a V, trailing blue, white and red
      const flypast = new THREE.Group();
      const jet = [];
      const trail = { pos: [], col: [] };
      for (let i = 0; i < 9; i++) {
        const across = (i - 4) * 17;
        const back = -Math.abs(i - 4) * 15;
        const tint = new THREE.Color(TRICOLOUR[Math.floor(i / 3)]);
        const body = new THREE.ConeGeometry(1.3, 13, 6).rotateX(Math.PI / 2).translate(across, 0, back);
        const wings = new THREE.BufferGeometry();
        wings.setAttribute('position', new THREE.Float32BufferAttribute([across, 0, back + 3, across - 5.5, 0, back - 5, across + 5.5, 0, back - 5], 3));
        wings.computeVertexNormals();
        wings.setAttribute('uv', new THREE.Float32BufferAttribute(6, 2));
        jet.push(paint(body, 0x2c4c9b), paint(wings, 0x2c4c9b));
        const pieces = 14;
        for (let k = 0; k < pieces; k++) {
          const [n0, n1] = [k / pieces, (k + 1) / pieces];
          const ends = [n0, n1].map((n) => ({ z: back - 7 - n * 900, w: 2.2 + n * 6, a: 0.9 * (1 - n) ** 1.2 }));
          for (const [ux, uy] of [[1, 0], [0, 1]]) {
            const corner = (e, s) => ({ p: [across + ux * e.w * s, uy * e.w * s, e.z], a: e.a });
            const [a, b, c, d] = [corner(ends[0], -1), corner(ends[0], 1), corner(ends[1], 1), corner(ends[1], -1)];
            for (const v of [a, b, c, a, c, d]) { trail.pos.push(...v.p); trail.col.push(tint.r, tint.g, tint.b, v.a); }
          }
        }
      }
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(trail.pos, 3));
      trailGeo.setAttribute('color', new THREE.Float32BufferAttribute(trail.col, 4));
      const trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      flypast.add(new THREE.Mesh(mergeGeometries(jet), painted()), new THREE.Mesh(trailGeo, trailMat));
      flypast.rotation.y = avenue.angle;
      props.add(flypast);
      const flight = { on: false, at: flypast.position };
      return {
        props,
        sounds: { flights: [flight] },
        update(elapsed, night) {
          flypast.visible = night < 0.5;
          const d = ((elapsed * 95 + 1500) % 4600) - 900;
          const [x, z] = avenue.at(d);
          flypast.position.set(x, 300, z);
          trailMat.opacity = THREE.MathUtils.clamp(Math.min(d + 900, 3700 - d) / 500, 0, 1);
          flight.on = flypast.visible && trailMat.opacity > 0;
        },
      };
    },

    autumn() {
      const props = new THREE.Group();
      const every = isLite ? 4 : 3;
      const palette = [0xc85a2e, 0xe0972f, 0xa8442a, 0xe6b544];
      const heaps = trees.filter((_, i) => i % every === 0).map(([x, , z], i) => {
        const [px, pz] = [x + (noise(i) - 0.5) * 3, z + (noise(i + 0.5) - 0.5) * 3];
        return { x: px, y: heightAt(px, pz) + 0.5, z: pz, turn: i, scale: 0.8 + noise(i * 7) * 0.6, color: palette[i % 4] };
      });
      const leaves = scatter(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
        map: createLeafTexture(), alphaTest: 0.4, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      }), heaps);
      leaves.receiveShadow = true;
      props.add(leaves);

      const mistMat = new THREE.SpriteMaterial({ map: dotTexture, color: 0xfdf1e2, transparent: true, depthWrite: false });
      const banks = boatWaypoints.map(([x, z], i) => {
        const sprite = new THREE.Sprite(mistMat);
        sprite.scale.set(230 + (i % 4) * 40, 34 + (i % 3) * 10, 1);
        props.add(sprite);
        return { sprite, x, z, i };
      });

      // Warm café lights along the pavements, wherever a house front stands close behind
      const lights = [];
      const cafes = [];
      for (const [x, y, z, street] of trees) {
        if (!street) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const wall = [3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5].find((d) => isBuilding(x + dx * d, z + dz * d));
          if (!wall || wall === 3) continue;
          const [cx, cz] = [x + dx * (wall - 2), z + dz * (wall - 2)];
          cafes.push(new THREE.Vector3(cx, y + 2, cz));
          for (const s of [-3, 0, 3]) lights.push({ at: [cx + (dz ? s : 0), y + 3, cz + (dx ? s : 0)], color: 0xffa442 });
          break;
        }
      }
      const cafeLights = glowPoints(lights, 8.2, spark);
      props.add(cafeLights);
      return {
        props,
        sounds: { cafes },
        update(elapsed, night) {
          mistMat.opacity = 0.8 - night * 0.45;
          for (const b of banks) b.sprite.position.set(b.x + Math.sin(elapsed * 0.08 + b.i) * 26, 9 + (b.i % 3) * 2, b.z);
          cafeLights.material.opacity = 0.42 + night * 0.58;
        },
      };
    },

    christmas() {
      const props = new THREE.Group();
      const avenue = line(CHAMPS);
      const montaigne = line(MONTAIGNE);
      const festivePts = [];
      const xmasTreeGeos = [];
      const starGeos = [];

      // Helper: sculpted tiered Parisian conical Christmas tree (Sapin de Noël) + spiral fairy lights
      const addChristmasTree = (tx, tz, height, baseR, foliageHex, lightPalette, starColor = 0xffe488) => {
        const ty = heightAt(tx, tz);
        // Trunk & base box
        xmasTreeGeos.push(paint(new THREE.CylinderGeometry(baseR * 0.16, baseR * 0.22, height * 0.18, 5).translate(tx, ty + height * 0.09, tz), 0x4d3320));
        // 3 stacked tapered fir tiers
        const tiers = [
          [height * 0.14, height * 0.44, baseR, foliageHex],
          [height * 0.42, height * 0.36, baseR * 0.78, foliageHex],
          [height * 0.68, height * 0.32, baseR * 0.50, foliageHex],
        ];
        for (const [yOff, th, tr, col] of tiers) {
          xmasTreeGeos.push(paint(new THREE.ConeGeometry(tr, th, 7).translate(tx, ty + yOff + th * 0.5, tz), col));
        }
        // Glowing golden star topper
        const starR = Math.max(0.55, height * 0.06);
        starGeos.push(paint(new THREE.OctahedronGeometry(starR, 0).translate(tx, ty + height + starR * 0.6, tz), starColor));
        festivePts.push({ at: [tx, ty + height + starR * 0.6, tz], color: starColor, size: 11.5, phase: tx * 0.1, speed: 4.0 });

        // Spiraling garland bulbs wrapping the tree cone
        const bulbCount = isLite ? Math.round(height * 1.5) : Math.round(height * 3.0);
        for (let k = 0; k < bulbCount; k++) {
          const frac = k / Math.max(1, bulbCount - 1);
          const ang = frac * Math.PI * 10 + tx * 0.05;
          const r = baseR * (1.0 - frac * 0.88) * 1.03;
          const by = ty + height * (0.16 + frac * 0.80);
          festivePts.push({
            at: [tx + Math.cos(ang) * r, by, tz + Math.sin(ang) * r],
            color: lightPalette[k % lightPalette.length],
            size: height > 13 ? 7.2 : 5.6,
            phase: k * 0.7 + tx,
            speed: 3.8 + (k % 3) * 0.9,
          });
        }
      };

      // 1. CHAMPS-ÉLYSÉES BLACHÈRE ILLUMINATIONS (all ~663 avenue trees from Arc de Triomphe to Concorde!)
      const alongAvenue = ([x, , z]) => {
        const d = (x - CHAMPS.from[0]) * avenue.dx + (z - CHAMPS.from[1]) * avenue.dz;
        const side = Math.abs((x - CHAMPS.from[0]) * avenue.dz - (z - CHAMPS.from[1]) * avenue.dx);
        return d > 0 && d < avenue.len && side < 46;
      };
      const perTree = isLite ? 12 : 26;
      const champsPalette = [0xffd87a, 0xfff4d6, 0xffc45a, 0xffffff, 0xff5a46];
      trees.filter(alongAvenue).forEach(([x, y, z], t) => {
        const distWave = ((x - CHAMPS.from[0]) * avenue.dx + (z - CHAMPS.from[1]) * avenue.dz) * 0.015;
        for (let k = 0; k < perTree; k++) {
          const h = k / perTree;
          const turn = k * 2.399 + t;
          const r = 3.8 * Math.sin(0.32 + h * 2.55);
          festivePts.push({
            at: [x + Math.cos(turn) * r, y + 3.0 + h * 6.8, z + Math.sin(turn) * r],
            color: champsPalette[(k + t) % champsPalette.length],
            size: k % 5 === 0 ? 7.0 : 5.6,
            phase: distWave + k * 0.5,
            speed: 3.2 + (k % 4) * 0.7,
          });
        }
      });
      // Overhead counter-alley champagne-gold light braids framing the upper Champs-Élysées
      for (let d = 110; d < 1260; d += 34) {
        for (const side of [-22, 22]) {
          const [bx, bz] = avenue.at(d, side);
          const by = heightAt(bx, bz) + 9.2;
          festivePts.push({ at: [bx, by, bz], color: 0xffe49a, size: 7.4, phase: d * 0.02, speed: 2.8 });
        }
      }

      // 2. AVENUE MONTAIGNE: Luxury ice-white & sapphire-blue twinkling trees
      const alongMontaigne = ([x, , z]) => {
        const d = (x - MONTAIGNE.from[0]) * montaigne.dx + (z - MONTAIGNE.from[1]) * montaigne.dz;
        const side = Math.abs((x - MONTAIGNE.from[0]) * montaigne.dz - (z - MONTAIGNE.from[1]) * montaigne.dx);
        return d > 0 && d < montaigne.len && side < 30;
      };
      const montPer = isLite ? 10 : 20;
      trees.filter(alongMontaigne).forEach(([x, y, z], t) => {
        for (let k = 0; k < montPer; k++) {
          const h = k / montPer;
          const turn = k * 2.4 + t;
          const r = 3.5 * Math.sin(0.35 + h * 2.5);
          festivePts.push({
            at: [x + Math.cos(turn) * r, y + 3.0 + h * 6.2, z + Math.sin(turn) * r],
            color: k % 3 === 0 ? 0x7ac4ff : 0xf4faff,
            size: 5.8,
            phase: k + t * 0.6,
            speed: 4.2,
          });
        }
      });

      // 3. NOTRE-DAME PARVIS GIANT SAPIN DE NOËL (18.5 m illuminated fir on the Parvis)
      addChristmasTree(2173.6, 1002.4, 18.5, 5.2, 0x1e5c36, [0xffd870, 0xfff8e2, 0xff4c40, 0xffc656], 0xffe680);

      // 4. PLACE VENDÔME: 8 Iconic Conical Fir Trees + Octagonal Mansart Facade Garlands
      const vendX = 779.2;
      const vendZ = -552.3;
      const vendRot = (-18.5 * Math.PI) / 180;
      for (let i = 0; i < 8; i++) {
        const a = vendRot + (i / 8) * Math.PI * 2 + Math.PI / 8;
        const isTall = i % 2 === 0;
        const r = isTall ? 42 : 45;
        const tx = vendX + Math.cos(a) * r;
        const tz = vendZ + Math.sin(a) * r;
        addChristmasTree(
          tx, tz,
          isTall ? 11.5 : 8.2,
          isTall ? 3.2 : 2.3,
          isTall ? 0x205a38 : 0x5d8278,
          isTall ? [0xffe084, 0xfff8e0, 0xffc456] : [0xdcf2ff, 0x8ad0ff, 0xffffff],
          isTall ? 0xffe688 : 0xd0f0ff
        );
      }
      // Glowing champagne-gold garlands outlining Place Vendôme's octagonal facades
      for (let i = 0; i < 48; i++) {
        const a = vendRot + (i / 48) * Math.PI * 2;
        const fx = vendX + Math.cos(a) * 63.5;
        const fz = vendZ + Math.sin(a) * 63.5;
        const fy = heightAt(fx, fz);
        for (const hOff of [8.5, 18.2]) {
          festivePts.push({ at: [fx, fy + hOff, fz], color: i % 2 ? 0xffe088 : 0xfff6d8, size: 6.2, phase: i * 0.4, speed: 3.0 });
        }
      }

      // 5. HÔTEL DE VILLE: Animated Blue-and-White Drifting Snowflake Facade Show + Enchanted Forest
      const hdvY = heightAt(2408, 675);
      // Drifting icy-blue & crisp-white snowflake light curtain across Hôtel de Ville's west Renaissance facade
      const flakeCols = isLite ? 14 : 26;
      const flakeRows = isLite ? 5 : 8;
      for (let c = 0; c < flakeCols; c++) {
        const fz = 604 + (c / Math.max(1, flakeCols - 1)) * 142;
        for (let r = 0; r < flakeRows; r++) {
          festivePts.push({
            at: [2408.5, hdvY + 25.5, fz],
            color: (c + r) % 3 === 0 ? 0xffffff : 0x6ec6ff,
            size: (c + r) % 4 === 0 ? 8.2 : 6.0,
            phase: c * 1.9 + r * 2.7,
            speed: 2.6,
            drift: 20.5,
          });
        }
        // Warm golden roofline cornice bulbs above the snowflakes
        festivePts.push({ at: [2408.5, hdvY + 26.2, fz], color: 0xffe08a, size: 6.4, phase: c * 0.5, speed: 3.5 });
      }
      // Parvis de l'Hôtel de Ville 16 m plaza Christmas tree + Enchanted Forest of 10 frosted firs
      addChristmasTree(2376.4, 664.6, 16.0, 4.4, 0x1e5c3a, [0x88d4ff, 0xffffff, 0xffe088], 0xd8f4ff);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const r = 16 + (k % 2) * 7;
        addChristmasTree(
          2376.4 + Math.cos(a) * r,
          664.6 + Math.sin(a) * r,
          5.2 + (k % 3) * 1.3,
          1.6 + (k % 2) * 0.4,
          k % 2 ? 0x266240 : 0x5c8076,
          [0xdaf2ff, 0xffe296],
          0xffffff
        );
      }

      // 6. BOULEVARD HAUSSMANN (Galeries Lafayette & Printemps) & CONCORDE NORTH PALACES Facade Lights
      const addFacadeGarland = (x1, z1, x2, z2, levels, palette) => {
        const dist = Math.hypot(x2 - x1, z2 - z1);
        const steps = Math.max(8, Math.round(dist / (isLite ? 8 : 5)));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = x1 + (x2 - x1) * t;
          const z = z1 + (z2 - z1) * t;
          const y0 = heightAt(x, z);
          for (let li = 0; li < levels.length; li++) {
            const swag = Math.sin(t * Math.PI * 8) * 0.9;
            festivePts.push({
              at: [x, y0 + levels[li] + swag, z],
              color: palette[(i + li) % palette.length],
              size: 6.8,
              phase: i * 0.45 + li * 1.3,
              speed: 3.6,
            });
          }
        }
      };
      // Galeries Lafayette south Boulevard Haussmann facade + glowing dome rim
      addFacadeGarland(926, -1187, 1041, -1187, [8, 17, 26], [0xffcc5c, 0xff5a4e, 0xfff4d4]);
      addFacadeGarland(925, -1285, 925, -1187, [14, 26], [0xffd878, 0xfff6dc]);
      // Printemps Haussmann facade
      addFacadeGarland(640, -1235, 745, -1218, [8, 18, 26], [0xffe08a, 0x90d4ff, 0xffffff]);
      // Place de la Concorde North Palaces (Hôtel de Crillon & Hôtel de la Marine)
      addFacadeGarland(148, -522, 248, -482, [10, 21], [0xffe08c, 0xfff6dc]);
      addFacadeGarland(268, -475, 368, -438, [10, 21], [0xffe08c, 0xfff6dc]);

      // 7. TUILERIES CHRISTMAS MARKET (La Magie de Noël): chalets, overhead light arches, tree & Grande Roue
      const terrace = line(TERRACE);
      const chalets = [];
      const roofs = [0xb3262b, 0x2d6b45, 0x8a4b2a];
      for (let d = 0; d < terrace.len; d += 9) {
        for (const side of [-8, 8]) {
          const [x, z] = terrace.at(d, side);
          if (Math.abs(d - terrace.len * 0.6) < 34 || isNearTree(x, z, 3)) continue;
          const y = heightAt(x, z) + 0.2;
          chalets.push({ x, y, z, turn: terrace.angle + (side > 0 ? 0 : Math.PI), color: roofs[chalets.length % 3] });
          for (const s of [-2.4, 0, 2.4]) {
            for (const e of [-2.5, 2.5]) {
              festivePts.push({
                at: [x + terrace.dx * s - terrace.dz * e, y + 2.8, z + terrace.dz * s + terrace.dx * e],
                color: 0xffc86e,
                size: 5.5,
                phase: d + s,
                speed: 2.4,
              });
            }
          }
        }
        // Overhead festive golden light arches spanning across the market promenade
        if (d % 27 === 0 && Math.abs(d - terrace.len * 0.6) > 36) {
          for (let k = -4; k <= 4; k++) {
            const side = k * 2.1;
            const [ax, az] = terrace.at(d, side);
            const archLift = 6.2 + (1 - (k / 4) ** 2) * 2.4;
            festivePts.push({ at: [ax, heightAt(ax, az) + archLift, az], color: k % 2 ? 0xfff4d0 : 0xffcf64, size: 6.4, phase: d + k, speed: 3.8 });
          }
        }
      }
      // Tuileries market entrance Christmas tree
      const [mtX, mtZ] = terrace.at(26, 0);
      addChristmasTree(mtX, mtZ, 12.5, 3.6, 0x1f5e38, [0xffd870, 0xff4e42, 0xfff6dc], 0xffe888);

      const hut = new THREE.BoxGeometry(3.4, 2.8, 5.4).translate(0, 1.4, 0);
      const roof = new THREE.CylinderGeometry(0.1, 3.3, 2, 4).rotateY(Math.PI / 4).scale(1, 1, 1.3).translate(0, 3.8, 0);
      props.add(
        scatter(hut, new THREE.MeshStandardMaterial({ color: 0x8c5a34, roughness: 0.88, emissive: 0x8a4a18, emissiveIntensity: 0.85 }), chalets.map(({ color, ...c }) => c)),
        scatter(roof, new THREE.MeshStandardMaterial({ roughness: 0.78 }), chalets),
      );

      // Merged sculpted Christmas trees + glowing star toppers (only 2 draw calls for all 21 trees!)
      if (xmasTreeGeos.length > 0) {
        const treeMat = painted();
        treeMat.emissive.setHex(0x163222);
        treeMat.emissiveIntensity = 0.25;
        props.add(new THREE.Mesh(mergeGeometries(xmasTreeGeos), treeMat));
      }
      const starMat = painted();
      starMat.emissive.setHex(0xffd870);
      starMat.emissiveIntensity = 1.4;
      if (starGeos.length > 0) props.add(new THREE.Mesh(mergeGeometries(starGeos), starMat));

      // Grande Roue de Paris (54 m illuminated Ferris wheel with animated chasing lights)
      const [wx, wz] = terrace.at(terrace.len * 0.6);
      const RADIUS = 27;
      const wheel = new THREE.Group();
      const rim = [];
      const wheelBulbPts = [];
      for (const e of [-1.6, 1.6]) rim.push(paint(new THREE.TorusGeometry(RADIUS, 0.35, 5, 48).translate(0, 0, e), 0xf4f4f0));
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const spoke = new THREE.BoxGeometry(RADIUS, 0.2, 0.2).translate(RADIUS / 2, 0, 0).rotateZ(a);
        rim.push(paint(spoke, 0xe4e8ea), paint(new THREE.IcosahedronGeometry(1.7, 1).translate(Math.cos(a) * (RADIUS + 1.6), Math.sin(a) * (RADIUS + 1.6), 0), k % 2 ? 0xc62f33 : 0xffffff));
        for (let r = 4; r <= RADIUS; r += 3.0) {
          wheelBulbPts.push({
            at: [Math.cos(a) * r, Math.sin(a) * r, 0],
            color: r > RADIUS - 2.5 ? 0xffe696 : (k % 2 ? 0xfff2cc : 0xff624e),
            size: r > RADIUS - 2.5 ? 8.2 : 6.4,
            phase: a * 3.0 + r * 0.22,
            speed: 5.2,
          });
        }
      }
      const wheelMat = painted();
      wheelMat.emissive.setHex(0xffd9a8);
      const wheelLights = createFestiveLights(wheelBulbPts);
      wheel.add(new THREE.Mesh(mergeGeometries(rim), wheelMat), wheelLights.points);
      const stand = new THREE.Group();
      const ground = heightAt(wx, wz);
      const hub = RADIUS + 6;
      const legs = [];
      for (const e of [-1, 1]) {
        for (const s of [-1, 1]) {
          const leg = new THREE.CylinderGeometry(0.45, 0.6, Math.hypot(hub, 11), 6).rotateZ(s * Math.atan2(11, hub)).translate(s * 5.5, -hub / 2, e * 3.6);
          legs.push(paint(leg, 0xf4f4f0));
        }
      }
      legs.push(paint(new THREE.CylinderGeometry(1.1, 1.1, 9, 10).rotateX(Math.PI / 2), 0xc62f33));
      stand.add(wheel, new THREE.Mesh(mergeGeometries(legs), wheelMat));
      stand.position.set(wx, ground + hub, wz);
      stand.rotation.y = terrace.angle + Math.PI / 2;
      props.add(stand);

      const cityLights = createFestiveLights(festivePts);
      props.add(cityLights.points);
      return {
        props,
        update(elapsed, night) {
          wheel.rotation.z = elapsed * 0.09;
          cityLights.uniforms.uTime.value = elapsed;
          cityLights.uniforms.uOpacity.value = 0.28 + night * 0.88;
          wheelLights.uniforms.uTime.value = elapsed;
          wheelLights.uniforms.uOpacity.value = 0.22 + night * 0.95;
          wheelMat.emissiveIntensity = night * 0.42;
          starMat.emissiveIntensity = 0.4 + night * 1.8;
        },
      };
    },
  };

  const built = {};
  let active = null;
  return {
    group,
    set(id) {
      if (active) active.props.visible = false;
      active = null;
      if (!builders[id]) return;
      if (!built[id]) {
        built[id] = builders[id]();
        built[id].props.name = `Theme_${id}`;
        built[id].props.traverse((o) => { if (o.isInstancedMesh || o.isPoints) o.frustumCulled = false; });
        group.add(built[id].props);
      }
      active = built[id];
      active.props.visible = true;
    },
    update(elapsed, nightFactor) { active?.update?.(elapsed, nightFactor); },
    /** What a theme adds that can be heard, for shared/sound.js. */
    getSounds: () => active?.sounds,
  };
}

function createSparkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.18, 'rgba(255,255,255,0.9)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function createLeafTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 190; i++) {
    const r = Math.sqrt(noise(i)) * size * 0.47;
    const a = noise(i + 0.3) * Math.PI * 2;
    const shade = 190 + Math.floor(noise(i + 0.7) * 65);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.beginPath();
    ctx.ellipse(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, 8, 5, a * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
