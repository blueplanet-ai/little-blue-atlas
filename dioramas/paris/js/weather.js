import * as THREE from 'three';
import { isLite, prefersCalm } from './device.js';

/**
 * Live weather: turns a weather report into a look, and holds what falls, what gets wet and the lightning.
 * environment.js mixes the look into the sky and the light, and names the city's ground in `SOAKS`.
 * The same file in every city.
 */

// How each kind of weather looks. `gloom` is how dark the cloud cover is, `haze` thickens the distance,
// `length` and `width` shape a falling streak, `lamps` is how many windows are lit by day.
const KINDS = {
  dry: { gloom: 0, cover: 0, haze: 1, lamps: 0, wet: 0 },
  overcast: { gloom: 0.12, cover: 1, haze: 1.3, lamps: 0, wet: 0 },
  fog: { gloom: 0.05, cover: 1, haze: 2.2, lamps: 0.05, wet: 0.15 },
  drizzle: { gloom: 0.42, cover: 1, haze: 2.5, lamps: 0.12, wet: 0.65 },
  rain: { gloom: 0.7, cover: 1, haze: 3.1, lamps: 0.24, wet: 0.95 },
  storm: { gloom: 1, cover: 1, haze: 3.5, lamps: 0.34, wet: 1 },
  snow: { gloom: 0.2, cover: 1, haze: 3, lamps: 0.12, wet: 0.2 },
};

const LIGHT = [51, 56, 61, 66, 71, 77, 80, 85];
const HEAVY = [55, 57, 65, 67, 75, 82, 86];

/** Which weather a WMO code from Open-Meteo stands for. `strength` is how much falls, 0 to 1. */
function kindOf(code) {
  const grade = (light, normal, heavy) => (LIGHT.includes(code) ? light : HEAVY.includes(code) ? heavy : normal);
  const named = (name) => `${grade('Light ', '', 'Heavy ')}${name}`.replace(/^./, (c) => c.toUpperCase());
  if (code >= 95) return { kind: 'storm', label: 'Thunderstorm', ico: 'storm', strength: 1, fog: 0.35 };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', label: named('snow'), ico: 'snow', strength: grade(0.45, 0.7, 1), fog: 0.2 };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: 'rain', label: named('rain'), ico: 'rain', strength: grade(0.6, 0.8, 1), fog: 0.25 };
  if (code >= 51 && code <= 57) return { kind: 'drizzle', label: 'Drizzle', ico: 'rain', strength: grade(0.32, 0.42, 0.5), fog: 0.22 };
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Fog', ico: 'fog', strength: 0, fog: 0.65 };
  if (code === 3) return { kind: 'overcast', label: 'Overcast', ico: 'cloud', strength: 0, fog: 0.12 };
  if (code === 2) return { kind: 'dry', label: 'Partly cloudy', ico: 'partly', strength: 0, fog: 0.04 };
  if (code === 1) return { kind: 'dry', label: 'Mostly clear', ico: 'partly', strength: 0, fog: 0 };
  return { kind: 'dry', label: 'Clear', ico: 'sun', strength: 0, fog: 0 };
}

/** Reads the `current` part of an Open-Meteo report. `windUnit` is one unit of its wind speed in m/s, km/h if left out. */
export function readWeather(current = {}, windUnit = 1 / 3.6) {
  if (!Number.isFinite(current.temperature_2m)) throw new Error('The weather report is empty');
  let type = kindOf(current.weather_code ?? 0);
  if (type.strength === 0 && typeof current.visibility === 'number' && current.visibility < 2500) type = kindOf(45);
  const cloudCover = THREE.MathUtils.clamp((current.cloud_cover ?? 25) / 100, 0, 1);
  if (type.kind === 'dry' && cloudCover > 0.9) type = { ...kindOf(3), label: type.label, ico: type.ico };
  const look = { ...KINDS[type.kind] };
  // Heavy rain is darker than light rain
  if (type.kind === 'rain') look.gloom += (type.strength - 0.8) * 0.7;
  // It rained within the past hour: the streets are still wet
  if (type.strength === 0 && (current.precipitation ?? 0) > 0) look.wet = Math.max(look.wet, 0.6);
  const windMs = (current.wind_speed_10m ?? 0) * windUnit;
  const from = THREE.MathUtils.degToRad(current.wind_direction_10m ?? 270);
  return {
    ...type,
    ...look,
    cloudCover,
    windMs,
    // Where the wind blows to: +x is east, +z is south
    wind: { x: -Math.sin(from) * windMs, z: Math.cos(from) * windMs },
    temperature: Math.round(current.temperature_2m),
  };
}

