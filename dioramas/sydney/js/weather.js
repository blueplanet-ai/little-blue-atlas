import * as THREE from 'three';
import { isLite, prefersCalm } from './device.js';

/**
 * Live weather: turns a weather report into a look, and holds what falls, what gets wet and the lightning.
 * environment.js mixes the look into the sky and the light, and names the city's ground in `SOAKS`.
 * The same file in every city.
 */

// How each kind of weather looks. `gloom` is how dark the cloud cover is, `haze` thickens the distance,
// `lamps` is how many windows are lit by day, `wet` is how wet the ground is.
const KINDS = {
  dry: { gloom: 0, cover: 0, haze: 1, lamps: 0, wet: 0 },
  overcast: { gloom: 0.12, cover: 1, haze: 1.3, lamps: 0, wet: 0 },
  fog: { gloom: 0.05, cover: 1, haze: 2.2, lamps: 0.05, wet: 0.15 },
  drizzle: { gloom: 0.42, cover: 1, haze: 2.5, lamps: 0.12, wet: 0.65 },
  rain: { gloom: 0.7, cover: 1, haze: 3.1, lamps: 0.24, wet: 0.95 },
  storm: { gloom: 1, cover: 1, haze: 3.5, lamps: 0.34, wet: 1 },
  snow: { gloom: 0.2, cover: 1, haze: 3, lamps: 0.12, wet: 0.2 },
};

const FREEZING = [56, 57, 66, 67];
const LIGHT = [51, 56, 61, 66, 71, 77, 80, 85];
const HEAVY = [55, 57, 65, 67, 75, 82, 86];

/** Which weather a WMO code from Open-Meteo stands for. `strength` is how much falls, 0 to 1. */
function kindOf(code) {
  const grade = (light, normal, heavy) => (LIGHT.includes(code) ? light : HEAVY.includes(code) ? heavy : normal);
  const named = (name) => `${grade('Light ', '', 'Heavy ')}${name}`.replace(/^./, (c) => c.toUpperCase());
  if (code === 96 || code === 99) return { kind: 'storm', falls: 'hail', label: 'Thunderstorm with hail', ico: 'hail', strength: 1, fog: 0.2, hail: code === 99 ? 1 : 0.8 };
  if (code >= 95) return { kind: 'storm', label: 'Thunderstorm', ico: 'storm', strength: 1, fog: 0.2 };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', label: named('snow'), ico: 'snow', strength: grade(0.45, 0.7, 1), fog: 0.2 };
  if (FREEZING.includes(code)) return { ...kindOf(code < 60 ? 53 : code === 66 ? 61 : 63), label: code < 60 ? 'Freezing drizzle' : 'Freezing rain', ico: 'ice', ice: 1 };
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
  const look = { ...KINDS[type.kind], snow: 0, hail: 0, ice: 0, blow: 0 };
  if (type.kind === 'snow') look.snow = type.strength;
  // Heavy rain is darker than light rain
  if (type.kind === 'rain') look.gloom += (type.strength - 0.8) * 0.7;
  // It rained within the past hour: the streets are still wet
  if (type.strength === 0 && (current.precipitation ?? 0) > 0) look.wet = Math.max(look.wet, 0.6);
  const windMs = (current.wind_speed_10m ?? 0) * windUnit;
  // From about 8 m/s (18 mph) trees sway and the water shows whitecaps
  look.blow = THREE.MathUtils.clamp((windMs - 8) / 8, 0, 1);
  if (type.kind === 'snow' && type.strength === 1 && windMs >= 13) {
    type.label = 'Blizzard';
    look.haze = 4.6;
    type.fog = 0.2;
  }
  // On a dry day the wind carries leaves
  if (type.strength === 0 && type.kind !== 'fog' && windMs >= 11) {
    Object.assign(type, { falls: 'wind', label: `${type.label} and windy`, ico: 'wind' });
  }
  const from = THREE.MathUtils.degToRad(current.wind_direction_10m ?? 270);
  return {
    ...look,
    ...type,
    falls: type.falls ?? (type.strength ? type.kind : null), // which of FALLING is in the air
    fallStrength: type.falls === 'wind' ? look.blow : type.strength,
    cloudCover,
    windMs,
    // Where the wind blows to: +x is east, +z is south
    wind: { x: -Math.sin(from) * windMs, z: Math.cos(from) * windMs },
    temperature: Math.round(current.temperature_2m),
  };
}

