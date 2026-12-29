import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The people in the streets. Those near the camera are drawn in detail, those far away as one simple shape.
 * This file is the same in every city; the clothes come from `wardrobe` in pedestrians.js.
 */

// Colour slots a body part can take. Every person gets their own colour for the first five.
const SKIN = 0, HAIR = 1, TOP = 2, BOTTOM = 3, ACCENT = 4, DARK = 5;

const UP = new THREE.Vector3(0, 1, 0);
// swing: how far the part turns as the person walks, around the height `pivot`
function part(geo, slot, { at = [0, 0, 0], turn = [0, 0, 0], stretch = [1, 1, 1], swing = 0, pivot = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...stretch)));
  const n = g.attributes.position.count;
  const rig = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rig.set([slot, swing, pivot], i * 3);
  g.setAttribute('rig', new THREE.BufferAttribute(rig, 3));
  return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const tube = (top, bottom, h, sides = 6, open = true) => new THREE.CylinderGeometry(top, bottom, h, sides, 1, open);
const ball = (r, w = 7, h = 5) => new THREE.SphereGeometry(r, w, h);
const dome = (r, cut = 0.55) => new THREE.SphereGeometry(r, 8, 3, 0, Math.PI * 2, 0, Math.PI * cut);
// a line from a to b, for a lead, a strap or a handle
function rod(a, b, r, slot) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const g = tube(r, r, d.length(), 3);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  const m = va.add(vb).multiplyScalar(0.5);
  return part(g, slot, { at: [m.x, m.y, m.z] });
}

// People face +z and are about 2.6 units tall, like the figures they replace
function legs({ slot = BOTTOM, bare = false, shorts = false } = {}) {
  const out = [];
  for (const s of [-1, 1]) {
    const o = { swing: s * 0.5, pivot: 1.1 };
    if (shorts) {
      out.push(part(tube(0.14, 0.18, 0.45), slot, { at: [s * 0.135, 0.9, 0], ...o }));
      out.push(part(tube(0.11, 0.08, 0.62), SKIN, { at: [s * 0.135, 0.42, 0], ...o }));
    } else out.push(part(tube(bare ? 0.1 : 0.14, bare ? 0.08 : 0.11, 1.0), bare ? SKIN : slot, { at: [s * 0.135, 0.6, 0], ...o }));
    out.push(part(box(0.19, 0.13, 0.36), DARK, { at: [s * 0.135, 0.065, 0.06], ...o }));
  }
  return out;
}
function arms({ slot = TOP, short = false, forward = false } = {}) {
  const out = [];
  for (const s of [-1, 1]) {
    if (forward) {
      out.push(part(tube(0.1, 0.09, 0.75), slot, { at: [s * 0.36, 1.62, 0.28], turn: [-1.05, 0, 0] }));
      out.push(part(box(0.13, 0.13, 0.13), SKIN, { at: [s * 0.36, 1.42, 0.64] }));
      continue;
    }
    const o = { swing: -s * 0.42, pivot: 1.85 };
    const tilt = [0, 0, s * 0.12];
    if (short) {
      out.push(part(tube(0.11, 0.12, 0.3), slot, { at: [s * 0.38, 1.73, 0], turn: tilt, ...o }));
      out.push(part(tube(0.075, 0.06, 0.52), SKIN, { at: [s * 0.42, 1.35, 0], turn: tilt, ...o }));
    } else {
      out.push(part(tube(0.11, 0.085, 0.72), slot, { at: [s * 0.4, 1.53, 0], turn: tilt, ...o }));
      out.push(part(box(0.12, 0.15, 0.13), SKIN, { at: [s * 0.45, 1.1, 0], ...o }));
    }
  }
  return out;
}
const torso = (h = 0.98, bottom = 0.31) => part(tube(0.34, bottom, h, 7, false), TOP, { at: [0, 1.96 - h / 2, 0], stretch: [1, 1, 0.74] });
const head = () => [
  part(ball(0.29), SKIN, { at: [0, 2.32, 0], stretch: [0.92, 1.08, 0.95] }),
  part(tube(0.1, 0.12, 0.16, 5), SKIN, { at: [0, 2.0, 0] }),
];
const HAIR_STYLES = {
  short: () => [part(dome(0.31, 0.5), HAIR, { at: [0, 2.37, -0.035], turn: [-0.62, 0, 0] })],
  bob: () => [
    part(dome(0.315, 0.52), HAIR, { at: [0, 2.37, -0.03], turn: [-0.62, 0, 0] }),
    part(tube(0.3, 0.33, 0.36, 7), HAIR, { at: [0, 2.24, -0.13], stretch: [1, 1, 0.65] }),
  ],
  long: () => [
    part(dome(0.315, 0.52), HAIR, { at: [0, 2.37, -0.03], turn: [-0.62, 0, 0] }),
    part(box(0.5, 0.72, 0.17), HAIR, { at: [0, 2.05, -0.22] }),
  ],
  tail: () => [
    part(dome(0.31, 0.5), HAIR, { at: [0, 2.37, -0.035], turn: [-0.62, 0, 0] }),
    part(new THREE.ConeGeometry(0.1, 0.5, 5), HAIR, { at: [0, 2.2, -0.38], turn: [Math.PI + 0.35, 0, 0] }),
  ],
};
const cap = () => [
  part(dome(0.335, 0.5), ACCENT, { at: [0, 2.4, 0] }),
  part(box(0.36, 0.04, 0.26), ACCENT, { at: [0, 2.41, 0.38] }),
];
const sunHat = () => [
  part(tube(0.24, 0.31, 0.22, 8, false), ACCENT, { at: [0, 2.56, -0.02] }),
  part(tube(0.52, 0.54, 0.035, 10, false), ACCENT, { at: [0, 2.46, -0.02] }),
];
const beret = () => [part(ball(0.35, 8, 4), ACCENT, { at: [0.06, 2.58, -0.03], stretch: [1, 0.36, 1], turn: [0, 0, -0.18] })];
const scarf = () => part(tube(0.2, 0.24, 0.17, 7), ACCENT, { at: [0, 1.99, 0.01] });
const coatSkirt = (slot, h, w) => part(tube(0.26, w, h, 8), slot, { at: [0, 1.16 - h / 2, 0], stretch: [1, 1, 0.95] });

