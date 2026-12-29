import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isLite } from './device.js';

/**
 * Fleet Week air show: six plain grey jets over the bay north of Pier 39, on a loop of four acts:
 * a six-jet pass, two jets crossing, a four-jet loop, and a climb that bursts apart.
 *
 * Every jet's place is a function of the time since the show began, so its smoke trail is a fixed curve
 * and is built once. The shader shows the part of it that has just been flown and lets it widen and fade.
 */

const CENTRE = new THREE.Vector3(330, 0, -2100);
const SPEED = 190; // m/s
const CYCLE = 60; // seconds from one six-jet pass to the next
const SMOKE_LIFE = 13;
const JET_SCALE = 2.6; // larger than life, or the jets would be specks beside the ships
const UP = new THREE.Vector3(0, 1, 0);

const level = (deg) => new THREE.Vector3(Math.cos(THREE.MathUtils.degToRad(deg)), 0, Math.sin(THREE.MathUtils.degToRad(deg)));
const place = (out, dir, along, y) => out.copy(CENTRE).addScaledVector(dir, along).setY(y);

/** Straight and level, `lead` metres from the centre at the act's first moment. */
const pass = (deg, lead, y) => {
  const dir = level(deg);
  return (s, out) => place(out, dir, s - lead, y);
};

/** In along a line, once round a vertical circle, and out along the same line. */
const loop = (deg, lead, y, r) => {
  const dir = level(deg);
  const round = Math.PI * 2 * r;
  return (s, out) => {
    const d = s - lead;
    if (d < 0) return place(out, dir, d, y);
    if (d > round) return place(out, dir, d - round, y);
    return place(out, dir, Math.sin(d / r) * r, y + r - Math.cos(d / r) * r);
  };
};

/** Towards the city low over the water, straight up, then each jet arcs outwards its own way and flies off level. */
const burst = (deg, y0, y1, r) => {
  const run = 520;
  const pull = 110; // radius of the pull-up
  const south = level(90);
  const dir = level(deg);
  const turn = (Math.PI / 2) * r;
  const up = y1 - y0 - pull;
  return (d, out) => {
    if (d < run) return place(out, south, d - run - pull, y0);
    const a = (d - run) / pull;
    if (a < Math.PI / 2) return place(out, south, (Math.sin(a) - 1) * pull, y0 + (1 - Math.cos(a)) * pull);
    const s = d - run - (Math.PI / 2) * pull;
    if (s < up) return place(out, dir, 0, y0 + pull + s);
    if (s < up + turn) return place(out, dir, r - Math.cos((s - up) / r) * r, y1 + Math.sin((s - up) / r) * r);
    return place(out, dir, r + s - up - turn, y1 + r);
  };
};

const TRIANGLE = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2]];
const DIAMOND = [[0, 0], [-1, 1], [1, 1], [0, 2]];
const GAP = 40; // metres between neighbours in a formation

// roll leans the formation towards the city, so its shape shows. start and end are seconds into the cycle
const FLIGHTS = [
  ...TRIANGLE.map(([across, back]) => ({ start: -4, end: 13, path: pass(4, 1560, 330), across, back, roll: 0.75 })),
  ...[1, -1].map((way) => ({ start: 13, end: 27, path: pass(way > 0 ? 2 : 182, 1330 - way * 18, 310 + way * 14), across: 0, back: 0, roll: way * 0.9 })),
  ...DIAMOND.map(([across, back]) => ({ start: 23, end: 45, path: loop(-28, 1150, 245, 180), across, back, roll: 0 })),
  ...[-20, 25, 65, 110, 160, 205].map((deg, i) => ({ start: 38.5, end: 57, path: burst(deg, 60, 330, 160), across: 0, back: i * 1.05, roll: 0 })),
];

const tmpNext = new THREE.Vector3();
const ahead = new THREE.Vector3();
const side = new THREE.Vector3();
const top = new THREE.Vector3();
const basis = new THREE.Matrix4();

/** Where flight f is at `time` seconds into the cycle. Fills `pos`, and leaves its heading in `ahead`, `side` and `top`. */
function fly(f, time, pos) {
  const s = Math.max(0, (time - f.start) * SPEED - f.back * GAP);
  f.path(s, pos);
  f.path(s + 1, tmpNext);
  ahead.subVectors(tmpNext, pos).normalize();
  // The first heading of the flight fixes left and right, so a loop does not flip them at the top
  f.left ??= new THREE.Vector3().crossVectors(UP, ahead).normalize();
  side.copy(f.left).addScaledVector(ahead, -f.left.dot(ahead)).normalize();
  top.crossVectors(ahead, side);
  side.applyAxisAngle(ahead, f.roll);
  top.applyAxisAngle(ahead, f.roll);
  return pos.addScaledVector(side, f.across * GAP * 0.8);
}