// ---- What falls or flies: rain, hail, snow, leaves ----

const COUNT = isLite ? 4500 : 9000;
const BOX = new THREE.Vector3(260, 170, 260); // metres round the camera
// `length` and `width` shape a streak. `bits` is the share that is round instead (flakes, hailstones, leaves)
// and `size` how big those are. `weight` is how little the wind pushes it aside.
const RAIN_COLOR = 0xdfe8ee;
const FALLING = {
  drizzle: { speed: 42, length: 1.4, width: 0.8, alpha: 0.34, bits: 0, size: 0, weight: 9, color: RAIN_COLOR },
  rain: { speed: 70, length: 3.4, width: 1, alpha: 0.52, bits: 0, size: 0, weight: 9, color: RAIN_COLOR },
  storm: { speed: 84, length: 4.6, width: 1.1, alpha: 0.62, bits: 0, size: 0, weight: 9, color: RAIN_COLOR },
  hail: { speed: 84, length: 3.6, width: 1, alpha: 0.7, bits: 0.5, size: 2.3, weight: 12, color: 0xffffff },
  snow: { speed: 7, length: 0, width: 1, alpha: 0.9, bits: 1, size: 2.6, weight: 5, color: RAIN_COLOR },
  wind: { speed: 34, length: 26, width: 0.9, alpha: 0.3, bits: 0.55, size: 3.4, weight: 0, color: 0xf4f8fa },
};