const FIGURES = {
  casual: () => [...legs(), torso(), ...arms(), ...head(), ...HAIR_STYLES.short()],
  summer: () => [...legs({ shorts: true }), torso(), ...arms({ short: true }), ...head(), ...HAIR_STYLES.tail()],
  dress: () => [...legs({ bare: true }), torso(0.86, 0.23), coatSkirt(TOP, 0.62, 0.45), ...arms({ short: true }), ...head(), ...HAIR_STYLES.long()],
  coat: () => [...legs(), torso(0.9, 0.27), coatSkirt(TOP, 0.58, 0.43), ...arms(), scarf(), ...head(), ...HAIR_STYLES.bob()],
  backpacker: () => [...legs(), torso(), ...arms(), part(box(0.46, 0.62, 0.25), ACCENT, { at: [0, 1.6, -0.34] }), ...head(), ...HAIR_STYLES.short(), ...cap()],
  hat: (hat) => [...legs(), torso(), ...arms(), ...head(), ...HAIR_STYLES.bob(), ...(hat === 'beret' ? beret() : sunHat()),
    part(box(0.12, 0.34, 0.36), ACCENT, { at: [0.52, 1.12, 0] }), rod([0.5, 1.28, 0], [-0.2, 1.94, 0.16], 0.025, ACCENT)],
  dogWalker: () => [...legs(), torso(), ...arms(), ...head(), ...HAIR_STYLES.short(),
    rod([0.45, 1.12, 0.1], [0.42, 0.62, 1.1], 0.018, DARK),
    part(box(0.24, 0.26, 0.62), HAIR, { at: [0.42, 0.46, 1.2] }),
    part(box(0.2, 0.22, 0.24), HAIR, { at: [0.42, 0.7, 1.55] }),
    part(box(0.12, 0.11, 0.15), DARK, { at: [0.42, 0.66, 1.72] }),
    part(box(0.05, 0.26, 0.05), HAIR, { at: [0.42, 0.68, 0.88], turn: [-0.5, 0, 0] }),
    ...[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => part(box(0.07, 0.36, 0.08), HAIR, { at: [0.42 + a * 0.08, 0.18, 1.2 + b * 0.23] }))],
  pram: () => [...legs(), torso(), ...arms({ forward: true }), ...head(), ...HAIR_STYLES.tail(),
    rod([-0.3, 1.42, 0.66], [-0.24, 0.6, 1.0], 0.025, DARK), rod([0.3, 1.42, 0.66], [0.24, 0.6, 1.0], 0.025, DARK), rod([-0.36, 1.42, 0.66], [0.36, 1.42, 0.66], 0.03, DARK),
    part(box(0.5, 0.34, 0.85), ACCENT, { at: [0, 0.78, 1.25] }),
    part(new THREE.CylinderGeometry(0.4, 0.4, 0.52, 8, 1, false, 0, Math.PI), ACCENT, { at: [0, 0.92, 1.1], turn: [0, 0, Math.PI / 2] }),
    ...[-0.24, 0.24].flatMap((x) => [rod([x, 0.17, 0.95], [x, 0.66, 1.5], 0.025, DARK), rod([x, 0.17, 1.55], [x, 0.66, 1.0], 0.025, DARK)]),
    ...[[-1, 0.95], [1, 0.95], [-1, 1.55], [1, 1.55]].map(([a, z]) => part(tube(0.17, 0.17, 0.06, 8, false), DARK, { at: [a * 0.27, 0.17, z], turn: [0, 0, Math.PI / 2] }))],
};

