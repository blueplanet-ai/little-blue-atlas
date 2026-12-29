import * as THREE from 'three';
import { SLAB } from './slab.js';
import { isLite, prefersCalm } from './device.js';

/**
 * The city's fog: a low bank that comes in over the western hills and stops short of the eastern waterfront.
 * It is a stack of flat sheets with drifting noise, so roofs and towers stand out of it.
 */

const LAYERS = isLite ? 6 : 12;
const LOW = 34;
const HIGH = 142; // metres; most roofs are below this, the towers downtown are above it

const vertexShader = /* glsl */ `
  attribute float aLevel;
  varying vec3 vPos;
  varying float vLevel;
  void main() {
    vPos = position;
    vLevel = aLevel;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uFront;
  uniform float uDensity;
  uniform vec3 uColor;
  uniform vec3 uShade;
  uniform vec2 uMin;
  uniform vec2 uMax;
  varying vec3 vPos;
  varying float vLevel;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    // Drifts east. Each sheet is a little ahead of the one below, which gives the bank a leaning top
    vec2 p = vec2(vPos.x - uTime * 9.0 - vLevel * 70.0, vPos.z + vLevel * 40.0);
    float n = noise(p / 520.0) * 0.55 + noise(p / 190.0 + 7.3) * 0.3 + noise(p / 74.0 + 3.1) * 0.15;
    // Further in along the bay in the north, where the wind comes through the Golden Gate
    float edge = uFront - vPos.x - vPos.z * 0.16 + (n - 0.5) * 900.0;
    float body = smoothstep(0.0, 620.0, edge);
    // Ragged towards the top
    float cover = body * smoothstep(0.24 + vLevel * 0.34, 0.6 + vLevel * 0.22, n + body * 0.16);
    vec2 rim = min(vPos.xz - uMin, uMax - vPos.xz);
    cover *= smoothstep(0.0, 40.0, min(rim.x, rim.y));
    // Thin out round the camera, so a view from the street or a low flight is never blank
    cover *= smoothstep(40.0, 420.0, distance(cameraPosition, vPos));
    float alpha = cover * uDensity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(mix(uShade, uColor, 0.35 + vLevel * 0.65), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** How far the fog has come in on an ordinary day, 0 to 1: in before dawn, burnt off by late morning. */
export function morningFog(hour) {
  return THREE.MathUtils.smoothstep(hour, 2.5, 6) * (1 - THREE.MathUtils.smoothstep(hour, 8, 11));
}

export function createFogBank() {
  const positions = [];
  const levels = [];
  const index = [];
  const [x0, x1, z0, z1] = [SLAB.minX + 3, SLAB.maxX - 3, SLAB.minZ + 3, SLAB.maxZ - 3];
  for (let i = 0; i < LAYERS; i++) {
    const level = i / (LAYERS - 1);
    const y = LOW + (HIGH - LOW) * level;
    positions.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    levels.push(level, level, level, level);
    index.push(...[0, 2, 1, 0, 3, 2].map((k) => k + i * 4));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aLevel', new THREE.Float32BufferAttribute(levels, 1));
  geometry.setIndex(index);
  const uniforms = {
    uTime: { value: 0 },
    uFront: { value: -4000 },
    uDensity: { value: 0 },
    uColor: { value: new THREE.Color() },
    uShade: { value: new THREE.Color() },
    uMin: { value: new THREE.Vector2(x0, z0) },
    uMax: { value: new THREE.Vector2(x1, z1) },
  };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'FogBank';
  mesh.renderOrder = 8; // after the water and the clouds' shadows
  mesh.visible = false;

  const white = new THREE.Color(0xf4f7f9);
  const night = new THREE.Color(0x59616f);

  /** `amount` 0 to 1 moves the front from the western edge to just short of the bay. */
  function update(amount, elapsed, dayFactor, horizon) {
    mesh.visible = amount > 0.02;
    if (!mesh.visible) return;
    uniforms.uTime.value = prefersCalm ? 0 : elapsed;
    uniforms.uFront.value = THREE.MathUtils.lerp(x0 - 500, 900, amount);
    uniforms.uDensity.value = (isLite ? 0.42 : 0.26) * THREE.MathUtils.smoothstep(amount, 0, 0.35);
    uniforms.uColor.value.copy(night).lerp(white, dayFactor).lerp(horizon, 0.18);
    uniforms.uShade.value.copy(uniforms.uColor.value).lerp(horizon, 0.45).multiplyScalar(0.92);
  }
  return { mesh, update };
}
