import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boatWaypoints } from './roads_transit.js';
import { isLite } from './device.js';

/**
 * The dressing for each theme: tulips, flags and a flypast, fallen leaves and river mist, a Christmas market.
 * A theme is built the first time it is picked, so Everyday never pays for it.
 */

// Champs-Élysées, from the Arc de Triomphe to the Place de la Concorde
const CHAMPS = { from: [-1640, -1209], to: [10, -395] };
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
      for (let d = 0; d < avenue.len; d += 23) {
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
      return {
        props,
        update(elapsed, night) {
          flypast.visible = night < 0.5;
          const d = ((elapsed * 95 + 1500) % 4600) - 900;
          const [x, z] = avenue.at(d);
          flypast.position.set(x, 300, z);
          trailMat.opacity = THREE.MathUtils.clamp(Math.min(d + 900, 3700 - d) / 500, 0, 1);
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
      for (const [x, y, z, street] of trees) {
        if (!street) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const wall = [3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5].find((d) => isBuilding(x + dx * d, z + dz * d));
          if (!wall || wall === 3) continue;
          const [cx, cz] = [x + dx * (wall - 2), z + dz * (wall - 2)];
          for (const s of [-3, 0, 3]) lights.push({ at: [cx + (dz ? s : 0), y + 3, cz + (dx ? s : 0)], color: 0xff9d3f });
          break;
        }
      }
      const cafes = glowPoints(lights, 7, spark);
      props.add(cafes);
      return {
        props,
        update(elapsed, night) {
          mistMat.opacity = 0.8 - night * 0.45;
          for (const b of banks) b.sprite.position.set(b.x + Math.sin(elapsed * 0.08 + b.i) * 26, 9 + (b.i % 3) * 2, b.z);
          cafes.material.opacity = 0.35 + night * 0.65;
        },
      };
    },

    christmas() {
      const props = new THREE.Group();
      const avenue = line(CHAMPS);
      const lights = [];
      const alongAvenue = ([x, , z]) => {
        const d = (x - CHAMPS.from[0]) * avenue.dx + (z - CHAMPS.from[1]) * avenue.dz;
        const side = Math.abs((x - CHAMPS.from[0]) * avenue.dz - (z - CHAMPS.from[1]) * avenue.dx);
        return d > 0 && d < avenue.len && side < 30;
      };
      const perTree = isLite ? 14 : 34;
      trees.filter(alongAvenue).forEach(([x, y, z], t) => {
        for (let k = 0; k < perTree; k++) {
          const h = k / perTree;
          const turn = k * 2.4 + t;
          const r = 3.6 * Math.sin(0.35 + h * 2.5);
          lights.push({ at: [x + Math.cos(turn) * r, y + 3 + h * 6.4, z + Math.sin(turn) * r], color: k % 5 === 0 ? 0xffffff : 0xff3a2e });
        }
      });

      // The Tuileries market: two rows of chalets and a big wheel
      const terrace = line(TERRACE);
      const chalets = [];
      const roofs = [0xb3262b, 0x2d6b45, 0x8a4b2a];
      for (let d = 0; d < terrace.len; d += 9) {
        for (const side of [-8, 8]) {
          const [x, z] = terrace.at(d, side);
          if (Math.abs(d - terrace.len * 0.6) < 34 || isNearTree(x, z, 3)) continue;
          const y = heightAt(x, z) + 0.2;
          chalets.push({ x, y, z, turn: terrace.angle + (side > 0 ? 0 : Math.PI), color: roofs[chalets.length % 3] });
          // Lamps under the eaves, front and back
          for (const s of [-2.4, 0, 2.4]) {
            for (const e of [-2.5, 2.5]) lights.push({ at: [x + terrace.dx * s - terrace.dz * e, y + 2.6, z + terrace.dz * s + terrace.dx * e], color: 0xffc46b });
          }
        }
      }
      const hut = new THREE.BoxGeometry(3.4, 2.8, 5.4).translate(0, 1.4, 0);
      const roof = new THREE.CylinderGeometry(0.1, 3.3, 2, 4).rotateY(Math.PI / 4).scale(1, 1, 1.3).translate(0, 3.8, 0);
      props.add(
        scatter(hut, new THREE.MeshStandardMaterial({ color: 0x8c5a34, roughness: 0.9, emissive: 0x5c3010, emissiveIntensity: 0.5 }), chalets.map(({ color, ...c }) => c)),
        scatter(roof, new THREE.MeshStandardMaterial({ roughness: 0.8 }), chalets),
      );

      const [wx, wz] = terrace.at(terrace.len * 0.6);
      const RADIUS = 27;
      const wheel = new THREE.Group();
      const rim = [];
      const bulbs = [];
      for (const e of [-1.6, 1.6]) rim.push(paint(new THREE.TorusGeometry(RADIUS, 0.35, 5, 56).translate(0, 0, e), 0xf4f4f0));
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const spoke = new THREE.BoxGeometry(RADIUS, 0.2, 0.2).translate(RADIUS / 2, 0, 0).rotateZ(a);
        rim.push(paint(spoke, 0xe4e8ea), paint(new THREE.IcosahedronGeometry(1.7, 1).translate(Math.cos(a) * (RADIUS + 1.6), Math.sin(a) * (RADIUS + 1.6), 0), k % 2 ? 0xc62f33 : 0xffffff));
        for (let r = 4; r <= RADIUS; r += 3.2) bulbs.push({ at: [Math.cos(a) * r, Math.sin(a) * r, 0], color: k % 2 ? 0xfff0c4 : 0xff6a55 });
      }
      const wheelMat = painted();
      wheelMat.emissive.setHex(0xffd9a8);
      const wheelLights = glowPoints(bulbs, 6, spark);
      wheel.add(new THREE.Mesh(mergeGeometries(rim), wheelMat), wheelLights);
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

      const sparkle = glowPoints(lights, 5.5, spark);
      props.add(sparkle);
      return {
        props,
        update(elapsed, night) {
          wheel.rotation.z = elapsed * 0.09;
          sparkle.material.opacity = 0.25 + night * 0.75;
          wheelMat.emissiveIntensity = night * 0.3;
          wheelLights.material.opacity = night;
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
