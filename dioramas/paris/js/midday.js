import * as THREE from 'three';

/**
 * Midday contrast. With the sun high, flat ground is lit hardest, and pale paving came out as bright as the pale
 * stone on it. So the ground, lawns and trees are darkened while the sun is high, and only then: early morning,
 * evening and night keep their colours. Values multiply the daytime colour (linear RGB).
 */
export const MIDDAY = {
  ground: [0.34, 0.35, 0.37], // city paving, pavements, the Trocadéro forecourt
  path: [0.4, 0.36, 0.3], // sand and gravel
  green: [0.25, 0.32, 0.26], // lawns and planting beds
  foliage: [0.22, 0.3, 0.2], // trees, hedges, bushes: green leaves only, so blossom and autumn colours stay bright
  terrace: [0.88, 0.79, 0.62], // the Palais de Chaillot and its terraces, a little warmer than the ground
  roof: [0.28, 0.3, 0.34], // its flat roofs, grey-brown
};

const WHITE = new THREE.Color(1, 1, 1);
const MATERIALS = [
  [/^(ParisPavements|SeineBridgePavements|TrocaderoPavingForecourt)$/, MIDDAY.ground],
  [/^ParisGardenPaths$/, MIDDAY.path],
  [/^Trocadero(Stone|Trim|Walls|Paving|DetailStone)$/, MIDDAY.terrace],
  [/^TrocaderoLawns$/, MIDDAY.green],
  [/^LandmarkRoofTrocadero$/, MIDDAY.roof],
];
const FOLIAGE = /TreeCrowns$|^Ground(Bushes|Hedges)|^TrocaderoHedges/;

/** How much of the midday colours to use, 0 to 1, from the sine of the sun's height: none below 9:20 or after 15:40 */
export const middayAmount = (sunElev) => THREE.MathUtils.smoothstep(sunElev, 0.7, 0.95);

/** Call once, after every mesh is in the scene. Returns `update(amount)`. */
export function createMiddayContrast(scene, ground) {
  const tinted = new Map(); // material -> [daytime colour, midday colour]
  const foliage = { value: new THREE.Color(1, 1, 1) };
  const done = new Set();
  scene.traverse((mesh) => {
    const material = mesh.material;
    if (!mesh.isMesh || !material?.color) return;
    const entry = MATERIALS.find(([names]) => names.test(mesh.name));
    if (entry) tinted.set(material, [material.color.clone(), material.color.clone().multiply(new THREE.Color(...entry[1]))]);
    if (!FOLIAGE.test(mesh.name) || done.has(material)) return;
    done.add(material);
    const before = material.onBeforeCompile;
    const key = `midday-${material.customProgramCacheKey()}`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.uMidday = foliage;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uMidday;')
        .replace('#include <lights_physical_fragment>', `diffuseColor.rgb *= mix(vec3(1.0), uMidday, smoothstep(0.0, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)));
#include <lights_physical_fragment>`);
    };
    material.needsUpdate = true;
  });
  const leafDark = new THREE.Color(...MIDDAY.foliage);
  return {
    update(amount) {
      for (const [material, [day, noon]] of tinted) material.color.lerpColors(day, noon, amount);
      foliage.value.lerpColors(WHITE, leafDark, amount);
      ground?.setMidday(amount, MIDDAY);
    },
  };
}