/** Streaks, flakes, hailstones or leaves in a box that goes with the camera, so there is weather near you wherever you look from. */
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
    uBits: { value: 0 },
    uSize: { value: 1 },
    uFlutter: { value: 0 },
    uLeaves: { value: 0 },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(RAIN_COLOR) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform vec3 uBox, uFall, uDir;
      uniform float uLength, uWidth, uBits, uSize, uFlutter, uLeaves, uTime;
      varying float vAlpha, vBit, vLeaf;
      varying vec2 vShape;
      void main() {
        vec3 p = aSeed * uBox + uFall;
        vBit = step(fract(aSeed.x * 97.0), uBits - 0.001);
        vLeaf = vBit * uLeaves * (0.5 + 0.5 * aSeed.z);
        p.xz += uFlutter * 1.6 * vec2(sin(uTime * 0.9 + aSeed.y * 40.0), cos(uTime * 0.7 + aSeed.x * 40.0));
        p = cameraPosition + mod(p - cameraPosition, uBox) - uBox * 0.5;
        float dist = distance(p, cameraPosition);
        // Never thinner than about a pixel, or far streaks sparkle
        float halfWidth = max(0.012, dist * 0.00065) * mix(uWidth, uSize, vBit);
        vec4 view = viewMatrix * vec4(p, 1.0);
        if (vBit > 0.5) {
          float tumble = mix(1.0, 0.25 + 0.75 * abs(sin(uTime * 4.0 + aSeed.y * 60.0)), uLeaves);
          view.xy += vec2(position.x, (position.y * 2.0 - 1.0) * tumble) * halfWidth;
        } else {
          vec3 side = normalize(cross(uDir, p - cameraPosition) + vec3(1e-5));
          view = viewMatrix * vec4(p + side * position.x * halfWidth - uDir * position.y * uLength, 1.0);
        }
        vShape = vec2(position.x, position.y);
        vAlpha = smoothstep(4.0, 14.0, dist) * (1.0 - smoothstep(80.0, 128.0, dist));
        // Leaves stay near the ground
        if (vLeaf > 0.0) vAlpha *= 3.0 * (1.0 - smoothstep(60.0, 130.0, p.y));
        gl_Position = projectionMatrix * view;
        // From far away the near plane is beyond the rain (controls.js), so keep the rain just inside it
        gl_Position.z = max(gl_Position.z, -0.9999 * gl_Position.w);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying float vAlpha, vBit, vLeaf;
      varying vec2 vShape;
      void main() {
        float streak = 1.0 - vShape.y * 0.8;
        float flake = 1.0 - smoothstep(0.4, 1.0, length(vec2(vShape.x, vShape.y * 2.0 - 1.0)));
        vec3 color = vLeaf > 0.0 ? mix(vec3(0.2, 0.16, 0.05), vec3(0.42, 0.2, 0.05), vLeaf) : uColor;
        gl_FragColor = vec4(color, uAlpha * vAlpha * mix(streak, flake, vBit));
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
    const streak = FALLING[kind];
    mesh.visible = Boolean(streak) && strength * amount > 0.01;
    if (!mesh.visible) return;
    const isSnow = kind === 'snow';
    const isWind = kind === 'wind';
    const lean = new THREE.Vector2(wind.x, wind.z);
    const windSpeed = lean.length(); // m/s
    // Heavy drops fall nearly straight, a blizzard is mostly sideways, and leaves only sink a little
    if (isWind) lean.setLength(1);
    else lean.divideScalar(streak.weight).clampLength(0, isSnow ? 0.9 + Math.max(0, windSpeed - 9) * 0.15 : 0.9);
    uniforms.uDir.value.set(lean.x, isWind ? -0.05 : -1, lean.y).normalize();
    if (!prefersCalm) {
      const { value } = uniforms.uFall;
      const speed = streak.speed * (isSnow ? 1 + Math.max(0, windSpeed - 6) * 0.25 : 1);
      value.addScaledVector(uniforms.uDir.value, speed * dt);
      for (const axis of ['x', 'y', 'z']) value[axis] %= BOX[axis];
      uniforms.uTime.value = elapsed;
    }
    uniforms.uLength.value = streak.length;
    uniforms.uWidth.value = streak.width;
    uniforms.uBits.value = streak.bits;
    uniforms.uSize.value = streak.size;
    uniforms.uFlutter.value = isSnow || isWind ? 1 : 0;
    uniforms.uLeaves.value = isWind ? 1 : 0;
    uniforms.uColor.value.setHex(streak.color);
    uniforms.uAlpha.value = streak.alpha * amount * (0.4 + 0.6 * dayFactor);
    geometry.instanceCount = Math.round(COUNT * (isWind ? 0.06 + strength * 0.1 : kind === 'drizzle' ? 0.3 + strength * 0.8 : strength));
  }
  return { mesh, update };
}

// ---- Wet, white and icy ground, snow on everything else ----

const TREES = /TreeCrowns$/; // name every city's tree crowns like this, and they turn white and sway too
const WATER_LEVEL = 0.65; // the same in every city. Nothing settles on the ground below it
const NO_SNOW = /Water|Bed$|^PlinthCap|^EarthStrata|^StudioFloor/; // the water, and the stand the model is on

/**
 * Lets streets, sidewalks, piers, roofs and lawns get wet, white or icy, and lets snow settle on trees,
 * landmarks and everything else that faces up, without touching their colors,
 * which themes also change. Call it once, before the shaders are compiled.
 * `soaks` lists [mesh or material names, how much darker, how much it mirrors the sky, how white snow makes it (1 if left out)].
 */
