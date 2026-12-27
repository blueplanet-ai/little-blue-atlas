import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { isLite } from '../device.js';

/**
 * Landmark 1: Tour Eiffel (1889, Gustave Eiffel)
 * Verified dimensions: 125 × 125 m base, decks at 57.6 m, 115.7 m, 276.1 m,
 * iron cupola top at 300 m, broadcast antenna tip at 330 m.
 * - True open wrought-iron lattice with denser upper X-bracing & central elevator core
 * - 4-sided 1st-deck pavilions, arched gallery arcades, 72-scientists golden frieze, dual 2nd-deck balconies
 * - Authentic 3-layer night lighting: 336-projector golden wash, per-bulb independent strobe scintillement,
 *   and rotating summit Phare beacon + starburst
 * - Seasonal night shows: French Tricolore (Bleu/Blanc/Rouge) on Bastille Day, champagne-gold shimmer at Christmas
 */
export function buildEiffelTower(getElevation) {
  const pos = latLonToXZ(48.85826, 2.29448);
  const baseY = Math.max(2.0, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_EiffelTower';
  root.position.set(pos.x, baseY, pos.z);
  root.rotation.y = Math.PI / 4;

  // Shared PBR materials with custom Eiffel floodlight gradient & seasonal mode shader
  const eiffelUniforms = {
    uEiffelMode: { value: 0 }, // 0=gold, 1=christmas shimmer, 2=bastille tricolore, 3=spring rose-gold, 4=autumn amber
    uEiffelTime: { value: 0.0 },
  };
  function attachEiffelLightShader(mat, cacheKey) {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, eiffelUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEiffelPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEiffelPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform int uEiffelMode;
uniform float uEiffelTime;
varying vec3 vEiffelPos;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
{
  float h = clamp(vEiffelPos.y / 300.0, 0.0, 1.0);
  // 336 interior sodium projectors: brightest warm glow in arches & around the 3 decks
  float deckGlow = 1.0
    + 0.35 * exp(-pow((vEiffelPos.y - 52.0) / 18.0, 2.0))
    + 0.28 * exp(-pow((vEiffelPos.y - 116.0) / 18.0, 2.0))
    + 0.32 * exp(-pow((vEiffelPos.y - 278.0) / 22.0, 2.0));
  float grad = mix(1.18, 0.62, pow(h, 0.85)) * deckGlow;

  if (uEiffelMode == 2) {
    // Authentic French Tricolore vertical tiers (Bleu / Blanc / Rouge) with subtle festive pulse
    vec3 cBlue = vec3(0.08, 0.34, 1.48);
    vec3 cWhite = vec3(1.12, 1.10, 1.06);
    vec3 cRed = vec3(1.48, 0.14, 0.16);
    vec3 tri = h < 0.36
      ? mix(cBlue, cWhite, smoothstep(0.28, 0.38, h))
      : mix(cWhite, cRed, smoothstep(0.56, 0.66, h));
    float wave = 0.92 + 0.14 * sin(uEiffelTime * 2.4 - h * 9.0);
    totalEmissiveRadiance = tri * length(totalEmissiveRadiance) * 0.78 * deckGlow * wave;
  } else if (uEiffelMode == 1) {
    // Christmas champagne-gold cascading shimmer
    float cascade = 0.92 + 0.22 * sin(uEiffelTime * 2.2 - h * 12.0);
    vec3 champ = mix(vec3(1.0, 0.86, 0.56), vec3(1.15, 1.08, 0.92), 0.5 + 0.5 * sin(uEiffelTime * 1.5 + h * 8.0));
    totalEmissiveRadiance *= champ * grad * cascade;
  } else if (uEiffelMode == 3) {
    // Spring soft blush-gold lower arches blending to classic Parisian gold
    vec3 tint = mix(vec3(1.10, 0.82, 0.88), vec3(1.0, 0.96, 0.86), smoothstep(0.08, 0.45, h));
    totalEmissiveRadiance *= tint * grad;
  } else {
    totalEmissiveRadiance *= grad;
  }
}`
        );
    };
  }

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x6f5a48, // Brun Tour Eiffel
    roughness: 0.56,
    metalness: 0.48,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.0,
  });
  attachEiffelLightShader(ironMat, 'eiffel_iron_v2');

  const ironDarkMat = new THREE.MeshStandardMaterial({
    color: 0x574638,
    roughness: 0.62,
    metalness: 0.44,
    emissive: new THREE.Color(0xffa438),
    emissiveIntensity: 0.0,
  });
  attachEiffelLightShader(ironDarkMat, 'eiffel_irondark_v2');

  const friezeGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc9a04c,
    roughness: 0.38,
    metalness: 0.72,
    emissive: new THREE.Color(0xffcf64),
    emissiveIntensity: 0.0,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8cfc0,
    roughness: 0.88,
    metalness: 0.04,
  });
  const deckGlassMat = new THREE.MeshStandardMaterial({
    color: 0x456072,
    emissive: new THREE.Color(0xffe09c),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x484d54,
    roughness: 0.45,
    metalness: 0.72,
  });

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  function addStrut(a, b, thickness, mat = ironMat) {
    tmpDir.subVectors(b, a);
    const len = tmpDir.length();
    if (len < 0.05) return;
    tmpMid.addVectors(a, b).multiplyScalar(0.5);
    tmpDir.divideScalar(len);
    tmpQuat.setFromUnitVectors(upVec, tmpDir);
    const m = new THREE.Mesh(unitBox, mat);
    m.position.copy(tmpMid);
    m.quaternion.copy(tmpQuat);
    m.scale.set(thickness, len, thickness);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  function outerHalf(y) {
    if (y <= 57.6) {
      const t = y / 57.6;
      return 62.5 - 26.8 * Math.pow(t, 0.88);
    }
    if (y <= 115.7) {
      const t = (y - 57.6) / (115.7 - 57.6);
      return 35.7 - 15.5 * Math.pow(t, 0.86);
    }
    if (y <= 276.1) {
      const t = (y - 115.7) / (276.1 - 115.7);
      return 20.2 - 12.6 * Math.pow(t, 0.66);
    }
    const t = Math.min(1, (y - 276.1) / 24.0);
    return 7.6 - 2.6 * t;
  }

  function legWidth(y) {
    if (y <= 57.6) {
      const t = y / 57.6;
      return 24.5 - 10.5 * t;
    }
    const t = Math.min(1, (y - 57.6) / (115.7 - 57.6));
    return 14.0 - 5.2 * t;
  }

  // 1. Four monumental masonry foundation caissons
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cOff = 62.5 - 12.25;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(25.5, 5.5, 25.5), stoneMat);
      plinth.position.set(sx * cOff, 0.6, sz * cOff);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      root.add(plinth);
    }
  }

  // 2. Four lower open-lattice legs (0 -> 57.6 m and 57.6 -> 115.7 m)
  function buildLegSegment(yLevels, chordT, braceT) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rings = yLevels.map((y) => {
          const o = outerHalf(y);
          const w = legWidth(y);
          const i = Math.max(0.8, o - w);
          return [
            new THREE.Vector3(sx * o, y, sz * o),
            new THREE.Vector3(sx * i, y, sz * o),
            new THREE.Vector3(sx * i, y, sz * i),
            new THREE.Vector3(sx * o, y, sz * i),
          ];
        });

        for (let lv = 0; lv < rings.length - 1; lv++) {
          const r0 = rings[lv];
          const r1 = rings[lv + 1];
          for (let c = 0; c < 4; c++) {
            const cn = (c + 1) % 4;
            addStrut(r0[c], r1[c], chordT, ironMat);
            addStrut(r1[c], r1[cn], braceT * 1.15, ironDarkMat);
            addStrut(r0[c], r1[cn], braceT, ironDarkMat);
            addStrut(r0[cn], r1[c], braceT, ironDarkMat);
          }
        }
      }
    }
  }

  buildLegSegment([2.5, 13.5, 24.5, 35.5, 46.5, 57.6], 1.55, 0.72);
  buildLegSegment([61.5, 75.0, 88.5, 102.0, 115.7], 1.35, 0.65);

  // 3. Four iconic semicircular decorative wrought-iron arches below the 1st deck
  const archSpanHalf = 37.5;
  const archPeakY = 44.5;
  const archBaseY = 7.0;
  const archSegs = 12;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const sign = side % 2 === 0 ? 1 : -1;
    const prevPts = [];
    for (let k = 0; k <= archSegs; k++) {
      const a = (k / archSegs) * Math.PI;
      const u = -Math.cos(a) * archSpanHalf;
      const y = archBaseY + Math.sin(a) * (archPeakY - archBaseY);
      const planePos = outerHalf(y) - 1.2;
      const pOuter = isX
        ? new THREE.Vector3(u, y, sign * planePos)
        : new THREE.Vector3(sign * planePos, y, u);
      const pInner = isX
        ? new THREE.Vector3(u, y - 3.0, sign * (planePos - 1.0))
        : new THREE.Vector3(sign * (planePos - 1.0), y - 3.0, u);
      prevPts.push([pOuter, pInner]);

      if (k > 0) {
        const [po0, pi0] = prevPts[k - 1];
        addStrut(po0, pOuter, 1.25, ironMat);
        addStrut(pi0, pInner, 1.05, ironDarkMat);
        addStrut(po0, pInner, 0.62, ironDarkMat);
        addStrut(pi0, pOuter, 0.62, ironDarkMat);
      }
      if (k >= 2 && k <= archSegs - 2) {
        const topPos = outerHalf(55.0) - 0.8;
        const pTop = isX
          ? new THREE.Vector3(u, 55.2, sign * topPos)
          : new THREE.Vector3(sign * topPos, 55.2, u);
        addStrut(pOuter, pTop, 0.68, ironDarkMat);
      }
    }
  }

  // 4. Denser upper tapered open-lattice shaft (115.7 m -> 276.1 m -> 300 m) + central elevator core
  const upperY = [122.0, 131, 141, 151, 162, 173, 184, 196, 208, 220, 232, 244, 255, 266, 276.1, 288, 300.0];
  const upperRings = upperY.map((y) => {
    const o = outerHalf(y);
    return [
      new THREE.Vector3(-o, y, -o),
      new THREE.Vector3(o, y, -o),
      new THREE.Vector3(o, y, o),
      new THREE.Vector3(-o, y, o),
    ];
  });
  for (let lv = 0; lv < upperRings.length - 1; lv++) {
    const r0 = upperRings[lv];
    const r1 = upperRings[lv + 1];
    const tFrac = lv / (upperRings.length - 1);
    const cT = 1.22 - 0.45 * tFrac;
    const bT = 0.56 - 0.18 * tFrac;
    for (let c = 0; c < 4; c++) {
      const cn = (c + 1) % 4;
      addStrut(r0[c], r1[c], cT, ironMat);
      addStrut(r1[c], r1[cn], bT * 1.15, ironMat);
      addStrut(r0[c], r1[cn], bT, ironDarkMat);
      addStrut(r0[cn], r1[c], bT, ironDarkMat);
    }
  }
  // Visible central vertical elevator shaft rising between 2nd deck and summit
  const elevCore = new THREE.Mesh(new THREE.BoxGeometry(4.4, 156, 4.4), ironDarkMat);
  elevCore.position.y = 199.0;
  root.add(elevCore);

  // 5. Three Observation Decks (1st at 57.6 m, 2nd at 115.7 m, 3rd Summit at 276.1 m)
  const d1Outer = 71.0;
  const d1Inner = 39.0;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const s = side % 2 === 0 ? 1 : -1;
    const beamLen = isX ? d1Outer : d1Inner;
    const beamDepth = (d1Outer - d1Inner) * 0.5;
    const offset = (d1Outer + d1Inner) * 0.25;
    const deckBox = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? beamLen : beamDepth, 4.2, isX ? beamDepth : beamLen),
      ironMat
    );
    deckBox.position.set(isX ? 0 : s * offset, 58.0, isX ? s * offset : 0);
    deckBox.castShadow = true;
    deckBox.receiveShadow = true;
    root.add(deckBox);

    // Engraved frieze cornice (72 French scientists gold band) & cantilevered promenade balustrade
    const frieze = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? d1Outer + 2.4 : 1.5, 2.0, isX ? 1.5 : d1Outer + 2.4),
      ironDarkMat
    );
    frieze.position.set(isX ? 0 : s * (d1Outer * 0.5 + 0.5), 57.0, isX ? s * (d1Outer * 0.5 + 0.5) : 0);
    root.add(frieze);

    const goldBand = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? d1Outer + 2.6 : 0.4, 0.7, isX ? 0.4 : d1Outer + 2.6),
      friezeGoldMat
    );
    goldBand.position.set(isX ? 0 : s * (d1Outer * 0.5 + 1.1), 57.3, isX ? s * (d1Outer * 0.5 + 1.1) : 0);
    root.add(goldBand);

    // Perimeter arched gallery arcade mullions & 4-sided glazed pavilions on 1st floor
    const pavW = 36;
    const pav = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? pavW : 8.2, 4.4, isX ? 8.2 : pavW),
      deckGlassMat
    );
    pav.position.set(isX ? 0 : s * (offset - 1.4), 62.2, isX ? s * (offset - 1.4) : 0);
    root.add(pav);

    // Decorative promenade parapet rail & gallery pillars along all 4 sides
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? d1Outer + 3.0 : 0.7, 1.3, isX ? 0.7 : d1Outer + 3.0),
      ironMat
    );
    rail.position.set(isX ? 0 : s * (d1Outer * 0.5 + 1.2), 60.8, isX ? s * (d1Outer * 0.5 + 1.2) : 0);
    root.add(rail);
    for (let u = -28; u <= 28; u += 7) {
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.65, 4.6, 0.65), ironDarkMat);
      mull.position.set(isX ? u : s * (d1Outer * 0.5 + 0.8), 62.2, isX ? s * (d1Outer * 0.5 + 0.8) : u);
      root.add(mull);
    }
  }

  // Second Deck (115.7 m, two-tier cantilevered gallery & viewing balconies)
  const d2Low = new THREE.Mesh(new THREE.BoxGeometry(43.0, 3.0, 43.0), ironMat);
  d2Low.position.y = 115.4;
  d2Low.castShadow = true;
  const d2BalconyA = new THREE.Mesh(new THREE.BoxGeometry(45.2, 1.1, 45.2), ironDarkMat);
  d2BalconyA.position.y = 117.4;
  const d2Glass = new THREE.Mesh(new THREE.BoxGeometry(36.0, 3.8, 36.0), deckGlassMat);
  d2Glass.position.y = 119.5;
  const d2Mid = new THREE.Mesh(new THREE.BoxGeometry(40.2, 1.8, 40.2), ironMat);
  d2Mid.position.y = 122.0;
  const d2UpperGlass = new THREE.Mesh(new THREE.BoxGeometry(31.0, 2.8, 31.0), deckGlassMat);
  d2UpperGlass.position.y = 124.2;
  const d2Top = new THREE.Mesh(new THREE.BoxGeometry(34.0, 1.4, 34.0), ironDarkMat);
  d2Top.position.y = 126.0;
  root.add(d2Low, d2BalconyA, d2Glass, d2Mid, d2UpperGlass, d2Top);

  // Third (Summit) Deck (276.1 m) + Lantern Cupola (300 m) + Broadcast Antenna (330 m)
  const d3Base = new THREE.Mesh(new THREE.BoxGeometry(19.6, 3.0, 19.6), ironMat);
  d3Base.position.y = 276.1;
  const d3Glass = new THREE.Mesh(new THREE.BoxGeometry(16.2, 4.4, 16.2), deckGlassMat);
  d3Glass.position.y = 279.6;
  const d3Upper = new THREE.Mesh(new THREE.BoxGeometry(17.8, 1.8, 17.8), ironDarkMat);
  d3Upper.position.y = 282.5;
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.4, 8.5, 8), ironMat);
  cupola.position.y = 296.0;
  const cupolaCap = new THREE.Mesh(new THREE.SphereGeometry(4.2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), ironDarkMat);
  cupolaCap.position.y = 300.2;
  const antennaLower = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.85, 13.0, 6), mastMat);
  antennaLower.position.y = 309.5;
  const antennaTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.85, 15.0, 6), mastMat);
  antennaTop.position.y = 322.5; // Tip lands right at 330.0 m
  root.add(d3Base, d3Glass, d3Upper, cupola, cupolaCap, antennaLower, antennaTop);

  // 6. Moving / dynamic night elements (excluded from mergeStatic)
  const dynamicSkip = new Set();

  // Rotating twin summit searchlight beams (Phare de la Tour Eiffel) + 4-point starburst
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 302.0;
  const beamGeo = new THREE.ConeGeometry(28, 380, 14, 1, true);
  beamGeo.translate(0, -190, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamTex = createBeaconFadeTexture();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    map: beamTex,
    alphaMap: beamTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamA = new THREE.Mesh(beamGeo, beamMat);
  const beamB = new THREE.Mesh(beamGeo, beamMat);
  beamB.rotation.y = Math.PI;
  const beaconBulb = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0 })
  );
  const flareMat = new THREE.SpriteMaterial({
    map: createStarburstTexture(),
    color: 0xfff8e2,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beaconFlare = new THREE.Sprite(flareMat);
  beaconFlare.scale.set(36, 36, 1);
  beaconGroup.add(beamA, beamB, beaconBulb, beaconFlare);
  root.add(beaconGroup);
  dynamicSkip.add(beaconGroup);

  // Authentic per-bulb independent twinkling diamond sparkle (Scintillement, 900 desktop / 420 lite)
  const sparkleCount = isLite ? 420 : 900;
  const sparklePos = new Float32Array(sparkleCount * 3);
  const sparklePhase = new Float32Array(sparkleCount);
  const sparkleFreq = new Float32Array(sparkleCount);
  const sparkleSize = new Float32Array(sparkleCount);
  for (let i = 0; i < sparkleCount; i++) {
    const t = Math.pow(i / sparkleCount, 0.78);
    const sy = 10 + t * 288;
    const oh = outerHalf(sy) * 0.99;
    const face = i % 4;
    const h1 = Math.sin(i * 41.7 + 3.1) * 43758.5453;
    const h2 = Math.sin(i * 73.3 + 1.9) * 23421.631;
    const h3 = Math.sin(i * 19.1 + 7.7) * 19131.113;
    const u = (h1 - Math.floor(h1)) * 2 - 1;
    let sx = 0, sz = 0;
    if (face === 0) { sx = u * oh; sz = oh; }
    else if (face === 1) { sx = u * oh; sz = -oh; }
    else if (face === 2) { sx = oh; sz = u * oh; }
    else { sx = -oh; sz = u * oh; }
    sparklePos[i * 3] = sx;
    sparklePos[i * 3 + 1] = sy;
    sparklePos[i * 3 + 2] = sz;
    sparklePhase[i] = (h2 - Math.floor(h2)) * Math.PI * 2;
    sparkleFreq[i] = 4.5 + (h3 - Math.floor(h3)) * 7.5;
    sparkleSize[i] = 5.5 + (h1 - Math.floor(h1)) * 5.0;
  }
  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePos, 3));
  sparkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(sparklePhase, 1));
  sparkleGeo.setAttribute('aFreq', new THREE.BufferAttribute(sparkleFreq, 1));
  sparkleGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkleSize, 1));

  const sparkleUniforms = {
    uTime: { value: 0 },
    uGlow: { value: 0 },
    uColor: { value: new THREE.Color(0xfff8e6) },
    uHalfHeight: { value: 400 },
  };
  const sparkleMat = new THREE.ShaderMaterial({
    uniforms: sparkleUniforms,
    vertexShader: `
attribute float aPhase;
attribute float aFreq;
attribute float aSize;
uniform float uTime;
uniform float uGlow;
uniform float uHalfHeight;
varying float vFlash;
void main() {
  // Crisp independent strobe flash per bulb (resembling the 20,000 real scintillement flashbulbs)
  float s = 0.5 + 0.5 * sin(uTime * aFreq + aPhase);
  vFlash = (0.12 + 0.88 * pow(s, 7.0)) * uGlow;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 1.0);
  gl_PointSize = clamp(aSize * (0.65 + 0.85 * pow(s, 5.0)) * projectionMatrix[1][1] * uHalfHeight / dist, 1.5, 42.0);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `
uniform vec3 uColor;
varying float vFlash;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  // Crisp diamond cross-star sparkle core
  float core = pow(max(1.0 - r, 0.0), 3.6);
  float cross = exp(-abs(p.x) * 16.0) * exp(-abs(p.y) * 4.5) + exp(-abs(p.y) * 16.0) * exp(-abs(p.x) * 4.5);
  float alpha = clamp((core + cross * 0.55) * vFlash, 0.0, 1.4);
  gl_FragColor = vec4(uColor * alpha, alpha);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
  sparkles.frustumCulled = false;
  const viewSz = new THREE.Vector2();
  sparkles.onBeforeRender = (renderer) => {
    sparkleUniforms.uHalfHeight.value = renderer.getDrawingBufferSize(viewSz).y * 0.5;
  };
  root.add(sparkles);
  dynamicSkip.add(sparkles);

  mergeStatic(root, dynamicSkip);

  let currentGold = new THREE.Color(APPEARANCES.normal.landmarkLights.eiffelGold);
  let themeGain = 1.0;

  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    currentGold.setHex(cfg.eiffelGold);
    themeGain = cfg.uplightGain ?? 1.0;
    if (id === 'bastille') {
      eiffelUniforms.uEiffelMode.value = 2;
      ironMat.emissive.setHex(0xffffff);
      ironDarkMat.emissive.setHex(0xd8e0f0);
      sparkleUniforms.uColor.value.setHex(0xffffff);
      beamMat.color.setHex(0xdcebff);
    } else if (id === 'christmas') {
      eiffelUniforms.uEiffelMode.value = 1;
      ironMat.emissive.setHex(0xffd268);
      ironDarkMat.emissive.setHex(0xffbe52);
      sparkleUniforms.uColor.value.setHex(0xffffff);
      beamMat.color.setHex(0xfff8e6);
    } else if (id === 'spring') {
      eiffelUniforms.uEiffelMode.value = 3;
      ironMat.emissive.setHex(0xffcf78);
      ironDarkMat.emissive.setHex(0xffba64);
      sparkleUniforms.uColor.value.setHex(0xfff4e8);
      beamMat.color.setHex(0xfff6e4);
    } else {
      eiffelUniforms.uEiffelMode.value = id === 'autumn' ? 4 : 0;
      ironMat.emissive.copy(currentGold);
      ironDarkMat.emissive.copy(currentGold).multiplyScalar(0.82);
      sparkleUniforms.uColor.value.setHex(cfg.eiffelSparkle);
      beamMat.color.setHex(0xfff8dc);
    }
  }

  function update(elapsed, nightFactor) {
    const glow = Math.pow(nightFactor, 1.2) * Math.min(1.45, themeGain);
    eiffelUniforms.uEiffelTime.value = elapsed;
    ironMat.emissiveIntensity = glow * 0.78;
    ironDarkMat.emissiveIntensity = glow * 0.56;
    friezeGoldMat.emissiveIntensity = glow * 1.15;
    deckGlassMat.emissiveIntensity = glow * 1.4;

    beaconGroup.rotation.y = elapsed * 0.55;
    beamMat.opacity = glow * 0.26;
    beaconBulb.material.opacity = glow * 0.95;
    flareMat.opacity = glow * (0.72 + 0.2 * Math.sin(elapsed * 2.8));

    sparkleUniforms.uTime.value = elapsed;
    sparkleUniforms.uGlow.value = glow * 1.15;
  }

  return { group: root, update, setAppearance };
}

function createBeaconFadeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.38)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.08)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createStarburstTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,248,220,0.75)');
  g.addColorStop(0.5, 'rgba(255,236,185,0.18)');
  g.addColorStop(1, 'rgba(255,230,170,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    const rg = ctx.createLinearGradient(-cx, 0, cx, 0);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.45, 'rgba(255,250,235,0.45)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    rg.addColorStop(0.55, 'rgba(255,250,235,0.45)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-cx, -2, s, 4);
  }
  ctx.restore();
  return new THREE.CanvasTexture(c);
}