// About as light as a figure can be while still showing hair, clothes and legs
const farFigure = () => [
  part(box(0.4, 1.1, 0.26), BOTTOM, { at: [0, 0.55, 0] }),
  part(tube(0.36, 0.38, 1.0, 5), TOP, { at: [0, 1.5, 0], stretch: [1, 1, 0.75] }),
  part(ball(0.31, 6, 4), SKIN, { at: [0, 2.3, 0] }),
  part(new THREE.SphereGeometry(0.34, 6, 2, 0, Math.PI * 2, 0, Math.PI * 0.5), HAIR, { at: [0, 2.36, -0.03], turn: [-0.5, 0, 0] }),
];

const DETAIL_DISTANCE = 260; // metres from the camera; beyond this a person is a few pixels tall
const STEPS = 4.2; // leg swing per second that matches the walking speed, so feet don't slide

const SKINS = [0xf6d3b8, 0xeec09c, 0xdba27a, 0xc68a5f, 0xa56b45, 0x7d4e33, 0x5b3826];
const HAIRS = [0x1d1a1a, 0x2f2320, 0x4a3226, 0x74492c, 0xa8713c, 0xd6b06a, 0x9b9a98, 0xdedbd5, 0x8c3b22];
const RIG_VERTEX = /* glsl */`
  attribute vec3 rig;
  attribute float iPhase;
  uniform float uWalk;
  vec3 walk(vec3 p, float pivot, float swing) {
    float a = sin(uWalk + iPhase) * swing;
    float c = cos(a), s = sin(a);
    p.y -= pivot;
    return vec3(p.x, p.y * c - p.z * s + pivot, p.y * s + p.z * c);
  }`;

function patch(material, uWalk, coloured) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWalk = uWalk;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIG_VERTEX}${coloured ? 'attribute vec3 iSkin, iHair, iTop, iBottom, iAccent; varying vec3 vCloth;' : ''}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = walk(position, rig.z, rig.y);');
    if (!coloured) return;
    shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = walk(normal, 0.0, rig.y);
        vCloth = rig.x < 0.5 ? iSkin : rig.x < 1.5 ? iHair : rig.x < 2.5 ? iTop : rig.x < 3.5 ? iBottom : rig.x < 4.5 ? iAccent : vec3(0.025, 0.025, 0.03);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCloth;');
  };
  material.customProgramCacheKey = () => `people-${coloured}`;
  return material;
}

