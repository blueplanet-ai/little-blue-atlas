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
import { buildColonneVendome, buildSainteChapelle } from './landmarks/district_accents.js';
import { buildPalaisSurroundings } from './landmarks/palais_surroundings.js';
import { createNightHalos } from './night_halos.js';
import { BRIDGES } from './bridges.js';
import { latLonToXZ } from './config.js';

/**
 * Hero landmarks coordinator for Paris.
 * Individual landmarks live under js/landmarks/.
 * Collects per-landmark, district-accent, Seine-bridge, and seasonal evening halos into a single NightHalos draw call.
 */
export function buildLandmarks(getElevation, _roadsData = null, _buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisLandmarksGroup';

  const updaters = [];
  const appearanceHooks = [];
  const haloSpots = [];

  function register(lm) {
    if (!lm) return;
    group.add(lm.group);
    if (lm.update) updaters.push(lm.update);
    if (lm.setAppearance) appearanceHooks.push(lm.setAppearance);
    if (lm.halos && lm.halos.length) {
      lm.group.updateMatrixWorld(true);
      for (const h of lm.halos) {
        const pos = h.world
          ? new THREE.Vector3(...h.position)
          : new THREE.Vector3(...h.position).applyMatrix4(lm.group.matrixWorld);
        haloSpots.push({ ...h, position: pos });
      }
    }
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
  register(buildColonneVendome(getElevation));
  register(buildSainteChapelle(getElevation));
  register(buildPalaisSurroundings(getElevation));

  // Core Paris "Ville Lumière" landmark & Seine bridge night halos (1 draw call total)
  const addLLHalo = (lat, lon, liftY, radius, color, strength, extra = {}) => {
    const pt = latLonToXZ(lat, lon);
    const y = Math.max(2.0, getElevation(pt.x, pt.z)) + liftY;
    haloSpots.push({ position: new THREE.Vector3(pt.x, y, pt.z), radius, color, strength, ...extra });
  };
  const addXZHalo = (x, z, liftY, radius, color, strength, extra = {}) => {
    const y = Math.max(2.0, getElevation(x, z)) + liftY;
    haloSpots.push({ position: new THREE.Vector3(x, y, z), radius, color, strength, ...extra });
  };

  // Eiffel Tower: summit beacon + 2nd & 1st deck golden glow
  addLLHalo(48.85826, 2.29448, 302, 52, 0xfff5d4, 0.85, { pulse: 0.18 });
  addLLHalo(48.85826, 2.29448, 118, 48, 0xffcb68, 0.42);
  addLLHalo(48.85826, 2.29448, 56, 56, 0xffbe56, 0.38);
  // Arc de Triomphe: vault & Eternal Flame warm halo
  addLLHalo(48.87379, 2.29503, 18, 46, 0xffc872, 0.56, { pulse: 0.08 });
  // Louvre Pyramid warm golden courtyard glow
  addLLHalo(48.86102, 2.33585, 14, 48, 0xffc66e, 0.62);
  // Notre-Dame: west facade rose & crossing spire glow
  addLLHalo(48.85298, 2.35003, 36, 48, 0xffcb7a, 0.48);
  // Les Invalides: gilded Baroque dome & lantern crown
  addLLHalo(48.85502, 2.31251, 84, 50, 0xffd268, 0.65);
  // Place de la Concorde: Luxor Obelisk gilded pyramidion & twin fountains
  addLLHalo(48.86547, 2.32113, 32, 34, 0xffd678, 0.65);
  addLLHalo(48.86600, 2.32145, 7, 24, 0x8ad8f0, 0.36);
  addLLHalo(48.86495, 2.32081, 7, 24, 0x8ad8f0, 0.36);
  // Grand Palais nave & Petit Palais dome
  addLLHalo(48.86618, 2.31255, 34, 60, 0xffd490, 0.40);
  addLLHalo(48.86600, 2.31479, 32, 30, 0xffcf84, 0.36);
  // Pont Alexandre III candelabra crowns & center crest
  addLLHalo(48.86364, 2.31355, 14, 34, 0xffd482, 0.55);
  addLLHalo(48.86415, 2.31360, 24, 24, 0xffd878, 0.48);
  addLLHalo(48.86312, 2.31350, 24, 24, 0xffd878, 0.48);
  // Musée d'Orsay riverfront clocks & glazed train shed
  addLLHalo(48.85994, 2.32673, 28, 42, 0xffd284, 0.48);
  // Palais Garnier south facade & gilded Apollo apex
  addLLHalo(48.87196, 2.33172, 46, 42, 0xffd278, 0.56);
  // Trocadéro Warsaw Fountain illuminated basin
  addLLHalo(48.86140, 2.28960, 12, 38, 0x9ce0f5, 0.38);
  // District landmark accents: Colonne Vendôme & Sainte-Chapelle
  addLLHalo(48.86747, 2.32944, 36, 30, 0xffd87a, 0.50);
  addLLHalo(48.85537, 2.34507, 28, 30, 0xd8a6ff, 0.48);

  // Subtle warm arch-lamp halos across the iconic Seine bridges
  for (const b of BRIDGES) {
    const mx = (b.a[0] + b.b[0]) * 0.5;
    const mz = (b.a[1] + b.b[1]) * 0.5;
    haloSpots.push({
      position: new THREE.Vector3(mx, 10.5, mz),
      radius: b.w > 24 ? 26 : 19,
      color: 0xffcf7e,
      strength: b.style === 'stone' ? 0.36 : 0.28,
    });
  }

  // Christmas-only Paris illuminations visible from overview & mid-shots (0 extra draw calls)
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const cx = -1680 + (50 - -1680) * t;
    const cz = -1230 + (-375 - -1230) * t;
    addXZHalo(cx, cz, 14, 58, i % 3 === 0 ? 0xfff2cc : 0xffc668, 0.26, { theme: 'christmas', pulse: 0.16, phase: i * 0.65 });
  }
  // Avenue Montaigne icy-white/sapphire Christmas trees
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    addXZHalo(-1180 + 485 * t, -291 - 381 * t, 12, 36, i % 2 ? 0xa6dcff : 0xfff8e6, 0.46, { theme: 'christmas', pulse: 0.14, phase: i });
  }
  // Notre-Dame Parvis giant Sapin de Noël
  addLLHalo(48.85348, 2.34848, 16, 44, 0xffd472, 0.78, { theme: 'christmas', pulse: 0.14 });
  // Place Vendôme 8 giant conical Christmas trees & illuminated arcades
  addLLHalo(48.86747, 2.32944, 16, 62, 0xffdc88, 0.72, { theme: 'christmas', pulse: 0.14 });
  // Hôtel de Ville blue-and-white snowflake facade & Parvis Enchanted Forest
  addXZHalo(2390, 668, 18, 64, 0x80ccff, 0.76, { theme: 'christmas', pulse: 0.18 });
  // Galeries Lafayette & Printemps Boulevard Haussmann holiday facades
  addXZHalo(980, -1195, 22, 58, 0xffb866, 0.68, { theme: 'christmas', pulse: 0.15 });
  addXZHalo(692, -1265, 22, 48, 0xffd27a, 0.56, { theme: 'christmas', pulse: 0.14 });
  // Tuileries Christmas Market & Grande Roue
  addXZHalo(751, -208, 34, 62, 0xffd88a, 0.74, { theme: 'christmas', pulse: 0.16 });
  // Grand Palais des Glaces icy-blue & violet holiday aura
  addLLHalo(48.86618, 2.31255, 36, 76, 0x70c4ff, 0.66, { theme: 'christmas', pulse: 0.22 });

  // Spring Blossom soft evening garden glow (Tuileries, Trocadéro, Notre-Dame Square)
  addLLHalo(48.8635, 2.3275, 16, 66, 0xffc4d8, 0.34, { theme: 'spring', pulse: 0.08 });
  addLLHalo(48.8612, 2.2898, 14, 54, 0xffc8dc, 0.34, { theme: 'spring', pulse: 0.08 });

  // Golden Autumn warm café terrace & Left Bank bookstall riverfront glow
  for (const [ax, az] of [[1120, 740], [1680, 920], [820, -450], [1480, 420], [-220, -820]]) {
    addXZHalo(ax, az, 12, 68, 0xffa84c, 0.42, { theme: 'autumn', pulse: 0.10 });
  }

  const nightHalos = createNightHalos(haloSpots);
  group.add(nightHalos.points);

  function updateLandmarks(elapsed, nightFactor) {
    for (let i = 0; i < updaters.length; i++) {
      updaters[i](elapsed, nightFactor);
    }
    nightHalos.update(elapsed, nightFactor);
  }

  function setAppearance(id) {
    for (let i = 0; i < appearanceHooks.length; i++) {
      appearanceHooks[i](id);
    }
    nightHalos.setAppearance(id);
  }

  return { group, updateLandmarks, setAppearance };
}