export function createWetGround(scene, soaks) {
  const uniforms = {
    uWet: { value: 0 }, uSnow: { value: 0 }, uHail: { value: 0 }, uIce: { value: 0 }, uBlow: { value: 0 }, uSwayTime: { value: 0 },
    uWetSky: { value: new THREE.Color() },
  };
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
uniform float uWet, uSnow, uHail, uIce;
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
float ashore = smoothstep(${WATER_LEVEL}, ${WATER_LEVEL + 0.3}, vWetPos.y);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.88), ashore * uSnow * ${(0.55 * white).toFixed(2)});
if (uHail + uIce > 0.01) {
  float groundDist = distance(cameraPosition, vWetPos);
  // Hailstones lie in drifts. Far away they are an even dusting, or they would flicker
  float drifts = smoothstep(0.35, 0.75, wetNoise(vWetPos.xz / 5.0) * 0.6 + wetNoise(vWetPos.xz / 1.3) * 0.4);
  // Round stones, each at its own spot in a 40 cm cell
  vec2 cell = floor(vWetPos.xz * 2.5);
  vec2 spot = 0.3 + 0.4 * vec2(wetHash(cell), wetHash(cell + 17.3));
  float stone = 1.0 - smoothstep(0.2, 0.3, distance(fract(vWetPos.xz * 2.5), spot));
  float stones = drifts * mix(0.25 + 0.75 * stone, 0.45, smoothstep(12.0, 45.0, groundDist));
  float hail = mix(stones, 0.24, smoothstep(60.0, 260.0, groundDist));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.92), ashore * uHail * 0.75 * hail);
  // Ice is pale blue, with cloudy patches
  float frost = mix(wetNoise(vWetPos.xz / 9.0), 0.5, smoothstep(300.0, 900.0, groundDist));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.66, 0.78), ashore * uIce * (0.06 + 0.3 * frost));
}`)
        .replace('#include <opaque_fragment>', /* glsl */ `if (uWet > 0.01) {
  float wetDist = distance(cameraPosition, vWetPos);
  float grazing = pow(1.0 - clamp((cameraPosition.y - vWetPos.y) / wetDist, 0.0, 1.0), 2.0);
  // Puddles near the camera, an even sheen further off where they would only flicker
  float puddle = smoothstep(0.42, 0.68, wetNoise(vWetPos.xz / 7.0) * 0.7 + wetNoise(vWetPos.xz / 2.6) * 0.3);
  puddle = mix(puddle, 0.4, smoothstep(250.0, 800.0, wetDist));
  puddle = mix(puddle, 0.7, uIce); // ice shines all over
  outgoingLight = mix(outgoingLight, uWetSky, uWet * ${mirror.toFixed(2)} * (0.08 + 0.72 * grazing) * (0.45 + 0.55 * puddle));
}
#include <opaque_fragment>`);
    };
    material.needsUpdate = true;
  });

  // Everything else that is solid: white, or glazed with ice, where it faces up
  scene.traverse((mesh) => {
    const material = mesh.material;
    if (!mesh.isMesh || !material?.isMeshStandardMaterial || material.transparent || done.has(material) || NO_SNOW.test(mesh.name)) return;
    done.add(material);
    const isTree = TREES.test(mesh.name);
    const before = material.onBeforeCompile;
    const key = `snowcap-${isTree}-${material.customProgramCacheKey()}`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      if (isTree) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uBlow, uSwayTime;')
          .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
float swayPhase = dot(instanceMatrix[3].xz, vec2(0.021, 0.034));
transformed.xz += uBlow * (0.35 + 0.65 * sin(uSwayTime * 2.3 - swayPhase) + 0.25 * sin(uSwayTime * 5.1 + swayPhase * 7.0));
#endif`);
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uWet, uSnow, uIce;')
        .replace('#include <lights_physical_fragment>', /* glsl */ `float facesUp = smoothstep(${isTree ? '-0.35, 0.45' : '0.3, 0.75'}, dot(normal, viewMatrix[1].xyz));
${isTree ? 'diffuseColor.rgb *= 1.0 - uWet * 0.22;\n' : ''}diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.88), min(1.0, uSnow * 1.15) * facesUp * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.78, 0.86), uIce * facesUp * ${isTree ? '0.5' : '0.3'});
#include <lights_physical_fragment>`);
    };
    material.needsUpdate = true;
  });

  return {
    /** `look` is what environment.js eases: wet, snow, hail, ice and blow, each 0 to 1. */
    update(look, sky, elapsed) {
      uniforms.uWet.value = look.wet;
      uniforms.uSnow.value = look.snow;
      uniforms.uHail.value = look.hail;
      uniforms.uIce.value = look.ice;
      uniforms.uBlow.value = look.blow;
      if (!prefersCalm) uniforms.uSwayTime.value = elapsed;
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