// Repeatable random numbers, so everyone looks the same on each visit
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLOURS = ['iSkin', 'iHair', 'iTop', 'iBottom', 'iAccent'];

/**
 * walkers: each needs `phase`, and `level: true` where the ground is flat enough for a pram or a dog
 * wardrobe: { mix, tops, bottoms, accents, hat }
 * Each frame: begin(cameraPosition, seconds), then place() for everyone in sight, then finish().
 */
export function createPeople(walkers, wardrobe) {
  const group = new THREE.Group();
  const rnd = random(20261229);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const uWalk = { value: 0 };
  const material = patch(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }), uWalk, true);
  const depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), uWalk, false);

  function crowd(name, parts, size) {
    const geo = mergeGeometries(parts);
    for (const key of COLOURS) geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3));
    geo.setAttribute('iPhase', new THREE.InstancedBufferAttribute(new Float32Array(size), 1));
    const mesh = new THREE.InstancedMesh(geo, material, size);
    mesh.name = `People_${name}`;
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    mesh.frustumCulled = false; // the people of one kind are spread over the whole city
    mesh.count = 0;
    group.add(mesh);
    return { mesh, used: 0, holds: new Int32Array(size).fill(-1), recoloured: false };
  }

  const col = new THREE.Color();
  const sizes = {};
  const people = walkers.map((w) => {
    let type = pick(wardrobe.mix);
    if (!w.level && (type === 'pram' || type === 'dogWalker')) type = 'casual';
    sizes[type] = (sizes[type] || 0) + 1;
    const child = !['pram', 'dogWalker', 'coat'].includes(type) && rnd() < 0.1;
    const colours = new Float32Array(15);
    [SKINS, HAIRS, wardrobe.tops, wardrobe.bottoms, wardrobe.accents]
      .forEach((list, k) => col.setHex(pick(list)).toArray(colours, k * 3));
    return { type, colours, size: child ? 0.62 : 0.94 + rnd() * 0.12, phase: w.phase, near: false };
  });
  const crowds = { far: crowd('far', farFigure(), walkers.length) };
  for (const type of Object.keys(sizes)) crowds[type] = crowd(type, FIGURES[type](wardrobe.hat), sizes[type]);
  const all = Object.values(crowds);

  const dummy = new THREE.Object3D();
  const eye = new THREE.Vector3();

  return {
    group,
    begin(cameraPosition, seconds) {
      eye.copy(cameraPosition);
      uWalk.value = seconds * STEPS;
      for (const c of all) c.used = 0;
    },
    place(i, x, y, z, heading, scale) {
      const p = people[i];
      // a little slack, so nobody flips back and forth at the limit
      const reach = DETAIL_DISTANCE * (p.near ? 1.08 : 1);
      p.near = (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < reach * reach;
      const c = crowds[p.near ? p.type : 'far'];
      const k = c.used++;
      const s = scale * p.size;
      dummy.position.set(x, y + Math.abs(Math.cos(uWalk.value + p.phase)) * 0.07 * s, z);
      dummy.rotation.y = heading;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      c.mesh.setMatrixAt(k, dummy.matrix);
      if (c.holds[k] === i) return;
      c.holds[k] = i;
      c.recoloured = true;
      const { attributes } = c.mesh.geometry;
      COLOURS.forEach((key, n) => attributes[key].setXYZ(k, p.colours[n * 3], p.colours[n * 3 + 1], p.colours[n * 3 + 2]));
      attributes.iPhase.setX(k, p.phase);
    },
    finish() {
      for (const c of all) {
        c.mesh.count = c.used;
        c.mesh.visible = c.used > 0;
        c.mesh.instanceMatrix.needsUpdate = true;
        if (!c.recoloured) continue;
        c.recoloured = false;
        for (const key of [...COLOURS, 'iPhase']) c.mesh.geometry.attributes[key].needsUpdate = true;
      }
    },
  };
}