// ---- Rain and snow ----

const COUNT = isLite ? 4500 : 9000;
const BOX = new THREE.Vector3(260, 170, 260); // metres round the camera
const STREAK = {
  drizzle: { speed: 42, length: 1.4, width: 0.8, alpha: 0.34 },
  rain: { speed: 70, length: 3.4, width: 1, alpha: 0.52 },
  storm: { speed: 84, length: 4.6, width: 1.1, alpha: 0.62 },
  snow: { speed: 7, length: 0, width: 2.6, alpha: 0.9 },
};

/** Streaks or flakes in a box that goes with the camera, so there is weather near you wherever you look from. */
export function createPrecipitation() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = Float32Array.from({ length: COUNT * 3 }, Math.random);
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  const uniforms = {
    uBox: { value: BOX },
    uFall: { value: new THREE.Vector3() }, // how far everything has fallen, within one box
    uDir: { value: new THREE.Vector3(0, -1, 0) },
    uLength: { value: 3 },
    uWidth: { value: 1 },
    uAlpha: { value: 0 },
    uFlake: { value: 0 },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xdfe8ee) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform vec3 uBox, uFall, uDir;
      uniform float uLength, uWidth, uFlake, uTime;
      varying float vAlpha;
      varying vec2 vShape;
      void main() {
        vec3 p = aSeed * uBox + uFall;
        p.xz += uFlake * 1.6 * vec2(sin(uTime * 0.9 + aSeed.y * 40.0), cos(uTime * 0.7 + aSeed.x * 40.0));
        p = cameraPosition + mod(p - cameraPosition, uBox) - uBox * 0.5;
        float dist = distance(p, cameraPosition);
        // Never thinner than about a pixel, or far streaks sparkle
        float halfWidth = max(0.012, dist * 0.00065) * uWidth;
        vec4 view = viewMatrix * vec4(p, 1.0);
        if (uFlake > 0.5) {
          view.xy += vec2(position.x, position.y * 2.0 - 1.0) * halfWidth;
        } else {
          vec3 side = normalize(cross(uDir, p - cameraPosition) + vec3(1e-5));
          view = viewMatrix * vec4(p + side * position.x * halfWidth - uDir * position.y * uLength, 1.0);
        }
        vShape = vec2(position.x, position.y);
        vAlpha = smoothstep(4.0, 14.0, dist) * (1.0 - smoothstep(80.0, 128.0, dist));
        gl_Position = projectionMatrix * view;
        // From far away the near plane is beyond the rain (controls.js), so keep the rain just inside it
        gl_Position.z = max(gl_Position.z, -0.9999 * gl_Position.w);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha, uFlake;
      varying float vAlpha;
      varying vec2 vShape;
      void main() {
        float streak = 1.0 - vShape.y * 0.8;
        float flake = 1.0 - smoothstep(0.4, 1.0, length(vec2(vShape.x, vShape.y * 2.0 - 1.0)));
        gl_FragColor = vec4(uColor, uAlpha * vAlpha * mix(streak, flake, uFlake));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Precipitation';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20; // after the fog bank
  mesh.visible = false;

  /** `amount` fades it in and out. With Reduce Motion on, the rain hangs still. */
  function update(kind, strength, amount, wind, dayFactor, dt, elapsed) {
    const streak = STREAK[kind];
    mesh.visible = Boolean(streak) && strength * amount > 0.01;
    if (!mesh.visible) return;
    const isSnow = kind === 'snow';
    // Drops fall at about 9 m/s and flakes at 2, and the wind carries them along
    const drift = 1 / (isSnow ? 5 : 9);
    const lean = new THREE.Vector2(wind.x * drift, wind.z * drift).clampLength(0, 0.9);
    uniforms.uDir.value.set(lean.x, -1, lean.y).normalize();
    if (!prefersCalm) {
      const { value } = uniforms.uFall;
      value.addScaledVector(uniforms.uDir.value, streak.speed * dt);
      for (const axis of ['x', 'y', 'z']) value[axis] %= BOX[axis];
      uniforms.uTime.value = elapsed;
    }
    uniforms.uLength.value = streak.length;
    uniforms.uWidth.value = streak.width;
    uniforms.uFlake.value = isSnow ? 1 : 0;
    uniforms.uAlpha.value = streak.alpha * amount * (0.4 + 0.6 * dayFactor);
    geometry.instanceCount = Math.round(COUNT * (kind === 'drizzle' ? 0.3 + strength * 0.8 : strength));
  }
  return { mesh, update };
}

// ---- Wet ground ----

/**
 * Lets streets, sidewalks, piers, roofs and lawns get wet or white without touching their colors,
 * which themes also change. Call it once, before the shaders are compiled.
 * `soaks` lists [mesh or material names, how much darker, how much it mirrors the sky, how white snow makes it (1 if left out)].
 */
export function createWetGround(scene, soaks) {
  const uniforms = { uWet: { value: 0 }, uSnow: { value: 0 }, uWetSky: { value: new THREE.Color() } };
  const done = new Set();
  scene.traverse((mesh) => {
    const material = mesh.material;
    if (!mesh.isMesh || !material?.isMeshStandardMaterial || done.has(material)) return;
    const soak = soaks.find(([names]) => names.test(mesh.name) || names.test(material.name));
    if (!soak) return;
    done.add(material);
    const [, darker, mirror, white = 1] = soak;
    const before = material.onBeforeCompile;
    const key = `wet-${darker}-${mirror}-${white}-${material.customProgramCacheKey()}`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWetPos;')
        .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
vec4 wetPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wetPos = instanceMatrix * wetPos;
#endif
vWetPos = (modelMatrix * wetPos).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
uniform float uWet, uSnow;
uniform vec3 uWetSky;
varying vec3 vWetPos;
float wetHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wetNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
diffuseColor.rgb *= 1.0 - uWet * ${darker.toFixed(2)};
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.88), uSnow * ${(0.55 * white).toFixed(2)});`)
        .replace('#include <opaque_fragment>', /* glsl */ `if (uWet > 0.01) {
  float wetDist = distance(cameraPosition, vWetPos);
  float grazing = pow(1.0 - clamp((cameraPosition.y - vWetPos.y) / wetDist, 0.0, 1.0), 2.0);
  // Puddles near the camera, an even sheen further off where they would only flicker
  float puddle = smoothstep(0.42, 0.68, wetNoise(vWetPos.xz / 7.0) * 0.7 + wetNoise(vWetPos.xz / 2.6) * 0.3);
  puddle = mix(puddle, 0.4, smoothstep(250.0, 800.0, wetDist));
  outgoingLight = mix(outgoingLight, uWetSky, uWet * ${mirror.toFixed(2)} * (0.08 + 0.72 * grazing) * (0.45 + 0.55 * puddle));
}
#include <opaque_fragment>`);
    };
    material.needsUpdate = true;
  });
  return {
    update(wet, snow, sky) {
      uniforms.uWet.value = wet;
      uniforms.uSnow.value = snow;
      uniforms.uWetSky.value.copy(sky);
    },
  };
}

// ---- Lightning ----

/** One soft glow in the clouds every 14 to 34 seconds: a quick rise, a slow fall, never a flicker. */
export function createLightning() {
  const dir = new THREE.Vector3(0, 0.2, -1);
  const strike = { id: 0, age: Infinity, distance: 0 };
  let next = 6;

  function update(isStorm, dt) {
    strike.age += dt;
    if (!isStorm) {
      next = 6;
      return 0;
    }
    next -= dt;
    if (next <= 0) {
      next = 14 + Math.random() * 20;
      strike.id++;
      strike.age = 0;
      strike.distance = 500 + Math.random() * 1200; // metres, for the thunder
      const angle = Math.random() * Math.PI * 2;
      dir.set(Math.cos(angle), 0.16, Math.sin(angle)).normalize();
    }
    // No flash for people who ask for less motion. They still hear the thunder
    if (prefersCalm || strike.age > 1.6) return 0;
    return strike.age < 0.09 ? strike.age / 0.09 : Math.exp(-(strike.age - 0.09) * 3.4);
  }
  return { update, dir, strike };
}
