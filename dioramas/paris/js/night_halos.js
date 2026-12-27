import * as THREE from 'three';

/**
 * Soft screen-scaled additive glows around Paris's evening landmarks, bridges, and seasonal illuminations.
 * Draws all halos in a single draw call (~0 triangles) and fades smoothly both close-up (where 3D lamps
 * are crisp) and at extreme distance so glows never turn into blobs.
 *
 * Each spot: {
 *   position: THREE.Vector3 | [x, y, z],
 *   radius: number,          // world units
 *   color: number,           // hex color
 *   strength: number,        // intensity multiplier
 *   theme?: string,          // optional: 'everyday' (default), 'christmas', 'bastille', 'spring', 'autumn'
 *   phase?: number,          // optional animation phase offset
 *   pulse?: number,          // optional twinkle/pulse amplitude (0..1)
 * }
 */
const THEME_IDS = {
  everyday: 0,
  christmas: 1,
  bastille: 2,
  spring: 3,
  autumn: 4,
};

export function createNightHalos(spots) {
  const count = spots.length;
  const posArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);
  const glowArr = new Float32Array(count * 2);
  const metaArr = new Float32Array(count * 3); // [themeId, phase, pulse]
  const tmpColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const s = spots[i];
    const p = Array.isArray(s.position) ? s.position : s.position.toArray();
    posArr[i * 3] = p[0];
    posArr[i * 3 + 1] = p[1];
    posArr[i * 3 + 2] = p[2];

    tmpColor.setHex(s.color);
    colArr[i * 3] = tmpColor.r;
    colArr[i * 3 + 1] = tmpColor.g;
    colArr[i * 3 + 2] = tmpColor.b;

    glowArr[i * 2] = s.radius;
    glowArr[i * 2 + 1] = s.strength;

    metaArr[i * 3] = THEME_IDS[s.theme || 'everyday'] ?? 0;
    metaArr[i * 3 + 1] = s.phase ?? (i * 1.618);
    metaArr[i * 3 + 2] = s.pulse ?? 0.0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glowArr, 2));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 3));

  const uniforms = {
    uNight: { value: 0 },
    uTime: { value: 0 },
    uHalfHeight: { value: 400 },
    uActiveTheme: { value: 0 },
    uEverydayTint: { value: new THREE.Color(0xffffff) },
    uEverydayGain: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
attribute vec3 aColor;
attribute vec2 aGlow;
attribute vec3 aMeta;
uniform float uNight;
uniform float uTime;
uniform float uHalfHeight;
uniform float uActiveTheme;
uniform vec3 uEverydayTint;
uniform float uEverydayGain;
varying vec3 vColor;

void main() {
  float themeId = aMeta.x;
  float visible = (themeId < 0.5 || abs(themeId - uActiveTheme) < 0.25) ? 1.0 : 0.0;
  if (visible < 0.5) {
    vColor = vec3(0.0);
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-view.z, 1.0);
  float nearFade = smoothstep(aGlow.x * 1.1, aGlow.x * 4.2, dist);
  float farFade = 1.0 - smoothstep(2600.0, 5600.0, dist) * 0.45;
  float twinkle = 1.0 + aMeta.z * sin(uTime * 3.6 + aMeta.y);
  vec3 tint = (themeId < 0.5) ? uEverydayTint : vec3(1.0);
  float gain = (themeId < 0.5) ? uEverydayGain : 1.0;
  vColor = aColor * tint * aGlow.y * gain * uNight * nearFade * farFade * max(0.2, twinkle);
  gl_PointSize = clamp(aGlow.x * 2.0 * projectionMatrix[1][1] * uHalfHeight / dist, 0.0, 380.0);
  view.xyz *= max(dist - aGlow.x * 0.55, 1.0) / dist;
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(1.0 - d, 0.0), 4.2) * 0.65;
  float aura = pow(max(1.0 - d, 0.0), 2.1) * 0.55;
  gl_FragColor = vec4(vColor * (core + aura), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'ParisNightHalos';
  points.frustumCulled = false;
  points.visible = false;
  points.raycast = () => {};

  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    uniforms.uHalfHeight.value = renderer.getDrawingBufferSize(size).y * 0.5;
  };

  function setAppearance(id) {
    uniforms.uActiveTheme.value = THEME_IDS[id] ?? 0;
    if (id === 'christmas') {
      uniforms.uEverydayTint.value.setHex(0xfff0d4);
      uniforms.uEverydayGain.value = 1.25;
    } else if (id === 'bastille') {
      uniforms.uEverydayTint.value.setHex(0xeaf2ff);
      uniforms.uEverydayGain.value = 1.2;
    } else if (id === 'autumn') {
      uniforms.uEverydayTint.value.setHex(0xffcb88);
      uniforms.uEverydayGain.value = 1.25;
    } else if (id === 'spring') {
      uniforms.uEverydayTint.value.setHex(0xffe8e0);
      uniforms.uEverydayGain.value = 1.05;
    } else {
      uniforms.uEverydayTint.value.setHex(0xffffff);
      uniforms.uEverydayGain.value = 1.0;
    }
  }

  function update(elapsed, nightFactor) {
    points.visible = nightFactor > 0.02;
    uniforms.uNight.value = Math.pow(nightFactor, 1.15);
    uniforms.uTime.value = elapsed;
  }

  return { points, setAppearance, update };
}
