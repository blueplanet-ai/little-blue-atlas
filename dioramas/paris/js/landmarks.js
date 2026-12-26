import * as THREE from 'three';
import { buildEiffelTower } from './landmarks/eiffel_tower.js';
import { buildNotreDame } from './landmarks/notre_dame.js';
import { buildLouvre } from './landmarks/louvre.js';
import { buildArcDeTriomphe } from './landmarks/arc_de_triomphe.js';
import { buildTrocadero } from './landmarks/trocadero.js';
import { buildGrandPetitPalais } from './landmarks/grand_petit_palais.js';
import { buildPontAlexandreIII } from './landmarks/pont_alexandre_iii.js';
import { buildLesInvalides } from './landmarks/les_invalides.js';
import { buildConcorde } from './landmarks/concorde.js';
import { buildMuseeDOrsay } from './landmarks/musee_dorsay.js';
import { buildPalaisGarnier } from './landmarks/palais_garnier.js';

/**
 * Hero landmarks coordinator for Paris.
 * Individual landmarks live under js/landmarks/.
 */
export function buildLandmarks(getElevation, _roadsData = null, _buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisLandmarksGroup';

  const updaters = [];
  const appearanceHooks = [];

  function register(lm) {
    if (!lm) return;
    group.add(lm.group);
    if (lm.update) updaters.push(lm.update);
    if (lm.setAppearance) appearanceHooks.push(lm.setAppearance);
  }

  register(buildEiffelTower(getElevation));
  register(buildNotreDame(getElevation));
  register(buildLouvre(getElevation));
  register(buildArcDeTriomphe(getElevation));
  register(buildTrocadero(getElevation));
  register(buildGrandPetitPalais(getElevation));
  register(buildPontAlexandreIII(getElevation));
  register(buildLesInvalides(getElevation));
  register(buildConcorde(getElevation));
  register(buildMuseeDOrsay(getElevation));
  register(buildPalaisGarnier(getElevation));

  function updateLandmarks(elapsed, nightFactor) {
    for (let i = 0; i < updaters.length; i++) {
      updaters[i](elapsed, nightFactor);
    }
  }

  function setAppearance(id) {
    for (let i = 0; i < appearanceHooks.length; i++) {
      appearanceHooks[i](id);
    }
  }

  return { group, updateLandmarks, setAppearance };
}