function buildJet(paint) {
  const dark = 0x3d464f;
  const grey = 0x59646e;
  const slab = (pts, y) => {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y, 0);
  };
  const parts = [
    paint(new THREE.ConeGeometry(0.85, 5, 8).rotateX(Math.PI / 2).translate(0, 0, 6), grey),
    paint(new THREE.CylinderGeometry(0.85, 1, 8, 8).rotateX(Math.PI / 2).scale(1.35, 0.9, 1).translate(0, 0, -0.5), grey),
    paint(new THREE.SphereGeometry(0.7, 8, 6).scale(0.85, 0.8, 2.4).translate(0, 0.75, 3.4), 0x1e262e),
  ];
  for (const m of [1, -1]) {
    const at = (pts) => (m > 0 ? pts : pts.map(([x, z]) => [-x, z]).reverse());
    parts.push(
      paint(slab(at([[0.8, 3], [5.9, -1.6], [5.9, -3], [0.8, -3.2]]), 0.1), dark),
      paint(slab(at([[0.8, -4], [3.5, -6], [3.5, -7], [0.8, -6.4]]), 0.05), dark),
      paint(new THREE.CylinderGeometry(0.62, 0.52, 2.6, 8).rotateX(Math.PI / 2).translate(m * 0.68, 0, -5.4), 0x2a3138),
      paint(new THREE.BoxGeometry(0.16, 2.5, 2.2).translate(0, 1.25, 0).rotateX(-0.35).rotateZ(-m * 0.35).translate(m * 1.05, 0.5, -4.2), dark),
    );
  }
  return mergeGeometries(parts).scale(JET_SCALE, JET_SCALE, JET_SCALE);
}

function buildSmoke() {
  const step = isLite ? 0.2 : 0.12; // seconds of flight per piece
  const position = [];
  const heading = [];
  const born = [];
  const edge = [];
  const index = [];
  const pos = new THREE.Vector3();
  for (const f of FLIGHTS) {
    const from = f.start + (f.back * GAP) / SPEED;
    const count = Math.ceil((f.end - from) / step);
    const base = born.length;
    for (let i = 0; i <= count; i++) {
      const t = from + ((f.end - from) * i) / count;
      fly(f, t, pos).addScaledVector(ahead, -7 * JET_SCALE);
      for (const e of [-1, 1]) {
        position.push(pos.x, pos.y, pos.z);
        heading.push(ahead.x, ahead.y, ahead.z);
        born.push(t);
        edge.push(e);
      }
      if (i) {
        const a = base + i * 2;
        index.push(a - 2, a - 1, a, a - 1, a + 1, a);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('heading', new THREE.Float32BufferAttribute(heading, 3));
  geo.setAttribute('born', new THREE.Float32BufferAttribute(born, 1));
  geo.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(index);
  const uniforms = { uTime: { value: 0 }, uLight: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
attribute vec3 heading;
attribute float born;
attribute float edge;
uniform float uTime;
varying float vAge;
varying float vEdge;
varying float vAlong;
void main() {
  float since = uTime - born;
  // Pieces still to be flown on the first round have a negative age and stay hidden
  vAge = since < 0.0 ? -1.0 : mod(since, ${CYCLE.toFixed(1)});
  vEdge = edge;
  vAlong = born;
  vec3 p = position + vec3(2.2, -0.6, 1.0) * max(vAge, 0.0);
  vec3 across = normalize(cross(heading, cameraPosition - p) + vec3(0.0, 1e-4, 0.0));
  float width = 3.2 + 15.0 * (1.0 - exp(-max(vAge, 0.0) * 0.22));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + across * edge * width, 1.0);
}`,
    fragmentShader: `
uniform float uLight;
varying float vAge;
varying float vEdge;
varying float vAlong;
void main() {
  if (vAge < 0.0 || vAge > ${SMOKE_LIFE.toFixed(1)}) discard;
  float t = vAge / ${SMOKE_LIFE.toFixed(1)};
  float puffs = 0.5 + 0.5 * sin(vAlong * 9.0 + vEdge * 1.7) * sin(vAlong * 23.0 - vEdge * 2.3);
  float body = 1.0 - smoothstep(0.35 - 0.2 * t, 1.0, abs(vEdge) + 0.22 * t * puffs);
  float alpha = body * (1.0 - t * t) * mix(1.0, 0.6, t);
  vec3 col = mix(vec3(0.74, 0.80, 0.88), vec3(1.0), 0.62 + 0.38 * vEdge * 0.4 + 0.2 * puffs);
  gl_FragColor = vec4(col * uLight, alpha);
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.renderOrder = 3;
  return { mesh, uniforms };
}

export function createAirShow(paint, material) {
  const group = new THREE.Group();
  group.name = 'FleetWeekAirShow';
  const smoke = buildSmoke();
  const jets = new THREE.InstancedMesh(buildJet(paint), material, FLIGHTS.length);
  jets.frustumCulled = false;
  group.add(jets, smoke.mesh);
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();

  /** `show` is the number of seconds since the theme was picked. */
  function update(show, daylight) {
    group.visible = daylight > 0.5;
    if (!group.visible) {
      for (const f of FLIGHTS) f.on = false;
      return;
    }
    smoke.uniforms.uTime.value = show;
    smoke.uniforms.uLight.value = 0.35 + 0.65 * daylight;
    FLIGHTS.forEach((f, i) => {
      // The first act starts before zero, so near the end of a round it already belongs to the next one
      let t = show % CYCLE;
      if (t > CYCLE + f.start) t -= CYCLE;
      const on = t >= f.start + (f.back * GAP) / SPEED && t <= f.end;
      if (on) fly(f, t, pos);
      f.on = on; // for the sound
      if (on) (f.at ??= new THREE.Vector3()).copy(pos);
      const fade = on ? Math.min(1, (t - f.start) * 1.5, (f.end - t) * 1.2) : 0;
      basis.makeBasis(side, top, ahead).setPosition(pos).scale(size.setScalar(Math.max(fade, 0.0001)));
      if (!on) basis.makeScale(0, 0, 0);
      jets.setMatrixAt(i, basis);
    });
    jets.instanceMatrix.needsUpdate = true;
  }
  return { group, update, flights: FLIGHTS };
}
