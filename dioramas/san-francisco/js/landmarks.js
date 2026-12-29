import * as THREE from 'three';
import { mergeStatic } from './batch.js';
import { LANDMARKS, APPEARANCES, PIER39_DECK, BAY_BRIDGE, latLonToXZ } from './config.js';
import { isLite, prefersCalm } from './device.js';
import {
  WHITE, scaleUV, createPier39DeckGeometry, addPier39Perimeter, addBayEndVillage, addPier39WaterfrontApproach,
  createGableRoofGeometry, createAwningGeometry, createCarouselHorseGeometry,
  createStarsAndStripesTexture, createSeaLionGeometry, createSwimmingSeaLionGeometry, createSwimWakeTexture,
  addPier39Sights, layoutMarina, kDockFloats,
} from './pier39.js';
import { createNightHalos } from './living.js';
import { createSignTexture } from './street_details.js';
import { createFerryMesh } from './roads_transit.js';

/**
 * High-detail architectural hero landmarks matching the Seoul Station diorama standard:
 * - Ferry Building: 3D recessed Beaux-Arts arches + fanlight mullions, standing-seam ribbed slate roof,
 *   entrance portico with "FERRY BUILDING" sign, ribbed verdigris cupola, clock hands, & expanded tiled plaza
 * - Salesforce Tower + Salesforce Transit Center & elevated lush Salesforce Park
 * - Transamerica Pyramid: precast floor bands, diagonal cantilevered base trusses, Redwood Park grove
 * - Coit Tower: fluted Art Deco ribs, recessed arched observation loggia, circular terraced plaza
 * - Bay Bridge West Span (first suspension bridge and centre anchorage, cut at the east slab edge)
 * - Pier 39 & Fisherman's Wharf: colorful 2-story gabled waterfront shops + floating marina docks & 18 sailboats
 * - Chinatown Dragon Gate + Grant Ave glowing red lantern strings
 * - Lombard Street & Grace Cathedral
 */
export function buildLandmarks(getElevation, roadsData = null, buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'HeroLandmarksGroup';

  const nightMaterials = [];
  const uplightMaterials = [];
  const animatedNodes = new Set();
  const pier39Animators = [];
  const animDummy = new THREE.Object3D();
  // Lights that get a soft halo at night: [parent, local position, radius, colour, strength]
  const glowSpots = [];
  const addGlow = (parent, at, radius, color, strength) => glowSpots.push([parent, new THREE.Vector3(...at), radius, color, strength]);
  const christmasProps = new THREE.Group();
  christmasProps.name = 'ChristmasPropsGroup';
  christmasProps.visible = false;
  const lunarProps = new THREE.Group();
  lunarProps.name = 'LunarNYPropsGroup';
  lunarProps.visible = false;
  group.add(christmasProps, lunarProps);

  let salesforceCrownMat = null;
  let bayBridgeLightsMat = null;
  let fbBelfryMat = null;
  let fbBelfryRecessMat = null;
  let fbCupolaMat = null;
  let fbSignMatRef = null;
  let fbSignTexDefault = null;
  let fbSignTexXmas = null;
  let pyramidStarSprite = null;
  let pyramidStarMat = null;
  let pyramidSpireCoreMat = null;
  let pyramidBeamMat = null;
  let pyramidBeaconScale = 20;
  let pyramidBeamMaxOpacity = 0.0;
  const pyramidSpireUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uLow: { value: new THREE.Color(0xffe4b8) },
    uMid: { value: new THREE.Color(0xfff3d9) },
    uHigh: { value: new THREE.Color(0xffffff) },
    uMode: { value: 0.0 },
  };
  let coitShaftMatRef = null;
  let coitLoggiaMatRef = null;
  let cityHallDomeMat = null;
  let cityHallDrumMat = null;
  let cityHallFacadeMat = null;
  let cityHallLanternMat = null;
  let cityHallSpireMat = null;
  const chBayMats = new Map();
  let lombardBushInstRef = null;
  const lombardBushDefaultHexes = [];
  let ghirSignMatRef = null;
  let ghirSignTexDefault = null;
  let ghirSignTexXmas = null;
  const salesforceCrownUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uThemeColorA: { value: new THREE.Color(0x52adff) },
    uThemeColorB: { value: new THREE.Color(0xff8f52) },
    uPatternMode: { value: 0.0 },
  };
  const bayBridgeLightUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uThemeColorA: { value: new THREE.Color(0xc2e0ff) },
    uThemeColorB: { value: new THREE.Color(0xfff8eb) },
  };

  const byId = (id) => {
    const lm = LANDMARKS.find((l) => l.id === id);
    const { x, z } = latLonToXZ(lm.lat, lm.lon);
    return { x, z, y: Math.max(0.8, getElevation(x, z)) };
  };

  // 1. FERRY BUILDING, CONTRASTING EMBARCADERO PLAZA & BAY-SIDE FERRY SLIPS
  {
    const { x, y, z } = byId('ferry-building');
    const fb = new THREE.Group();
    fb.position.set(x, Math.max(1.2, y), z);
    fb.rotation.y = 0.56;

    const sandstonePBR = createSandstoneTexture();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xe7d5b5,
      map: sandstonePBR.map,
      bumpMap: sandstonePBR.bumpMap,
      bumpScale: 0.45,
      roughness: 0.72,
      metalness: 0.04,
      emissive: 0xffd28c,
      emissiveIntensity: 0.0,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf5ede0, roughness: 0.56 });
    const plinthGraniteMat = new THREE.MeshStandardMaterial({ color: 0x4c5156, roughness: 0.85, metalness: 0.08 });
    nightMaterials.push({ mat: stoneMat, max: 0.24 });
    uplightMaterials.push({ mat: stoneMat, baseMax: 0.24 });

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x313d46, roughness: 0.54, metalness: 0.14 });
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x222b32, roughness: 0.48, metalness: 0.22 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x24313b, roughness: 0.42, metalness: 0.55 });
    const archGlassMat = new THREE.MeshStandardMaterial({
      color: 0x243645,
      roughness: 0.18,
      metalness: 0.62,
      emissive: 0xffcf7a,
      emissiveIntensity: 0.0,
    });
    const shadowRecessMat = new THREE.MeshStandardMaterial({ color: 0x1c2228, roughness: 0.9 });
    nightMaterials.push({ mat: archGlassMat, max: 1.25 });

    // Rich contrasting terracotta-brick & charcoal-granite Ferry Building forecourt + central Embarcadero median promenade
    // (Strictly clear of Northbound Embarcadero asphalt x = -24..-40!)
    const plazaTex = createTiledPlazaTexture();
    const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.88, metalness: 0.04 });
    const forecourt = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 186), plazaMat);
    forecourt.position.set(-17.5, 0.2, 0);
    forecourt.receiveShadow = true;
    const medianPlaza = new THREE.Mesh(new THREE.BoxGeometry(15, 1.0, 170), plazaMat);
    medianPlaza.position.set(-53.5, 0.1, 0);
    medianPlaza.receiveShadow = true;
    fb.add(forecourt, medianPlaza);

    // Dark charcoal-granite curb border framing the median promenade
    const plazaCurb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, 170.6), plinthGraniteMat);
    plazaCurb.position.set(-60.8, 0.16, 0);
    const plazaCurbE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, 170.6), plinthGraniteMat);
    plazaCurbE.position.set(-46.2, 0.16, 0);
    fb.add(plazaCurb, plazaCurbE);

    // Dark charcoal-granite building plinth for crisp ground contact
    const navePlinth = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.5, 162), plinthGraniteMat);
    navePlinth.position.set(0, 0.35, 0);
    navePlinth.receiveShadow = true;
    fb.add(navePlinth);

    // Plaza planters (on central median x=-53), benches (on forecourt x=-19.5), heritage lamps (on median)
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x3f7539, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7e4f34, roughness: 0.84 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3740, roughness: 0.45, metalness: 0.4 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: 0xffe4a8,
      emissiveIntensity: 0.3,
    });
    nightMaterials.push({ mat: lampMat, max: 1.9 });

    const medianPositions = [];
    for (let pz = -68; pz <= 68; pz += 22) medianPositions.push(pz);
    const benchPositions = medianPositions.filter((pz) => Math.abs(pz) >= 18);
    const dummy = new THREE.Object3D();

    const planterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 1.0, 6.4), plinthGraniteMat, medianPositions.length);
    const hedgeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1.15, 5.6), hedgeMat, medianPositions.length);
    const benchInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.95, 4.4), woodMat, benchPositions.length);
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 8.2, 6), poleMat, medianPositions.length);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.18, 0.18), poleMat, medianPositions.length);
    const globeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 8, 8), lampMat, medianPositions.length * 2);

    medianPositions.forEach((pz, idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(-53.5, 1.05, pz);
      dummy.updateMatrix();
      planterInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(-53.5, 1.85, pz);
      dummy.updateMatrix();
      hedgeInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(-53.5, 4.6, pz + 9);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(-53.5, 8.2, pz + 9);
      dummy.updateMatrix();
      armInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(-54.5, 8.8, pz + 9);
      dummy.updateMatrix();
      globeInst.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(-52.5, 8.8, pz + 9);
      dummy.updateMatrix();
      globeInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });
    benchPositions.forEach((pz, idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(-19.5, 1.2, pz);
      dummy.updateMatrix();
      benchInst.setMatrixAt(idx, dummy.matrix);
    });
    fb.add(planterInst, hedgeInst, benchInst, poleInst, armInst, globeInst);

    // Backlit iconic "FERRY BUILDING" / Holiday "SAN FRANCISCO" roof-ridge sign facing Embarcadero
    fbSignTexDefault = createSignTexture('FERRY BUILDING', '#24313b', '#fff4d4');
    fbSignTexXmas = createSignTexture('SAN FRANCISCO', '#9c1818', '#ffffff');
    const fbSignMat = new THREE.MeshStandardMaterial({
      map: fbSignTexDefault,
      emissiveMap: fbSignTexDefault,
      emissive: new THREE.Color(0xffe8b0),
      emissiveIntensity: 0.28,
      roughness: 0.38,
    });
    fbSignMatRef = fbSignMat;
    nightMaterials.push({ mat: fbSignMat, max: 1.5 });
    const fbSign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.6, 38), fbSignMat);
    fbSign.position.set(-12.6, 18.2, 0);
    const fbSignEast = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.6, 38), fbSignMat);
    fbSignEast.position.set(12.6, 18.2, 0);
    fb.add(fbSign, fbSignEast);

    // Saturday Farmers Market white tent canopies along forecourt & rear waterfront apron
    const tentTopGeo = new THREE.ConeGeometry(3.4, 2.4, 4);
    tentTopGeo.rotateY(Math.PI / 4);
    const tentMat = new THREE.MeshStandardMaterial({ color: 0xfbf9f4, roughness: 0.72 });
    const tentPostGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.8, 4);
    const tentCoords = [
      [-16.5, -52], [-16.5, -36], [-16.5, 36], [-16.5, 52],
      [18.5, -44], [18.5, -24], [18.5, 24], [18.5, 44],
    ];
    const tentTopInst = new THREE.InstancedMesh(tentTopGeo, tentMat, tentCoords.length);
    tentTopInst.castShadow = true;
    const tentPostInst = new THREE.InstancedMesh(tentPostGeo, poleMat, tentCoords.length * 4);
    tentCoords.forEach(([tx, tz], ti) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(tx, 4.4, tz);
      dummy.updateMatrix();
      tentTopInst.setMatrixAt(ti, dummy.matrix);
      let pi = 0;
      for (const ox of [-2.1, 2.1]) {
        for (const oz of [-2.1, 2.1]) {
          dummy.position.set(tx + ox, 2.0, tz + oz);
          dummy.updateMatrix();
          tentPostInst.setMatrixAt(ti * 4 + pi++, dummy.matrix);
        }
      }
    });
    fb.add(tentTopInst, tentPostInst);

    // Christmas Holiday Tree, wreaths & warm-white cornice garland on Embarcadero Ferry Plaza
    const fbXmas = new THREE.Group();
    fbXmas.position.copy(fb.position);
    fbXmas.rotation.copy(fb.rotation);
    const treeGroup = new THREE.Group();
    treeGroup.position.set(-53.5, 1.0, 0);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x1d5232, roughness: 0.85 });
    const treeBase = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 2.4, 8), plinthGraniteMat);
    treeBase.position.y = 1.2;
    treeGroup.add(treeBase);
    for (const [ty, tr, th] of [[4.8, 5.4, 6.2], [8.8, 4.4, 5.6], [12.4, 3.2, 4.8], [15.4, 2.0, 3.8]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 10), pineMat);
      cone.position.y = ty;
      cone.castShadow = true;
      treeGroup.add(cone);
    }
    const starMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd24c, emissiveIntensity: 2.2 });
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0), starMat);
    star.position.y = 18.2;
    treeGroup.add(star);
    const ornColors = [0xe6353a, 0xffd24c, 0x3b8eea, 0xfff8dc];
    for (let oi = 0; oi < 24; oi++) {
      const lvl = oi % 4;
      const rad = [4.2, 3.3, 2.3, 1.2][lvl];
      const oy = [4.2, 8.2, 11.8, 14.8][lvl];
      const ang = (oi * 2.399) % (Math.PI * 2);
      const oMat = new THREE.MeshStandardMaterial({ color: ornColors[oi % 4], emissive: ornColors[oi % 4], emissiveIntensity: 1.5 });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), oMat);
      orb.position.set(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
      treeGroup.add(orb);
    }
    fbXmas.add(treeGroup);

    const garlandMat = new THREE.MeshStandardMaterial({ color: 0xffe8b3, emissive: 0xffd888, emissiveIntensity: 1.8 });
    const fbGarland = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 160), garlandMat);
    fbGarland.position.set(-13.4, 16.5, 0);
    const fbWreathMat = new THREE.MeshStandardMaterial({ color: 0x22663a, roughness: 0.8 });
    for (const wz of [-48, -24, 0, 24, 48]) {
      const wreath = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.42, 6, 12), fbWreathMat);
      wreath.rotation.y = Math.PI / 2;
      wreath.position.set(-13.2, 11.8, wz);
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.9), new THREE.MeshStandardMaterial({ color: 0xc92a2a, emissive: 0x991818, emissiveIntensity: 0.5 }));
      bow.position.set(-13.5, 10.4, wz);
      fbXmas.add(wreath, bow);
    }
    fbXmas.add(fbGarland);
    // Warm-gold fairy-light wraps around median planters along Embarcadero promenade
    const fbFairyMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
    for (const pz of medianPositions) {
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.22, 5.85), fbFairyMat);
      wrap.position.set(-53.5, 2.25, pz);
      const wrap2 = wrap.clone();
      wrap2.position.y = 1.65;
      fbXmas.add(wrap, wrap2);
    }
    christmasProps.add(fbXmas);

    // Main Colusa Sandstone Beaux-Arts nave hall + projecting molded cornices
    const hall = new THREE.Mesh(new THREE.BoxGeometry(26, 18, 160), stoneMat);
    hall.position.y = 9.0;
    hall.castShadow = true;
    hall.receiveShadow = true;
    fb.add(hall);

    const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(28.4, 1.5, 162.4), trimMat);
    upperCornice.position.y = 18.0;
    const dentilBand = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.7, 161.2), stoneMat);
    dentilBand.position.y = 17.0;
    const midBand = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.9, 161.0), trimMat);
    midBand.position.y = 11.2;
    fb.add(upperCornice, dentilBand, midBand);

    // Deep charcoal-slate standing-seam pitched roof (mutate geometry so scale affects pitch height Y, NOT length!)
    const roofGeo = new THREE.CylinderGeometry(13.8, 13.8, 160, 3);
    roofGeo.rotateX(-Math.PI / 2);
    roofGeo.scale(1.08, 0.44, 1.0);
    const pitchedRoof = new THREE.Mesh(roofGeo, roofMat);
    pitchedRoof.position.y = 20.6;
    pitchedRoof.castShadow = true;
    pitchedRoof.receiveShadow = true;
    fb.add(pitchedRoof);

    const ribZs = [];
    for (let rz = -76; rz <= 76; rz += 5) ribZs.push(rz);
    const ribInst = new THREE.InstancedMesh(new THREE.BoxGeometry(25.2, 0.35, 0.25), seamMat, ribZs.length);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    ribZs.forEach((rz, idx) => {
      dummy.position.set(0, 18.5, rz);
      dummy.updateMatrix();
      ribInst.setMatrixAt(idx, dummy.matrix);
    });
    fb.add(ribInst);

    // Full-length glazed central ridge skylight clerestory lanterns (north & south wings flanking clock tower)
    const cupolaMat = new THREE.MeshStandardMaterial({
      color: 0x4b9987,
      roughness: 0.4,
      metalness: 0.35,
      emissive: 0x4b9987,
      emissiveIntensity: 0.0,
    });
    fbCupolaMat = cupolaMat;
    nightMaterials.push({ mat: cupolaMat, max: 0.72 });
    const lanternCapGeo = new THREE.CylinderGeometry(2.8, 2.8, 62.4, 3);
    lanternCapGeo.rotateX(-Math.PI / 2);
    lanternCapGeo.scale(1.05, 0.36, 1.0);
    for (const sz of [-46, 46]) {
      const lanternBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 62), bronzeMat);
      lanternBase.position.set(0, 23.0, sz);
      const lanternGlass = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 61.2), archGlassMat);
      lanternGlass.position.set(0, 24.4, sz);
      const lanternCap = new THREE.Mesh(lanternCapGeo, cupolaMat);
      lanternCap.position.set(0, 26.0, sz);
      fb.add(lanternBase, lanternGlass, lanternCap);
    }

    // Two-tier Beaux-Arts arcade on BOTH West (Embarcadero) and East (Bay) facades via InstancedMesh
    const archZs = [];
    for (let az = -68; az <= 68; az += 12) {
      if (Math.abs(az) >= 11) archZs.push(az);
    }
    const sides = [-1, 1];
    const totalBays = archZs.length * sides.length;

    const gfRectInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 7.6, 6.0), archGlassMat, totalBays);
    const gfArchInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(3.0, 3.0, 0.9, 12, 1, false, 0, Math.PI),
      archGlassMat,
      totalBays
    );
    const gfMulVInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 10.4, 0.35), trimMat, totalBays);
    const gfMulHInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.35, 6.1), trimMat, totalBays);
    const pilasterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 17.5, 2.1), trimMat, totalBays);

    // Second-story colonnade: continuous dark recessed shadow strip + paired classical columns + tall windows
    for (const s of sides) {
      const recess = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 152), shadowRecessMat);
      recess.position.set(s * 12.95, 14.2, 0);
      fb.add(recess);
    }
    const colZs = [];
    for (let cz = -74; cz <= 74; cz += 6) {
      if (Math.abs(cz) >= 9) colZs.push(cz);
    }
    const pairColInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.32, 0.38, 5.2, 8),
      trimMat,
      colZs.length * 4
    );
    const sfWinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 4.4, 3.6), archGlassMat, colZs.length * 2);

    let bIdx = 0;
    for (const s of sides) {
      for (const az of archZs) {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);

        dummy.position.set(s * 13.05, 4.8, az);
        dummy.updateMatrix();
        gfRectInst.setMatrixAt(bIdx, dummy.matrix);

        dummy.position.set(s * 13.05, 8.6, az);
        dummy.rotation.set(0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
        dummy.updateMatrix();
        gfArchInst.setMatrixAt(bIdx, dummy.matrix);

        dummy.rotation.set(0, 0, 0);
        dummy.position.set(s * 13.15, 6.2, az);
        dummy.updateMatrix();
        gfMulVInst.setMatrixAt(bIdx, dummy.matrix);

        dummy.position.set(s * 13.15, 8.6, az);
        dummy.updateMatrix();
        gfMulHInst.setMatrixAt(bIdx, dummy.matrix);

        dummy.position.set(s * 13.25, 8.9, az + 6);
        dummy.updateMatrix();
        pilasterInst.setMatrixAt(bIdx, dummy.matrix);

        bIdx++;
      }
    }

    let cIdx = 0;
    let wIdx = 0;
    for (const s of sides) {
      for (const cz of colZs) {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        // Tall second-story window
        dummy.position.set(s * 13.1, 14.2, cz);
        dummy.updateMatrix();
        sfWinInst.setMatrixAt(wIdx++, dummy.matrix);
        // Paired slender classical columns flanking each window
        for (const off of [-2.35, 2.35]) {
          dummy.position.set(s * 13.45, 14.2, cz + off);
          dummy.updateMatrix();
          pairColInst.setMatrixAt(cIdx++, dummy.matrix);
        }
      }
    }
    fb.add(gfRectInst, gfArchInst, gfMulVInst, gfMulHInst, pilasterInst, pairColInst, sfWinInst);
    addFerryEndArches(fb, { archGlassMat, trimMat, shadowRecessMat });

    // Grand central entrance portico with coffered recess, bronze canopy & "FERRY BUILDING" sign
    const grandArch = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13.8, 13.6), archGlassMat);
    grandArch.position.set(-13.2, 7.0, 0);
    const grandArchE = grandArch.clone();
    grandArchE.position.set(13.2, 7.0, 0);
    const porticoFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 15.2, 16.0), trimMat);
    porticoFrame.position.set(-13.0, 7.6, 0);

    const signTex = createSignTexture('FERRY BUILDING', '#1f2d38', '#f7f3e8');
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.95, 18.4), bronzeMat);
    canopy.position.set(-17.4, 7.4, 0);
    canopy.castShadow = true;
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(16.2, 2.4),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.38 })
    );
    signFace.rotation.y = -Math.PI / 2;
    signFace.position.set(-21.82, 7.6, 0);
    fb.add(porticoFrame, grandArch, grandArchE, canopy, signFace);

    for (const pz of [-8.0, 8.0]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.4, 8), poleMat);
      post.position.set(-21.0, 3.7, pz);
      fb.add(post);
    }

    // Articulated 75 m Giralda Clock Tower (dedicated belfry material for holiday red/themed uplighting)
    fbBelfryMat = stoneMat.clone();
    nightMaterials.push({ mat: fbBelfryMat, max: 0.65 });
    const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(12.6, 58, 12.6), fbBelfryMat);
    towerShaft.position.y = 29;
    towerShaft.castShadow = true;
    towerShaft.receiveShadow = true;
    fb.add(towerShaft);

    // 4 corner pilaster strips & recessed vertical blind-arch niches on tower shaft
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cornerPil = new THREE.Mesh(new THREE.BoxGeometry(1.4, 57, 1.4), trimMat);
        cornerPil.position.set(sx * 6.0, 28.5, sz * 6.0);
        fb.add(cornerPil);
      }
    }
    const nicheGeoX = new THREE.BoxGeometry(0.35, 16, 4.4);
    const nicheGeoZ = new THREE.BoxGeometry(4.4, 16, 0.35);
    fbBelfryRecessMat = new THREE.MeshStandardMaterial({
      color: 0x1c2228,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.85,
    });
    nightMaterials.push({ mat: fbBelfryRecessMat, max: 1.85 });
    for (const ny of [30, 48]) {
      if (ny === 30) {
        const nE = new THREE.Mesh(nicheGeoX, fbBelfryRecessMat); nE.position.set(6.28, ny, 0);
        const nW = new THREE.Mesh(nicheGeoX, fbBelfryRecessMat); nW.position.set(-6.28, ny, 0);
        const nN = new THREE.Mesh(nicheGeoZ, fbBelfryRecessMat); nN.position.set(0, ny, -6.28);
        const nS = new THREE.Mesh(nicheGeoZ, fbBelfryRecessMat); nS.position.set(0, ny, 6.28);
        fb.add(nE, nW, nN, nS);
      }
    }

    // 3 projecting molded stone gallery cornices with corner finials
    for (const cy of [24, 38, 56]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(14.6, 1.5, 14.6), trimMat);
      band.position.y = cy;
      band.castShadow = true;
      fb.add(band);
      for (const fx of [-6.8, 6.8]) {
        for (const fz of [-6.8, 6.8]) {
          const fin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 6), trimMat);
          fin.position.set(fx, cy + 1.8, fz);
          fb.add(fin);
        }
      }
    }

    // 4 Large Dark-Bronze-Framed Illuminated Clock Faces with crisp Roman numerals
    const clockTex = createClockFaceTexture();
    const clockMat = new THREE.MeshStandardMaterial({
      map: clockTex,
      emissive: 0xffeeb4,
      emissiveMap: clockTex,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    nightMaterials.push({ mat: clockMat, max: 1.65 });
    const clockGeo = new THREE.CircleGeometry(3.9, 28);
    const bezelGeo = new THREE.TorusGeometry(4.0, 0.38, 8, 28);
    [
      [0, 48, 6.45, 0],
      [0, 48, -6.45, Math.PI],
      [6.45, 48, 0, Math.PI / 2],
      [-6.45, 48, 0, -Math.PI / 2],
    ].forEach(([cx, cy, cz, ry]) => {
      const c = new THREE.Mesh(clockGeo, clockMat);
      c.position.set(cx, cy, cz);
      c.rotation.y = ry;
      const bz = new THREE.Mesh(bezelGeo, bronzeMat);
      bz.position.set(cx, cy, cz);
      bz.rotation.y = ry;
      fb.add(c, bz);
      addGlow(c, [0, 0, 0.6], 13, 0xffdf9a, 0.5);
    });

    // Open Arched Belfry Pavilion (4 corner piers + recessed glowing holiday chamber + golden-bronze bell)
    const belfryCore = new THREE.Mesh(new THREE.BoxGeometry(5.6, 12.2, 5.6), fbBelfryRecessMat);
    belfryCore.position.y = 63.2;
    fb.add(belfryCore);
    for (const px of [-3.6, 3.6]) {
      for (const pz of [-3.6, 3.6]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 13.4, 2.4), fbBelfryMat);
        pier.position.set(px, 63.8, pz);
        pier.castShadow = true;
        fb.add(pier);
      }
    }
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xc99c4a, roughness: 0.32, metalness: 0.85 });
    const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.9, 3.0, 12), bellMat);
    bellBody.position.y = 64.0;
    const bellClapper = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), bellMat);
    bellClapper.position.y = 62.3;
    const belfryCap = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.5, 10.8), trimMat);
    belfryCap.position.y = 70.8;
    fb.add(bellBody, bellClapper, belfryCap);

    // Octagonal Lantern Drum + Ribbed Verdigris Copper Cupola Dome + Flagpole
    const lanternDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.9, 4.5, 8), trimMat);
    lanternDrum.position.y = 73.6;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), cupolaMat);
    dome.position.y = 75.6;
    fb.add(lanternDrum, dome);
    for (let r = 0; r < 8; r++) {
      const ang = (r / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.14, 4, 12, Math.PI / 2), bronzeMat);
      rib.position.y = 75.6;
      rib.rotation.y = ang;
      fb.add(rib);
    }
    const finial = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.5, 8), cupolaMat);
    finial.position.y = 81.8;
    const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 11.5, 6), bronzeMat);
    flagpole.position.y = 88.0;
    fb.add(finial, flagpole);

    // Bay-side Ferry Terminal Promenade & 2 Covered Arched Boarding Gangways/Floats (+X side)
    const rearPier = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 164), plinthGraniteMat);
    rearPier.position.set(19, 0.2, 0);
    rearPier.receiveShadow = true;
    fb.add(rearPier);

    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x564436, roughness: 0.92 });
    const pilingPositions = [];
    for (const gz of [-38, 38]) {
      const gangDeck = new THREE.Mesh(new THREE.BoxGeometry(34, 0.8, 6.2), plinthGraniteMat);
      gangDeck.position.set(42, 0.5, gz);
      gangDeck.receiveShadow = true;
      const gangRoofGeo = new THREE.CylinderGeometry(3.4, 3.4, 32, 12, 1, false, 0, Math.PI);
      gangRoofGeo.scale(0.55, 1, 1);
      gangRoofGeo.rotateZ(Math.PI / 2);
      const gangRoof = new THREE.Mesh(gangRoofGeo, bronzeMat);
      gangRoof.position.set(41, 3.2, gz);
      gangRoof.castShadow = true;
      const floatPontoon = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 20), new THREE.MeshStandardMaterial({ color: 0x626b72, roughness: 0.78 }));
      floatPontoon.position.set(62, 0.2, gz);
      fb.add(gangDeck, gangRoof, floatPontoon);

      for (const dz of [-12, 12]) {
        pilingPositions.push([66, 1.4, gz + dz], [57, 1.4, gz + dz]);
      }
    }
    const pilingInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.5, 5.5, 6), pilingMat, pilingPositions.length);
    pilingPositions.forEach(([px, py, pz], idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(px, py, pz);
      dummy.updateMatrix();
      pilingInst.setMatrixAt(idx, dummy.matrix);
    });
    fb.add(pilingInst);

    group.add(fb);
  }

  // 2. SALESFORCE TOWER (Tapering curved-square obelisk + Pelli curtain wall + open-top LED crown)
  //    + SALESFORCE TRANSIT CENTER (Penrose-wave exoskeleton + lush Salesforce Park)
  {
    const { x, y, z } = byId('salesforce-tower');
    const tower = new THREE.Group();
    tower.position.set(x, y - 3, z);

    const sfRotateGroup = new THREE.Group();
    sfRotateGroup.rotation.y = 0.72;
    tower.add(sfRotateGroup);

    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x5d6268, roughness: 0.85, metalness: 0.08 });
    const podiumPlaza = new THREE.Mesh(new THREE.CylinderGeometry(32, 34, 2.2, 24), plinthMat);
    podiumPlaza.position.y = 1.1;
    podiumPlaza.receiveShadow = true;
    sfRotateGroup.add(podiumPlaza);

    // Grand 4-story recessed glass atrium lobby podium ringed by 24 slender white columns
    const lobbyGlassMat = new THREE.MeshStandardMaterial({
      color: 0x203549,
      roughness: 0.14,
      metalness: 0.72,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: lobbyGlassMat, max: 0.9 });
    const lobbyGeo = createSuperellipseObeliskGeometry(1.5, 18.5, 22.0, 22.2, 36, 4, false);
    const lobbyMesh = new THREE.Mesh(lobbyGeo, lobbyGlassMat);
    lobbyMesh.castShadow = true;
    sfRotateGroup.add(lobbyMesh);

    const finMat = new THREE.MeshStandardMaterial({ color: 0xe6edf4, roughness: 0.25, metalness: 0.74 });
    const dummy = new THREE.Object3D();
    const lobColInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.52, 17.5, 6), finMat, 24);
    for (let i = 0; i < 24; i++) {
      const th = (i / 24) * Math.PI * 2;
      const p = superellipsePoint(th, 23.8, 3.4);
      dummy.position.set(p.x, 10.0, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lobColInst.setMatrixAt(i, dummy.matrix);
    }
    sfRotateGroup.add(lobColInst);

    // Sculpted tapering curved-square obelisk shaft (y = 18..286)
    const sfPBR = createSalesforceCurtainWallTextures();
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sfPBR.map,
      roughnessMap: sfPBR.roughnessMap,
      bumpMap: sfPBR.bumpMap,
      bumpScale: 0.28,
      emissive: 0xffe8c2,
      emissiveMap: sfPBR.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 1.0,
      metalness: 0.72,
    });
    nightMaterials.push({ mat: glassMat, max: 0.95 });

    const bodyGeo = createSuperellipseObeliskGeometry(18, 286, 24.5, 16.0, 44, 28, false);
    const body = new THREE.Mesh(bodyGeo, glassMat);
    body.castShadow = true;
    body.receiveShadow = true;
    sfRotateGroup.add(body);

    // 28 instanced vertical silver-aluminum architectural fins pitched cleanly along obelisk taper
    const vFinCount = 28;
    const vFinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 268, 0.75), finMat, vFinCount);
    const upVec = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < vFinCount; i++) {
      const th = (i / vFinCount) * Math.PI * 2;
      const p0 = superellipsePoint(th, 24.85, 3.4);
      const p1 = superellipsePoint(th, 16.3, 3.4);
      const v0 = new THREE.Vector3(p0.x, 18, p0.z);
      const v1 = new THREE.Vector3(p1.x, 286, p1.z);
      const mid = v0.clone().add(v1).multiplyScalar(0.5);
      const dir = v1.clone().sub(v0);
      const len = dir.length();
      dir.normalize();
      dummy.position.copy(mid);
      dummy.quaternion.setFromUnitVectors(upVec, dir);
      dummy.scale.set(1, len / 268, 1);
      dummy.updateMatrix();
      vFinInst.setMatrixAt(i, dummy.matrix);
    }
    sfRotateGroup.add(vFinInst);

    // 20 subtle horizontal floor-spandrel superellipse accent bands
    for (let h = 28; h <= 280; h += 13) {
      const t = (h - 18) / (286 - 18);
      const r = 24.5 + (16.0 - 24.5) * t + Math.sin(t * Math.PI) * 1.15 + 0.25;
      const ringGeo = createSuperellipseRingGeometry(r, 0.34, 44);
      const ring = new THREE.Mesh(ringGeo, finMat);
      ring.position.y = h;
      sfRotateGroup.add(ring);
    }

    // Inner curved "Day for Night" (Jim Campbell) animated LED media-art drum (open-ended!)
    salesforceCrownMat = new THREE.MeshStandardMaterial({
      color: 0x1a2838,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    salesforceCrownMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = salesforceCrownUniforms.uTime;
      shader.uniforms.uNight = salesforceCrownUniforms.uNight;
      shader.uniforms.uThemeColorA = salesforceCrownUniforms.uThemeColorA;
      shader.uniforms.uThemeColorB = salesforceCrownUniforms.uThemeColorB;
      shader.uniforms.uPatternMode = salesforceCrownUniforms.uPatternMode;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vSfCrownUv;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float sfAng = atan(position.z, position.x) / 6.2831853 + 0.5;
float sfH = clamp((position.y - 285.0) / 37.0, 0.0, 1.0);
vSfCrownUv = vec2(sfAng, sfH);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uNight;
uniform vec3 uThemeColorA;
uniform vec3 uThemeColorB;
uniform float uPatternMode;
varying vec2 vSfCrownUv;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float col = floor(vSfCrownUv.x * 48.0);
float row = floor(vSfCrownUv.y * 18.0);
float w1 = 0.5 + 0.5 * sin(vSfCrownUv.x * 12.56637 + uTime * 0.65 + sin(vSfCrownUv.y * 6.2831 + uTime * 0.3));
float w2 = 0.5 + 0.5 * cos(col * 0.45 - uTime * 0.9 + row * 0.35);
float spark = smoothstep(0.68, 0.98, sin(col * 1.9 + uTime * 1.4) * cos(row * 2.3 - uTime * 0.8));
vec3 glowCol = mix(uThemeColorA, uThemeColorB, w1) * (0.45 + 0.55 * w2) + vec3(0.95, 0.96, 1.0) * spark * 0.65;
if (uPatternMode > 0.5 && uPatternMode < 1.5) {
  float y6 = clamp(vSfCrownUv.y, 0.0, 0.999) * 6.0;
  vec3 c0 = vec3(0.28, 0.02, 0.62); // violet (bottom)
  vec3 c1 = vec3(0.02, 0.16, 0.88); // blue
  vec3 c2 = vec3(0.01, 0.48, 0.06); // green
  vec3 c3 = vec3(0.92, 0.72, 0.02); // yellow
  vec3 c4 = vec3(0.96, 0.24, 0.01); // orange
  vec3 c5 = vec3(0.86, 0.02, 0.02); // red (top)
  vec3 rb = mix(c0, c1, smoothstep(0.92, 1.08, y6));
  rb = mix(rb, c2, smoothstep(1.92, 2.08, y6));
  rb = mix(rb, c3, smoothstep(2.92, 3.08, y6));
  rb = mix(rb, c4, smoothstep(3.92, 4.08, y6));
  rb = mix(rb, c5, smoothstep(4.92, 5.08, y6));
  glowCol = rb * (0.58 + 0.14 * w2);
} else if (uPatternMode > 1.5 && uPatternMode < 2.5) {
  float band = fract(vSfCrownUv.y * 4.0 + uTime * 0.14);
  vec3 cStrip = band < 0.35 ? uThemeColorA : (band < 0.66 ? vec3(0.96, 0.98, 1.0) : uThemeColorB);
  glowCol = cStrip * (0.65 + 0.35 * w2) + vec3(1.0) * smoothstep(0.75, 0.99, sin(col * 3.1 + uTime * 2.6) * cos(row * 3.7 - uTime * 1.8));
} else if (uPatternMode > 2.5 && uPatternMode < 3.5) {
  float yN = clamp(vSfCrownUv.y + 0.04 * sin(vSfCrownUv.x * 12.566 - uTime * 0.6), 0.0, 1.0);
  vec3 navy = vec3(0.02, 0.09, 0.48);
  vec3 white = vec3(0.68, 0.72, 0.80);
  vec3 gold = vec3(0.88, 0.54, 0.03);
  vec3 fw = mix(navy, white, smoothstep(0.36, 0.42, yN));
  fw = mix(fw, gold, smoothstep(0.62, 0.68, yN));
  glowCol = fw * (0.62 + 0.16 * w2) + vec3(0.95, 0.75, 0.25) * spark * 0.28;
} else if (uPatternMode > 3.5 && uPatternMode < 4.5) {
  float curtain = 0.5 + 0.5 * sin(vSfCrownUv.x * 25.13 - uTime * 0.8 + vSfCrownUv.y * 4.0);
  float goldRibbon = smoothstep(0.72, 0.96, sin(vSfCrownUv.x * 12.56 + vSfCrownUv.y * 9.0 + uTime * 1.1));
  glowCol = mix(uThemeColorA, uThemeColorB, curtain) * (0.55 + 0.45 * w2) + vec3(1.0, 0.86, 0.45) * goldRibbon * 0.9 + vec3(0.9, 0.97, 1.0) * spark * 0.6;
} else if (uPatternMode > 4.5) {
  float ribbon = 0.5 + 0.5 * sin(vSfCrownUv.x * 12.566 + vSfCrownUv.y * 10.0 - uTime * 1.4);
  float goldBand = smoothstep(0.62, 0.92, ribbon);
  glowCol = mix(uThemeColorA * 0.85, uThemeColorB, goldBand) * (0.65 + 0.35 * w2) + vec3(1.0, 0.92, 0.6) * spark * 0.5;
}
float crownGain = 0.35 + uNight * 1.75;
totalEmissiveRadiance += glowCol * crownGain;`
        );
    };

    const innerCrownGeo = createSuperellipseObeliskGeometry(285, 322, 14.8, 12.6, 40, 8, true);
    const innerCrown = new THREE.Mesh(innerCrownGeo, salesforceCrownMat);
    sfRotateGroup.add(innerCrown);

    // Outer open-top perforated silver-steel vertical trellis screen
    const crownOverlayTex = createSalesforceCrownOverlayTexture();
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf2,
      map: crownOverlayTex,
      alphaMap: crownOverlayTex,
      transparent: true,
      alphaTest: 0.25,
      roughness: 0.3,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });
    const outerCrownGeo = createSuperellipseObeliskGeometry(283, 326, 16.0, 13.6, 44, 8, true);
    const outerCrown = new THREE.Mesh(outerCrownGeo, screenMat);
    outerCrown.castShadow = true;
    sfRotateGroup.add(outerCrown);

    // Open metallic top rim ring (no solid cap!)
    const topRimGeo = createSuperellipseRingGeometry(13.6, 0.45, 44);
    const topRim = new THREE.Mesh(topRimGeo, finMat);
    topRim.position.y = 326;
    sfRotateGroup.add(topRim);

    // Adjacent Salesforce Transit Center + Lush Elevated Salesforce Park (aligned to real OSM coordinates)
    const tcGroup = new THREE.Group();
    tcGroup.position.set(-10, 0, 77);
    tcGroup.rotation.y = 0.72;

    const tcTex = createTransitCenterTexture();
    const tcSideMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fa,
      map: tcTex,
      roughness: 0.38,
      metalness: 0.32,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: tcSideMat, max: 0.25 });
    const tcEndMat = new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.42, metalness: 0.26 });

    const tcShell = new THREE.Mesh(
      new THREE.BoxGeometry(28, 22, 165),
      [tcSideMat, tcSideMat, tcEndMat, tcEndMat, tcEndMat, tcEndMat]
    );
    tcShell.position.y = 11;
    tcShell.castShadow = true;
    tcShell.receiveShadow = true;
    tcGroup.add(tcShell);

    // Rounded end caps & recessed dark concourse arches along street level
    const endCapGeo = new THREE.CylinderGeometry(13.9, 13.9, 21.8, 16, 1, false, 0, Math.PI);
    const capN = new THREE.Mesh(endCapGeo, tcEndMat);
    capN.rotation.y = -Math.PI / 2;
    capN.position.set(0, 11, -82.5);
    const capS = new THREE.Mesh(endCapGeo, tcEndMat);
    capS.rotation.y = Math.PI / 2;
    capS.position.set(0, 11, 82.5);
    tcGroup.add(capN, capS);

    const archMat = new THREE.MeshStandardMaterial({ color: 0x222c36, roughness: 0.35 });
    for (let az = -64; az <= 64; az += 32) {
      for (const s of [-1, 1]) {
        const arc = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.5, 16), archMat);
        arc.position.set(s * 14.05, 4.25, az);
        tcGroup.add(arc);
      }
    }

    // Lush multi-bed Salesforce Park rooftop deck with sinuous paths & skylight domes
    const sfParkTex = createSalesforceParkTexture();
    const parkDeck = new THREE.Mesh(
      new THREE.BoxGeometry(26, 1.4, 162),
      new THREE.MeshStandardMaterial({ map: sfParkTex, roughness: 0.9 })
    );
    parkDeck.position.y = 22.5;
    parkDeck.receiveShadow = true;
    tcGroup.add(parkDeck);

    // 3 oval glass skylight light-wells gently rising above the park deck
    const skyGlassMat = new THREE.MeshStandardMaterial({
      color: 0x8ec5e8,
      roughness: 0.14,
      metalness: 0.55,
      emissive: 0xffefc2,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: skyGlassMat, max: 0.9 });
    for (const sz of [-44, 0, 44]) {
      const well = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, 1.6, 14), skyGlassMat);
      well.scale.set(0.85, 1, 1.65);
      well.position.set(0, 23.6, sz);
      tcGroup.add(well);
    }

    // Instanced multi-shade varied trees along Salesforce Park
    const pTreeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const pTreeCount = 24;
    const pTreeInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(3.1, 1), pTreeMat, pTreeCount);
    const treePalette = [0x3d7335, 0x4f8a40, 0x5c9a49, 0x34642e];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < pTreeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tz = -70 + (i / (pTreeCount - 1)) * 140;
      const tx = side * (5.2 + Math.sin(i * 2.1) * 2.2);
      const sc = 0.72 + ((Math.sin(i * 19.3) * 0.5 + 0.5) * 0.55);
      dummy.position.set(tx, 24.8 + sc * 0.6, tz);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(sc, sc * 0.95, sc);
      dummy.updateMatrix();
      pTreeInst.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(treePalette[i % treePalette.length]);
      pTreeInst.setColorAt(i, tmpCol);
    }
    pTreeInst.instanceColor.needsUpdate = true;
    tcGroup.add(pTreeInst);

    // Rooftop amphitheater lawn ring + curved stone walkway + Fremont St glass bus-ramp bridge
    const amphiMat = new THREE.MeshStandardMaterial({ color: 0x5c9648, roughness: 0.9 });
    const amphiLawn = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 0.6, 20), amphiMat);
    amphiLawn.scale.set(0.9, 1, 1.35);
    amphiLawn.position.set(0, 23.3, -22);
    const tcWalkMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85 });
    const tcWalk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 148), tcWalkMat);
    tcWalk.position.set(0, 23.22, 0);
    const rampGlassMat = new THREE.MeshStandardMaterial({ color: 0x9ac4dc, roughness: 0.2, metalness: 0.4, transparent: true, opacity: 0.72 });
    const busRamp = new THREE.Mesh(new THREE.BoxGeometry(28, 3.8, 9.5), rampGlassMat);
    busRamp.position.set(25, 14.5, 42);
    busRamp.rotation.z = -0.34;
    tcGroup.add(amphiLawn, tcWalk, busRamp);

    // Christmas warm-white roof outline strips + rooftop Winterfest tree on Salesforce Transit Center
    const tcXmas = new THREE.Group();
    tcXmas.position.set(tower.position.x + tcGroup.position.x, tower.position.y, tower.position.z + tcGroup.position.z);
    tcXmas.rotation.copy(tcGroup.rotation);
    const tcGarlandMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffdc88, emissiveIntensity: 1.9 });
    for (const sx of [-13.8, 13.8]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 162), tcGarlandMat);
      strip.position.set(sx, 22.8, 0);
      tcXmas.add(strip);
    }
    const wfPine = new THREE.Mesh(new THREE.ConeGeometry(3.2, 8.8, 9), new THREE.MeshStandardMaterial({ color: 0x1d5232, roughness: 0.85 }));
    wfPine.position.set(0, 27.6, -22);
    const wfStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd24c, emissiveIntensity: 2.2 }));
    wfStar.position.set(0, 32.4, -22);
    tcXmas.add(wfPine, wfStar);
    // 18 glowing multicolor ornaments on Salesforce Park Winterfest tree
    const wfCols = [0xef3340, 0xffd24c, 0x38bdf8, 0x22c55e, 0xffffff];
    for (let oi = 0; oi < 18; oi++) {
      const f = oi / 18;
      const rad = 2.8 * (1 - f * 0.72);
      const oy = 24.4 + f * 6.4;
      const ang = oi * 2.399;
      const om = new THREE.MeshBasicMaterial({ color: wfCols[oi % wfCols.length] });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 5, 5), om);
      orb.position.set(Math.cos(ang) * rad, oy, -22 + Math.sin(ang) * rad);
      tcXmas.add(orb);
    }
    // 7 warm-gold glowing festoon light arches along central Salesforce Park walkway
    const archGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
    for (let az = -60; az <= 60; az += 20) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.16, 5, 16, Math.PI), archGlowMat);
      arch.position.set(0, 23.3, az);
      tcXmas.add(arch);
    }
    christmasProps.add(tcXmas);

    tower.add(tcGroup);

    group.add(tower);
  }

  // 3. TRANSAMERICA PYRAMID (48-floor white-quartz precast texture + V-truss base + louvered wings + Redwood Park)
  {
    const { x, y, z } = byId('transamerica-pyramid');
    const pyr = new THREE.Group();
    pyr.position.set(x, y - 3, z);

    const quartzBaseMat = new THREE.MeshStandardMaterial({
      color: 0xf1ede4,
      roughness: 0.44,
      metalness: 0.1,
    });
    const darkGlass = new THREE.MeshStandardMaterial({
      color: 0x223240,
      roughness: 0.2,
      metalness: 0.62,
      emissive: 0xffd588,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: darkGlass, max: 0.65 });

    // Recessed dark-glass 4-story lobby atrium
    const baseGlass = new THREE.Mesh(new THREE.BoxGeometry(34, 20, 34), darkGlass);
    baseGlass.position.y = 10;
    pyr.add(baseGlass);

    // Iconic paired V-shaped concrete mega-trusses forming crisp open triangular bays around all 4 sides
    const upVec = new THREE.Vector3(0, 1, 0);
    const trussPairs = [];
    for (let side = 0; side < 4; side++) {
      const ang = (side * Math.PI) / 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const place = (lx, ly, lz) => new THREE.Vector3(
        lx * cosA - lz * sinA,
        ly,
        lx * sinA + lz * cosA
      );
      // 3 V-bays meeting at base piers (y=0) and flaring to cantilevered deck (y=21.5)
      for (const bx of [-16, 0, 16]) {
        const bot = place(bx, 0, 21.5);
        trussPairs.push([bot, place(bx - 6.8, 21.5, 22.8)]);
        trussPairs.push([bot, place(bx + 6.8, 21.5, 22.8)]);
      }
      // Corner mega-piers
      for (const cx of [-21.5, 21.5]) {
        trussPairs.push([place(cx, 0, 21.5), place(cx * 1.03, 21.5, 22.5)]);
      }
    }
    const trussInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.1, 1.0, 2.3),
      quartzBaseMat,
      trussPairs.length
    );
    const dummy = new THREE.Object3D();
    trussPairs.forEach(([p0, p1], idx) => {
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const dir = p1.clone().sub(p0);
      const len = dir.length();
      dir.normalize();
      dummy.position.copy(mid);
      dummy.quaternion.setFromUnitVectors(upVec, dir);
      dummy.scale.set(1, len, 1);
      dummy.updateMatrix();
      trussInst.setMatrixAt(idx, dummy.matrix);
    });
    trussInst.castShadow = true;
    pyr.add(trussInst);

    // Bold overhanging cantilevered precast deck slab
    const baseCap = new THREE.Mesh(new THREE.BoxGeometry(50, 4.6, 50), quartzBaseMat);
    baseCap.position.y = 22.5;
    baseCap.castShadow = true;
    baseCap.receiveShadow = true;
    pyr.add(baseCap);

    // Custom 4-sided truncated pyramid with planar horizontal UVs (no ConeGeometry UV warping!)
    const pyrPBR = createTransamericaTextures();
    const pyrShaftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pyrPBR.map,
      bumpMap: pyrPBR.bumpMap,
      bumpScale: 0.45,
      emissive: 0xffe4b8,
      emissiveMap: pyrPBR.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.46,
      metalness: 0.14,
    });
    nightMaterials.push({ mat: pyrShaftMat, max: 1.0 });

    const shaftGeo = createTruncatedPyramidGeometry(46, 9.6, 24, 240);
    const shaft = new THREE.Mesh(shaftGeo, pyrShaftMat);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pyr.add(shaft);

    // Sculpted East & West Elevator/Stairwell Wings crowned with dark horizontal louver grilles
    const louverTex = createHorizontalLouverTexture('#465563', '#202930');
    const louverWingMat = new THREE.MeshStandardMaterial({
      map: louverTex,
      roughness: 0.55,
      metalness: 0.35,
    });
    const wingBodyGeo = new THREE.BoxGeometry(9.5, 117, 13.5);
    const wingLouverGeo = new THREE.BoxGeometry(9.8, 15, 13.8);
    const wingTrimGeo = new THREE.BoxGeometry(10.1, 1.4, 14.1);
    for (const s of [-1, 1]) {
      const wx = s * 16.5;
      const wing = new THREE.Mesh(wingBodyGeo, quartzBaseMat);
      wing.position.set(wx, 24 + 58.5, 0);
      wing.castShadow = true;
      wing.receiveShadow = true;

      // Recessed dark stair-slot glazing stripe
      const slot = new THREE.Mesh(new THREE.BoxGeometry(9.7, 108, 2.2), darkGlass);
      slot.position.set(wx, 24 + 58, 0);

      // Dark horizontal mechanical louver cap (y = 141..156)
      const capLouver = new THREE.Mesh(wingLouverGeo, louverWingMat);
      capLouver.position.set(wx, 148.5, 0);
      capLouver.castShadow = true;

      const capTrim = new THREE.Mesh(wingTrimGeo, quartzBaseMat);
      capTrim.position.set(wx, 156.4, 0);

      pyr.add(wing, slot, capLouver, capTrim);
    }

    // Iconic 64 m Translucent Aluminum-Louvered Crown Spire ("Crown Jewel", y = 240..294)
    // Programmable internal LED shader (matches 2024 Foster + Partners / L'Observatoire renovation)
    const applyPyramidSpireLEDShader = (mat, gain, cacheTag) => {
      mat.customProgramCacheKey = () => cacheTag;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = pyramidSpireUniforms.uTime;
        shader.uniforms.uNight = pyramidSpireUniforms.uNight;
        shader.uniforms.uLow = pyramidSpireUniforms.uLow;
        shader.uniforms.uMid = pyramidSpireUniforms.uMid;
        shader.uniforms.uHigh = pyramidSpireUniforms.uHigh;
        shader.uniforms.uMode = pyramidSpireUniforms.uMode;
        shader.uniforms.uGain = { value: gain };
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
varying float vSpireY;
varying vec3 vSpireLocal;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vSpireY = position.y;
vSpireLocal = position;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
uniform float uTime;
uniform float uNight;
uniform vec3 uLow;
uniform vec3 uMid;
uniform vec3 uHigh;
uniform float uMode;
uniform float uGain;
varying float vSpireY;
varying vec3 vSpireLocal;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
diffuseColor.rgb *= mix(1.0, 0.22, uNight);`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
float st = clamp((vSpireY - 241.0) / 51.0, 0.0, 1.0);
vec3 ledCol;
if (abs(uMode - 1.0) < 0.25) {
  float s6 = st * 6.0;
  vec3 p0 = vec3(0.46, 0.06, 0.68); // violet
  vec3 p1 = vec3(0.06, 0.30, 0.92); // blue
  vec3 p2 = vec3(0.04, 0.60, 0.16); // green
  vec3 p3 = vec3(0.95, 0.80, 0.06); // yellow
  vec3 p4 = vec3(0.96, 0.40, 0.04); // orange
  vec3 p5 = vec3(0.90, 0.06, 0.06); // red
  ledCol = mix(p0, p1, smoothstep(0.90, 1.10, s6));
  ledCol = mix(ledCol, p2, smoothstep(1.90, 2.10, s6));
  ledCol = mix(ledCol, p3, smoothstep(2.90, 3.10, s6));
  ledCol = mix(ledCol, p4, smoothstep(3.90, 4.10, s6));
  ledCol = mix(ledCol, p5, smoothstep(4.90, 5.10, s6));
  ledCol *= 0.90 + 0.08 * sin(uTime * 1.4 - st * 4.0);
} else if (abs(uMode - 3.0) < 0.25) {
  // Fleet Week: crisp navy blue -> white -> gold bands (distinct from July 4)
  ledCol = mix(uLow, uMid, smoothstep(0.35, 0.41, st));
  ledCol = mix(ledCol, uHigh, smoothstep(0.61, 0.67, st));
  float wave = 0.90 + 0.10 * sin(st * 12.0 - uTime * 2.2);
  ledCol *= wave;
} else if (abs(uMode - 2.0) < 0.25) {
  // July 4th: crisp patriotic stacked blue -> white -> red bands + celebratory shimmer
  ledCol = mix(uLow, uMid, smoothstep(0.305, 0.375, st));
  ledCol = mix(ledCol, uHigh, smoothstep(0.635, 0.705, st));
  float wave = 0.90 + 0.14 * sin(st * 16.0 - uTime * 3.0);
  ledCol *= wave;
} else if (abs(uMode - 4.0) < 0.25) {
  // Christmas: emerald green base -> warm gold ribbon -> crimson red upper crown + LED twinkle
  ledCol = mix(uLow, uMid, smoothstep(0.38, 0.45, st));
  ledCol = mix(ledCol, uHigh, smoothstep(0.55, 0.62, st));
  float twinkle = 0.90 + 0.18 * max(0.0, sin(vSpireY * 2.4 + vSpireLocal.x * 3.1 + uTime * 2.6));
  ledCol *= twinkle;
} else if (abs(uMode - 5.0) < 0.25) {
  // Lunar New Year: imperial crimson lower spire -> radiant gold upper crown
  ledCol = mix(uLow, uMid, smoothstep(0.0, 0.44, st));
  ledCol = mix(ledCol, uHigh, smoothstep(0.46, 0.58, st));
  float breathe = 0.94 + 0.06 * sin(uTime * 1.6 - st * 3.0);
  ledCol *= breathe;
} else {
  // Smooth 3-stop architectural lantern gradient with gentle breathing shimmer
  ledCol = mix(uLow, uMid, smoothstep(0.0, 0.52, st));
  ledCol = mix(ledCol, uHigh, smoothstep(0.52, 1.0, st));
  float breathe = 0.93 + 0.07 * sin(uTime * 1.4 - st * 3.0);
  ledCol *= breathe;
}
float louverMod = 0.84 + 0.16 * sin(vSpireY * 3.2);
float holidayFloor = uMode > 0.5 ? 0.18 : 0.06;
float litAmt = max(holidayFloor, uNight);
totalEmissiveRadiance = ledCol * louverMod * litAmt * uGain;`
          );
      };
    };

    const spireCoreMat = new THREE.MeshStandardMaterial({
      color: 0x222830,
      roughness: 0.90,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 1.0,
      toneMapped: false,
    });
    pyramidSpireCoreMat = spireCoreMat;
    applyPyramidSpireLEDShader(spireCoreMat, 1.02, 'pyramid-spire-core-led');
    const spireCore = new THREE.Mesh(createTruncatedPyramidGeometry(6.8, 0.3, 242, 288), spireCoreMat);
    pyr.add(spireCore);

    const spireTex = createPyramidSpireTexture();
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xeef3f7,
      map: spireTex,
      alphaMap: spireTex,
      transparent: true,
      alphaTest: 0.2,
      roughness: 0.52,
      metalness: 0.35,
      emissive: 0xffffff,
      emissiveIntensity: 1.0,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    applyPyramidSpireLEDShader(spireMat, 0.52, 'pyramid-spire-louver-spill');
    const spire = new THREE.Mesh(createTruncatedPyramidGeometry(9.6, 0.4, 240, 294), spireMat);
    spire.castShadow = true;
    pyr.add(spire);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xfff8e6,
      emissiveIntensity: 0.4,
    });
    nightMaterials.push({ mat: beaconMat, max: 2.6 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), beaconMat);
    beacon.position.y = 294.2;
    pyr.add(beacon);

    // Subtle upward volumetric halo cone above the Crown Jewel tip on major beacon holidays
    const beamTex = createBeaconBeamTexture();
    pyramidBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      color: 0xfffaf0,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.ConeGeometry(7.5, 42, 16, 1, true);
    beamGeo.rotateX(Math.PI); // narrow apex points down to the glass Crown Jewel tip, fanning upward
    const beamMesh = new THREE.Mesh(beamGeo, pyramidBeamMat);
    beamMesh.position.set(0, 315.2, 0);
    pyr.add(beamMesh);

    // Radiant additive 4-point starburst flare sprite at the tip (diamond-white on beacon holidays!)
    const starTex = createStarburstTexture();
    pyramidStarMat = new THREE.SpriteMaterial({
      map: starTex,
      color: 0xfffaf0,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    pyramidStarSprite = new THREE.Sprite(pyramidStarMat);
    pyramidStarSprite.position.set(0, 294.2, 0);
    pyramidStarSprite.scale.set(20, 20, 1);
    pyr.add(pyramidStarSprite);

    // Transamerica Redwood Park (east/northeast courtyard grove + stone fountain)
    const rwGroup = new THREE.Group();
    rwGroup.position.set(34, 0, -4);

    const rwPlaza = new THREE.Mesh(
      new THREE.BoxGeometry(24, 1.4, 32),
      new THREE.MeshStandardMaterial({ color: 0x6b6a66, roughness: 0.88 })
    );
    rwPlaza.position.y = 0.7;
    rwPlaza.receiveShadow = true;
    rwGroup.add(rwPlaza);

    const fountainRim = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.1, 1.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x8f8c84, roughness: 0.82 })
    );
    fountainRim.position.set(0, 1.6, 0);
    const fountainWater = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 1.3, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b8ea8, roughness: 0.16, metalness: 0.35 })
    );
    fountainWater.position.set(0, 1.65, 0);
    rwGroup.add(fountainRim, fountainWater);

    // Curved light-gravel park walkways, half-circle lily pond reflection basin & 3 bronze sculptures
    const gravelMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b0, roughness: 0.92 });
    const rwPathX = new THREE.Mesh(new THREE.BoxGeometry(22, 0.2, 3.2), gravelMat);
    rwPathX.position.set(0, 1.48, 0);
    const rwPathZ = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 28), gravelMat);
    rwPathZ.position.set(0, 1.48, 0);
    const pondRim = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.6, 0.7, 16, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8a867e, roughness: 0.85 }));
    pondRim.position.set(-4.5, 1.5, 7.5);
    const pondWater = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 0.75, 16, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2d7b8c, roughness: 0.16, metalness: 0.35 }));
    pondWater.position.set(-4.5, 1.54, 7.5);
    const sculpMat = new THREE.MeshStandardMaterial({ color: 0x5c4430, roughness: 0.35, metalness: 0.72 });
    for (const [sx, sz] of [[5.5, -3.5], [4.5, 5.2], [-5.2, -4.5]]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.1), new THREE.MeshStandardMaterial({ color: 0x7c7a74, roughness: 0.85 }));
      ped.position.set(sx, 1.9, sz);
      const fig = new THREE.Mesh(new THREE.TorusKnotGeometry(0.42, 0.14, 16, 6), sculpMat);
      fig.position.set(sx, 2.9, sz);
      rwGroup.add(ped, fig);
    }
    rwGroup.add(rwPathX, rwPathZ, pondRim, pondWater);

    // 18 tall layered dark-emerald California Coastal Redwoods (InstancedMesh)
    const redwoodCoords = [
      [-8, -11], [-2, -12], [5, -11], [9, -9],
      [-9, -5], [8, -4],
      [-9, 2], [9, 3],
      [-8, 8], [-2, 11], [4, 11], [9, 9],
      [-5, -8], [5, -7], [-6, 6], [6, 7],
      [0, -13], [0, 13],
    ];
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.32, 0.55, 8.5, 5),
      new THREE.MeshStandardMaterial({ color: 0x563928, roughness: 0.94 }),
      redwoodCoords.length
    );
    const boughMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    const boughInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.7, 7.5, 7),
      boughMat,
      redwoodCoords.length * 3
    );
    const rwColors = [0x285630, 0x2f6136, 0x34693b, 0x234c2b];
    const tmpCol = new THREE.Color();
    let bi = 0;
    redwoodCoords.forEach(([rx, rz], idx) => {
      const hScale = 0.85 + ((Math.sin(idx * 17.3) * 0.5 + 0.5) * 0.45);
      dummy.rotation.set(0, idx * 1.1, 0);
      dummy.position.set(rx, 4.8 * hScale, rz);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      for (let tier = 0; tier < 3; tier++) {
        const ts = (1.0 - tier * 0.24) * (0.9 + (idx % 3) * 0.08);
        dummy.position.set(rx, (9.0 + tier * 4.4) * hScale, rz);
        dummy.scale.set(ts, hScale * (0.95 - tier * 0.08), ts);
        dummy.updateMatrix();
        boughInst.setMatrixAt(bi, dummy.matrix);
        tmpCol.setHex(rwColors[(idx + tier) % rwColors.length]);
        boughInst.setColorAt(bi, tmpCol);
        bi++;
      }
    });
    boughInst.instanceColor.needsUpdate = true;
    boughInst.castShadow = true;
    rwGroup.add(trunkInst, boughInst);
    pyr.add(rwGroup);

    // Nights of Wonder: Pyramid of Light — Redwood Park Christmas fairy lights, tree & festoons
    const rwXmas = new THREE.Group();
    rwXmas.name = 'RedwoodParkChristmasProps';
    rwXmas.position.set(pyr.position.x + rwGroup.position.x, pyr.position.y, pyr.position.z + rwGroup.position.z);

    // 144 spiraling warm-gold, champagne-white & subtle festive fairy lights across all 18 Coastal Redwoods
    const rwFairyCount = redwoodCoords.length * 8;
    const rwFairyInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 5, 5),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      rwFairyCount
    );
    const rwFairyPal = [0xffdf88, 0xfff6dc, 0xffd268, 0xffdf88, 0xfff6dc, 0xff5a5a, 0x52e07c, 0xffdf88];
    const rwCol = new THREE.Color();
    let rfi = 0;
    redwoodCoords.forEach(([rx, rz], idx) => {
      const hScale = 0.85 + ((Math.sin(idx * 17.3) * 0.5 + 0.5) * 0.45);
      for (let li = 0; li < 8; li++) {
        const ft = li / 7;
        const ang = idx * 1.9 + li * 1.65;
        const rad = 2.05 * (1.0 - ft * 0.52);
        const ly = (7.2 + ft * 12.2) * hScale;
        dummy.position.set(rx + Math.cos(ang) * rad, ly, rz + Math.sin(ang) * rad);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(li === 7 ? 1.2 : 0.92);
        dummy.updateMatrix();
        rwFairyInst.setMatrixAt(rfi, dummy.matrix);
        rwCol.setHex(rwFairyPal[(idx + li) % rwFairyPal.length]);
        rwFairyInst.setColorAt(rfi, rwCol);
        rfi++;
      }
    });
    if (rwFairyInst.instanceColor) rwFairyInst.instanceColor.needsUpdate = true;
    rwXmas.add(rwFairyInst);

    // Lit miniature "Nights of Wonder" Christmas tree on the north plaza (clear of fountain & redwoods)
    const rwTree = new THREE.Group();
    rwTree.position.set(0, 1.48, -7.5);
    const rwTreeMat = new THREE.MeshStandardMaterial({ color: 0x1a5430, roughness: 0.84 });
    const rwPot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 1.1, 10),
      new THREE.MeshStandardMaterial({ color: 0x5d1d20, roughness: 0.6 })
    );
    rwPot.position.y = 0.55;
    rwTree.add(rwPot);
    for (let ti = 0; ti < 4; ti++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.05 - ti * 0.40, 2.5 - ti * 0.22, 9),
        rwTreeMat
      );
      cone.position.y = 2.0 + ti * 1.45;
      cone.castShadow = true;
      rwTree.add(cone);
    }
    const rwOrnPal = [0xffe07d, 0xfff8e0, 0xe83238, 0xffd054];
    for (let oi = 0; oi < 20; oi++) {
      const ft = oi / 19;
      const oa = oi * 2.15;
      const orad = (1.85 - ft * 1.35);
      const oy = 1.45 + ft * 5.0;
      const orn = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        new THREE.MeshBasicMaterial({ color: rwOrnPal[oi % rwOrnPal.length] })
      );
      orn.position.set(Math.cos(oa) * orad, oy, Math.sin(oa) * orad);
      rwTree.add(orn);
    }
    const rwStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff4a8 })
    );
    rwStar.position.y = 7.75;
    rwTree.add(rwStar);
    rwXmas.add(rwTree);

    // Warm courtyard string-light festoon beads framing the two gravel park walkways
    const festoonMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
    const festoonCoords = [];
    for (let fx = -9; fx <= 9; fx += 2.25) {
      if (Math.abs(fx) < 3.6) continue;
      festoonCoords.push([fx, 3.85, -1.55], [fx, 3.85, 1.55]);
    }
    for (let fz = -11; fz <= 11; fz += 2.75) {
      if (Math.abs(fz) < 3.6) continue;
      festoonCoords.push([-1.55, 3.85, fz], [1.55, 3.85, fz]);
    }
    const festoonInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.17, 5, 5),
      festoonMat,
      festoonCoords.length
    );
    festoonCoords.forEach(([fx, fy, fz], fi) => {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      festoonInst.setMatrixAt(fi, dummy.matrix);
    });
    rwXmas.add(festoonInst);

    christmasProps.add(rwXmas);

    group.add(pyr);
  }

  // 4. COIT TOWER (Art Deco fluted concrete + open arched loggia + Pioneer Park roundabout & cypress trees)
  {
    const { x, y, z } = byId('coit-tower');
    const coit = new THREE.Group();
    coit.position.set(x, y - 2, z);

    const coitPBR = createArtDecoConcreteTexture();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xf1ece2,
      map: coitPBR.map,
      bumpMap: coitPBR.bumpMap,
      bumpScale: 0.35,
      roughness: 0.68,
      metalness: 0.04,
      emissive: 0xffe0b2,
      emissiveIntensity: 0.0,
    });
    const trimConcreteMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.6 });
    const shadowMat = new THREE.MeshStandardMaterial({ color: 0x1e252c, roughness: 0.9 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3b444b, roughness: 0.42, metalness: 0.62 });
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0x2c3c4c,
      roughness: 0.22,
      metalness: 0.55,
      emissive: 0xffd588,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: concreteMat, max: 0.52 }, { mat: winGlowMat, max: 1.5 });
    uplightMaterials.push({ mat: concreteMat, baseMax: 0.52 });
    coitShaftMatRef = concreteMat;
    coitLoggiaMatRef = winGlowMat;

    // Pioneer Park circular stone retaining wall, paved roundabout & perimeter iron railing
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x9c968a, roughness: 0.88 });
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0xbcb5a8, roughness: 0.86 });
    const retainingWall = new THREE.Mesh(new THREE.CylinderGeometry(31, 35, 5.2, 32), wallMat);
    retainingWall.position.y = 2.6;
    retainingWall.receiveShadow = true;
    const roundabout = new THREE.Mesh(new THREE.CylinderGeometry(29.5, 29.5, 0.4, 32), plazaMat);
    roundabout.position.y = 5.3;
    roundabout.receiveShadow = true;
    const railRing = new THREE.Mesh(new THREE.TorusGeometry(30.4, 0.28, 6, 36), bronzeMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 6.2;
    coit.add(retainingWall, roundabout, railRing);

    // Central Pioneer Park monument plinth, 6 parked miniature tour cars & east-slope Greenwich Steps
    const statPlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 3.2, 8), wallMat);
    statPlinth.position.set(0, 6.9, 17.5);
    const statFig = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 2.8, 6), bronzeMat);
    statFig.position.set(0, 9.8, 17.5);
    coit.add(statPlinth, statFig);

    const tourCarColors = [0xd94336, 0x2c65a6, 0xf2f4f7, 0x3b444f, 0xe8b838, 0x5c736b];
    for (let tc = 0; tc < 6; tc++) {
      const ang = (tc / 6) * Math.PI * 2 + 0.5;
      const car = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 4.4), new THREE.MeshStandardMaterial({ color: tourCarColors[tc], roughness: 0.35, metalness: 0.35 }));
      car.position.set(Math.cos(ang) * 20.8, 6.1, Math.sin(ang) * 20.8);
      car.rotation.y = -ang;
      coit.add(car);
    }

    const stepWoodMat = new THREE.MeshStandardMaterial({ color: 0x856d54, roughness: 0.92 });
    for (let st = 0; st < 12; st++) {
      const stair = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 2.2), stepWoodMat);
      stair.position.set(34 + st * 2.4, 3.8 - st * 1.4, -4 + Math.sin(st * 0.4) * 1.5);
      coit.add(stair);
    }

    // 10 dark-emerald Mediterranean cypress trees framing Pioneer Park
    const cypGeo = new THREE.ConeGeometry(2.1, 14.5, 7);
    const cypMat = new THREE.MeshStandardMaterial({ color: 0x2f5e36, roughness: 0.9 });
    const cypInst = new THREE.InstancedMesh(cypGeo, cypMat, 10);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      dummy.position.set(Math.cos(a) * 24.5, 11.8, Math.sin(a) * 24.5);
      dummy.rotation.set(0, i * 0.7, 0);
      const sc = 0.82 + ((i % 3) * 0.14);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      cypInst.setMatrixAt(i, dummy.matrix);
    }
    cypInst.castShadow = true;
    coit.add(cypInst);

    // Stepped Art Deco entrance podium with bronze entry doors & recessed portal arch
    const podium = new THREE.Mesh(new THREE.BoxGeometry(22, 11, 22), concreteMat);
    podium.position.y = 10.6;
    podium.castShadow = true;
    podium.receiveShadow = true;
    const podiumCap = new THREE.Mesh(new THREE.BoxGeometry(23.6, 1.4, 23.6), trimConcreteMat);
    podiumCap.position.y = 16.4;
    const entryRecess = new THREE.Mesh(new THREE.BoxGeometry(5.6, 7.6, 1.2), shadowMat);
    entryRecess.position.set(0, 9.2, 10.6);
    const entryDoor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 5.8, 1.4), winGlowMat);
    entryDoor.position.set(0, 8.2, 10.65);
    coit.add(podium, podiumCap, entryRecess, entryDoor);

    // Fluted tapering Art Deco cylindrical shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 7.8, 49, 28), concreteMat);
    shaft.position.y = 16 + 24.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    coit.add(shaft);

    const ribInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 48, 0.85), trimConcreteMat, 16);
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      dummy.position.set(Math.cos(ang) * 7.25, 40.5, Math.sin(ang) * 7.25);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ribInst.setMatrixAt(a, dummy.matrix);
    }
    coit.add(ribInst);

    // Observation level: tall arches, a row of small square windows, then arches open to the sky
    const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.7, 28), trimConcreteMat);
    crownRing.position.y = 65.2;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(6.9, 7.1, 12.2, 28), concreteMat);
    crown.position.y = 71.4;
    crown.castShadow = true;
    const crownLip = new THREE.Mesh(new THREE.CylinderGeometry(7.15, 7.0, 0.6, 28), trimConcreteMat);
    crownLip.position.y = 77.7;
    coit.add(crownRing, crown, crownLip);
    const tallArch = createArchGeometry(2.3, 5.6, 0.5);
    const skyArch = createArchGeometry(2.3, 2.9, 0.5);
    const smallWin = new THREE.BoxGeometry(0.62, 0.85, 0.5);
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const face = new THREE.Group();
      face.rotation.y = a;
      const lower = new THREE.Mesh(tallArch, winGlowMat);
      lower.position.set(0, 65.7, 6.72);
      const upper = new THREE.Mesh(skyArch, shadowMat);
      upper.position.set(0, 74.0, 6.62);
      face.add(lower, upper);
      for (const o of [-0.95, 0, 0.95]) {
        const w = new THREE.Mesh(smallWin, shadowMat);
        w.position.set(o, 72.7, 6.85);
        face.add(w);
      }
      coit.add(face);
    }

    // Warm-white twinkling fairy-light accents across Pioneer Park's 10 cypress trees (Christmas)
    const coitXmas = new THREE.Group();
    coitXmas.position.copy(coit.position);
    const coitFairyInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 5, 5),
      new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),
      40
    );
    let cfi = 0;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.25;
      const cx = Math.cos(a) * 24.5;
      const cz = Math.sin(a) * 24.5;
      for (let k = 0; k < 4; k++) {
        const ka = a + k * 1.57;
        const rad = 1.4 - k * 0.22;
        dummy.position.set(cx + Math.cos(ka) * rad, 8.2 + k * 2.4, cz + Math.sin(ka) * rad);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coitFairyInst.setMatrixAt(cfi++, dummy.matrix);
      }
    }
    coitXmas.add(coitFairyInst);
    christmasProps.add(coitXmas);

    group.add(coit);
  }

  // 5. BAY BRIDGE WEST SPAN (Double-deck Warren truss + Art Deco X-braced tower + Bay Lights shimmer)
  {
    const anchor = latLonToXZ(...BAY_BRIDGE.west);
    const eastEdge = latLonToXZ(...BAY_BRIDGE.east);

    const bridgeGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc4ced6, roughness: 0.36, metalness: 0.68 });
    const towerSteelMat = steelMat.clone();
    towerSteelMat.emissive = new THREE.Color(0xb8d4f0);
    towerSteelMat.emissiveIntensity = 0.0;
    nightMaterials.push({ mat: towerSteelMat, max: 0.36 });
    const steelAccentMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b0, roughness: 0.42, metalness: 0.62 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xaead9f, roughness: 0.86, metalness: 0.04 });
    const fenderMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.94 });
    const deckSideMat = new THREE.MeshStandardMaterial({ color: 0x4c545d, roughness: 0.82 });
    const highwayTex = createBridgeHighwayTexture();
    const upperRoadMat = new THREE.MeshStandardMaterial({ map: highwayTex, roughness: 0.85, metalness: 0.04 });
    const lowerRoadMat = new THREE.MeshStandardMaterial({ color: 0x3a424b, roughness: 0.88 });
    const sodiumMat = new THREE.MeshStandardMaterial({
      color: 0xffefc8,
      emissive: 0xffc878,
      emissiveIntensity: 0.15,
    });
    const beaconRedMat = new THREE.MeshStandardMaterial({
      color: 0xff4433,
      emissive: 0xff2211,
      emissiveIntensity: 0.6,
    });
    nightMaterials.push({ mat: sodiumMat, max: 1.25 }, { mat: beaconRedMat, max: 2.2 });

    // Leo Villareal "Bay Lights" animated shimmer shader along the suspender cables
    bayBridgeLightsMat = new THREE.MeshStandardMaterial({
      color: 0xdbe6f0,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.5,
    });
    bayBridgeLightsMat.userData.hasShader = true;
    bayBridgeLightsMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = bayBridgeLightUniforms.uTime;
      shader.uniforms.uNight = bayBridgeLightUniforms.uNight;
      shader.uniforms.uThemeColorA = bayBridgeLightUniforms.uThemeColorA;
      shader.uniforms.uThemeColorB = bayBridgeLightUniforms.uThemeColorB;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vBbWorld;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 bbW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  bbW = instanceMatrix * bbW;
#endif
vBbWorld = (modelMatrix * bbW).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uNight;
uniform vec3 uThemeColorA;
uniform vec3 uThemeColorB;
varying vec3 vBbWorld;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float waveA = 0.5 + 0.5 * sin(vBbWorld.x * 0.032 + vBbWorld.z * 0.018 - uTime * 2.1);
float waveB = 0.5 + 0.5 * cos(vBbWorld.y * 0.085 - vBbWorld.x * 0.015 + uTime * 1.45);
float spark = smoothstep(0.55, 0.98, waveA * waveB);
vec3 ledCol = mix(uThemeColorA, uThemeColorB, waveA);
totalEmissiveRadiance += ledCol * (0.12 + uNight * (0.85 + 1.85 * spark)) + vec3(1.0, 0.94, 0.78) * (uNight * spark * 0.55);`
        );
    };

    const dir = new THREE.Vector3(eastEdge.x - anchor.x, 0, eastEdge.z - anchor.z);
    const spanLen = dir.length();
    const angle = Math.atan2(dir.x, dir.z);

    bridgeGroup.position.set(anchor.x, 0, anchor.z);
    bridgeGroup.rotation.y = angle;

    const dummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const addBeamList = (pairs, thickness, mat) => {
      if (!pairs.length) return;
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(thickness, 1.0, thickness), mat, pairs.length);
      pairs.forEach(([p0, p1], idx) => {
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const d = p1.clone().sub(p0);
        const len = d.length();
        d.normalize();
        dummy.position.copy(mid);
        dummy.quaternion.setFromUnitVectors(upVec, d);
        dummy.scale.set(1, len, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.castShadow = true;
      bridgeGroup.add(inst);
    };

    // Double-Deck Roadway: Upper Deck (painted 5-lane highway) + Lower Deck + Barrier Rails
    const deckY = BAY_BRIDGE.upperDeckY;
    const lowerDeckY = BAY_BRIDGE.lowerDeckY;
    highwayTex.repeat.set(1, Math.max(4, spanLen / 38));

    const upperDeck = new THREE.Mesh(
      new THREE.BoxGeometry(24, 2.0, spanLen),
      [deckSideMat, deckSideMat, upperRoadMat, deckSideMat, deckSideMat, deckSideMat]
    );
    upperDeck.position.set(0, deckY, spanLen / 2);
    upperDeck.castShadow = true;
    upperDeck.receiveShadow = true;
    bridgeGroup.add(upperDeck);

    const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(24, 2.0, spanLen), lowerRoadMat);
    lowerDeck.position.set(0, lowerDeckY, spanLen / 2);
    lowerDeck.castShadow = true;
    lowerDeck.receiveShadow = true;
    bridgeGroup.add(lowerDeck);

    // Warm under-deck sodium ceiling strips along lower deck
    for (const sx of [-6, 6]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.3, spanLen - 16), sodiumMat);
      strip.position.set(sx, deckY - 1.15, spanLen / 2);
      bridgeGroup.add(strip);
    }

    // Concrete Jersey barrier rails + instanced highway streetlights along upper deck
    const lampPosts = [];
    for (const side of [-11.55, 11.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, spanLen), concreteMat);
      rail.position.set(side, deckY + 1.7, spanLen / 2);
      bridgeGroup.add(rail);
      for (let lz = 24; lz < spanLen - 12; lz += 36) {
        lampPosts.push([side, lz]);
      }
    }
    const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.24, 7.2, 5), steelAccentMat, lampPosts.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.48, 6, 6), sodiumMat, lampPosts.length);
    lampPosts.forEach(([sx, lz], idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(sx, deckY + 5.8, lz);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(sx + (sx > 0 ? -0.9 : 0.9), deckY + 9.4, lz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx, dummy.matrix);
    });
    bridgeGroup.add(postInst, bulbInst);

    // Warren Steel Truss Side Girders joining Upper & Lower Decks
    const trussPairs = [];
    const bayLen = 11.0;
    const numBays = Math.floor(spanLen / bayLen);
    for (const sx of [-12.2, 12.2]) {
      // Top & bottom continuous steel chords
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, spanLen), steelMat);
      topChord.position.set(sx, deckY - 0.3, spanLen / 2);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, spanLen), steelMat);
      botChord.position.set(sx, lowerDeckY + 0.3, spanLen / 2);
      bridgeGroup.add(topChord, botChord);

      for (let b = 0; b < numBays; b++) {
        const z0 = b * bayLen;
        const z1 = Math.min(spanLen, (b + 1) * bayLen);
        // Vertical stiffener
        trussPairs.push([
          new THREE.Vector3(sx, lowerDeckY + 0.4, z0),
          new THREE.Vector3(sx, deckY - 0.4, z0),
        ]);
        // Alternating diagonal Warren strut
        if (b % 2 === 0) {
          trussPairs.push([
            new THREE.Vector3(sx, lowerDeckY + 0.4, z0),
            new THREE.Vector3(sx, deckY - 0.4, z1),
          ]);
        } else {
          trussPairs.push([
            new THREE.Vector3(sx, deckY - 0.4, z0),
            new THREE.Vector3(sx, lowerDeckY + 0.4, z1),
          ]);
        }
      }
    }
    addBeamList(trussPairs, 0.65, steelMat);

    // Detailed Stepped Art Deco Rincon Hill Concrete Cable Anchorage (z = 14)
    const ancGroup = new THREE.Group();
    // Both decks run on through it to the raised freeway, so it is a solid block up to the lower deck and two walls beside the road
    const ancTop = BAY_BRIDGE.lowerDeckY - 1.4;
    const ancBase = new THREE.Mesh(new THREE.BoxGeometry(34, ancTop + 2, 36), concreteMat);
    ancBase.position.set(0, ancTop / 2 - 1, 14);
    ancBase.castShadow = true;
    ancBase.receiveShadow = true;
    ancGroup.add(ancBase);
    for (const sx of [-14.9, 14.9]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 62 - ancTop, 30), concreteMat);
      wall.position.set(sx, (62 + ancTop) / 2, 13);
      wall.castShadow = true;
      ancGroup.add(wall);
    }
    // Fluted Art Deco vertical concrete pilasters + twin cable-splay saddle housings
    for (const px of [-15.8, -8, 0, 8, 15.8]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(1.8, ancTop, 37.2), steelAccentMat);
      pil.position.set(px, ancTop / 2 - 1, 14);
      ancGroup.add(pil);
    }
    for (const sx of [-14.2, 14.2]) {
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.5, 9.5), steelMat);
      saddle.position.set(sx, 62.5, 16);
      ancGroup.add(saddle);
    }
    bridgeGroup.add(ancGroup);

    // Both towers and the centre anchorage stand where OpenStreetMap has them, in metres along the deck from its west end.
    // Past the anchorage the second suspension bridge begins, and the slab edge cuts it
    const TOWERS = [621, 1326];
    const SHORE_PIER = 263; // Pier W1, where the cables come down to the deck
    const CENTRE_ANCHORAGE = 1706;
    const NEXT_TOWER = 2086; // outside the map; the last cables climb towards it
    const xBracePairs = [];
    const portalYs = [26, 46, 68, 96, 124, 152];
    const tiers = [
      { y0: 10, y1: 62, w: 5.2, d: 7.4 },
      { y0: 62, y1: 116, w: 4.4, d: 6.2 },
      { y0: 116, y1: 160, w: 3.6, d: 5.0 },
    ];
    for (const towerZ of TOWERS) {
      const caissonBase = new THREE.Mesh(new THREE.BoxGeometry(42, 14, 22), concreteMat);
      caissonBase.position.set(0, 2, towerZ);
      caissonBase.receiveShadow = true;
      const caissonCap = new THREE.Mesh(new THREE.BoxGeometry(38, 4, 17), concreteMat);
      caissonCap.position.set(0, 10, towerZ);
      // Dark-timber marine fender bumper collar around waterline
      const fender = new THREE.Mesh(new THREE.BoxGeometry(44.2, 2.4, 24.2), fenderMat);
      fender.position.set(0, 1.8, towerZ);
      bridgeGroup.add(caissonBase, caissonCap, fender);

      // Stepped cruciform tapered steel tower legs (3 tiers)
      for (const sx of [-14.2, 14.2]) {
        for (const tr of tiers) {
          const th = tr.y1 - tr.y0;
          const ty = (tr.y0 + tr.y1) / 2;
          const core = new THREE.Mesh(new THREE.BoxGeometry(tr.w, th, tr.d), towerSteelMat);
          core.position.set(sx, ty, towerZ);
          core.castShadow = true;
          // Projecting front/back/outer Art Deco steel pilasters (cruciform silhouette)
          const ribZ = new THREE.Mesh(new THREE.BoxGeometry(tr.w * 0.48, th, tr.d + 2.0), steelAccentMat);
          ribZ.position.set(sx, ty, towerZ);
          const ribX = new THREE.Mesh(new THREE.BoxGeometry(tr.w + 1.8, th, tr.d * 0.46), steelAccentMat);
          ribX.position.set(sx, ty, towerZ);
          bridgeGroup.add(core, ribZ, ribX);
        }
        // Beveled Art Deco cap + cable saddle housing + red aviation beacon
        const cap = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 7.2), towerSteelMat);
        cap.position.set(sx, 161.2, towerZ);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), beaconRedMat);
        beacon.position.set(sx, 163.8, towerZ);
        bridgeGroup.add(cap, beacon);
      }
      // Upper tower maintenance catwalk truss spanning between tower legs
      const catwalk = new THREE.Mesh(new THREE.BoxGeometry(26.5, 0.85, 2.2), steelAccentMat);
      catwalk.position.set(0, 154.6, towerZ);
      bridgeGroup.add(catwalk);

      // Horizontal cross-girders + signature Art Deco diagonal X-brace portal lattices
      for (let i = 0; i < portalYs.length; i++) {
        const cy = portalYs[i];
        const strut = new THREE.Mesh(new THREE.BoxGeometry(28.8, i === 5 ? 5.2 : 3.2, 4.2), towerSteelMat);
        strut.position.set(0, cy, towerZ);
        strut.castShadow = true;
        bridgeGroup.add(strut);

        if (i < portalYs.length - 1) {
          const y0 = cy;
          const y1 = portalYs[i + 1];
          // Leave clear roadway portal opening between y=46 and y=68!
          if (y0 === 46 && y1 === 68) continue;
          xBracePairs.push([
            new THREE.Vector3(-12.6, y0 + 1.0, towerZ),
            new THREE.Vector3(12.6, y1 - 1.0, towerZ),
          ]);
          xBracePairs.push([
            new THREE.Vector3(12.6, y0 + 1.0, towerZ),
            new THREE.Vector3(-12.6, y1 - 1.0, towerZ),
          ]);
        }
      }
      // Lower X-brace bay between caisson (y=10) and y=26
      xBracePairs.push([
        new THREE.Vector3(-12.6, 11.5, towerZ),
        new THREE.Vector3(12.6, 25.0, towerZ),
      ]);
      xBracePairs.push([
        new THREE.Vector3(12.6, 11.5, towerZ),
        new THREE.Vector3(-12.6, 25.0, towerZ),
      ]);
    }
    addBeamList(xBracePairs, 1.55, towerSteelMat);

    // Pier W1: two concrete legs and a crossbeam under the lower deck
    const pierTop = lowerDeckY - 1;
    for (const sx of [-10.5, 10.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(6, pierTop - 4 + 2.2, 9), concreteMat);
      leg.position.set(sx, (pierTop - 4 - 2.2) / 2, SHORE_PIER);
      leg.castShadow = true;
      bridgeGroup.add(leg);
    }
    const pierBeam = new THREE.Mesh(new THREE.BoxGeometry(29, 4, 10), concreteMat);
    pierBeam.position.set(0, pierTop - 2, SHORE_PIER);
    const pierFoot = new THREE.Mesh(new THREE.BoxGeometry(33, 5.4, 16), concreteMat);
    pierFoot.position.set(0, 0.5, SHORE_PIER);
    bridgeGroup.add(pierBeam, pierFoot);

    // Centre anchorage: a stepped concrete block as tall as the lower deck, with walls beside the road that hold the cables
    const centre = new THREE.Group();
    centre.position.z = CENTRE_ANCHORAGE;
    const block = (w, h, d, x, y, z, mat = concreteMat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      centre.add(mesh);
    };
    block(46, 8, 74, 0, 1.8, 0);
    block(36, pierTop + 2, 60, 0, (pierTop - 2) / 2, 0);
    for (const sx of [-15.6, 15.6]) {
      block(4.8, 66 - pierTop, 56, sx, (66 + pierTop) / 2, 0);
      for (const cz of [-24, -8, 8, 24]) block(1.6, 60, 5, sx * 1.17, 32, cz);
    }
    for (const cx of [-10, 0, 10]) for (const side of [-1, 1]) block(3, pierTop - 6, 1.6, cx, pierTop / 2, side * 30.4);
    block(48.4, 2.4, 76.4, 0, 1.8, 0, fenderMat);
    bridgeGroup.add(centre);

    // Main cables: height above the water at any point along the bridge. Suspenders hang from them ("Bay Lights")
    const towerTop = 158;
    const cableSpans = [
      { from: 16, to: SHORE_PIER, y0: 62, y1: 64, sag: 0 },
      { from: SHORE_PIER, to: TOWERS[0], y0: 64, y1: towerTop, sag: 14 },
      { from: TOWERS[0], to: TOWERS[1], y0: towerTop, y1: towerTop, sag: 92 },
      { from: TOWERS[1], to: CENTRE_ANCHORAGE - 26, y0: towerTop, y1: 66, sag: 14 },
      { from: CENTRE_ANCHORAGE + 26, to: NEXT_TOWER, y0: 66, y1: towerTop, sag: 14 },
    ];
    const suspEntries = [];
    const collarPositions = [];
    const xmasCableMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    const bbXmas = new THREE.Group();
    bbXmas.position.copy(bridgeGroup.position);
    bbXmas.rotation.copy(bridgeGroup.rotation);
    christmasProps.add(bbXmas);
    for (const { from, to, y0, y1, sag } of cableSpans) {
      const cableY = (cz) => {
        const u = (cz - from) / (to - from);
        return y0 + (y1 - y0) * u - 4 * sag * u * (1 - u);
      };
      const end = Math.min(to, spanLen);
      const steps = Math.max(4, Math.round((end - from) / 24));
      for (const side of [-14.2, 14.2]) {
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const cz = from + ((end - from) * i) / steps;
          const cy = cableY(cz);
          pts.push(new THREE.Vector3(side, cy, cz));
          if (i > 0 && i < steps && cy > deckY + 5) {
            suspEntries.push({ side, h: cy - deckY, cz });
            collarPositions.push([side, cy, cz]);
          }
        }
        const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, 1.35, 7, false), steelMat);
        cable.castShadow = true;
        bridgeGroup.add(cable);
        // Glowing warm-gold holiday lights along the cables (Christmas)
        const lit = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y + 1.5, p.z)));
        bbXmas.add(new THREE.Mesh(new THREE.TubeGeometry(lit, steps, 0.55, 6, false), xmasCableMat));
      }
    }

    if (collarPositions.length > 0) {
      const collarInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1.72, 6, 6),
        steelAccentMat,
        collarPositions.length
      );
      collarPositions.forEach(([cx, cy, cz], idx) => {
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 0.9, 1);
        dummy.updateMatrix();
        collarInst.setMatrixAt(idx, dummy.matrix);
      });
      bridgeGroup.add(collarInst);
    }

    if (suspEntries.length > 0) {
      const suspInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.42, 0.42, 1.0, 6),
        bayBridgeLightsMat,
        suspEntries.length
      );
      suspEntries.forEach((e, idx) => {
        dummy.position.set(e.side, deckY + e.h / 2, e.cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, e.h, 1);
        dummy.updateMatrix();
        suspInst.setMatrixAt(idx, dummy.matrix);
      });
      bridgeGroup.add(suspInst);
    }

    group.add(bridgeGroup);
  }

  // 6. PIER 39 MARINA & WATERFRONT VILLAGE (Unified ~300 m pier along real OSM axis + Aquarium + Bay End Carousel + K-Dock Sea Lions)
  {
    const { x, z } = byId('pier-39');
    const p39 = new THREE.Group();
    p39.name = 'Pier39Hero';
    p39.position.set(x, PIER39_DECK.baseY, z);
    p39.rotation.y = PIER39_DECK.bearing; // exact bearing matching real OSM Pier 39 (+Z south Entrance Plaza -> -Z north Bay End tip)

    const shopTex = createPierShopFacadeTexture();
    const shopColors = [0xd6cfc6, 0xc9c1b6, 0xe0dad0, 0xbfb8ae, 0xd2cabf, 0xc7bfb5];
    const shopMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shopTex.map,
      bumpMap: isLite ? null : shopTex.bumpMap,
      bumpScale: 1.4,
      emissive: 0xffd996,
      emissiveMap: shopTex.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.78,
    });
    nightMaterials.push({ mat: shopMat, max: 1.15 });
    const seamTex = createStandingSeamRoofTexture();
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: seamTex.map,
      bumpMap: isLite ? null : seamTex.bumpMap,
      bumpScale: 1.2,
      roughness: 0.56,
      metalness: 0.18,
    });
    const plankTex = createBoardwalkPlankTexture();
    const deckWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plankTex.map,
      bumpMap: isLite ? null : plankTex.bumpMap,
      bumpScale: 1.2,
      roughness: 0.9,
    });
    const PLANK_TILE = 9; // metres of deck covered by one repeat of the plank texture
    const darkTimberMat = new THREE.MeshStandardMaterial({ color: 0x584636, roughness: 0.94 });
    const railWoodMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.8 });
    const pierLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xffde98,
      emissiveIntensity: 0.35,
    });
    nightMaterials.push({ mat: pierLampMat, max: 1.9 });
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    animDummy.rotation.order = 'YXZ'; // turn first, then lean, so sea lions lean the way they face

    // Chamfered polygonal timber deck matching real 2026 Pier 39 footprint (flared Bay End, flat north tip)
    const deckTop = PIER39_DECK.top;
    const deckThick = 1.4;
    const mainDeck = new THREE.Mesh(createPier39DeckGeometry(deckThick, PLANK_TILE), deckWoodMat);
    mainDeck.position.set(0, deckTop - deckThick, 0);
    mainDeck.receiveShadow = true;
    p39.add(mainDeck);

    // Continuous perimeter railings, posts & creosote timber pilings around the entire chamfered edge
    addPier39Perimeter({ p39, dummy, railWoodMat, darkTimberMat, deckTop });

    // Northern Bay End flagpole overlooking Alcatraz
    const tipPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 16, 6), railWoodMat);
    tipPole.position.set(0, 8.2, -165);
    p39.add(tipPole);
    const flagGeo = new THREE.PlaneGeometry(5.2, 2.8, 10, 1);
    flagGeo.translate(2.6, 0, 0);
    const tipFlag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ map: createStarsAndStripesTexture(), side: THREE.DoubleSide, roughness: 0.8 })
    );
    tipFlag.position.set(0.15, 14.6, -165);
    tipFlag.rotation.y = -0.5;
    animatedNodes.add(tipFlag);
    p39.add(tipFlag);
    pier39Animators.push((t) => {
      const pos = flagGeo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const fx = pos.getX(v);
        pos.setZ(v, Math.sin(fx * 1.7 - t * 4.2) * 0.09 * fx);
      }
      pos.needsUpdate = true;
    });

    // Entrance "PIER 39" wooden archway at south Entrance Plaza (z = +132)
    const p39SignTex = createSignTexture('PIER 39', '#1e4268', '#fff7e6', 62);
    const archMat = new THREE.MeshStandardMaterial({ color: 0x6b4f38, roughness: 0.82 });
    const archPostL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9.4, 1.2), archMat);
    archPostL.position.set(-9.4, deckTop + 4.7, 132);
    const archPostR = archPostL.clone();
    archPostR.position.x = 9.4;
    const archBoardMat = new THREE.MeshStandardMaterial({
      map: p39SignTex,
      emissiveMap: p39SignTex,
      emissive: 0xffe8b8,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    nightMaterials.push({ mat: archBoardMat, max: 1.0 });
    const archBoard = new THREE.Mesh(new THREE.BoxGeometry(20.8, 3.0, 1.3), [archMat, archMat, archMat, archMat, archBoardMat, archBoardMat]);
    archBoard.position.set(0, deckTop + 9.0, 132);
    p39.add(archPostL, archPostR, archBoard);

    // Sculpted Aquarium of the Bay: ocean-blue sweeping wave roof + adjoining beige-limestone wedge wing
    const aqGroup = new THREE.Group();
    aqGroup.position.set(34, deckTop - 0.1, 112);
    const aqTex = createAquariumGlassTexture();
    const aqGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: aqTex.map,
      bumpMap: isLite ? null : aqTex.bumpMap,
      bumpScale: 1.2,
      roughness: 0.22,
      metalness: 0.35,
      emissive: 0xffffff,
      emissiveMap: aqTex.emissiveMap,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: aqGlassMat, max: 0.95 });
    const aqBody = new THREE.Mesh(new THREE.BoxGeometry(22, 10.2, 26), aqGlassMat);
    aqBody.position.y = 5.1;
    aqBody.castShadow = true;
    const aqWaveGeo = new THREE.CylinderGeometry(12.2, 12.2, 27.8, 22, 1, false, 0, Math.PI);
    aqWaveGeo.rotateZ(Math.PI / 2);
    aqWaveGeo.rotateY(Math.PI / 2);
    aqWaveGeo.scale(1.0, 0.38, 1.0);
    const aqRoof = new THREE.Mesh(
      scaleUV(aqWaveGeo, 3, 4),
      new THREE.MeshStandardMaterial({ color: 0x2e78a6, map: seamTex.map, roughness: 0.38, metalness: 0.28 })
    );
    aqRoof.position.y = 10.2;
    aqRoof.castShadow = true;
    // Adjoining modern beige-limestone wedge wing facing Plaza de California
    const aqStoneMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.78 });
    const aqWing = new THREE.Mesh(new THREE.BoxGeometry(13.5, 9.0, 17.5), aqStoneMat);
    aqWing.position.set(13.5, 4.5, 4.5);
    aqWing.rotation.y = -0.22;
    aqWing.castShadow = true;
    const aqWingRoof = new THREE.Mesh(
      new THREE.BoxGeometry(14.1, 0.55, 18.1),
      new THREE.MeshStandardMaterial({ color: 0x3b4956, roughness: 0.58 })
    );
    aqWingRoof.position.set(13.5, 9.2, 4.5);
    aqWingRoof.rotation.y = -0.22;
    const aqWingBand = new THREE.Mesh(new THREE.BoxGeometry(13.7, 2.0, 12.5), aqGlassMat);
    aqWingBand.position.set(13.5, 5.2, 4.5);
    aqWingBand.rotation.y = -0.22;
    const aqSignTex = createSignTexture('AQUARIUM OF THE BAY', '#0d4a66', '#e6f9ff');
    const aqSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.6, 20),
      new THREE.MeshStandardMaterial({ map: aqSignTex, emissiveMap: aqSignTex, emissive: 0x8ce4ff, emissiveIntensity: 0.22 })
    );
    aqSign.position.set(-11.4, 8.6, 0);
    aqGroup.add(aqBody, aqRoof, aqWing, aqWingRoof, aqWingBand, aqSign);
    p39.add(aqGroup);

    // Full-Length Two-Story Coastal Village (8 tightly clustered pairs with charcoal-slate roofs & white fascia)
    const shopCount = 16;
    const shops = [];
    for (let i = 0; i < 8; i++) {
      for (const side of [-1, 1]) {
        const n = i * 2 + (side > 0 ? 1 : 0);
        shops.push({
          i, side, z: 88 - i * 21.5,
          depth: [12.4, 13.8, 11.8, 13.4, 12.8][n % 5],
          tall: [1, 1.08, 0.96, 1.05][(n * 3) % 4],
          pitch: [1, 1.15, 0.86, 1.08, 0.92][(n * 2) % 5],
          crossGable: n % 3 !== 1,
          hasStairs: i === 2 || i === 4,
        });
      }
    }
    const crossCount = shops.filter((s) => s.crossGable).length;
    const shopInst = new THREE.InstancedMesh(new THREE.BoxGeometry(12, 8.8, 20.2), shopMat, shopCount);
    shopInst.castShadow = true;
    const fasciaInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(12.5, 0.48, 20.6),
      new THREE.MeshStandardMaterial({ color: 0xebeef0, roughness: 0.72 }),
      shopCount
    );
    const balconyInst = new THREE.InstancedMesh(scaleUV(new THREE.BoxGeometry(2.8, 0.45, 20.0), 2.8 / PLANK_TILE, 20.0 / PLANK_TILE), deckWoodMat, shopCount);
    const balRailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 1.0, 20.0), railWoodMat, shopCount);
    const gableGeo = createGableRoofGeometry(13.8, 2.4, 20.6);
    const gableInst = new THREE.InstancedMesh(gableGeo, roofMat, shopCount + crossCount);
    gableInst.castShadow = true;
    const roofColors = [0x3c434a, 0x464e56, 0x353b42, 0x4b535c];

    // Selective striped awnings (entrance/restaurant & select waterfront bays instead of every wall)
    const awningMats = [['#b8323a', '#f8f1e0'], ['#24588f', '#f8f1e0'], ['#2f7a58', '#f8f1e0']].map(
      ([a, c]) => new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(a, c), side: THREE.DoubleSide, roughness: 0.82 })
    );
    const awningGeo = createAwningGeometry(18.4, 2.1, 0.8, 0.5);
    const awningSpots = awningMats.map(() => []);

    let gIdx = shopCount;
    shops.forEach((s, n) => {
      const x = s.side * (10.5 + s.depth / 2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.depth / 12, s.tall, 1);
      dummy.position.set(x, deckTop + 4.4 * s.tall, s.z);
      dummy.updateMatrix();
      shopInst.setMatrixAt(n, dummy.matrix);
      tmpCol.setHex(shopColors[(s.i + (s.side > 0 ? 3 : 0)) % shopColors.length]).lerp(WHITE, 0.18);
      shopInst.setColorAt(n, tmpCol);

      dummy.position.set(x, deckTop + 8.8 * s.tall + 0.05, s.z);
      dummy.scale.set(s.depth / 12, 1, 1);
      dummy.updateMatrix();
      fasciaInst.setMatrixAt(n, dummy.matrix);

      dummy.scale.set(1, 1, 1);
      dummy.position.set(s.side * 9.3, deckTop + 4.35, s.z);
      dummy.updateMatrix();
      balconyInst.setMatrixAt(n, dummy.matrix);

      dummy.scale.z = s.hasStairs ? 0.87 : 1;
      dummy.position.set(s.side * 8.1, deckTop + 5.05, s.z + (s.hasStairs ? 1.3 : 0));
      dummy.updateMatrix();
      balRailInst.setMatrixAt(n, dummy.matrix);

      tmpCol.setHex(roofColors[(s.i + (s.side > 0 ? 2 : 0)) % roofColors.length]);
      dummy.scale.set(s.depth / 12, s.pitch, 1);
      dummy.position.set(x, deckTop + 8.8 * s.tall + 0.15, s.z);
      dummy.updateMatrix();
      gableInst.setMatrixAt(n, dummy.matrix);
      gableInst.setColorAt(n, tmpCol);
      if (s.crossGable) {
        dummy.rotation.y = Math.PI / 2;
        dummy.scale.set(0.56, s.pitch * 0.82, (s.depth + 2.0) / 20.6);
        dummy.updateMatrix();
        gableInst.setMatrixAt(gIdx, dummy.matrix);
        gableInst.setColorAt(gIdx++, tmpCol);
      }

      if (s.i <= 1 || s.i === 3 || s.i === 7) {
        awningSpots[n % 3].push([s.side * (10.5 + s.depth), deckTop + 4.25 * s.tall, s.z, s.side]);
      }
      if (s.i === 0 || s.i === 4) {
        awningSpots[(n + 1) % 3].push([s.side * 10.5, deckTop + 8.0 * s.tall, s.z, -s.side]);
      }
    });
    if (shopInst.instanceColor) shopInst.instanceColor.needsUpdate = true;
    p39.add(shopInst, fasciaInst, balconyInst, balRailInst, gableInst);
    awningSpots.forEach((spots, m) => {
      if (!spots.length) return;
      const awningInst = new THREE.InstancedMesh(awningGeo, awningMats[m], spots.length);
      awningInst.castShadow = true;
      spots.forEach(([ax, ay, az, out], idx) => {
        dummy.position.set(ax, ay, az);
        dummy.rotation.set(0, out > 0 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        awningInst.setMatrixAt(idx, dummy.matrix);
      });
      p39.add(awningInst);
    });

    addPier39Sights({
      p39, dummy, tmpCol, shops, shopMat, roofMat, deckWoodMat, darkTimberMat, railWoodMat, awningMats,
      lampMat: pierLampMat, nightMaterials, animate: (fn) => pier39Animators.push(fn),
    });

    // Bay End architectural courtyard blocks around Carousel (Bubba Gump, Image Arts, SW solar cluster, blue tunnel, Bay Plunge)
    addBayEndVillage({
      p39, dummy, tmpCol, shopMat, roofMat, deckWoodMat, darkTimberMat, railWoodMat, awningMats,
      lampMat: pierLampMat, nightMaterials, animatedNodes, animate: (fn) => pier39Animators.push(fn),
    });

    // Embarcadero Pedestrian Overpass Skybridge, terracotta Entrance Plaza, Plaza de California & Pier 41 Wooden Pier
    addPier39WaterfrontApproach({
      p39, dummy, tmpCol, deckWoodMat, darkTimberMat, railWoodMat, shopMat,
      lampMat: pierLampMat, nightMaterials,
    });

    // 2 Elevated wooden Level-2 pedestrian footbridges crossing the central boardwalk
    for (const fz of [34.2, -30.2]) {
      const bridge = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(21, 0.55, 3.6), 21 / PLANK_TILE, 3.6 / PLANK_TILE), deckWoodMat);
      bridge.position.set(0, deckTop + 4.45, fz);
      const bRailN = new THREE.Mesh(new THREE.BoxGeometry(21, 1.0, 0.25), railWoodMat);
      bRailN.position.set(0, deckTop + 5.15, fz - 1.65);
      const bRailS = bRailN.clone();
      bRailS.position.z = fz + 1.65;
      p39.add(bridge, bRailN, bRailS);
    }

    // 8 rows of colorful pennants strung between the balconies, fluttering in the bay breeze
    const penColors = [0xe8483c, 0xf2c238, 0x2d7ab8, 0x48a862, 0xf7f5f0];
    const penGeo = new THREE.ConeGeometry(0.55, 1.35, 3);
    penGeo.rotateX(Math.PI);
    penGeo.scale(1, 1, 0.25);
    penGeo.translate(0, -0.68, 0);
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.9 });
    const pennants = [];
    for (let row = 0; row < 8; row++) {
      const rz = 77 - row * 21.5;
      const ropePts = [];
      for (let k = 0; k <= 10; k++) {
        ropePts.push(new THREE.Vector3(-8.4 + (k / 10) * 16.8, deckTop + 8.4 - Math.sin((k / 10) * Math.PI) * 1.3, rz));
      }
      const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
      p39.add(new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 12, 0.05, 4), ropeMat));
      for (let k = 0; k < 9; k++) {
        const at = ropeCurve.getPoint((k + 1) / 10);
        pennants.push([at.x, at.y, at.z, penColors[(row + k) % penColors.length]]);
      }
      for (const px of [-8.4, 8.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 5), railWoodMat);
        post.position.set(px, deckTop + 6.4, rz);
        p39.add(post);
      }
    }
    const penInst = new THREE.InstancedMesh(penGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }), pennants.length);
    pennants.forEach((pen, idx) => penInst.setColorAt(idx, tmpCol.setHex(pen[3])));
    p39.add(penInst);
    pier39Animators.push((t) => {
      animDummy.scale.set(1, 1, 1);
      pennants.forEach(([px, py, pz], idx) => {
        animDummy.position.set(px, py, pz);
        animDummy.rotation.set(0.28 + Math.sin(t * 3.4 + idx * 1.7) * 0.26, 0, Math.sin(t * 2.3 + idx) * 0.08);
        animDummy.updateMatrix();
        penInst.setMatrixAt(idx, animDummy.matrix);
      });
      penInst.instanceMatrix.needsUpdate = true;
    });

    // Warm pier globe streetlamps lining the central promenade
    for (let lz = 112; lz >= -150; lz -= 28) {
      for (const lx of [-8.8, 8.8]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 5.4, 5), darkTimberMat);
        pole.position.set(lx, deckTop + 2.7, lz);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 6, 6), pierLampMat);
        globe.position.set(lx, deckTop + 5.6, lz);
        p39.add(pole, globe);
      }
    }

    // Northern Bay End Centerpiece: Double-decker San Francisco Carousel (powder-blue & white stripes + silver cupola)
    const carouselGroup = new THREE.Group();
    carouselGroup.position.set(0, deckTop, -118);
    const carBase = new THREE.Mesh(new THREE.CylinderGeometry(9.0, 9.6, 1.4, 16), railWoodMat);
    carBase.position.y = 0.7;
    const carCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffe4aa,
      emissive: 0xffc864,
      emissiveIntensity: 0.45,
    });
    nightMaterials.push({ mat: carCoreMat, max: 1.55 });
    const rotor = new THREE.Group();
    rotor.name = 'Pier39CarouselRotor';
    animatedNodes.add(rotor);
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b14e, roughness: 0.35, metalness: 0.6 });
    const cupolaSilverMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.34, metalness: 0.55 });
    const carCore = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 6.2, 14), carCoreMat);
    carCore.position.y = 4.4;
    const lowerFloor = new THREE.Mesh(new THREE.CylinderGeometry(8.7, 8.7, 0.2, 28), darkTimberMat);
    lowerFloor.position.y = 1.5;
    const upperFloor = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 0.24, 28), railWoodMat);
    upperFloor.position.y = 4.5;
    const upperTrim = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.2, 5, 32), brassMat);
    upperTrim.rotation.x = Math.PI / 2;
    upperTrim.position.y = 4.5;
    const carRoof = new THREE.Mesh(
      new THREE.ConeGeometry(10.2, 5.2, 32),
      new THREE.MeshStandardMaterial({ map: createCarouselRoofTexture(), roughness: 0.48 })
    );
    carRoof.position.y = 9.7;
    carRoof.castShadow = true;
    // Slender silver-white octagonal cupola lantern capping the Carousel roof (Photo 2)
    const cupolaDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.05, 1.9, 8), cupolaSilverMat);
    cupolaDrum.position.y = 12.6;
    const cupolaCap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.6, 8), cupolaSilverMat);
    cupolaCap.position.y = 14.35;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), brassMat);
    finial.position.y = 15.3;
    rotor.add(carCore, lowerFloor, upperFloor, upperTrim, carRoof, cupolaDrum, cupolaCap, finial);

    const horses = [];
    for (const [count, radius, floorY] of [[12, 6.7, 1.6], [10, 6.3, 4.62]]) {
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2;
        const hx = Math.sin(a) * radius;
        const hz = Math.cos(a) * radius;
        horses.push({ x: hx, y: floorY + 0.35, z: hz, yaw: a + Math.PI / 2, phase: k * Math.PI });
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 5), brassMat);
        pole.position.set(hx, floorY + 1.4, hz);
        rotor.add(pole);
      }
    }
    const horseInst = new THREE.InstancedMesh(
      createCarouselHorseGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
      horses.length
    );
    const horseColors = [0xfaf6ec, 0xc98f58, 0x4a3a32, 0xe8d3b0];
    horses.forEach((_, idx) => horseInst.setColorAt(idx, tmpCol.setHex(horseColors[idx % horseColors.length])));
    const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 6, 5), pierLampMat, 32);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * 10.1, 7.05, Math.cos(a) * 10.1);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(k, dummy.matrix);
    }
    rotor.add(horseInst, bulbInst);
    carouselGroup.add(carBase, rotor);
    p39.add(carouselGroup);
    pier39Animators.push((t) => {
      rotor.rotation.y = (t * 0.26) % (Math.PI * 2);
      animDummy.scale.set(1, 1, 1);
      horses.forEach((h, idx) => {
        animDummy.position.set(h.x, h.y + Math.sin(t * 1.9 + h.phase) * 0.24, h.z);
        animDummy.rotation.set(0, h.yaw, 0);
        animDummy.updateMatrix();
        horseInst.setMatrixAt(idx, animDummy.matrix);
      });
      horseInst.instanceMatrix.needsUpdate = true;
    });

    // ORGANIC K-DOCK SEA LION & SEAL COLONY (11 staggered floats beside the mapped ones, off the beveled Sea Lion Viewing Area)
    const raftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
    const pilingGeo = new THREE.CylinderGeometry(0.32, 0.36, 4.6, 6);
    const kDockSpecs = [
      // Cluster row 1 (closest to Sea Lion Viewing Area)
      { x: -57.5, z: -96, w: 8.6, l: 10.2, yaw: 0.06 },
      { x: -56.0, z: -108, w: 9.0, l: 9.6, yaw: -0.05 },
      { x: -58.5, z: -120, w: 8.2, l: 10.4, yaw: 0.08 },
      { x: -57.0, z: -132, w: 7.4, l: 8.8, yaw: -0.07 },
      // Cluster row 2
      { x: -67.8, z: -93, w: 8.0, l: 9.4, yaw: -0.06 },
      { x: -66.5, z: -104, w: 9.4, l: 10.8, yaw: 0.04 },
      // Cluster row 3
      { x: -77.6, z: -98, w: 8.6, l: 9.8, yaw: 0.07 },
      { x: -77.4, z: -110, w: 7.6, l: 10.6, yaw: -0.04 },
      { x: -78.0, z: -122, w: 6.6, l: 9.4, yaw: 0.06 },
      { x: -75.5, z: -134, w: 7.2, l: 8.2, yaw: -0.07 },
      // Outer float
      { x: -86.5, z: -95, w: 7.2, l: 8.4, yaw: -0.05 },
    ];
    const kPileSpots = [];
    kDockSpecs.forEach((f, idx) => {
      if (idx % 2 === 0) {
        const hw = f.w * 0.48;
        const hl = f.l * 0.48;
        const c = Math.cos(f.yaw);
        const s = Math.sin(f.yaw);
        for (const [ox, oz] of [[-hw, -hl], [hw, hl]]) {
          kPileSpots.push([f.x + ox * c + oz * s, f.z - ox * s + oz * c]);
        }
      }
    });
    const kPileInst = new THREE.InstancedMesh(pilingGeo, darkTimberMat, kPileSpots.length);
    kPileSpots.forEach(([px, pz], idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(px, -0.25, pz);
      dummy.updateMatrix();
      kPileInst.setMatrixAt(idx, dummy.matrix);
    });
    p39.add(kPileInst);

    // Inclined wooden access gangway from the deck edge down to the inner K-Dock float
    const gangway = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 0.35, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x7d6852, roughness: 0.9 })
    );
    gangway.position.set(-49.8, -0.2, -104);
    gangway.rotation.z = 0.25;
    p39.add(gangway);

    const floatTints = [0x7d6751, 0x735e4a, 0x695644, 0x856e57];
    const bargeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.52, 1), raftMat, kDockSpecs.length);
    bargeInst.receiveShadow = true;
    kDockSpecs.forEach((_, idx) => bargeInst.setColorAt(idx, tmpCol.setHex(floatTints[idx % floatTints.length])));
    p39.add(bargeInst);

    // ~160 sculpted multi-part California sea lions & harbor seals: 6–8 on each big float, 2 on each mapped one
    const sealCoats = [0x9c7852, 0x7d5838, 0x59402e, 0x3d332c];
    const sealData = [];
    kDockSpecs.forEach((f, rIdx) => {
      const count = 6 + (rIdx % 3);
      for (let k = 0; k < count; k++) {
        const a = k * 2.399 + rIdx * 0.9;
        const rx = f.w * 0.36;
        const rz = f.l * 0.36;
        const r = Math.sqrt((k + 0.5) / count);
        const sx = f.x + Math.cos(a) * rx * r;
        const sz = f.z + Math.sin(a) * rz * r;
        const yaw = a + ((k % 3) - 1) * 0.7;
        const sc = 0.78 + ((rIdx * 7 + k * 13) % 10) * 0.04;
        const barking = k % 3 === 0;
        sealData.push({ sx, sy: -0.92, sz, raft: rIdx, yaw, sc, barking, coat: sealCoats[(rIdx + k) % sealCoats.length] });
      }
    });

    const { torsoGeo, neckHeadGeo } = createSeaLionGeometry();
    const flipperGeo = new THREE.BoxGeometry(1.75, 0.14, 0.48);

    const sealMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.08 });
    const bargeSeals = sealData.length;
    kDockFloats(roadsData, p39).forEach(([fx, fz], f) => {
      for (let k = 0; k < 2; k++) {
        sealData.push({
          sx: fx + (k - 0.5) * 0.8, sy: 0.24, sz: fz + (k - 0.5) * 3 + ((f % 3) - 1) * 0.4, yaw: f * 1.7 + k * 2.2,
          sc: 0.8 + ((f * 5 + k * 3) % 7) * 0.04, barking: (f + k) % 4 === 0, coat: sealCoats[(f + k) % sealCoats.length],
        });
      }
    });

    const torsoInst = new THREE.InstancedMesh(torsoGeo, sealMat, sealData.length);
    const neckInst = new THREE.InstancedMesh(neckHeadGeo, sealMat, sealData.length);
    const flipInst = new THREE.InstancedMesh(flipperGeo, sealMat, sealData.length);
    torsoInst.castShadow = true;

    const poseNeck = (s, idx, lean, lift = 0) => {
      const reach = 0.95 * s.sc;
      animDummy.position.set(s.sx + Math.sin(s.yaw) * reach, s.sy + lift + (s.barking ? 0.52 : 0.25) * s.sc, s.sz + Math.cos(s.yaw) * reach);
      animDummy.rotation.set(lean, s.yaw, 0);
      animDummy.scale.setScalar(s.sc);
      animDummy.updateMatrix();
      neckInst.setMatrixAt(idx, animDummy.matrix);
    };
    sealData.forEach((s, idx) => {
      tmpCol.setHex(s.coat);
      dummy.position.set(s.sx, s.sy, s.sz);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.sc, s.sc, s.sc);
      dummy.updateMatrix();
      torsoInst.setMatrixAt(idx, dummy.matrix);
      torsoInst.setColorAt(idx, tmpCol);

      const fwdX = Math.sin(s.yaw);
      const fwdZ = Math.cos(s.yaw);
      poseNeck(s, idx, s.barking ? 0.35 : 0.95);
      neckInst.setColorAt(idx, tmpCol);

      dummy.position.set(s.sx + fwdX * 0.35 * s.sc, s.sy - 0.12 * s.sc, s.sz + fwdZ * 0.35 * s.sc);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.sc, s.sc, s.sc);
      dummy.updateMatrix();
      flipInst.setMatrixAt(idx, dummy.matrix);
      flipInst.setColorAt(idx, tmpCol);
    });
    if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
    if (neckInst.instanceColor) neckInst.instanceColor.needsUpdate = true;
    if (flipInst.instanceColor) flipInst.instanceColor.needsUpdate = true;
    p39.add(torsoInst, neckInst, flipInst);

    const heave = kDockSpecs.map(() => 0);
    const torsoY = sealData.map((_, idx) => torsoInst.instanceMatrix.array[idx * 16 + 13]);
    const flipY = sealData.map((_, idx) => flipInst.instanceMatrix.array[idx * 16 + 13]);
    pier39Animators.push((t) => {
      kDockSpecs.forEach((f, r) => {
        heave[r] = Math.sin(t * 0.8 + r * 1.15) * 0.09;
        animDummy.position.set(f.x, -1.42 + heave[r], f.z);
        animDummy.rotation.set(0, f.yaw, 0);
        animDummy.scale.set(f.w, 1, f.l);
        animDummy.updateMatrix();
        bargeInst.setMatrixAt(r, animDummy.matrix);
      });
      sealData.forEach((s, idx) => {
        const lift = idx < bargeSeals ? heave[s.raft] : 0;
        torsoInst.instanceMatrix.array[idx * 16 + 13] = torsoY[idx] + lift;
        flipInst.instanceMatrix.array[idx * 16 + 13] = flipY[idx] + lift;
        const burst = s.barking ? Math.max(0, Math.sin(t * 0.7 + idx * 2.1)) : 0;
        poseNeck(s, idx, s.barking ? 0.4 - burst * (0.3 + 0.22 * Math.sin(t * 9 + idx)) : 0.95, lift);
      });
      for (const inst of [bargeInst, torsoInst, neckInst, flipInst]) inst.instanceMatrix.needsUpdate = true;
    });

    // 10 sculpted wet-fur sea lions swimming in open channels around the organic K-Dock cluster
    const wakeMat = new THREE.MeshBasicMaterial({
      map: createSwimWakeTexture(),
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // [centre x, centre z, loop half-width, loop half-length], kept clear of every float, dock and breakwater
    const swimLoops = [
      [-46, -78, 2.2, 4.5], [-58, -76, 4.5, 2.2], [-94, -92, 2.8, 4.5], [-114, -116, 1.8, 6.0],
      [-78, -152, 5.0, 2.0], [-54, -146, 3.8, 2.6], [-104, -141, 4.0, 2.5], [-82, -74, 4.2, 2.4],
      [-103, -97, 4.0, 2.6], [-62, -153, 4.0, 2.2],
    ];
    const swimGeo = createSwimmingSeaLionGeometry();
    const wakeGeo = new THREE.PlaneGeometry(2.6, 5.4);
    wakeGeo.rotateX(-Math.PI / 2);
    wakeGeo.rotateY(Math.PI);
    wakeGeo.translate(0, 0, -1.6);
    const wetSealCoats = [0x362b24, 0x2b231e, 0x45352a, 0x241e1a];
    const swimInst = new THREE.InstancedMesh(swimGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.08 }), swimLoops.length);
    const ringInst = new THREE.InstancedMesh(wakeGeo, wakeMat, swimLoops.length);
    swimLoops.forEach((_, idx) => swimInst.setColorAt(idx, tmpCol.setHex(wetSealCoats[idx % wetSealCoats.length])));
    p39.add(swimInst, ringInst);
    pier39Animators.push((t) => {
      swimLoops.forEach(([cx, cz, rx, rz], idx) => {
        const a = t * (0.2 + (idx % 3) * 0.04) + idx * 1.9;
        const rawDive = Math.max(0, Math.sin(t * 0.45 + idx * 2.3) - 0.58) / 0.42;
        const smoothDive = rawDive * rawDive * (3 - 2 * rawDive);
        const surfBob = Math.sin(t * 2.3 + idx * 1.4) * 0.035;
        const yaw = Math.atan2(Math.cos(a) * rx, -Math.sin(a) * rz);
        const pitch = Math.sin(t * 2.3 + idx * 1.4 - 0.6) * 0.08 + smoothDive * 0.52;
        animDummy.position.set(cx + Math.sin(a) * rx, -1.55 + surfBob - smoothDive * 0.92, cz + Math.cos(a) * rz);
        animDummy.rotation.set(pitch, yaw, Math.sin(t * 1.6 + idx) * 0.06);
        animDummy.scale.setScalar(0.92 + (idx % 3) * 0.08);
        animDummy.updateMatrix();
        swimInst.setMatrixAt(idx, animDummy.matrix);

        const wakeScale = (1.0 - smoothDive * 0.45) * (0.94 + 0.06 * Math.sin(t * 2.6 + idx));
        animDummy.position.set(cx + Math.sin(a) * rx, -1.50, cz + Math.cos(a) * rz);
        animDummy.rotation.set(0, yaw, 0);
        animDummy.scale.set(wakeScale, 1, wakeScale);
        animDummy.updateMatrix();
        ringInst.setMatrixAt(idx, animDummy.matrix);
      });
      swimInst.instanceMatrix.needsUpdate = true;
      ringInst.instanceMatrix.needsUpdate = true;
    });

    // High-Density East & West Marina Yachts (~140+ boats) + 2 larger SW charter vessels
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.32 });
    const mastMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.38, metalness: 0.55 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfff8eb, roughness: 0.68, side: THREE.DoubleSide });
    const marinaFingerMat = new THREE.MeshStandardMaterial({ color: 0x8a7258, roughness: 0.92 });

    const yachtShape = new THREE.Shape();
    yachtShape.moveTo(-1.15, -3.7);
    yachtShape.lineTo(1.15, -3.7);
    yachtShape.lineTo(1.25, 1.0);
    yachtShape.quadraticCurveTo(0.85, 3.5, 0, 4.5);
    yachtShape.quadraticCurveTo(-0.85, 3.5, -1.25, 1.0);
    yachtShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(yachtShape, { depth: 1.15, bevelEnabled: false });
    hullGeo.rotateX(-Math.PI / 2);
    hullGeo.rotateY(Math.PI);

    const mastGeo = new THREE.CylinderGeometry(0.08, 0.1, 9.6, 5);
    mastGeo.translate(0, 5.1, 0.3);
    const sailGeo = new THREE.ConeGeometry(1.5, 7.4, 3);
    sailGeo.scale(0.12, 1, 1);
    sailGeo.translate(0, 5.3, -0.9);

    const { boatSpots, fingers, charterSpots } = layoutMarina(roadsData, p39);
    const fingerInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.4, 1), marinaFingerMat, fingers.length);
    const fingerPileSpots = [];
    dummy.scale.set(1, 1, 1);
    fingers.forEach((f, idx) => {
      dummy.position.set(f.x, -1.25, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(f.width || 1.1, f.width ? 1.1 : 1, f.length);
      dummy.updateMatrix();
      fingerInst.setMatrixAt(idx, dummy.matrix);
      const halfL = f.length * 0.46;
      const sx = Math.sin(f.yaw) * halfL;
      const cz = Math.cos(f.yaw) * halfL;
      fingerPileSpots.push([f.x + sx, f.z + cz]);
      if (f.width || idx % 2 === 0) fingerPileSpots.push([f.x - sx, f.z - cz]);
    });
    const fingerPileInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 5), darkTimberMat, fingerPileSpots.length);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    fingerPileSpots.forEach(([px, pz], idx) => {
      dummy.position.set(px, -0.3, pz);
      dummy.updateMatrix();
      fingerPileInst.setMatrixAt(idx, dummy.matrix);
    });
    p39.add(fingerPileInst);

    const yachts = boatSpots.filter((b) => !b.cruiser);
    const cruisers = boatSpots.filter((b) => b.cruiser);
    const cabinGeo = new THREE.BoxGeometry(1.85, 1.08, 3.3);
    cabinGeo.translate(0, 1.58, 0.4);
    const cabinGlassGeo = new THREE.BoxGeometry(1.92, 0.42, 2.9);
    cabinGlassGeo.translate(0, 1.72, 0.5);
    const cabinGlassMat = new THREE.MeshStandardMaterial({ color: 0x24394a, roughness: 0.2, metalness: 0.4 });
    const hullInst = new THREE.InstancedMesh(hullGeo, hullMat, boatSpots.length);
    const boatParts = [
      [hullInst, boatSpots],
      [new THREE.InstancedMesh(mastGeo, mastMat, yachts.length), yachts],
      [new THREE.InstancedMesh(sailGeo, sailMat, yachts.length), yachts],
      [new THREE.InstancedMesh(cabinGeo, hullMat, cruisers.length), cruisers],
      [new THREE.InstancedMesh(cabinGlassGeo, cabinGlassMat, cruisers.length), cruisers],
    ];
    // Predominantly crisp white hulls like Photo 1's dense white marina rows
    const hullColors = [0xf7f9fb, 0xf2f4f7, 0xf7f9fb, 0x325578, 0xf5f7fa, 0x8c3f38];
    boatSpots.forEach((_, idx) => hullInst.setColorAt(idx, tmpCol.setHex(hullColors[idx % hullColors.length])));
    p39.add(fingerInst, ...boatParts.map(([inst]) => inst));
    pier39Animators.push((t) => {
      for (const [inst, boats] of boatParts) {
        boats.forEach((b, idx) => {
          const sc = b.scale || 1.0;
          animDummy.scale.set(sc, sc, sc);
          animDummy.position.set(b.x, -1.35 + Math.sin(t * 0.9 + b.phase) * 0.09, b.z);
          animDummy.rotation.set(Math.sin(t * 0.7 + b.phase) * 0.015, b.yaw, Math.sin(t * 0.8 + b.phase * 2.1) * 0.042);
          animDummy.updateMatrix();
          inst.setMatrixAt(idx, animDummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
      }
    });

    // 2 larger white/navy charter & excursion vessels moored in the open inner SW basin alongside Pier 39
    charterSpots.forEach((cs, idx) => {
      const charter = new THREE.Group();
      charter.name = `Pier39CharterBoat${idx}`;
      const cHull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xf5f7fa : 0x2c4866, roughness: 0.36 }));
      cHull.scale.set(2.35, 2.0, 2.45);
      const cDeck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.0, 12.2), hullMat);
      cDeck.position.set(0, 3.0, 0.2);
      const cGlass = new THREE.Mesh(new THREE.BoxGeometry(4.72, 0.85, 10.6), cabinGlassMat);
      cGlass.position.set(0, 3.25, 0.2);
      const cUpper = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 7.6), hullMat);
      cUpper.position.set(0, 4.65, -0.4);
      charter.add(cHull, cDeck, cGlass, cUpper);
      charter.position.set(cs.x, -1.45, cs.z);
      charter.rotation.y = cs.yaw;
      animatedNodes.add(charter);
      p39.add(charter);
      pier39Animators.push((t) => {
        charter.position.y = -1.45 + Math.sin(t * 0.72 + cs.phase) * 0.1;
        charter.rotation.z = Math.sin(t * 0.65 + cs.phase) * 0.025;
      });
    });

    // 2 Blue & Gold Fleet excursion ferries moored neatly parallel to Pier 41's east face
    const p41FerryYaw = Math.atan2(-60, -96);
    const tourBoat = createFerryMesh(nightMaterials, false);
    tourBoat.position.set(-87.2, -1.65, 35.5);
    tourBoat.rotation.y = p41FerryYaw;
    animatedNodes.add(tourBoat);
    const tourBoat2 = createFerryMesh(nightMaterials, false);
    tourBoat2.position.set(-69.2, -1.65, 64.3);
    tourBoat2.rotation.y = p41FerryYaw;
    animatedNodes.add(tourBoat2);
    p39.add(tourBoat, tourBoat2);
    pier39Animators.push((t) => {
      tourBoat.position.y = -1.65 + Math.sin(t * 0.68) * 0.1;
      tourBoat.rotation.z = Math.sin(t * 0.58) * 0.02;
      tourBoat2.position.y = -1.65 + Math.sin(t * 0.68 + 1.8) * 0.1;
      tourBoat2.rotation.z = Math.sin(t * 0.58 + 1.8) * 0.02;
    });

    // Full-Length Christmas Pier 39: archway wreath + 60-ft Musical Tree + village & Carousel lights
    const p39Xmas = new THREE.Group();
    p39Xmas.position.copy(p39.position);
    p39Xmas.rotation.copy(p39.rotation);
    const p39Wreath = new THREE.Mesh(
      new THREE.TorusGeometry(2.3, 0.55, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0x22663a, roughness: 0.8 })
    );
    p39Wreath.position.set(0, deckTop + 12.6, 132.6);
    const p39Bow = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.3, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xc92a2a, emissive: 0xaa1a1a, emissiveIntensity: 0.65 })
    );
    p39Bow.position.set(0, deckTop + 10.6, 132.8);
    p39Xmas.add(p39Wreath, p39Bow);

    // Iconic 60-ft (18.5 m) Pier 39 Musical Christmas Tree in open Entrance Plaza
    const p39Tree = new THREE.Group();
    p39Tree.position.set(0, deckTop, 112);
    const p39PineMat = new THREE.MeshStandardMaterial({ color: 0x174d2c, roughness: 0.85 });
    const p39Base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.8, 10), new THREE.MeshStandardMaterial({ color: 0x4b525a, roughness: 0.85 }));
    p39Base.position.y = 0.9;
    p39Tree.add(p39Base);
    for (const [ty, tr, th] of [[4.2, 5.4, 5.8], [7.8, 4.4, 5.2], [11.2, 3.3, 4.6], [14.2, 2.2, 4.0], [16.8, 1.2, 3.2]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 12), p39PineMat);
      cone.position.y = ty;
      cone.castShadow = true;
      p39Tree.add(cone);
    }
    const p39Star = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd24c, emissiveIntensity: 2.6 })
    );
    p39Star.position.y = 19.6;
    p39Tree.add(p39Star);
    const p39LedCols = [0xef3340, 0x22c55e, 0x38bdf8, 0xffd24c, 0xf472b6];
    const p39OrnGeo = new THREE.SphereGeometry(0.36, 5, 5);
    for (let oi = 0; oi < 48; oi++) {
      const tier = oi % 5;
      const rad = [4.5, 3.6, 2.6, 1.6, 0.75][tier];
      const oy = [3.6, 7.2, 10.6, 13.7, 16.4][tier];
      const ang = (oi * 2.399) % (Math.PI * 2);
      const orb = new THREE.Mesh(p39OrnGeo, new THREE.MeshBasicMaterial({ color: p39LedCols[oi % p39LedCols.length] }));
      orb.position.set(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
      p39Tree.add(orb);
    }
    p39Xmas.add(p39Tree);

    // Full-length warm-white roofline string lights along ALL 16 village shops + Carousel + Sea Lion Viewing rail
    const eaveLightMat = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
    for (const s of shops) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 20.2), eaveLightMat);
      strip.position.set(s.side * (10.5 - s.depth * 0.075), deckTop + 8.8 * s.tall + 0.1, s.z);
      p39Xmas.add(strip);
    }
    const archStrip = new THREE.Mesh(new THREE.BoxGeometry(20.8, 0.38, 1.5), eaveLightMat);
    archStrip.position.set(0, deckTop + 10.6, 132);
    const carRing = new THREE.Mesh(new THREE.TorusGeometry(10.0, 0.28, 5, 24), eaveLightMat);
    carRing.rotation.x = Math.PI / 2;
    carRing.position.set(0, deckTop + 7.1, -118);
    const kRailGlow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 34), eaveLightMat);
    kRailGlow.position.set(-46.5, deckTop + 1.25, -121);
    kRailGlow.rotation.y = Math.atan2(-2, -34);
    p39Xmas.add(archStrip, carRing, kRailGlow);
    christmasProps.add(p39Xmas);

    for (const gx of [-7, 7]) addGlow(p39, [gx, deckTop + 9, 133], 12, 0xffdca0, 0.38);
    addGlow(p39, [0, deckTop + 7, -118], 21, 0xffd08a, 0.55);
    addGlow(p39, [20, deckTop + 5.8, 112], 20, 0x4fd0ea, 0.3);
    for (let lz = 112; lz >= -150; lz -= 28) {
      for (const lx of [-8.8, 8.8]) addGlow(p39, [lx, deckTop + 5.6, lz], 5, 0xffd693, 0.5);
    }
    for (const fn of pier39Animators) fn(0); // place everything before the first frame
    group.add(p39);
  }

  // 7. LOMBARD STREET (Smooth Catmull-Rom brick switchbacks, grounded retaining walls, straight stairs & lush hydrangeas)
  {
    const osmLombard = (roadsData?.roads || [])
      .filter((r) => (r.n || '').toLowerCase() === 'lombard street' && r.p?.length >= 15)
      .sort((a, b) => b.p.length - a.p.length)[0];

    let rawPts;
    if (osmLombard) {
      rawPts = osmLombard.p.map(([x, z]) => ({ x, z }));
    } else {
      const start = latLonToXZ(37.8021, -122.4193);
      const end = latLonToXZ(37.8020, -122.4180);
      rawPts = [];
      const turns = 8;
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        rawPts.push({
          x: start.x + (end.x - start.x) * t,
          z: start.z + (end.z - start.z) * t + Math.sin(t * turns * Math.PI) * 7.8,
        });
      }
    }

    // 2 passes of light corner smoothing on interior points (endpoints locked to Hyde St & Leavenworth St)
    let smoothCtrl = rawPts.map((p) => ({ x: p.x, z: p.z }));
    for (let pass = 0; pass < 2; pass++) {
      const next = [smoothCtrl[0]];
      for (let i = 1; i < smoothCtrl.length - 1; i++) {
        const p0 = smoothCtrl[i - 1];
        const p1 = smoothCtrl[i];
        const p2 = smoothCtrl[i + 1];
        next.push({
          x: p0.x * 0.22 + p1.x * 0.56 + p2.x * 0.22,
          z: p0.z * 0.22 + p1.z * 0.56 + p2.z * 0.22,
        });
      }
      next.push(smoothCtrl[smoothCtrl.length - 1]);
      smoothCtrl = next;
    }

    const curve3 = new THREE.CatmullRomCurve3(
      smoothCtrl.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'centripetal',
      0.5
    );
    const sampleCount = 180;
    const pts = curve3.getSpacedPoints(sampleCount).map((v) => ({ x: v.x, z: v.z }));

    const halfW = 2.60;
    const surfaceLift = 0.44;
    const wallTopAboveDeck = 0.44;
    const wallBotDrop = 2.80;
    const copingW = 0.34;
    const copingH = 0.14;

    // Precompute welded left/right stations along the entire switchback curve
    const leftEdge = [];
    const rightEdge = [];
    const deckPos = [];
    const deckUV = [];
    const deckIdx = [];
    const wallPos = [];
    const wallIdx = [];
    const copingPos = [];
    const copingIdx = [];
    let distCursor = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext.x - pPrev.x;
      let tz = pNext.z - pPrev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      // Right unit normal
      const rx = -tz;
      const rz = tx;

      if (i > 0) distCursor += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);

      const lx = p.x - rx * halfW;
      const lz = p.z - rz * halfW;
      const rwx = p.x + rx * halfW;
      const rwz = p.z + rz * halfW;
      const cElev = getElevation(p.x, p.z);
      const ly = Math.max(cElev, getElevation(lx, lz)) + surfaceLift;
      const ry = Math.max(cElev, getElevation(rwx, rwz)) + surfaceLift;

      leftEdge.push({ x: lx, y: ly, z: lz, rx, rz });
      rightEdge.push({ x: rwx, y: ry, z: rwz, rx, rz });

      // Deck vertex pair (0 = left, 1 = right)
      deckPos.push(lx, ly, lz, rwx, ry, rwz);
      const vCoord = distCursor / 4.2;
      deckUV.push(0, vCoord, 1, vCoord);

      // Left & right continuous brick retaining wall vertex pairs (top, bottom)
      // Stored per side: base = i * 4 -> [LT, LB, RT, RB]
      wallPos.push(
        lx, ly + wallTopAboveDeck, lz,
        lx, ly - wallBotDrop, lz,
        rwx, ry + wallTopAboveDeck, rwz,
        rwx, ry - wallBotDrop, rwz
      );

      // Cream stone coping ribbon on top of both walls (base = i * 4 -> [Lin, Lout, Rin, Rout])
      const cTopL = ly + wallTopAboveDeck + copingH * 0.5;
      const cTopR = ry + wallTopAboveDeck + copingH * 0.5;
      copingPos.push(
        lx + rx * (copingW * 0.25), cTopL, lz + rz * (copingW * 0.25),
        lx - rx * (copingW * 0.75), cTopL, lz - rz * (copingW * 0.75),
        rwx - rx * (copingW * 0.25), cTopR, rwz - rz * (copingW * 0.25),
        rwx + rx * (copingW * 0.75), cTopR, rwz + rz * (copingW * 0.75)
      );

      if (i > 0) {
        const d0 = (i - 1) * 2;
        const d1 = i * 2;
        // Verify upward (+Y) winding for deck
        deckIdx.push(d0, d0 + 1, d1, d0 + 1, d1 + 1, d1);

        const w0 = (i - 1) * 4;
        const w1 = i * 4;
        // Left retaining wall
        wallIdx.push(w0, w0 + 1, w1, w0 + 1, w1 + 1, w1);
        // Right retaining wall
        wallIdx.push(w0 + 2, w1 + 2, w0 + 3, w0 + 3, w1 + 2, w1 + 3);

        // Coping caps (top faces + outer drop lips)
        copingIdx.push(w0, w0 + 1, w1, w0 + 1, w1 + 1, w1);
        copingIdx.push(w0 + 2, w1 + 2, w0 + 3, w0 + 3, w1 + 2, w1 + 3);
      }
    }

    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    ribbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUV, 2));
    ribbonGeo.setIndex(deckIdx);
    ribbonGeo.computeVertexNormals();
    const brickTex = createHerringboneBrickTexture();
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brickTex,
      roughness: 0.84,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const roadMesh = new THREE.Mesh(ribbonGeo, brickMat);
    roadMesh.receiveShadow = true;
    roadMesh.name = 'LombardBrickRoad';
    group.add(roadMesh);

    // Continuous grounded red-brick retaining walls (deep -2.8m embed into hillside!)
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setIndex(wallIdx);
    wallGeo.computeVertexNormals();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xa3533d,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallMesh.name = 'LombardRetainingWalls';
    group.add(wallMesh);

    // Crisp cream-stone coping cap ribbon along both hairpin curbs
    const copingGeo = new THREE.BufferGeometry();
    copingGeo.setAttribute('position', new THREE.Float32BufferAttribute(copingPos, 3));
    copingGeo.setIndex(copingIdx);
    copingGeo.computeVertexNormals();
    const copingMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd1,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const copingMesh = new THREE.Mesh(copingGeo, copingMat);
    copingMesh.receiveShadow = true;
    group.add(copingMesh);

    // Corridor axis A (Hyde St) -> B (Leavenworth St)
    const corA = pts[0];
    const corB = pts[pts.length - 1];
    const corDx = corB.x - corA.x;
    const corDz = corB.z - corA.z;
    const corLen = Math.hypot(corDx, corDz) || 1;
    const corUx = corDx / corLen;
    const corUz = corDz / corLen;
    const corNx = -corUz;
    const corNz = corUx;

    // Subtle draped dark garden soil bed beneath the 8 hydrangea bays
    const bedSteps = 32;
    const bedHalfW = 9.6;
    const bedPos = [];
    const bedIdx = [];
    for (let i = 0; i <= bedSteps; i++) {
      const t = (i / bedSteps) * corLen;
      const cx = corA.x + corUx * t;
      const cz = corA.z + corUz * t;
      const lx = cx - corNx * bedHalfW, lz = cz - corNz * bedHalfW;
      const rwx = cx + corNx * bedHalfW, rwz = cz + corNz * bedHalfW;
      bedPos.push(
        lx, getElevation(lx, lz) + 0.14, lz,
        rwx, getElevation(rwx, rwz) + 0.14, rwz
      );
      if (i > 0) {
        const b0 = (i - 1) * 2;
        const b1 = i * 2;
        bedIdx.push(b0, b0 + 1, b1, b0 + 1, b1 + 1, b1);
      }
    }
    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPos, 3));
    bedGeo.setIndex(bedIdx);
    bedGeo.computeVertexNormals();
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x3f4c31,
      roughness: 0.96,
      side: THREE.DoubleSide,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.receiveShadow = true;
    group.add(bedMesh);

    // Straight flanking concrete/brick pedestrian staircases + wrought-iron handrails + Victorian bollards
    const stairMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.86, side: THREE.DoubleSide });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.52, metalness: 0.55 });
    const bollardPts = [];
    const stairSteps = [];
    for (const side of [-1, 1]) {
      const stPos = [];
      const stIdx = [];
      const railPos = [];
      const railIdx = [];
      let segBase = 0;
      const tStart = 6.0;
      const tEnd = corLen - 6.0;
      const stepsN = Math.max(12, Math.round((tEnd - tStart) / 3.5));
      let prevOk = false;

      for (let i = 0; i <= stepsN; i++) {
        const t = tStart + (i / stepsN) * (tEnd - tStart);
        let latOff = 10.6;
        let sx = corA.x + corUx * t + corNx * (latOff * side);
        let sz = corA.z + corUz * t + corNz * (latOff * side);
        if (buildingIndex && buildingIndex.isInsideBuilding(sx, sz, 1.0)) {
          latOff = 9.8;
          sx = corA.x + corUx * t + corNx * (latOff * side);
          sz = corA.z + corUz * t + corNz * (latOff * side);
        }
        const ok = !buildingIndex || !buildingIndex.isInsideBuilding(sx, sz, 0.7);
        if (!ok) {
          prevOk = false;
          continue;
        }
        const hwS = 0.95;
        const ix = sx - corNx * (hwS * side), iz = sz - corNz * (hwS * side);
        const ox = sx + corNx * (hwS * side), oz = sz + corNz * (hwS * side);
        const gy = getElevation(sx, sz);
        const topY = gy + 0.52;
        const botY = gy - 2.2;
        stPos.push(
          ix, topY, iz, ox, topY, oz,
          ix, botY, iz, ox, botY, oz
        );
        // Inner handrail ribbon (top + slim bar)
        const rInX = ix + corNx * (0.10 * side), rInZ = iz + corNz * (0.10 * side);
        railPos.push(rInX, topY + 0.92, rInZ, rInX, topY + 0.72, rInZ);

        if (prevOk) {
          const p0 = (segBase - 1) * 4;
          const p1 = segBase * 4;
          stIdx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
          stIdx.push(p0, p1, p0 + 2, p0 + 2, p1, p1 + 2);
          stIdx.push(p0 + 1, p0 + 3, p1 + 1, p0 + 3, p1 + 3, p1 + 1);
          const r0 = (segBase - 1) * 2;
          const r1 = segBase * 2;
          railIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        }
        if (i % 5 === 2 && bollardPts.length < 16) {
          bollardPts.push({ x: ox - corNx * (0.28 * side), y: topY, z: oz - corNz * (0.28 * side) });
        }
        stairSteps.push({ sx, sy: topY, sz });
        segBase++;
        prevOk = true;
      }

      if (stIdx.length > 0) {
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(stPos, 3));
        sg.setIndex(stIdx);
        sg.computeVertexNormals();
        const sm = new THREE.Mesh(sg, stairMat);
        sm.receiveShadow = true;
        group.add(sm);
      }
      if (railIdx.length > 0) {
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
        rg.setIndex(railIdx);
        rg.computeVertexNormals();
        group.add(new THREE.Mesh(rg, railMat));
      }
    }

    // Lush uncovered hydrangea & flower gardens filling all 8 crescent bays
    const minDistToLombardCurve = (x, z) => {
      let best = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(x - pts[i].x, z - pts[i].z);
        if (d < best) best = d;
      }
      return best;
    };

    const flowerHexes = [0xe878ad, 0x7c86de, 0x6ca8e6, 0xf2efe8, 0x3f7d40];
    const bushGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.80 });
    const bushCoords = [];
    let rngState = 48271;
    const nextRand = () => {
      rngState = (rngState * 16807) % 2147483647;
      return (rngState - 1) / 2147483646;
    };

    for (let t = 9.0; t <= corLen - 9.0; t += 3.2) {
      for (let off = -9.0; off <= 9.0; off += 2.8) {
        const jx = (nextRand() - 0.5) * 1.4;
        const jz = (nextRand() - 0.5) * 1.2;
        const bx = corA.x + corUx * (t + jx) + corNx * (off + jz);
        const bz = corA.z + corUz * (t + jx) + corNz * (off + jz);
        // Strictly outside the brick retaining wall (halfW + 1.45 m = 4.05 m clearance)
        if (minDistToLombardCurve(bx, bz) < halfW + 1.45) continue;
        if (buildingIndex && buildingIndex.isInsideBuilding(bx, bz, 1.0)) continue;
        const rad = 1.2 + nextRand() * 0.55;
        const by = getElevation(bx, bz) + 0.78 + nextRand() * 0.48;
        const hex = flowerHexes[Math.floor(nextRand() * flowerHexes.length)];
        bushCoords.push({ bx, by, bz, rad, hex });
      }
    }

    if (bushCoords.length > 0) {
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
      const dummy = new THREE.Object3D();
      const tmpCol = new THREE.Color();
      bushCoords.forEach((b, idx) => {
        dummy.position.set(b.bx, b.by, b.bz);
        dummy.rotation.set(0, idx * 0.9, 0);
        dummy.scale.set(b.rad, b.rad * 0.78, b.rad);
        dummy.updateMatrix();
        bushInst.setMatrixAt(idx, dummy.matrix);
        tmpCol.setHex(b.hex);
        bushInst.setColorAt(idx, tmpCol);
        lombardBushDefaultHexes.push(b.hex);
      });
      if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
      lombardBushInstRef = bushInst;
      group.add(bushInst);

      // 14 warm Victorian stairway walkway bollards evenly spaced along both straight staircases
      const lomBollardPoleMat = new THREE.MeshStandardMaterial({ color: 0x242c34, roughness: 0.5, metalness: 0.5 });
      const lomBollardGlobeMat = new THREE.MeshStandardMaterial({
        color: 0xfff5dc,
        emissive: 0xffe09c,
        emissiveIntensity: 0.3,
      });
      nightMaterials.push({ mat: lomBollardGlobeMat, max: 1.9 });
      const bolStep = Math.max(1, Math.floor(bollardPts.length / 14));
      for (let bi = 0; bi < bollardPts.length && bi < bolStep * 14; bi += bolStep) {
        const bp = bollardPts[bi];
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 6), lomBollardPoleMat);
        post.position.set(bp.x, bp.y + 1.1, bp.z);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), lomBollardGlobeMat);
        globe.position.set(bp.x, bp.y + 2.35, bp.z);
        group.add(post, globe);
      }

      // 48 warm-white fairy-light orbs tucked along Lombard's hydrangea bays (Christmas)
      const lomXmas = new THREE.Group();
      const lomFairyMat = new THREE.MeshBasicMaterial({ color: 0xffecc0 });
      const lomFairyCount = Math.min(48, bushCoords.length);
      const lomFairyInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 5, 5), lomFairyMat, Math.max(1, lomFairyCount));
      const fStep = Math.max(1, Math.floor(bushCoords.length / lomFairyCount));
      let lfi = 0;
      for (let i = 0; i < bushCoords.length && lfi < lomFairyCount; i += fStep) {
        const b = bushCoords[i];
        dummy.position.set(b.bx, b.by + b.rad * 0.72, b.bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lomFairyInst.setMatrixAt(lfi++, dummy.matrix);
      }
      lomXmas.add(lomFairyInst);
      christmasProps.add(lomXmas);
    }
  }

  // 8. CHINATOWN DRAGON GATE (Photo-accurate Grant Ave & Bush St Paifang) & PORTSMOUTH SQUARE
  {
    const pt = latLonToXZ(37.7908, -122.4056);
    const gy = getElevation(pt.x, pt.z);
    const gate = new THREE.Group();
    gate.position.set(pt.x, gy, pt.z);
    gate.rotation.y = 0.14; // aligned squarely across Grant Ave facing Bush St

    const jadePBR = createJadeTileTexture();
    const jadeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: jadePBR.map,
      bumpMap: jadePBR.bumpMap,
      bumpScale: 0.32,
      roughness: 0.32,
      metalness: 0.22,
    });
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.84 });
    const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x6c6b68, roughness: 0.78 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x8a482a, roughness: 0.68 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6bf55, roughness: 0.3, metalness: 0.76 });
    const bronzeDragonMat = new THREE.MeshStandardMaterial({ color: 0xc88d3a, roughness: 0.34, metalness: 0.72 });
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0xe8c42e, roughness: 0.42 });
    const redBrickMat = new THREE.MeshStandardMaterial({ color: 0x9b6454, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
    const underEaveGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd278,
      emissive: 0xffb84d,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    nightMaterials.push({ mat: underEaveGlowMat, max: 1.8 });

    // Red-brick Grant Ave gate threshold flush with asphalt + stepped stone sidewalk platforms
    const brickThreshold = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 10.5), redBrickMat);
    brickThreshold.position.set(0, 0.34, 0);
    brickThreshold.rotation.x = -0.04;
    brickThreshold.receiveShadow = true;
    gate.add(brickThreshold);

    for (const side of [-1, 1]) {
      const plat1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.55, 5.2), graniteMat);
      plat1.position.set(side * 5.8, 0.28, 0);
      const plat2 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 4.4), graniteMat);
      plat2.position.set(side * 5.8, 0.72, 0);
      plat1.receiveShadow = true;
      plat2.receiveShadow = true;
      gate.add(plat1, plat2);
    }

    // 4 Square Segmented Grey-Granite Pillars with carved horizontal block-joint bands
    for (const px of [-7.4, -3.5, 3.5, 7.4]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.58, 1.35, 1.58), graniteMat);
      base.position.set(px, 1.15, 0);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.22, 8.2, 1.22), graniteMat);
      pier.position.set(px, 5.4, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      gate.add(base, pier);

      // Horizontal carved ashlar joint relief bands matching photo piers
      for (let by = 2.6; by <= 8.8; by += 1.55) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.32), darkGraniteMat);
        band.position.set(px, by, 0);
        gate.add(band);
      }
    }

    // Bright yellow steel safety bollards protecting inner piers beside Grant Ave car lane
    for (const bx of [-3.25, 3.25]) {
      const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 8), bollardMat);
      bol.position.set(bx, 1.15, 1.65);
      gate.add(bol);
    }

    // Layered golden-timber dougong bracket clusters + warm amber uplight strips beneath all 3 eaves
    const addDougongRow = (cx, yBase, halfW, depth, count) => {
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.9, 1.35), timberMat);
      lintel.position.set(cx, yBase, 0);
      const glowBar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.9, 0.25, depth * 0.65), underEaveGlowMat);
      glowBar.position.set(cx, yBase + 0.85, 0);
      gate.add(lintel, glowBar);
      for (let i = 0; i < count; i++) {
        const bx = cx - halfW * 0.86 + (i / Math.max(1, count - 1)) * (halfW * 1.72);
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.68, depth * 0.85), goldMat);
        corbel.position.set(bx, yBase + 0.58, 0);
        gate.add(corbel);
      }
    };
    addDougongRow(-5.45, 8.6, 2.55, 2.2, 5);
    addDougongRow(5.45, 8.6, 2.55, 2.2, 5);
    addDougongRow(0, 10.6, 4.7, 2.8, 9);

    // Side-bay carved stone lintel plaques
    const sidePlaqueTexL = createChinesePlaqueTexture('信義和平', '#cfc6b6', '#383430');
    const sidePlaqueTexR = createChinesePlaqueTexture('仁愛禮義', '#cfc6b6', '#383430');
    const sidePL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 1.48), new THREE.MeshStandardMaterial({ map: sidePlaqueTexL, roughness: 0.75 }));
    sidePL.position.set(-5.45, 8.65, 0);
    const sidePR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 1.48), new THREE.MeshStandardMaterial({ map: sidePlaqueTexR, roughness: 0.75 }));
    sidePR.position.set(5.45, 8.65, 0);
    gate.add(sidePL, sidePR);

    // Suspended dark-indigo backlit plaque hanging BENEATH main lintel: 天下為公
    const plaqueTex = createChinesePlaqueTexture('天下為公', '#1e2c44', '#f2cf66');
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissiveMap: plaqueTex,
      emissive: new THREE.Color(0xffe0a0),
      emissiveIntensity: 0.25,
      roughness: 0.38,
    });
    nightMaterials.push({ mat: plaqueMat, max: 0.9 });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.65, 0.34), plaqueMat);
    plaque.position.set(0, 9.05, 0.1);
    for (const rx of [-1.45, 1.45]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 5), goldMat);
      rod.position.set(rx, 10.15, 0.1);
      gate.add(rod);
    }
    gate.add(plaque);

    // True 4-sided hipped ribbed glazed jade-tile pagoda roofs
    const makeHippedJadeRoof = (w, d, h, yBase) => {
      const roof = new THREE.Group();
      const baseGeo = new THREE.CylinderGeometry(w * 0.42, w * 0.72, h, 4);
      baseGeo.rotateY(Math.PI / 4);
      baseGeo.scale(1.0, 1.0, d / Math.max(0.1, w));
      const mesh = new THREE.Mesh(baseGeo, jadeMat);
      mesh.position.y = yBase + h * 0.5;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      roof.add(mesh);
      // Upturned ridge cap & turquoise chiwen corner finials
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.36, 0.48), jadeMat);
      ridge.position.y = yBase + h + 0.08;
      roof.add(ridge);
      for (const ex of [-w * 0.32, w * 0.32]) {
        const chiwen = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.45, 6), jadeMat);
        chiwen.position.set(ex, yBase + h + 0.55, 0);
        chiwen.rotation.z = ex < 0 ? 0.32 : -0.32;
        roof.add(chiwen);
      }
      return roof;
    };
    const sideRoofL = makeHippedJadeRoof(5.6, 3.8, 2.0, 9.6);
    sideRoofL.position.x = -5.45;
    const sideRoofR = makeHippedJadeRoof(5.6, 3.8, 2.0, 9.6);
    sideRoofR.position.x = 5.45;
    const centerRoof = makeHippedJadeRoof(11.0, 4.8, 2.9, 11.6);
    gate.add(sideRoofL, sideRoofR, centerRoof);

    // Twin sinuous bronze/gold ridge dragons flanking a central flaming pearl
    for (const side of [-1, 1]) {
      const dPts = [
        new THREE.Vector3(side * 3.1, 14.75, 0),
        new THREE.Vector3(side * 2.2, 15.25, 0.12),
        new THREE.Vector3(side * 1.4, 14.85, -0.08),
        new THREE.Vector3(side * 0.8, 15.2, 0),
      ];
      const dMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dPts), 14, 0.22, 6, false), bronzeDragonMat);
      const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 7), bronzeDragonMat);
      dHead.position.set(side * 0.72, 15.25, 0);
      gate.add(dMesh, dHead);
    }
    const flamingPearl = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 10), goldMat);
    flamingPearl.position.set(0, 15.35, 0);
    gate.add(flamingPearl);

    // Detailed seated dark-granite Guardian Fu Lions on OUTER walkway pedestals
    for (const side of [-1, 1]) {
      const lx = side * 7.4;
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 1.35), graniteMat);
      ped.position.set(lx, 1.25, 1.55);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.92), darkGraniteMat);
      body.position.set(lx, 2.35, 1.55);
      const mane = new THREE.Mesh(new THREE.SphereGeometry(0.46, 8, 8), darkGraniteMat);
      mane.position.set(lx, 2.95, 1.72);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.36), darkGraniteMat);
      snout.position.set(lx, 2.86, 2.08);
      gate.add(ped, body, mane, snout);
    }

    // Two framing green street trees beside Bush St (sized clear of corner facades)
    const gTreeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 0.95 });
    const gTreeLeafMat = new THREE.MeshStandardMaterial({ color: 0x4f8c44, roughness: 0.86 });
    for (const [tx, tz] of [[-8.6, 4.8], [8.8, 5.2]]) {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 4.8, 6), gTreeTrunkMat);
      tr.position.set(tx, 2.4, tz);
      const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(2.05, 1), gTreeLeafMat);
      cr.position.set(tx, 6.4, tz);
      cr.castShadow = true;
      gate.add(tr, cr);
    }
    group.add(gate);

    // 6 pairs of ornate teal-and-red pagoda streetlamps + glowing red lantern catenary strings along Grant Ave
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x1e2228 });
    const lampTealMat = new THREE.MeshStandardMaterial({ color: 0x267562, roughness: 0.45, metalness: 0.35 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xd93829,
      emissive: 0xff5a2c,
      emissiveIntensity: 0.45,
    });
    const goldLanternMat = new THREE.MeshStandardMaterial({
      color: 0xf2b838,
      emissive: 0xffc842,
      emissiveIntensity: 1.65,
    });
    nightMaterials.push({ mat: lanternMat, max: 2.0 });
    const lanternGeo = new THREE.SphereGeometry(0.68, 7, 6);
    const lanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, 70);
    const lunarLanternInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 7, 6), goldLanternMat, 30);
    const dummy = new THREE.Object3D();
    let lIdx = 0;
    let gIdx = 0;
    for (let s = 0; s < 10; s++) {
      const lLat = 37.79096 + s * 0.00050;
      const lLon = -122.40563 - s * 0.000095;
      const lp = latLonToXZ(lLat, lLon);
      const ly = getElevation(lp.x, lp.z) + 8.9;
      const wirePts = [];
      for (let k = -3; k <= 3; k++) {
        const sag = (1 - (k * k) / 12) * -1.1;
        wirePts.push(new THREE.Vector3(lp.x + k * 2.1, ly + sag + 0.55, lp.z));
        dummy.position.set(lp.x + k * 2.1, ly + sag, lp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lanternInst.setMatrixAt(lIdx++, dummy.matrix);
        if (k % 2 === 0 && gIdx < 30) {
          dummy.position.set(lp.x + k * 2.1, ly + sag - 0.9, lp.z);
          dummy.updateMatrix();
          lunarLanternInst.setMatrixAt(gIdx++, dummy.matrix);
        }
      }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 12, 0.06, 4, false), cableMat));

      // Ornate teal-and-red pagoda streetlamps on first 6 blocks
      if (s <= 6) {
        for (const side of [-1, 1]) {
          const sx = lp.x + side * 6.8;
          const sy = getElevation(sx, lp.z);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 7.6, 6), lampTealMat);
          pole.position.set(sx, sy + 3.8, lp.z);
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.52, 7, 6), underEaveGlowMat);
          globe.position.set(sx, sy + 7.9, lp.z);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.8, 6), timberMat);
          cap.position.set(sx, sy + 8.45, lp.z);
          group.add(pole, globe, cap);
        }
      }
    }
    group.add(lanternInst);
    lunarProps.add(lunarLanternInst);

    // Portsmouth Square (37.7944, -122.4050): multi-tier plaza, red-roofed pavilion, chess tables & Kearny skybridge
    const psPt = latLonToXZ(37.7944, -122.4050);
    const psY = getElevation(psPt.x, psPt.z);
    const ps = new THREE.Group();
    ps.position.set(psPt.x, psY, psPt.z);
    const psDeck = new THREE.Mesh(new THREE.BoxGeometry(36, 1.8, 42), graniteMat);
    psDeck.position.y = 0.6;
    psDeck.receiveShadow = true;
    ps.add(psDeck);
    // Red-roofed Chinese garden pavilion
    for (const px of [-4.2, 4.2]) {
      for (const pz of [-4.2, 4.2]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 5.4, 7), timberMat);
        col.position.set(px, 4.0, pz);
        ps.add(col);
      }
    }
    const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 3.6, 4), jadeMat);
    pavRoof.rotation.y = Math.PI / 4;
    pavRoof.position.set(0, 8.2, 0);
    pavRoof.castShadow = true;
    ps.add(pavRoof);
    // 6 stone chess tables + central monument plinth
    for (let ti = 0; ti < 6; ti++) {
      const tx = -11 + (ti % 3) * 11;
      const tz = ti < 3 ? -14 : 13;
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.7, 1.2, 8), darkGraniteMat);
      tbl.position.set(tx, 2.1, tz);
      ps.add(tbl);
    }
    const psMonument = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.2, 2.2), graniteMat);
    psMonument.position.set(11, 3.6, -2);
    ps.add(psMonument);
    // Elevated pedestrian skybridge crossing east over Kearny St
    const skybridge = new THREE.Mesh(new THREE.BoxGeometry(26, 2.8, 4.4), graniteMat);
    skybridge.position.set(29, 7.6, -6);
    skybridge.castShadow = true;
    ps.add(skybridge);
    group.add(ps);
  }

  // 9. GRACE CATHEDRAL (French Gothic Nob Hill landmark, aligned to Nob Hill street grid)
  {
    const { x, y, z } = byId('nob-hill');
    const gridRotY = 0.156; // +8.95 deg matches California, Sacramento, Taylor & Jones Sts
    const gc = new THREE.Group();
    gc.position.set(x, y - 2, z);
    gc.rotation.y = gridRotY;

    const { diffuseTex: gcDiffuse, emissiveTex: gcEmissive, bumpTex: gcBump } = createGothicStoneTexture();
    const cathedralStoneMat = new THREE.MeshStandardMaterial({
      color: 0xc2b498,
      map: gcDiffuse,
      bumpMap: gcBump,
      bumpScale: 0.28,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: gcEmissive,
      emissiveIntensity: 0.0,
      roughness: 0.78,
      metalness: 0.04,
    });
    nightMaterials.push({ mat: cathedralStoneMat, max: 0.65 });
    uplightMaterials.push({ mat: cathedralStoneMat, baseMax: 0.65 });

    const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0xafa288, roughness: 0.8 });
    const copperRoofMat = new THREE.MeshStandardMaterial({ color: 0x73736f, roughness: 0.74, metalness: 0.08 });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x3f4743, roughness: 0.66, metalness: 0.2 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xc89b4b, roughness: 0.32, metalness: 0.72 });
    const louverMat = new THREE.MeshStandardMaterial({ color: 0x2f3b44, roughness: 0.65 });

    // Cruciform plan: main nave, lower side aisles, north/south transept wings
    const nave = new THREE.Mesh(new THREE.BoxGeometry(62, 26, 26), cathedralStoneMat);
    nave.position.y = 13;
    nave.castShadow = true;
    nave.receiveShadow = true;

    const aisles = new THREE.Mesh(new THREE.BoxGeometry(56, 14, 34), cathedralStoneMat);
    aisles.position.y = 7;
    aisles.castShadow = true;
    aisles.receiveShadow = true;

    const transept = new THREE.Mesh(new THREE.BoxGeometry(18, 25, 42), cathedralStoneMat);
    transept.position.set(-2, 12.5, 0);
    transept.castShadow = true;
    transept.receiveShadow = true;
    gc.add(nave, aisles, transept);

    // Pitched verdigris copper gabled roofs (ridge-up orientation)
    const naveRoofGeo = new THREE.CylinderGeometry(15.0, 15.0, 62, 3);
    naveRoofGeo.rotateX(-Math.PI / 2);
    naveRoofGeo.rotateY(Math.PI / 2);
    naveRoofGeo.scale(1.0, 0.48, 1.0);
    const naveRoof = new THREE.Mesh(naveRoofGeo, copperRoofMat);
    naveRoof.position.y = 29.6;
    naveRoof.castShadow = true;

    const transRoofGeo = new THREE.CylinderGeometry(10.4, 10.4, 42, 3);
    transRoofGeo.rotateX(-Math.PI / 2);
    transRoofGeo.scale(1.0, 0.5, 1.0);
    const transRoof = new THREE.Mesh(transRoofGeo, copperRoofMat);
    transRoof.position.set(-2, 27.6, 0);
    transRoof.castShadow = true;
    gc.add(naveRoof, transRoof);

    // Slender crossing fleche / spire + gilded finial
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 7.5, 8), spireMat);
    spireBase.position.set(-2, 35.8, 0);
    const spireCone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 16.5, 8), spireMat);
    spireCone.position.set(-2, 47.8, 0);
    spireCone.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), bronzeMat);
    finial.position.set(-2, 56.2, 0);
    gc.add(spireBase, spireCone, finial);

    // Instanced stepped flying buttresses along north & south nave walls (12 buttresses)
    const buttInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 18.5, 5.2), trimStoneMat, 12);
    buttInst.castShadow = true;
    const dummy = new THREE.Object3D();
    let bi = 0;
    for (let bx = -24; bx <= 16; bx += 8) {
      for (const side of [-1, 1]) {
        dummy.position.set(bx, 10.5, side * 15.2);
        dummy.rotation.set(side * 0.24, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        buttInst.setMatrixAt(bi++, dummy.matrix);
      }
    }
    gc.add(buttInst);

    // Twin crenellated West Gothic Towers with belfry louvers, stringcourses & 8 corner pinnacles
    const towerGeo = new THREE.BoxGeometry(10, 48, 10);
    const capGeo = new THREE.BoxGeometry(11.0, 1.8, 11.0);
    const bandGeo = new THREE.BoxGeometry(10.6, 1.1, 10.6);
    const pinInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.8, 2.6, 6), trimStoneMat, 8);
    let pi = 0;

    for (const tz of [-8.5, 8.5]) {
      const tower = new THREE.Mesh(towerGeo, cathedralStoneMat);
      tower.position.set(28, 24, tz);
      tower.castShadow = true;
      const cap = new THREE.Mesh(capGeo, trimStoneMat);
      cap.position.set(28, 48.2, tz);
      gc.add(tower, cap);

      for (const by of [18, 34, 46.4]) {
        const band = new THREE.Mesh(bandGeo, trimStoneMat);
        band.position.set(28, by, tz);
        gc.add(band);
      }

      // Louvered arched belfry openings on 3 exposed faces
      for (const o of [-1.9, 1.9]) {
        const front = new THREE.Mesh(createArchGeometry(2.4, 9.4, 0.5, true), louverMat);
        front.rotation.y = Math.PI / 2;
        front.position.set(32.85, 36.2, tz + o);
        const flank = new THREE.Mesh(createArchGeometry(2.4, 9.4, 0.5, true), louverMat);
        flank.position.set(28 + o, 36.2, tz > 0 ? tz + 4.85 : tz - 5.35);
        gc.add(front, flank);
      }

      for (const cx of [-4.2, 4.2]) {
        for (const cz of [-4.2, 4.2]) {
          dummy.position.set(28 + cx, 50.3, tz + cz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          pinInst.setMatrixAt(pi++, dummy.matrix);
        }
      }
    }
    gc.add(pinInst);

    // Grand West Facade: gilded bronze Ghiberti Gates of Paradise + stained-glass Rose Window
    const portalRecess = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 11.2), trimStoneMat);
    portalRecess.position.set(31.2, 4.8, 0);
    const mainGate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.8, 4.6), bronzeMat);
    mainGate.position.set(31.8, 3.6, 0);
    const sideGateL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.2, 2.2), bronzeMat);
    sideGateL.position.set(31.7, 2.8, -3.9);
    const sideGateR = sideGateL.clone();
    sideGateR.position.z = 3.9;
    // Pointed arches stepping in around the gates
    for (const [w, h, x, mat] of [[9.6, 11.6, 31.5, trimStoneMat], [7.4, 10.0, 31.72, louverMat]]) {
      const arch = new THREE.Mesh(createArchGeometry(w, h, 0.6, true), mat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x, 0.2, 0);
      gc.add(arch);
    }
    mainGate.position.x = 32.2;
    gc.add(portalRecess, mainGate, sideGateL, sideGateR);

    const roseTex = createRoseWindowTexture();
    const roseMat = new THREE.MeshStandardMaterial({
      map: roseTex,
      emissiveMap: roseTex,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.2,
      roughness: 0.28,
    });
    nightMaterials.push({ mat: roseMat, max: 1.4 });
    const roseRim = new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.45, 8, 24), trimStoneMat);
    roseRim.rotation.y = Math.PI / 2;
    roseRim.position.set(31.4, 17.5, 0);
    const roseDisc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 24), roseMat);
    roseDisc.rotation.y = Math.PI / 2;
    roseDisc.position.set(31.55, 17.5, 0);
    gc.add(roseRim, roseDisc);

    // Grand ceremonial entrance steps + terraced granite Plaza of Peace & outdoor stone Labyrinth
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 24), trimStoneMat);
    step1.position.set(34.2, 0.55, 0);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 22), trimStoneMat);
    step2.position.set(33.2, 0.95, 0);

    const plazaGraniteMat = new THREE.MeshStandardMaterial({ color: 0xc8c1b4, roughness: 0.86 });
    const plazaCurbMat = new THREE.MeshStandardMaterial({ color: 0x9c9588, roughness: 0.84 });
    const plazaBase = new THREE.Mesh(new THREE.BoxGeometry(22, 3.2, 36), plazaGraniteMat);
    plazaBase.position.set(44.5, -0.85, 0); // extends down into Nob Hill slope; top at y=0.75
    plazaBase.receiveShadow = true;
    gc.add(step1, step2, plazaBase);

    for (const [cx, cz, cw, cd] of [
      [44.5, -17.6, 22.4, 0.8],
      [44.5, 17.6, 22.4, 0.8],
      [55.1, 0, 0.8, 36.0],
    ]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.7, cd), plazaCurbMat);
      curb.position.set(cx, 1.05, cz);
      gc.add(curb);
    }

    // 4 corner stone planters with small manicured evergreens on the Plaza of Peace
    const planterHedgeMat = new THREE.MeshStandardMaterial({ color: 0x3b6e3c, roughness: 0.88 });
    for (const [px, pz] of [[37.2, -13.5], [37.2, 13.5], [51.6, -13.5], [51.6, 13.5]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 3.2), plazaCurbMat);
      box.position.set(px, 1.2, pz);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 1), planterHedgeMat);
      bush.position.set(px, 2.55, pz);
      bush.castShadow = true;
      gc.add(box, bush);
    }

    const labTex = createLabyrinthTexture();
    const labBase = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 8.6, 0.25, 28),
      new THREE.MeshStandardMaterial({ map: labTex, roughness: 0.86 })
    );
    labBase.position.set(44.5, 0.88, 0);
    labBase.receiveShadow = true;
    gc.add(labBase);

    // Huntington Park snapped strictly to its real OSM block east of Taylor St
    // Integrates directly with the draped OSM park lawn & trees from environment.js (no duplicate slab/trees)
    const hpPt = latLonToXZ(37.792174, -122.412176);
    const hpCx = hpPt.x;
    const hpCz = hpPt.z;
    const cosG = Math.cos(gridRotY);
    const sinG = Math.sin(gridRotY);
    const hpToWorld = (lx, lz) => ({
      wx: hpCx + lx * cosG + lz * sinG,
      wz: hpCz - lx * sinG + lz * cosG,
    });
    const hp = new THREE.Group();
    hp.name = 'HuntingtonParkCenterpiece';

    // Fountain of the Tortoises at the real center of Huntington Park
    const ftnElev = getElevation(hpCx, hpCz);
    const ftnGroup = new THREE.Group();
    ftnGroup.position.set(hpCx, ftnElev, hpCz);
    ftnGroup.rotation.y = gridRotY;
    const ftnPad = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 1.4, 24), plazaGraniteMat);
    ftnPad.position.y = -0.25;
    ftnPad.receiveShadow = true;
    const ftnRim = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.4, 1.15, 20), trimStoneMat);
    ftnRim.position.y = 0.95;
    const ftnWater = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 1.2, 20),
      new THREE.MeshStandardMaterial({ color: 0x3b8ea8, roughness: 0.16, metalness: 0.35 })
    );
    ftnWater.position.y = 1.0;
    const ftnPed = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 2.2, 10), trimStoneMat);
    ftnPed.position.y = 2.1;
    const ftnBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 0.85, 0.75, 12), trimStoneMat);
    ftnBowl.position.y = 3.2;
    ftnGroup.add(ftnPad, ftnRim, ftnWater, ftnPed, ftnBowl);
    hp.add(ftnGroup);

    // Terrain-draped radiating stone walkways inside Huntington Park (zero floating/overlap)
    const hpWalkPos = [];
    const pushDrapedParkPath = (x0, z0, x1, z1, halfW, steps) => {
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const ax = x0 + (x1 - x0) * t0;
        const az = z0 + (z1 - z0) * t0;
        const bx = x0 + (x1 - x0) * t1;
        const bz = z0 + (z1 - z0) * t1;
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const nx = (-dz / len) * halfW;
        const nz = (dx / len) * halfW;
        const wA = hpToWorld(ax - nx, az - nz);
        const wB = hpToWorld(ax + nx, az + nz);
        const wC = hpToWorld(bx + nx, bz + nz);
        const wD = hpToWorld(bx - nx, bz - nz);
        const yA = getElevation(wA.wx, wA.wz) + 0.36;
        const yB = getElevation(wB.wx, wB.wz) + 0.36;
        const yC = getElevation(wC.wx, wC.wz) + 0.36;
        const yD = getElevation(wD.wx, wD.wz) + 0.36;
        hpWalkPos.push(
          wA.wx, yA, wA.wz,  wB.wx, yB, wB.wz,  wC.wx, yC, wC.wz,
          wA.wx, yA, wA.wz,  wC.wx, yC, wC.wz,  wD.wx, yD, wD.wz
        );
      }
    };
    pushDrapedParkPath(-25.0, 0, 25.0, 0, 1.9, 9);   // E-W axis aligned toward Grace Cathedral!
    pushDrapedParkPath(0, -37.0, 0, 37.0, 1.9, 13);  // N-S axis
    const hpWalkGeo = new THREE.BufferGeometry();
    hpWalkGeo.setAttribute('position', new THREE.Float32BufferAttribute(hpWalkPos, 3));
    hpWalkGeo.computeVertexNormals();
    const hpWalkMat = new THREE.MeshStandardMaterial({
      color: 0xd2cab9,
      roughness: 0.9,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const hpWalkMesh = new THREE.Mesh(hpWalkGeo, hpWalkMat);
    hpWalkMesh.receiveShadow = true;
    hp.add(hpWalkMesh);

    // Terrain-following low granite curb + dark wrought-iron perimeter fence (51 x 75 m inside block)
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x242c34, roughness: 0.55, metalness: 0.6 });
    const addParkFenceEdge = (lx0, lz0, lx1, lz1, segs) => {
      const lenTotal = Math.hypot(lx1 - lx0, lz1 - lz0);
      const segLen = lenTotal / segs + 0.08;
      const edgeAngle = Math.atan2(-(lz1 - lz0), lx1 - lx0) + gridRotY;
      for (let s = 0; s < segs; s++) {
        const tm = (s + 0.5) / segs;
        const { wx, wz } = hpToWorld(lx0 + (lx1 - lx0) * tm, lz0 + (lz1 - lz0) * tm);
        const wy = getElevation(wx, wz);
        const curb = new THREE.Mesh(new THREE.BoxGeometry(segLen, 1.6, 0.55), plazaCurbMat);
        curb.position.set(wx, wy + 0.0, wz);
        curb.rotation.y = edgeAngle;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 1.05, 0.22), fenceMat);
        rail.position.set(wx, wy + 1.25, wz);
        rail.rotation.y = edgeAngle;
        hp.add(curb, rail);
      }
    };
    addParkFenceEdge(-25.5, -37.5, 25.5, -37.5, 7);
    addParkFenceEdge(-25.5, 37.5, 25.5, 37.5, 7);
    addParkFenceEdge(-25.5, -37.5, -25.5, 37.5, 10);
    addParkFenceEdge(25.5, -37.5, 25.5, 37.5, 10);

    group.add(hp);

    // Christmas Nob Hill: glowing star over Huntington Park fountain + 140 sparkling tree fairy lights + Grace evergreens
    const nobHillXmas = new THREE.Group();
    const hpStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.45, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe484 })
    );
    hpStar.position.set(hpCx, ftnElev + 5.8, hpCz);
    nobHillXmas.add(hpStar);

    const hpFairyCols = [0xffe49e, 0x22d660, 0xf23838];
    const hpFairyInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.45, 5, 5),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      140
    );
    const hpCol = new THREE.Color();
    for (let fi = 0; fi < 140; fi++) {
      const r = 12 + ((fi * 7.3) % 18);
      const ang = fi * 2.399;
      const fx = hpCx + Math.cos(ang) * r;
      const fz = hpCz + Math.sin(ang) * r;
      const fy = getElevation(fx, fz) + 5.2 + ((fi * 1.9) % 6.2);
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hpFairyInst.setMatrixAt(fi, dummy.matrix);
      hpCol.setHex(hpFairyCols[fi % hpFairyCols.length]);
      hpFairyInst.setColorAt(fi, hpCol);
    }
    if (hpFairyInst.instanceColor) hpFairyInst.instanceColor.needsUpdate = true;
    nobHillXmas.add(hpFairyInst);

    // Warm-white perimeter fence accent lights around Huntington Park
    const hpFenceGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
    for (const [fx0, fz0, fx1, fz1] of [[-25.5, -37.5, 25.5, -37.5], [-25.5, 37.5, 25.5, 37.5], [-25.5, -37.5, -25.5, 37.5], [25.5, -37.5, 25.5, 37.5]]) {
      for (let s = 0; s <= 5; s++) {
        const t = s / 5;
        const { wx, wz } = hpToWorld(fx0 + (fx1 - fx0) * t, fz0 + (fz1 - fz0) * t);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 5, 5), hpFenceGlowMat);
        orb.position.set(wx, getElevation(wx, wz) + 2.0, wz);
        nobHillXmas.add(orb);
      }
    }

    // 4 warm-lit holiday mini-evergreens with gold stars in Grace Cathedral's Plaza of Peace planters
    const gcMiniXmas = new THREE.Group();
    gcMiniXmas.position.copy(gc.position);
    gcMiniXmas.rotation.copy(gc.rotation);
    const gcMiniPineMat = new THREE.MeshStandardMaterial({ color: 0x1b5230, roughness: 0.85 });
    for (const [px, pz] of [[37.2, -13.5], [37.2, 13.5], [51.6, -13.5], [51.6, 13.5]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.8, 8), gcMiniPineMat);
      cone.position.set(px, 3.5, pz);
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), new THREE.MeshBasicMaterial({ color: 0xffe484 }));
      star.position.set(px, 5.6, pz);
      gcMiniXmas.add(cone, star);
    }
    nobHillXmas.add(gcMiniXmas);
    christmasProps.add(nobHillXmas);

    group.add(gc);
  }

  // 10. UNION SQUARE PLAZA, 8 ICONIC PERIMETER BUILDINGS & THE FAIRMONT SAN FRANCISCO (NOB HILL)
  {
    const USQ_ROT_Y = 0.156;
    const usqCos = Math.cos(USQ_ROT_Y);
    const usqSin = Math.sin(USQ_ROT_Y);
    const uLocalToWorldXZ = (ox, oz, lx, lz) => [
      ox + lx * usqCos + lz * usqSin,
      oz - lx * usqSin + lz * usqCos,
    ];
    const uGetFootprintBounds = (cx, cz, w, d) => {
      let minE = Infinity;
      let maxE = -Infinity;
      for (const sx of [-w * 0.5, 0, w * 0.5]) {
        for (const sz of [-d * 0.5, 0, d * 0.5]) {
          const [wx, wz] = uLocalToWorldXZ(cx, cz, sx, sz);
          const e = Math.max(0.85, getElevation(wx, wz));
          if (e < minE) minE = e;
          if (e > maxE) maxE = e;
        }
      }
      return { minE, maxE };
    };
    const uCreateDrapedSurface = (cx, cz, w, d, lift, segsX, segsZ, mat) => {
      const verts = [];
      const uvs = [];
      const indices = [];
      for (let iz = 0; iz <= segsZ; iz++) {
        const vz = iz / segsZ;
        const lz = -d * 0.5 + vz * d;
        for (let ix = 0; ix <= segsX; ix++) {
          const vx = ix / segsX;
          const lx = -w * 0.5 + vx * w;
          const [wx, wz] = uLocalToWorldXZ(cx, cz, lx, lz);
          verts.push(wx, Math.max(0.85, getElevation(wx, wz)) + lift, wz);
          uvs.push(vx, vz);
        }
      }
      const row = segsX + 1;
      for (let iz = 0; iz < segsZ; iz++) {
        for (let ix = 0; ix < segsX; ix++) {
          const a = iz * row + ix;
          const b = a + 1;
          const c = a + row;
          const dd = c + 1;
          indices.push(a, c, b, b, c, dd);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      return mesh;
    };

    const makeSignTex = (text, bgHex, fgHex, opts = {}) => {
      const c = document.createElement('canvas');
      c.width = opts.w || 512;
      c.height = opts.h || 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, c.width, c.height);
      if (opts.border) {
        ctx.strokeStyle = opts.border;
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
      }
      ctx.fillStyle = fgHex;
      ctx.font = opts.font || 'bold 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, c.width / 2, c.height / 2 + 2);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const makeWindowGridTex = (wallHex, winHex, litHex, cols, rows, winWFrac = 0.56, winHFrac = 0.60, checker = false) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, 256, 256);
      const cw = 256 / cols;
      const ch = 256 / rows;
      const ce = document.createElement('canvas');
      ce.width = 256;
      ce.height = 256;
      const ectx = ce.getContext('2d');
      ectx.fillStyle = '#000000';
      ectx.fillRect(0, 0, 256, 256);
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          if (checker && (r + k) % 2 === 0) {
            ctx.fillStyle = 'rgba(255,245,232,0.22)';
            ctx.fillRect(k * cw, r * ch, cw, ch);
          }
          const ww = cw * winWFrac;
          const wh = ch * winHFrac;
          const wx = k * cw + (cw - ww) * 0.5;
          const wy = r * ch + (ch - wh) * 0.5;
          ctx.fillStyle = winHex;
          ctx.fillRect(wx, wy, ww, wh);
          ctx.strokeStyle = 'rgba(40,42,46,0.28)';
          ctx.lineWidth = 1;
          ctx.strokeRect(wx, wy, ww, wh);
          const hash = ((r * 37 + k * 73) % 17);
          if (hash < 7) {
            ectx.fillStyle = litHex;
            ectx.fillRect(wx + 1, wy + 1, Math.max(1, ww - 2), Math.max(1, wh - 2));
          }
        }
      }
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      const emap = new THREE.CanvasTexture(ce);
      emap.colorSpace = THREE.SRGBColorSpace;
      emap.wrapS = emap.wrapT = THREE.RepeatWrapping;
      return { map, emap };
    };

    const makeBoxFacadeMat = (texPair, repX, repY, rough = 0.72, metal = 0.12, emMax = 0.9) => {
      const m = texPair.map.clone();
      m.needsUpdate = true;
      m.repeat.set(repX, repY);
      const em = texPair.emap.clone();
      em.needsUpdate = true;
      em.repeat.set(repX, repY);
      const mat = new THREE.MeshStandardMaterial({
        map: m,
        emissive: 0xffffff,
        emissiveMap: em,
        emissiveIntensity: 0.0,
        roughness: rough,
        metalness: metal,
      });
      nightMaterials.push({ mat, max: emMax });
      return mat;
    };

    // Helper: create a solid building box whose bottom penetrates deeply into terrain
    const makeGroundedBox = (w, h, d, topAboveBase, baseY, dropDepth, mat, roofMat = null) => {
      const totalH = h + dropDepth;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, totalH, d),
        roofMat ? [mat, mat, roofMat, mat, mat, mat] : mat
      );
      mesh.position.y = baseY + topAboveBase + h * 0.5 - dropDepth * 0.5;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // =========================================================================
    // 10A. UNION SQUARE TERRACED TERRAIN-DRAPED PLAZA
    // =========================================================================
    const usqCenter = byId('union-square');
    const usqDistrict = new THREE.Group();
    usqDistrict.name = 'UnionSquareDistrictGroup';
    const usq = new THREE.Group();
    usq.name = 'UnionSquareHero';

    const graniteMat = new THREE.MeshStandardMaterial({ color: 0xbcb5a6, roughness: 0.88 });
    const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x52575e, roughness: 0.84 });
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x5a944a, roughness: 0.90 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3b3229, roughness: 0.36, metalness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b83c, roughness: 0.28, metalness: 0.88 });
    const cafeGlassMat = new THREE.MeshStandardMaterial({
      color: 0x6ea6c4,
      roughness: 0.16,
      metalness: 0.55,
      emissive: 0xffdea0,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: cafeGlassMat, max: 1.1 });

    // Terrain-draped 118 x 80 m outer dark curb & 114 x 76 m warm granite plaza (zero clipping across slope!)
    const [plazaWX, plazaWZ] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, 2.0, 0.5);
    usq.add(uCreateDrapedSurface(plazaWX, plazaWZ, 118, 80, 0.22, 14, 10, darkGraniteMat));
    usq.add(uCreateDrapedSurface(plazaWX, plazaWZ, 114, 76, 0.46, 14, 10, graniteMat));

    // Level concentric Dewey Monument terrace seated at footprint maxElev (zero diagonal clipping!)
    const deweyBounds = uGetFootprintBounds(usqCenter.x, usqCenter.z, 34, 34);
    const deweyTop = deweyBounds.maxE + 0.52;
    const dBaseGroup = new THREE.Group();
    dBaseGroup.position.set(usqCenter.x, 0, usqCenter.z);
    dBaseGroup.rotation.y = USQ_ROT_Y;

    const centerRing = new THREE.Mesh(new THREE.CylinderGeometry(16.2, 16.8, 3.0, 32), darkGraniteMat);
    centerRing.position.y = deweyTop - 1.5;
    centerRing.receiveShadow = true;
    const innerRing = new THREE.Mesh(
      new THREE.CylinderGeometry(11.6, 11.6, 3.06, 32),
      new THREE.MeshStandardMaterial({ color: 0xe0d9cb, roughness: 0.84 })
    );
    innerRing.position.y = deweyTop - 1.33;
    innerRing.receiveShadow = true;
    const dPlinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.4, 5.8), darkGraniteMat);
    dPlinth.position.y = deweyTop + 1.7;
    const dSub = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 3.8), graniteMat);
    dSub.position.y = deweyTop + 4.5;
    const dCol = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 20.5, 16), graniteMat);
    dCol.position.y = deweyTop + 15.8;
    dCol.castShadow = true;
    const dCap = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.25, 1.8, 12), graniteMat);
    dCap.position.y = deweyTop + 26.7;
    // Bronze Victory on one foot, a trident in one raised hand and a wreath in the other
    const victoryMat = new THREE.MeshStandardMaterial({ color: 0x4d6157, roughness: 0.6, metalness: 0.35 });
    const victory = new THREE.Group();
    victory.position.y = deweyTop + 27.6;
    const addVictory = (geo, vx, vy, tilt = 0) => {
      const m = new THREE.Mesh(geo, victoryMat);
      m.position.set(vx, vy, 0);
      m.rotation.z = tilt;
      victory.add(m);
    };
    addVictory(new THREE.ConeGeometry(0.62, 2.0, 8), 0, 1.0);
    addVictory(new THREE.CylinderGeometry(0.34, 0.24, 1.0, 8), 0, 2.1);
    addVictory(new THREE.SphereGeometry(0.24, 8, 6), 0, 2.85);
    addVictory(new THREE.CylinderGeometry(0.08, 0.1, 1.3, 5), 0.55, 2.9, -0.8);
    addVictory(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 5), -0.55, 2.75, 1.0);
    addVictory(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), 1.0, 3.4);
    addVictory(new THREE.TorusGeometry(0.28, 0.07, 5, 12), -1.15, 3.2);
    dBaseGroup.add(centerRing, innerRing, dPlinth, dSub, dCol, dCap, victory);
    usq.add(dBaseGroup);

    // 4 Corner terraced palm & boxwood lawn beds seated cleanly at each corner's exact elevation
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x735842, roughness: 0.94 });
    const palmMat = new THREE.MeshStandardMaterial({ color: 0x3b7a3c, roughness: 0.86 });
    const cornerBeds = [[-38, -24], [42, -24], [-38, 25], [42, 25]];
    const palmCoords = [];
    for (const [bx, bz] of cornerBeds) {
      const [bwx, bwz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, bx, bz);
      const bnd = uGetFootprintBounds(bwx, bwz, 22, 18);
      const bedTop = bnd.maxE + 0.62;
      const bg = new THREE.Group();
      bg.position.set(bwx, 0, bwz);
      bg.rotation.y = USQ_ROT_Y;
      const curb = new THREE.Mesh(new THREE.BoxGeometry(21.4, 3.2, 17.4), darkGraniteMat);
      curb.position.y = bedTop - 1.65;
      const bed = new THREE.Mesh(new THREE.BoxGeometry(20.0, 3.2, 16.0), lawnMat);
      bed.position.y = bedTop - 1.46;
      bed.receiveShadow = true;
      bg.add(curb, bed);
      for (const [px, pz] of [[-4.5, -2.5], [4.5, 2.5]]) {
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 11.5, 6), trunkMat);
        tr.position.set(px, bedTop + 5.75, pz);
        tr.castShadow = true;
        bg.add(tr);
        for (let f = 0; f < 5; f++) {
          const ang = (f / 5) * Math.PI * 2;
          const frond = new THREE.Mesh(new THREE.ConeGeometry(1.15, 4.4, 5), palmMat);
          frond.position.set(px + Math.cos(ang) * 1.4, bedTop + 11.2, pz + Math.sin(ang) * 1.4);
          frond.rotation.z = -Math.cos(ang) * 1.05;
          frond.rotation.x = Math.sin(ang) * 1.05;
          bg.add(frond);
        }
        const [pwx, pwz] = uLocalToWorldXZ(bwx, bwz, px, pz);
        palmCoords.push([pwx, bedTop, pwz]);
      }
      usq.add(bg);
    }

    // 2 Modern Glass Café Pavilions seated on exact local terrain
    for (const sx of [-38, 42]) {
      const [pwx, pwz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, sx, 0.5);
      const bnd = uGetFootprintBounds(pwx, pwz, 8, 14);
      const pg = new THREE.Group();
      pg.position.set(pwx, 0, pwz);
      pg.rotation.y = USQ_ROT_Y;
      const pav = new THREE.Mesh(new THREE.BoxGeometry(6.2, 6.2, 12.0), cafeGlassMat);
      pav.position.y = bnd.maxE + 1.5;
      pav.castShadow = true;
      const pavRoof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 13.6), darkGraniteMat);
      pavRoof.position.y = bnd.maxE + 4.8;
      pg.add(pav, pavRoof);
      usq.add(pg);
    }

    // 4 colorful "Hearts in SF" corner sculptures seated at exact elevation
    const heartColors = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d];
    const heartOffsets = [[-49, -31], [53, -31], [-49, 32], [53, 32]];
    heartOffsets.forEach(([hx, hz], idx) => {
      const [hwx, hwz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, hx, hz);
      const hy = Math.max(0.85, getElevation(hwx, hwz)) + 0.38;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 1.4, 12), darkGraniteMat);
      ped.position.set(hwx, hy + 0.35, hwz);
      const heart = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.85, 0.34, 14, 6),
        new THREE.MeshStandardMaterial({ color: heartColors[idx], roughness: 0.3, metalness: 0.15 })
      );
      heart.position.set(hwx, hy + 2.0, hwz);
      usq.add(ped, heart);
    });

    // Warm plaza globe bollards seated at exact elevation
    const uLampMat = new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xffe4a8, emissiveIntensity: 0.3 });
    nightMaterials.push({ mat: uLampMat, max: 1.8 });
    for (const [lx, lz] of [[-19, -15], [22, -15], [-34, 20], [22, 15], [2, -26], [2, 27]]) {
      const [lwx, lwz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, lx, lz);
      const ly = Math.max(0.85, getElevation(lwx, lwz)) + 0.38;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.2, 6), bronzeMat);
      pole.position.set(lwx, ly + 3.1, lwz);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), uLampMat);
      globe.position.set(lwx, ly + 6.4, lwz);
      usq.add(pole, globe);
    }

    usqDistrict.add(usq);

    // Christmas Macy's 83-ft Great Christmas Tree + Holiday Ice Rink seated on level local maxElev pads
    const usqXmas = new THREE.Group();
    {
      const [twx, twz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, 22, -6);
      const tTop = uGetFootprintBounds(twx, twz, 15, 15).maxE + 0.45;
      const gTree = new THREE.Group();
      gTree.position.set(twx, tTop, twz);
      const pineMat = new THREE.MeshStandardMaterial({ color: 0x194d2e, roughness: 0.85 });
      const tBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 4.6, 10), darkGraniteMat);
      tBase.position.y = 0.3;
      gTree.add(tBase);
      for (const [ty, tr, th] of [[5.6, 7.2, 8.2], [11.0, 5.8, 7.4], [16.0, 4.3, 6.4], [20.2, 2.7, 5.0], [23.4, 1.4, 3.4]]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 12), pineMat);
        cone.position.y = ty;
        cone.castShadow = true;
        gTree.add(cone);
      }
      const gStar = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.7, 0),
        new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd24c, emissiveIntensity: 2.6 })
      );
      gStar.position.y = 25.8;
      gTree.add(gStar);
      const orbCols = [0xef3340, 0xffd24c, 0x38bdf8, 0xffffff];
      for (let oi = 0; oi < 36; oi++) {
        const tier = oi % 5;
        const rad = [5.8, 4.6, 3.3, 2.0, 0.9][tier];
        const oy = [4.8, 10.2, 15.2, 19.6, 22.8][tier];
        const ang = (oi * 2.399) % (Math.PI * 2);
        const oMat = new THREE.MeshStandardMaterial({ color: orbCols[oi % 4], emissive: orbCols[oi % 4], emissiveIntensity: 1.9 });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.48, 6, 6), oMat);
        orb.position.set(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
        gTree.add(orb);
      }
      usqXmas.add(gTree);

      const [rwx, rwz] = uLocalToWorldXZ(usqCenter.x, usqCenter.z, -16, 15);
      const rTop = uGetFootprintBounds(rwx, rwz, 26, 17).maxE + 0.85;
      const rinkGroup = new THREE.Group();
      rinkGroup.position.set(rwx, rTop, rwz);
      rinkGroup.rotation.y = USQ_ROT_Y;
      const icePad = new THREE.Mesh(new THREE.BoxGeometry(26, 2.6, 17), darkGraniteMat);
      icePad.position.y = -1.3;
      const iceMat = new THREE.MeshStandardMaterial({
        color: 0xc2ecff,
        emissive: 0x56b6e6,
        emissiveIntensity: 0.72,
        roughness: 0.12,
        metalness: 0.35,
      });
      const iceSheet = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.24, 15.6), iceMat);
      iceSheet.position.y = 0.08;
      const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.45 });
      const bN = new THREE.Mesh(new THREE.BoxGeometry(25.4, 1.15, 0.45), boardMat); bN.position.set(0, 0.62, -8.0);
      const bS = bN.clone(); bS.position.set(0, 0.62, 8.0);
      const bE = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 16.4), boardMat); bE.position.set(12.5, 0.62, 0);
      const bW = bE.clone(); bW.position.set(-12.5, 0.62, 0);
      rinkGroup.add(icePad, iceSheet, bN, bS, bE, bW);
      const stringMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffd268, emissiveIntensity: 2.2 });
      for (const [px, pz] of [[-12.2, -7.8], [12.2, -7.8], [-12.2, 7.8], [12.2, 7.8]]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.5, 6), bronzeMat);
        p.position.set(px, 3.2, pz);
        rinkGroup.add(p);
      }
      const wireN = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.16, 0.16), stringMat); wireN.position.set(0, 6.2, -7.8);
      const wireS = wireN.clone(); wireS.position.set(0, 6.2, 7.8);
      rinkGroup.add(wireN, wireS);
      const skaterCols = [0xd9383a, 0x2563eb, 0xf59e0b, 0x10b981, 0xec4899, 0xffffff];
      for (let si = 0; si < 10; si++) {
        const sx = ((si * 6.3) % 18) - 9;
        const sz = ((si * 4.3) % 11) - 5.5;
        const sk = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.32, 0.9, 4, 6),
          new THREE.MeshStandardMaterial({ color: skaterCols[si % skaterCols.length], roughness: 0.5 })
        );
        sk.position.set(sx, 1.0, sz);
        rinkGroup.add(sk);
      }
      usqXmas.add(rinkGroup);

      // Warm-gold fairy-light trunk wraps on all 8 palm trees
      const usqPalmGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
      for (const [pwx, bedTop, pwz] of palmCoords) {
        for (const ry of [2.2, 4.4, 6.6, 8.8]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.08, 4, 10), usqPalmGlowMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(pwx, bedTop + ry, pwz);
          usqXmas.add(ring);
        }
      }
    }

    // Shared Union Square luxury materials (balanced tonal contrast under ACES tone mapping)
    const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x454e59, roughness: 0.86 });
    const roofConcreteMat = new THREE.MeshStandardMaterial({ color: 0x7e8185, roughness: 0.88 });
    const darkBronzeMat = new THREE.MeshStandardMaterial({ color: 0x2f2b27, roughness: 0.42, metalness: 0.65 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc4cad2, roughness: 0.30, metalness: 0.82 });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d63,
      roughness: 0.18,
      metalness: 0.5,
      emissive: 0xffd58f,
      emissiveIntensity: 0.18,
    });
    nightMaterials.push({ mat: warmWindowMat, max: 1.4 });
    const marbleWhiteMat = new THREE.MeshStandardMaterial({ color: 0xddd8cd, roughness: 0.46, metalness: 0.06 });
    const blackMarbleMat = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.30, metalness: 0.32 });
    const limestoneCreamMat = new THREE.MeshStandardMaterial({ color: 0xd4c8b2, roughness: 0.74 });
    const travertineMat = new THREE.MeshStandardMaterial({ color: 0xcabca4, roughness: 0.76 });
    const graniteWarmGrayMat = new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.68 });
    const roseCheckerPair = makeWindowGridTex('#c49880', '#334657', '#ffdc9e', 4, 4, 0.44, 0.50, true);
    const macysGridPair = makeWindowGridTex('#d2c5ae', '#2e4154', '#ffe09c', 5, 4, 0.52, 0.54, false);
    const stFrancisGridPair = makeWindowGridTex('#8a8272', '#23292e', '#ffd88e', 5, 4, 0.36, 0.52, false);
    const stFrancisTowerPair = makeWindowGridTex('#a39a8b', '#24282c', '#ffe1a4', 6, 4, 0.5, 0.7, false);
    const saksGridPair = makeWindowGridTex('#cec0a8', '#333f4a', '#ffdca0', 4, 4, 0.28, 0.46, false);
    const tiffanyGridPair = makeWindowGridTex('#8c8780', '#26384a', '#ffe2ad', 5, 4, 0.62, 0.54, false);
    const beaconBrickPair = makeWindowGridTex('#bc946d', '#2b3a4a', '#ffda92', 5, 4, 0.46, 0.56, false);
    const hyattGridPair = makeWindowGridTex('#bfb3a0', '#263b4f', '#ffdf9c', 4, 5, 0.66, 0.56, false);
    const fairmontMainPair = makeWindowGridTex('#d6cbb7', '#2b3c4e', '#ffd88c', 6, 4, 0.44, 0.58, false);
    const fairmontTowerPair = makeWindowGridTex('#d4c9b8', '#2f586b', '#ffe2a8', 6, 4, 0.68, 0.56, false);

    // =========================================================================
    // 10B. MACY'S UNION SQUARE (170 O'Farrell / Geary St — South Block)
    //      Includes 1946 Timothy Pflueger white-marble I. Magnin corner volume
    // =========================================================================
    {
      const mp = latLonToXZ(37.78702, -122.40719);
      const { maxE } = uGetFootprintBounds(mp.x, mp.z, 96, 78);
      const mac = new THREE.Group();
      mac.name = 'MacysUnionSquare';
      mac.position.set(mp.x, 0, mp.z);
      mac.rotation.y = USQ_ROT_Y;

      const macWallMat = makeBoxFacadeMat(macysGridPair, 4.0, 2.2, 0.72, 0.08, 0.75);
      // Main cream-limestone Art Moderne flagship body (west + south)
      const macMain = makeGroundedBox(61, 42, 75, 0, maxE, 8, macWallMat, roofConcreteMat);
      macMain.position.x = -16;
      mac.add(macMain);
      // Black marble base with +0.8 m proud water-table reveal (zero z-fighting!)
      const macBase = makeGroundedBox(96.6, 7.2, 78.6, 0, maxE, 8, blackMarbleMat);
      mac.add(macBase);
      // Rear south bridge behind I. Magnin
      const macSE = makeGroundedBox(33, 40, 35, 0, maxE, 8, macWallMat, roofConcreteMat);
      macSE.position.set(30, macSE.position.y, 19.5);
      mac.add(macSE);
      // Luminous white Vermont marble Timothy Pflueger I. Magnin corner cube (Geary & Stockton NE corner)
      const iMag = makeGroundedBox(33, 44.5, 41, 0, maxE, 8, marbleWhiteMat, roofConcreteMat);
      iMag.position.set(30, iMag.position.y, -17.5);
      const iMagCornice = new THREE.Mesh(new THREE.BoxGeometry(34.6, 1.4, 42.6), marbleWhiteMat);
      iMagCornice.position.set(30, maxE + 43.2, -17.5);
      const iMagRoof = new THREE.Mesh(new THREE.BoxGeometry(32.2, 0.6, 40.2), roofConcreteMat);
      iMagRoof.position.set(30, maxE + 44.6, -17.5);
      mac.add(iMag, iMagCornice, iMagRoof);
      // Main projecting cornice ledge BELOW dark roof cap + rooftop mechanical penthouse
      const mCornice = new THREE.Mesh(new THREE.BoxGeometry(62.8, 1.6, 76.8), limestoneCreamMat);
      mCornice.position.set(-16, maxE + 40.8, 0);
      const mRoofCap = new THREE.Mesh(new THREE.BoxGeometry(60.2, 0.6, 74.2), roofConcreteMat);
      mRoofCap.position.set(-16, maxE + 42.2, 0);
      const mPent = new THREE.Mesh(new THREE.BoxGeometry(30, 4.8, 26), roofSlateMat);
      mPent.position.set(-16, maxE + 44.8, 12);
      mac.add(mCornice, mRoofCap, mPent);
      // Glowing street-level display vitrines along Geary St (-z face, facing Union Square)
      for (let gx = -38; gx <= 38; gx += 12.5) {
        const vit = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.6, 0.45), warmWindowMat);
        vit.position.set(gx, maxE + 3.2, -39.55);
        mac.add(vit);
      }
      // Iconic crimson-red "macy's ★" illuminated fascia sign facing Union Square (Geary St)
      const macSignMat = new THREE.MeshStandardMaterial({
        map: makeSignTex("macy's ★", '#c81e24', '#ffffff', { w: 512, h: 128, font: 'bold 78px Arial, sans-serif' }),
        emissive: 0xd9262c,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });
      nightMaterials.push({ mat: macSignMat, max: 1.4 });
      const macSign = new THREE.Mesh(new THREE.BoxGeometry(24, 5.2, 0.7), macSignMat);
      macSign.position.set(-16, maxE + 11.2, -39.5);
      mac.add(macSign);
      // Compact "macy's" accent on white marble I. Magnin Geary face
      const macSignE = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 0.65), macSignMat);
      macSignE.position.set(30, maxE + 10.6, -39.4);
      mac.add(macSignE);

      // Christmas wreaths along Macy's Geary St frieze
      const mWreathMat = new THREE.MeshStandardMaterial({ color: 0x1c6638, roughness: 0.78 });
      const mBowMat = new THREE.MeshBasicMaterial({ color: 0xe62830 });
      const macXmas = new THREE.Group();
      macXmas.position.copy(mac.position);
      macXmas.rotation.copy(mac.rotation);
      for (let wx = -38; wx <= 38; wx += 15.2) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.46, 5, 12), mWreathMat);
        w.position.set(wx, maxE + 18.5, -39.5);
        const bow = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 0.55), mBowMat);
        bow.position.set(wx, maxE + 16.9, -39.6);
        macXmas.add(w, bow);
      }
      usqXmas.add(macXmas);
      usqDistrict.add(mac);
    }

    // =========================================================================
    // 10C. THE WESTIN ST. FRANCIS (335 Powell St — West Side of Union Square)
    //      1904/1913 Beaux-Arts E-shaped Landmark Wing + 1972 Pereira Glass Tower
    // =========================================================================
    {
      const sfPt = latLonToXZ(37.78775, -122.40898);
      const { maxE } = uGetFootprintBounds(sfPt.x, sfPt.z, 88, 80);
      const wsf = new THREE.Group();
      wsf.name = 'WestinStFrancis';
      wsf.position.set(sfPt.x, 0, sfPt.z);
      wsf.rotation.y = USQ_ROT_Y;

      const histMat = makeBoxFacadeMat(stFrancisGridPair, 3.0, 2.5, 0.74, 0.08, 0.85);
      const towerMat = makeBoxFacadeMat(stFrancisTowerPair, 3.5, 6.0, 0.36, 0.42, 0.95);
      const sfBaseMat = new THREE.MeshStandardMaterial({ color: 0x7c7464, roughness: 0.82 });
      const sfCorniceMat = new THREE.MeshStandardMaterial({ color: 0x968d7b, roughness: 0.8 });

      // 1904/1913 Beaux-Arts Landmark Building (east half facing Powell St cable cars — distinct E-shaped wings & dark slate roofs!)
      const histSpine = makeGroundedBox(18, 48, 76, 0, maxE, 9, histMat, roofSlateMat);
      histSpine.position.x = 17;
      wsf.add(histSpine);
      const spCornice = new THREE.Mesh(new THREE.BoxGeometry(19.6, 1.8, 77.6), sfCorniceMat);
      spCornice.position.set(17, maxE + 46.8, 0);
      wsf.add(spCornice);
      for (const wz of [-28, 0, 28]) {
        const wing = makeGroundedBox(18, 48, 20, 0, maxE, 9, histMat, roofSlateMat);
        wing.position.set(34, wing.position.y, wz);
        const wCornice = new THREE.Mesh(new THREE.BoxGeometry(19.6, 1.8, 21.6), sfCorniceMat);
        wCornice.position.set(34, maxE + 46.8, wz);
        const wBand = new THREE.Mesh(new THREE.BoxGeometry(18.9, 0.9, 20.9), sfCorniceMat);
        wBand.position.set(34, maxE + 39.4, wz);
        wsf.add(wing, wCornice, wBand);
      }
      // Rusticated 2-story limestone base with proud +0.9 m ledge (zero z-fighting!)
      const sfPodium = makeGroundedBox(37.4, 8.2, 79.4, 0, maxE, 9, sfBaseMat);
      sfPodium.position.x = 25.8;
      wsf.add(sfPodium);
      for (const wz of [-28, 0, 28]) {
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.8, 12), darkBronzeMat);
        canopy.position.set(45.6, maxE + 5.2, wz);
        const archWin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 8.4), warmWindowMat);
        archWin.position.set(44.6, maxE + 3.6, wz);
        wsf.add(canopy, archWin);
      }
      const sfSignMat = new THREE.MeshStandardMaterial({
        map: makeSignTex('THE WESTIN ST. FRANCIS', '#2a2622', '#f2d282', { w: 512, h: 96, font: 'bold 34px Georgia, serif', border: '#c9a456' }),
        emissive: 0x3b301c,
        emissiveIntensity: 0.4,
      });
      nightMaterials.push({ mat: sfSignMat, max: 1.0 });
      const sfSign = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, 20), sfSignMat);
      sfSign.position.set(44.6, maxE + 9.2, 0);
      wsf.add(sfSign);
      for (const fz of [-18, 0, 18]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 11, 5), steelMat);
        pole.position.set(40, maxE + 54.5, fz);
        const flag = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 2.0, 3.4),
          new THREE.MeshBasicMaterial({ color: fz === 0 ? 0xc8322a : 0x264d80 })
        );
        flag.position.set(40, maxE + 58.6, fz + 1.8);
        wsf.add(pole, flag);
      }

      // 1972 William Pereira 32-story Tower Building (west rear half, h = 116 m)
      const pTower = makeGroundedBox(36, 116, 54, 0, maxE, 9, towerMat, roofSlateMat);
      pTower.position.set(-22, pTower.position.y, -2);
      const pCrown = new THREE.Mesh(new THREE.BoxGeometry(37.5, 4.5, 55.5), darkBronzeMat);
      pCrown.position.set(-22, maxE + 116.5, -2);
      wsf.add(pTower, pCrown);
      // Iconic 3 exterior glass capsule elevator shafts on east facade facing Union Square!
      const elevGlowMat = new THREE.MeshStandardMaterial({
        color: 0xdff2ff,
        emissive: 0xffe4a0,
        emissiveIntensity: 0.55,
        roughness: 0.15,
      });
      nightMaterials.push({ mat: elevGlowMat, max: 1.8 });
      for (const ez of [-10, -2, 6]) {
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 108, 3.2), darkBronzeMat);
        shaft.position.set(-3.4, maxE + 56, ez);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 2.6), elevGlowMat);
        cab.position.set(-2.6, maxE + (ez === -10 ? 78 : ez === -2 ? 96 : 62), ez);
        wsf.add(shaft, cab);
      }

      usqDistrict.add(wsf);
    }

    // =========================================================================
    // 10D. NEIMAN MARCUS (150 Stockton St — SE Corner, Philip Johnson 1982 + City of Paris Rotunda)
    // =========================================================================
    {
      const nmPt = latLonToXZ(37.78737, -122.40592);
      const { maxE } = uGetFootprintBounds(nmPt.x, nmPt.z, 88, 40);
      const nm = new THREE.Group();
      nm.name = 'NeimanMarcus';
      nm.position.set(nmPt.x, 0, nmPt.z);
      nm.rotation.y = USQ_ROT_Y;

      const nmMat = makeBoxFacadeMat(roseCheckerPair, 4.0, 2.0, 0.65, 0.12, 0.72);
      nm.add(makeGroundedBox(86, 27.5, 38, 0, maxE, 8, nmMat, roofConcreteMat));
      const nmCornice = new THREE.Mesh(new THREE.BoxGeometry(87.8, 1.4, 39.8), new THREE.MeshStandardMaterial({ color: 0xb98c76, roughness: 0.72 }));
      nmCornice.position.y = maxE + 26.4;
      nm.add(nmCornice);

      // Iconic curved corner glass drum showcasing preserved 1909 City of Paris stained-glass rotunda!
      const rotGlassMat = new THREE.MeshStandardMaterial({
        color: 0xaad4eb,
        roughness: 0.10,
        metalness: 0.35,
        transparent: true,
        opacity: 0.42,
      });
      const rotGlowMat = new THREE.MeshStandardMaterial({
        color: 0xf4c45c,
        emissive: 0xffb83c,
        emissiveIntensity: 0.65,
        roughness: 0.32,
      });
      nightMaterials.push({ mat: rotGlowMat, max: 2.0 });
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11.4, 24.5, 24), rotGlassMat);
      drum.position.set(-34, maxE + 13.5, -10);
      const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.2, 1.6, 24), limestoneCreamMat);
      drumCap.position.set(-34, maxE + 26.2, -10);
      const innerDome = new THREE.Mesh(
        new THREE.SphereGeometry(8.6, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        rotGlowMat
      );
      innerDome.position.set(-34, maxE + 18.0, -10);
      nm.add(drum, drumCap, innerDome);
      for (const ty of [6, 11, 16]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.55, 6, 20), goldMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(-34, maxE + ty, -10);
        nm.add(ring);
      }
      // Subtle NEIMAN MARCUS bronze plaque
      const nmSignMat = new THREE.MeshStandardMaterial({
        map: makeSignTex('NEIMAN MARCUS', '#4a3328', '#f0dec2', { w: 512, h: 96, font: 'bold 42px Georgia, serif' }),
        emissive: 0x382318,
        emissiveIntensity: 0.3,
      });
      const nmSign = new THREE.Mesh(new THREE.BoxGeometry(18, 2.8, 0.55), nmSignMat);
      nmSign.position.set(10, maxE + 7.2, -19.2);
      nm.add(nmSign);

      // Christmas: miniature sparkling golden holiday tree visible inside the City of Paris glass rotunda!
      const nmXmas = new THREE.Group();
      nmXmas.position.copy(nm.position);
      nmXmas.rotation.copy(nm.rotation);
      const nmTreeMat = new THREE.MeshStandardMaterial({ color: 0xffeba8, emissive: 0xffcc54, emissiveIntensity: 1.9 });
      const nmTree = new THREE.Mesh(new THREE.ConeGeometry(4.2, 13.5, 10), nmTreeMat);
      nmTree.position.set(-34, maxE + 9.0, -10);
      nmXmas.add(nmTree);
      usqXmas.add(nmXmas);
      usqDistrict.add(nm);
    }

    // =========================================================================
    // 10E. SAKS FIFTH AVENUE (384 Post St — NW Corner of Union Square)
    // =========================================================================
    {
      const skPt = latLonToXZ(37.78862, -122.40811);
      const { maxE } = uGetFootprintBounds(skPt.x, skPt.z, 48, 38);
      const sk = new THREE.Group();
      sk.name = 'SaksFifthAvenue';
      sk.position.set(skPt.x, 0, skPt.z);
      sk.rotation.y = USQ_ROT_Y;

      const skMat = makeBoxFacadeMat(saksGridPair, 3.0, 2.0, 0.72, 0.06, 0.7);
      sk.add(makeGroundedBox(48, 26.8, 38, 0, maxE, 8, skMat, roofConcreteMat));
      const skBase = makeGroundedBox(49.2, 5.4, 39.2, 0, maxE, 8, blackMarbleMat);
      const skCornice = new THREE.Mesh(new THREE.BoxGeometry(49.6, 1.4, 39.6), travertineMat);
      skCornice.position.y = maxE + 25.4;
      sk.add(skBase, skCornice);
      // Signature black-and-gold luxury awnings + glowing Post St showcase windows
      const awningMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.6 });
      for (let ax = -18; ax <= 18; ax += 9) {
        const awn = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.6, 2.2), awningMat);
        awn.position.set(ax, maxE + 4.4, 20.1);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.16, 0.25), goldMat);
        trim.position.set(ax, maxE + 4.2, 21.15);
        const win = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.6, 0.4), warmWindowMat);
        win.position.set(ax, maxE + 2.4, 19.52);
        sk.add(awn, trim, win);
      }
      const skSign = new THREE.Mesh(
        new THREE.BoxGeometry(22, 2.8, 0.6),
        new THREE.MeshStandardMaterial({
          map: makeSignTex('SAKS FIFTH AVENUE', '#181a1e', '#f4e8c8', { w: 512, h: 80, font: 'bold 34px Georgia, serif', border: '#c9a64d' }),
        })
      );
      skSign.position.set(0, maxE + 7.2, 19.4);
      sk.add(skSign);
      usqDistrict.add(sk);
    }

    // =========================================================================
    // 10F. TIFFANY & CO. (350 Post St — SOM Granite Tower + Art Deco Entry & Tiffany Blue!)
    // =========================================================================
    {
      const tfPt = latLonToXZ(37.78867, -122.40770);
      const { maxE } = uGetFootprintBounds(tfPt.x, tfPt.z, 21, 38);
      const tf = new THREE.Group();
      tf.name = 'TiffanyAndCo';
      tf.position.set(tfPt.x, 0, tfPt.z);
      tf.rotation.y = USQ_ROT_Y;

      const tfMat = makeBoxFacadeMat(tiffanyGridPair, 2.0, 3.0, 0.66, 0.14, 0.85);
      tf.add(makeGroundedBox(21, 41.5, 38, 0, maxE, 8, tfMat, roofConcreteMat));
      const tfBase = makeGroundedBox(21.8, 9.2, 38.8, 0, maxE, 8, new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.42, metalness: 0.28 }));
      const tfCornice = new THREE.Mesh(new THREE.BoxGeometry(22.2, 1.3, 39.2), graniteWarmGrayMat);
      tfCornice.position.y = maxE + 40.4;
      tf.add(tfBase, tfCornice);
      // Iconic Art Deco stainless-steel entry portal + signature Tiffany Blue (#81D8D0) display vitrines!
      const tfBlueMat = new THREE.MeshStandardMaterial({
        color: 0x81d8d0,
        emissive: 0x4fb5ad,
        emissiveIntensity: 0.25,
        roughness: 0.26,
      });
      nightMaterials.push({ mat: tfBlueMat, max: 1.0 });
      const portal = new THREE.Mesh(new THREE.BoxGeometry(8.2, 7.6, 1.0), steelMat);
      portal.position.set(0, maxE + 3.8, 19.35);
      const pDoor = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.8, 0.5), warmWindowMat);
      pDoor.position.set(0, maxE + 2.9, 19.7);
      const archCap = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.1, 0.9, 16, 1, false, 0, Math.PI), steelMat);
      archCap.rotation.z = Math.PI / 2;
      archCap.rotation.y = Math.PI / 2;
      archCap.position.set(0, maxE + 7.6, 19.35);
      tf.add(portal, pDoor, archCap);
      for (const tx of [-7.2, 7.2]) {
        const vit = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 0.6), tfBlueMat);
        vit.position.set(tx, maxE + 2.8, 19.4);
        tf.add(vit);
      }
      const tfSign = new THREE.Mesh(
        new THREE.BoxGeometry(14.5, 2.2, 0.55),
        new THREE.MeshStandardMaterial({
          map: makeSignTex('TIFFANY & CO.', '#81d8d0', '#162426', { w: 512, h: 80, font: 'bold 42px Georgia, serif' }),
          emissive: 0x2c7873,
          emissiveIntensity: 0.22,
        })
      );
      tfSign.position.set(0, maxE + 13.0, 19.4);
      tf.add(tfSign);
      usqDistrict.add(tf);
    }

    // =========================================================================
    // 10G. WILLIAMS-SONOMA & POST ST LUXURY ROW (340 Post St, between Tiffany & Apple)
    // =========================================================================
    {
      const wsPt = latLonToXZ(37.78870, -122.40751);
      const { maxE } = uGetFootprintBounds(wsPt.x, wsPt.z, 11.5, 38);
      const ws = new THREE.Group();
      ws.name = 'WilliamsSonomaPost';
      ws.position.set(wsPt.x, 0, wsPt.z);
      ws.rotation.y = USQ_ROT_Y;
      const wsMat = makeBoxFacadeMat(makeWindowGridTex('#d1bfa0', '#2b3c4f', '#ffd88e', 5, 4, 0.42, 0.58, false), 1.0, 1.2, 0.72, 0.08, 0.75);
      ws.add(makeGroundedBox(11.5, 17.0, 38, 0, maxE, 8, wsMat, roofConcreteMat));
      const wsAwn = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.55, 2.0), new THREE.MeshStandardMaterial({ color: 0x1e4a38, roughness: 0.65 }));
      wsAwn.position.set(0, maxE + 4.3, 19.9);
      const wsWin = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.8, 0.4), warmWindowMat);
      wsWin.position.set(0, maxE + 2.3, 19.1);
      ws.add(wsAwn, wsWin);
      usqDistrict.add(ws);
    }

    // =========================================================================
    // 10H. APPLE UNION SQUARE (300 Post St — Foster + Partners Glass Flagship & Ruth Asawa Fountain)
    // =========================================================================
    {
      const apPt = latLonToXZ(37.78867, -122.40716);
      const { maxE } = uGetFootprintBounds(apPt.x, apPt.z, 32, 23);
      const ap = new THREE.Group();
      ap.name = 'AppleUnionSquare';
      ap.position.set(apPt.x, 0, apPt.z);
      ap.rotation.y = USQ_ROT_Y;

      const oakMat = new THREE.MeshStandardMaterial({
        color: 0xc4955e,
        emissive: 0xffb85c,
        emissiveIntensity: 0.35,
        roughness: 0.65,
      });
      nightMaterials.push({ mat: oakMat, max: 1.45 });
      const clearGlassMat = new THREE.MeshStandardMaterial({
        color: 0xbde0f2,
        roughness: 0.06,
        metalness: 0.25,
        transparent: true,
        opacity: 0.22,
      });
      const pvRoofMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.35, metalness: 0.55 });

      // Solid foundation + glowing warm oak interior core visible through the 42-ft clear glass wall!
      ap.add(makeGroundedBox(32, 1.2, 23, 0, maxE, 8, graniteMat));
      const sideWalls = makeGroundedBox(31.2, 13.4, 15.0, 0, maxE, 8, steelMat);
      sideWalls.position.z = -3.8;
      ap.add(sideWalls);
      const warmCore = new THREE.Mesh(new THREE.BoxGeometry(29.0, 12.6, 19.0), oakMat);
      warmCore.position.set(0, maxE + 7.2, 0.8);
      ap.add(warmCore);
      // Display tables inside
      for (const tx of [-8, 0, 8]) {
        const tbl = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.1, 1.8), new THREE.MeshStandardMaterial({ color: 0xc8a376, roughness: 0.6 }));
        tbl.position.set(tx, maxE + 1.8, 7.6);
        ap.add(tbl);
      }
      // Iconic 42-ft clear glass Post St facade + slim vertical mullions
      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(31.6, 13.2, 0.35), clearGlassMat);
      frontGlass.position.set(0, maxE + 7.6, 11.4);
      ap.add(frontGlass);
      for (let mx = -12; mx <= 12; mx += 6) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.24, 13.2, 0.45), steelMat);
        mullion.position.set(mx, maxE + 7.6, 11.5);
        ap.add(mullion);
      }
      // Glowing minimalist white Apple logo hovering behind the glass
      const logoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.85 });
      const logo = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), logoMat);
      logo.scale.set(0.95, 1.05, 0.3);
      logo.position.set(0, maxE + 8.6, 10.6);
      ap.add(logo);
      // Cantilevered bright silver aluminum photovoltaic roof overhang
      const roofEdge = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.9, 25.4), steelMat);
      roofEdge.position.set(0, maxE + 14.6, 0.4);
      const pvInlay = new THREE.Mesh(new THREE.BoxGeometry(31.8, 0.16, 22.8), pvRoofMat);
      pvInlay.position.set(0, maxE + 15.1, 0.4);
      ap.add(roofEdge, pvInlay);
      // Miniature Ruth Asawa bronze cylindrical fountain in rear Stockton plaza
      const ftn = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.9, 2.2, 14), bronzeMat);
      ftn.position.set(0, maxE + 1.5, -14.8);
      ap.add(ftn);
      usqDistrict.add(ap);
    }

    // =========================================================================
    // 10I. BEACON GRAND (Historic Sir Francis Drake, 450 Powell St)
    // =========================================================================
    {
      const bgPt = latLonToXZ(37.78898, -122.40827);
      const { maxE } = uGetFootprintBounds(bgPt.x, bgPt.z, 33, 39);
      const bg = new THREE.Group();
      bg.name = 'BeaconGrand';
      bg.position.set(bgPt.x, 0, bgPt.z);
      bg.rotation.y = USQ_ROT_Y;

      const bgMat = makeBoxFacadeMat(beaconBrickPair, 2.5, 4.0, 0.72, 0.1, 0.85);
      const verdigrisMat = new THREE.MeshStandardMaterial({ color: 0x4f8a78, roughness: 0.52, metalness: 0.35 });
      bg.add(makeGroundedBox(33, 56, 39, 0, maxE, 8, bgMat, roofSlateMat));
      const bgCornice = new THREE.Mesh(new THREE.BoxGeometry(34.6, 1.8, 40.6), limestoneCreamMat);
      bgCornice.position.y = maxE + 54.8;
      const mansard = new THREE.Mesh(new THREE.BoxGeometry(28.5, 6.2, 34.0), verdigrisMat);
      mansard.position.y = maxE + 60.2;
      const signMat = new THREE.MeshStandardMaterial({
        map: makeSignTex('SIR FRANCIS DRAKE', '#2b1e1a', '#ffd27a', { w: 512, h: 96, font: 'bold 40px Georgia, serif' }),
        emissive: 0xff9e3c,
        emissiveIntensity: 0.55,
      });
      nightMaterials.push({ mat: signMat, max: 1.7 });
      const topSign = new THREE.Mesh(new THREE.BoxGeometry(20, 3.8, 0.9), signMat);
      topSign.position.set(0, maxE + 65.2, 16.5);
      bg.add(bgCornice, mansard, topSign);
      usqDistrict.add(bg);
    }

    // =========================================================================
    // 10J. GRAND HYATT SAN FRANCISCO (345 Stockton St — 36-Story Modernist Tower)
    // =========================================================================
    {
      const ghPt = latLonToXZ(37.78912, -122.40724);
      const { maxE } = uGetFootprintBounds(ghPt.x, ghPt.z, 27, 38);
      const gh = new THREE.Group();
      gh.name = 'GrandHyattSF';
      gh.position.set(ghPt.x, 0, ghPt.z);
      gh.rotation.y = USQ_ROT_Y;

      const ghMat = makeBoxFacadeMat(hyattGridPair, 3.0, 5.5, 0.54, 0.25, 0.9);
      gh.add(makeGroundedBox(27, 94, 38, 0, maxE, 8, ghMat, roofConcreteMat));
      const ghCrown = new THREE.Mesh(new THREE.BoxGeometry(28.2, 3.6, 39.2), graniteWarmGrayMat);
      ghCrown.position.y = maxE + 92.4;
      const ghMech = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 22), roofConcreteMat);
      ghMech.position.y = maxE + 98.4;
      gh.add(ghCrown, ghMech);
      usqDistrict.add(gh);
    }

    // =========================================================================
    // 10K. THE FAIRMONT SAN FRANCISCO (950 Mason St, atop Nob Hill — Full-Block Landmark!)
    //      1907 Beaux-Arts Main Building (Reid Bros / Julia Morgan) + 1961 24-Story Tower
    //      + Crown Room Glass Penthouse + Tonga Room Courtyard Garden
    // =========================================================================
    {
      const fmPt = latLonToXZ(37.79240, -122.41012);
      const { maxE } = uGetFootprintBounds(fmPt.x, fmPt.z, 112, 76);
      const fm = new THREE.Group();
      fm.name = 'FairmontSanFrancisco';
      fm.position.set(fmPt.x, 0, fmPt.z);
      fm.rotation.y = USQ_ROT_Y;

      const fmMainMat = makeBoxFacadeMat(fairmontMainPair, 4.5, 2.0, 0.70, 0.08, 0.85);
      const fmTowerMat = makeBoxFacadeMat(fairmontTowerPair, 3.0, 5.0, 0.42, 0.34, 0.95);
      const fmTerraceMat = new THREE.MeshStandardMaterial({ color: 0xb0a592, roughness: 0.86 });
      const fmRetainMat = new THREE.MeshStandardMaterial({ color: 0x8f8574, roughness: 0.90 });

      // Deep 18m rusticated granite retaining podium leveling the steep Nob Hill drop (Mason -> Powell)
      const podium = makeGroundedBox(112, 0.6, 76, 0, maxE, 18, fmRetainMat, fmTerraceMat);
      fm.add(podium);
      // Decorative stone balustrade perimeter wall along California (+z) & Powell (+x)
      const balS = new THREE.Mesh(new THREE.BoxGeometry(112.4, 2.0, 1.4), fmTerraceMat); balS.position.set(0, maxE + 1.4, 37.3);
      const balE = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 76.4), fmTerraceMat); balE.position.set(55.3, maxE + 1.4, 0);
      fm.add(balS, balE);

      // 1907 Historic Beaux-Arts U-shaped Main Building (distinct U-shaped wings + dark slate roofs + zero z-fighting!)
      const hBase = makeGroundedBox(97.6, 5.6, 47.6, 0.6, maxE, 4, limestoneCreamMat);
      hBase.position.set(-4, hBase.position.y, 13);
      fm.add(hBase);
      const hSouth = makeGroundedBox(96, 30, 17, 0.6, maxE, 4, fmMainMat, roofSlateMat);
      hSouth.position.set(-4, hSouth.position.y, 27.5);
      const hWest = makeGroundedBox(21, 30, 29, 0.6, maxE, 4, fmMainMat, roofSlateMat);
      hWest.position.set(-41.5, hWest.position.y, 4.5);
      const hEast = makeGroundedBox(21, 30, 29, 0.6, maxE, 4, fmMainMat, roofSlateMat);
      hEast.position.set(33.5, hEast.position.y, 4.5);
      const hSCorn = new THREE.Mesh(new THREE.BoxGeometry(97.8, 1.8, 18.8), marbleWhiteMat);
      hSCorn.position.set(-4, maxE + 29.4, 27.5);
      const hWCorn = new THREE.Mesh(new THREE.BoxGeometry(22.8, 1.8, 30.8), marbleWhiteMat);
      hWCorn.position.set(-41.5, maxE + 29.4, 4.5);
      const hECorn = new THREE.Mesh(new THREE.BoxGeometry(22.8, 1.8, 30.8), marbleWhiteMat);
      hECorn.position.set(33.5, maxE + 29.4, 4.5);
      fm.add(hSouth, hWest, hEast, hSCorn, hWCorn, hECorn);

      // Monumental Mason St Corinthian Colonnade Portico (-x face across from Huntington Park)
      const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.6, 26.0), marbleWhiteMat);
      porticoRoof.position.set(-53.8, maxE + 10.6, 13);
      fm.add(porticoRoof);
      for (const cz of [2, 7.5, 13, 18.5, 24]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 10.0, 10), marbleWhiteMat);
        col.position.set(-56.6, maxE + 5.6, cz);
        fm.add(col);
      }
      const fmSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 2.4, 18.0),
        new THREE.MeshStandardMaterial({
          map: makeSignTex('THE FAIRMONT', '#2a2622', '#f3d47f', { w: 512, h: 80, font: 'bold 42px Georgia, serif', border: '#c9a456' }),
          emissive: 0x3b301c,
          emissiveIntensity: 0.4,
        })
      );
      fmSign.position.set(-58.2, maxE + 12.2, 13);
      fm.add(fmSign);
      // 3 Classic Fairmont rooftop flagpoles
      for (const fz of [4, 13, 22]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 12, 5), steelMat);
        pole.position.set(-48, maxE + 37.8, fz);
        const flag = new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 2.2, 3.8),
          new THREE.MeshBasicMaterial({ color: fz === 13 ? 0xc8322a : 0x264d80 })
        );
        flag.position.set(-48, maxE + 42.2, fz + 2.0);
        fm.add(pole, flag);
      }

      // Tonga Room & Venetian Courtyard Garden (lawn parterre, turquoise reflecting pool & palms)
      const gardenLawn = new THREE.Mesh(new THREE.BoxGeometry(50, 0.4, 24), lawnMat);
      gardenLawn.position.set(-22, maxE + 0.85, -22);
      const tongaPool = new THREE.Mesh(
        new THREE.BoxGeometry(20, 0.52, 10),
        new THREE.MeshStandardMaterial({ color: 0x3b9ab8, roughness: 0.14, metalness: 0.42 })
      );
      tongaPool.position.set(-22, maxE + 0.92, -22);
      fm.add(gardenLawn, tongaPool);
      for (const [px, pz] of [[-38, -28], [-38, -16], [-6, -28], [-6, -16]]) {
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 9.5, 6), trunkMat);
        tr.position.set(px, maxE + 5.5, pz);
        const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), palmMat);
        cr.position.set(px, maxE + 10.6, pz);
        fm.add(tr, cr);
      }

      // 1961 24-Story Fairmont Tower (NE Powell/Sacramento corner, h = 78 m) + Crown Room Penthouse!
      const fTower = makeGroundedBox(36, 78, 28, 0.6, maxE, 6, fmTowerMat, roofConcreteMat);
      fTower.position.set(30, fTower.position.y, -21);
      fm.add(fTower);
      const crownGlowMat = new THREE.MeshStandardMaterial({
        color: 0xbfe2f2,
        emissive: 0xffd78a,
        emissiveIntensity: 0.45,
        roughness: 0.15,
      });
      nightMaterials.push({ mat: crownGlowMat, max: 1.7 });
      const crownRoom = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 5.2, 12), crownGlowMat);
      crownRoom.position.set(30, maxE + 81.2, -21);
      const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 12.2, 1.4, 12), roofConcreteMat);
      crownCap.position.set(30, maxE + 84.4, -21);
      // Exterior glass elevator shaft facing Powell St (+x)
      const fShaft = new THREE.Mesh(new THREE.BoxGeometry(2.4, 74, 3.0), darkBronzeMat);
      fShaft.position.set(48.4, maxE + 38, -21);
      fm.add(crownRoom, crownCap, fShaft);

      // Christmas golden colonnade uplight tree on Mason St terrace
      const fmXmas = new THREE.Group();
      fmXmas.position.copy(fm.position);
      fmXmas.rotation.copy(fm.rotation);
      const fmTree = new THREE.Mesh(
        new THREE.ConeGeometry(4.0, 12.0, 10),
        new THREE.MeshStandardMaterial({ color: 0x1e5c35, emissive: 0xd9a844, emissiveIntensity: 0.35 })
      );
      fmTree.position.set(-22, maxE + 6.8, -8);
      fmXmas.add(fmTree);
      usqXmas.add(fmXmas);

      usqDistrict.add(fm);
    }

    christmasProps.add(usqXmas);
    group.add(usqDistrict);
  }

  // 11. SAN FRANCISCO CITY HALL & CIVIC CENTER HISTORIC DISTRICT
  //     Monumental full-block 1915 Beaux-Arts City Hall + War Memorial Opera House + Veterans Building / War Memorial Court
  //     + Davies Symphony Hall + Bill Graham Civic Auditorium + Asian Art Museum (wHY Pavilion) + SF Main Library
  //     + Earl Warren Building (CA Supreme Court) + Civic Center Courthouse + Civic Center Plaza + Fulton St Mall + Van Ness BRT
  {
    const CIVIC_ROT_Y = 0.156;
    const { x, y, z } = byId('city-hall');
    const civicRoot = new THREE.Group();
    civicRoot.name = 'CivicCenterDistrictGroup';

    // Shared authentic Beaux-Arts Sierra White Granite PBR & helper textures
    const granitePBR = createSierraGraniteTexture();
    const baWinPBR = createBeauxArtsColonnadeTexture();
    const daviesGlassPBR = createDaviesCurvedGlassTexture();
    const pixelTilePBR = createCeramicPixelTexture();

    const chStoneBase = new THREE.MeshStandardMaterial({
      color: 0xe6e0d2,
      map: granitePBR.map,
      bumpMap: granitePBR.bumpMap,
      bumpScale: 0.22,
      roughness: 0.72,
      metalness: 0.04,
      emissive: 0xffdfb0,
      emissiveIntensity: 0.0,
    });
    cityHallFacadeMat = chStoneBase;
    nightMaterials.push({ mat: chStoneBase, max: 0.22 });

    const civicGraniteMat = new THREE.MeshStandardMaterial({
      color: 0xe2dcd0,
      map: granitePBR.map,
      bumpMap: granitePBR.bumpMap,
      bumpScale: 0.18,
      roughness: 0.74,
      metalness: 0.04,
      emissive: 0xffe4be,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: civicGraniteMat, max: 0.14 });

    const terracottaMat = new THREE.MeshStandardMaterial({
      color: 0xc8b9a0,
      map: granitePBR.map,
      bumpMap: granitePBR.bumpMap,
      bumpScale: 0.18,
      roughness: 0.78,
      metalness: 0.03,
      emissive: 0xffdca8,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: terracottaMat, max: 0.14 });

    const rusticatedBaseMat = new THREE.MeshStandardMaterial({
      color: 0xbcb5a8,
      map: granitePBR.map,
      bumpMap: granitePBR.bumpMap,
      bumpScale: 0.34,
      roughness: 0.84,
      metalness: 0.03,
    });

    const baWinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: baWinPBR.map,
      emissive: 0xffd288,
      emissiveMap: baWinPBR.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.42,
      metalness: 0.25,
    });
    nightMaterials.push({ mat: baWinMat, max: 0.95 });

    const chDrumMat = new THREE.MeshStandardMaterial({
      color: 0xe8e2d4,
      map: granitePBR.map,
      roughness: 0.66,
      metalness: 0.05,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    cityHallDrumMat = chDrumMat;
    nightMaterials.push({ mat: chDrumMat, max: 0.25 });

    const chDomeMat = new THREE.MeshStandardMaterial({
      color: 0x567f78,
      roughness: 0.40,
      metalness: 0.42,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    cityHallDomeMat = chDomeMat;
    nightMaterials.push({ mat: chDomeMat, max: 1.15 });

    const chLanternMat = new THREE.MeshStandardMaterial({
      color: 0xeee8d8,
      roughness: 0.46,
      metalness: 0.14,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    cityHallLanternMat = chLanternMat;
    nightMaterials.push({ mat: chLanternMat, max: 1.35 });

    const chSpireMat = new THREE.MeshStandardMaterial({
      color: 0xe6be4d,
      roughness: 0.24,
      metalness: 0.82,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
    });
    cityHallSpireMat = chSpireMat;
    nightMaterials.push({ mat: chSpireMat, max: 1.25 });

    // Alternating illuminated recessed colonnade bay materials (deep architectural glass by day, rich saturated holiday bays at night)
    // Keyed `${oldIdx}_${rainbowIdx}` so non-Pride themes keep the exact 2-color alternation while Pride shows 6 distinct bands
    for (const key of ['0_0', '1_1', '0_2', '1_3', '0_4', '1_5', '0_5']) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2b3238,
        roughness: 0.34,
        metalness: 0.12,
        emissive: 0xffdc96,
        emissiveIntensity: 0.0,
      });
      chBayMats.set(key, mat);
      nightMaterials.push({ mat, max: 1.35 });
    }

    const chArcadeMat = new THREE.MeshStandardMaterial({
      color: 0x2a2620,
      emissive: 0xffcc70,
      emissiveIntensity: 0.0,
      roughness: 0.36,
    });
    nightMaterials.push({ mat: chArcadeMat, max: 1.15 });

    const chCourtGlowMat = new THREE.MeshStandardMaterial({
      color: 0x6b5638,
      emissive: 0xd99038,
      emissiveIntensity: 0.0,
      roughness: 0.65,
    });
    nightMaterials.push({ mat: chCourtGlowMat, max: 0.78 });

    const goldRibMat = new THREE.MeshStandardMaterial({ color: 0xe6be4d, roughness: 0.24, metalness: 0.88 });
    const slateRoofMat = new THREE.MeshStandardMaterial({ color: 0x62665f, roughness: 0.78, metalness: 0.05 });
    const bronzeRoofMat = new THREE.MeshStandardMaterial({ color: 0x43484c, roughness: 0.50, metalness: 0.32 });
    const granitePlinthMat = new THREE.MeshStandardMaterial({ color: 0x9b958b, roughness: 0.84 });
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x5c914b, roughness: 0.90 });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x356134, roughness: 0.88 });
    const sycTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6a5c4e, roughness: 0.92 });
    const sycLeafMat = new THREE.MeshStandardMaterial({ color: 0x4d8242, roughness: 0.85 });
    const ironLampMat = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.48, metalness: 0.55 });
    const lampGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xfff6de,
      emissive: 0xffe096,
      emissiveIntensity: 0.25,
      roughness: 0.22,
    });
    nightMaterials.push({ mat: lampGlobeMat, max: 1.85 });
    const flagpoleMat = new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.32, metalness: 0.72 });
    const skylightGlassMat = new THREE.MeshStandardMaterial({
      color: 0x89b4cc,
      roughness: 0.16,
      metalness: 0.48,
      transparent: true,
      opacity: 0.82,
      emissive: 0xffe6b0,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: skylightGlassMat, max: 0.65 });
    const dummy = new THREE.Object3D();

    const makeLamp = (lx, ly, lz, height = 6.8) => {
      const lg = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, height, 6), ironLampMat);
      pole.position.y = height / 2;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.42, 7, 7), lampGlobeMat);
      globe.position.y = height + 0.35;
      lg.add(pole, globe);
      lg.position.set(lx, ly, lz);
      return lg;
    };

    const makePollardedTree = (tx, ty, tz, crownSize = 3.6, trunkH = 4.6) => {
      const tg = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, trunkH, 6), sycTrunkMat);
      tr.position.y = trunkH / 2;
      const cn = new THREE.Mesh(new THREE.BoxGeometry(crownSize, crownSize * 0.78, crownSize), sycLeafMat);
      cn.position.y = trunkH + crownSize * 0.35;
      cn.castShadow = true;
      tg.add(tr, cn);
      tg.position.set(tx, ty, tz);
      return tg;
    };

    const civicCos = Math.cos(CIVIC_ROT_Y);
    const civicSin = Math.sin(CIVIC_ROT_Y);
    const localToWorldXZ = (ox, oz, lx, lz) => [
      ox + lx * civicCos + lz * civicSin,
      oz - lx * civicSin + lz * civicCos,
    ];
    const getFootprintMaxElev = (cx, cz, w, d) => {
      let mx = Math.max(1.0, getElevation(cx, cz));
      for (const sx of [-w * 0.5, 0, w * 0.5]) {
        for (const sz of [-d * 0.5, 0, d * 0.5]) {
          const [wx, wz] = localToWorldXZ(cx, cz, sx, sz);
          const e = getElevation(wx, wz);
          if (e > mx) mx = e;
        }
      }
      return mx;
    };
    const createDrapedSurfaceMesh = (cx, cz, w, d, lift, segsX, segsZ, mat) => {
      const verts = [];
      const uvs = [];
      const indices = [];
      for (let iz = 0; iz <= segsZ; iz++) {
        const vz = iz / segsZ;
        const lz = -d * 0.5 + vz * d;
        for (let ix = 0; ix <= segsX; ix++) {
          const vx = ix / segsX;
          const lx = -w * 0.5 + vx * w;
          const [wx, wz] = localToWorldXZ(cx, cz, lx, lz);
          const wy = Math.max(0.85, getElevation(wx, wz)) + lift;
          verts.push(wx, wy, wz);
          uvs.push(vx, vz);
        }
      }
      const row = segsX + 1;
      for (let iz = 0; iz < segsZ; iz++) {
        for (let ix = 0; ix < segsX; ix++) {
          const a = iz * row + ix;
          const b = a + 1;
          const c = a + row;
          const dd = c + 1;
          indices.push(a, c, b, b, c, dd);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      return mesh;
    };

    // =========================================================================
    // 11A. SAN FRANCISCO CITY HALL (Full-Block 86 × 118 m Monumental Rebuild)
    // =========================================================================
    const chBaseY = getFootprintMaxElev(x, z, 96, 128);
    const ch = new THREE.Group();
    ch.name = 'SFCityHallHero';
    ch.position.set(x, chBaseY, z);
    ch.rotation.y = CIVIC_ROT_Y;

    // Terrain-draped full-block lawn apron (106 × 154 m => 5+ m clear of Van Ness curb!)
    const chLawnApron = createDrapedSurfaceMesh(x, z, 106, 154, 0.28, 12, 16, lawnMat);
    civicRoot.add(chLawnApron);

    // Deep granite foundation plinth & apron extending cleanly below downhill slope (zero sunk facades!)
    const chPlinthWalk = new THREE.Mesh(new THREE.BoxGeometry(96, 6.2, 132), granitePlinthMat);
    chPlinthWalk.position.y = -2.75;
    chPlinthWalk.receiveShadow = true;
    const chPlinth = new THREE.Mesh(new THREE.BoxGeometry(90, 6.6, 124), granitePlinthMat);
    chPlinth.position.y = -1.1;
    chPlinth.receiveShadow = true;
    ch.add(chPlinthWalk, chPlinth);

    // Clipped perimeter hedges draped strictly to world elevation around all 4 edges
    for (const [hx, hz, hw, hd] of [
      [-51.5, -45, 2.0, 52], [-51.5, 45, 2.0, 52],
      [51.5, -45, 2.0, 52], [51.5, 45, 2.0, 52],
      [0, -75, 102, 2.0], [0, 75, 102, 2.0],
    ]) {
      const [hwx, hwz] = localToWorldXZ(x, z, hx, hz);
      const hy = Math.max(0.85, getElevation(hwx, hwz)) + 0.95 - chBaseY;
      const hg = new THREE.Mesh(new THREE.BoxGeometry(hw, 1.8, hd), hedgeMat);
      hg.position.set(hx, hy, hz);
      ch.add(hg);
    }

    // Broad stepped granite staircases on East (Polk St) & West (Van Ness Ave)
    for (const sx of [-48.2, 48.2]) {
      const sSign = sx > 0 ? 1 : -1;
      for (let st = 0; st < 3; st++) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 38 + (2 - st) * 2.2), granitePlinthMat);
        stair.position.set(sx + sSign * (2 - st) * 1.6, -1.0 + st * 0.62, 0);
        ch.add(stair);
      }
    }

    // Historic perimeter globe lampposts seated strictly at local terrain elevation
    for (const lx of [-50.5, 50.5]) {
      for (const lz of [-62, -26, 26, 62]) {
        const [lwx, lwz] = localToWorldXZ(x, z, lx, lz);
        ch.add(makeLamp(lx, Math.max(0.85, getElevation(lwx, lwz)) + 0.3 - chBaseY, lz, 7.2));
      }
    }
    for (const lx of [-28, 28]) {
      for (const lz of [-72, 72]) {
        const [lwx, lwz] = localToWorldXZ(x, z, lx, lz);
        ch.add(makeLamp(lx, Math.max(0.85, getElevation(lwx, lwz)) + 0.3 - chBaseY, lz, 7.2));
      }
    }

    // Rusticated ground base (7.5 m) + main Beaux-Arts palace body (86 × 118 m)
    const chRustBase = new THREE.Mesh(new THREE.BoxGeometry(87.2, 7.6, 119.2), rusticatedBaseMat);
    chRustBase.position.y = 5.9;
    chRustBase.castShadow = true;
    chRustBase.receiveShadow = true;
    const chBody = new THREE.Mesh(new THREE.BoxGeometry(86, 18.2, 118), chStoneBase);
    chBody.position.y = 18.4;
    chBody.castShadow = true;
    chBody.receiveShadow = true;
    ch.add(chRustBase, chBody);

    // Entablature bands, dentil cornice & roof balustrade
    const beltCourse = new THREE.Mesh(new THREE.BoxGeometry(88.6, 1.3, 120.6), chStoneBase);
    beltCourse.position.y = 9.9;
    const corniceLower = new THREE.Mesh(new THREE.BoxGeometry(89.8, 1.2, 121.8), chStoneBase);
    corniceLower.position.y = 27.6;
    const corniceTop = new THREE.Mesh(new THREE.BoxGeometry(91.6, 1.7, 123.6), chStoneBase);
    corniceTop.position.y = 29.0;
    const balustrade = new THREE.Mesh(new THREE.BoxGeometry(89.4, 1.5, 121.4), chStoneBase);
    balustrade.position.y = 30.6;
    ch.add(beltCourse, corniceLower, corniceTop, balustrade);

    // 4 Projecting Classical Corner Pavilions (with pilasters & cornice caps)
    for (const cx of [-39.6, 39.6]) {
      for (const cz of [-55.6, 55.6]) {
        const pav = new THREE.Mesh(new THREE.BoxGeometry(10.0, 26.8, 10.6), chStoneBase);
        pav.position.set(cx, 15.8, cz);
        pav.castShadow = true;
        const pCap = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.6, 12.0), chStoneBase);
        pCap.position.set(cx, 29.2, cz);
        ch.add(pav, pCap);
      }
    }

    // Upper and lower windows with a stone panel between them, and a bar down the middle
    const addWindowBars = (parent, px, py, pz, w, h, alongZ) => {
      for (const [bw, bh, dy] of [[w, 1.5, h * 0.14], [0.32, h, 0], [w, 0.3, -h * 0.2]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(alongZ ? 0.24 : bw, bh, alongZ ? bw : 0.24), chStoneBase);
        bar.position.set(px, py + dy, pz);
        parent.add(bar);
      }
    };

    // East (Polk St) & West (Van Ness Ave): 8 deep recessed wing bays + 3 central portico bays behind freestanding fluted Corinthian columns
    const wingBaySpec = [
      [-48.0, '0_0'], [-40.8, '1_1'], [-33.6, '1_1'], [-26.4, '0_2'],
      [26.4, '0_4'], [33.6, '1_5'], [40.8, '1_5'], [48.0, '0_5'],
    ];
    const centerBaySpec = [[-8.6, '1_3'], [0, '0_4'], [8.6, '1_5']];
    for (const side of [-1, 1]) {
      for (const [wz, matKey] of wingBaySpec) {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.9, 13.8, 4.8), chBayMats.get(matKey));
        bay.position.set(side * 43.2, 18.0, wz);
        const groundArch = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.6, 3.6), chArcadeMat);
        groundArch.position.set(side * 43.7, 5.4, wz);
        const dormer = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 2.6), chArcadeMat);
        dormer.position.set(side * 43.3, 26.4, wz);
        ch.add(bay, groundArch, dormer);
        addWindowBars(ch, side * 43.72, 18.0, wz, 4.8, 13.8, true);
        // Freestanding paired Corinthian columns flanking each recessed bay
        for (const off of [-3.0, 3.0]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.64, 15.8, 8), chStoneBase);
          col.position.set(side * 44.3, 18.2, wz + off);
          col.castShadow = true;
          ch.add(col);
        }
      }
      for (const [wz, matKey] of centerBaySpec) {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.9, 14.8, 5.8), chBayMats.get(matKey));
        bay.position.set(side * 43.4, 18.4, wz);
        const portal = new THREE.Mesh(createArchGeometry(5.0, 6.8, 1.0), chArcadeMat);
        portal.rotation.y = Math.PI / 2;
        portal.position.set(side * 43.8 - 0.5, 2.3, wz);
        ch.add(bay, portal);
        addWindowBars(ch, side * 43.92, 18.4, wz, 5.8, 14.8, true);
      }
    }

    // North (McAllister) & South (Grove) end facades: 5 recessed bays framed by paired freestanding columns
    const nsBays = [[-25, '0_0'], [-12.5, '1_1'], [0, '0_2'], [12.5, '1_3'], [25, '0_4']];
    for (const sideZ of [-1, 1]) {
      for (const [wx, matKey] of nsBays) {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(7.2, 13.8, 0.9), chBayMats.get(matKey));
        bay.position.set(wx, 18.0, sideZ * 59.2);
        const gWin = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.4, 0.9), chArcadeMat);
        gWin.position.set(wx, 5.4, sideZ * 59.7);
        ch.add(bay, gWin);
        addWindowBars(ch, wx, 18.0, sideZ * 59.72, 7.2, 13.8, false);
        for (const off of [-4.6, 4.6]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.64, 15.8, 8), chStoneBase);
          col.position.set(wx + off, 18.2, sideZ * 60.3);
          ch.add(col);
        }
      }
    }

    // Projecting East (Polk) & West (Van Ness) Monumental 4-Column Corinthian Temple Porticoes + Pediments
    const pedGeo = new THREE.CylinderGeometry(20, 20, 9.2, 3);
    pedGeo.rotateY(Math.PI / 2);
    pedGeo.rotateZ(Math.PI / 2);
    pedGeo.scale(1.0, 0.40, 1.0);
    for (const side of [-1, 1]) {
      const porticoBase = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.2, 39), granitePlinthMat);
      porticoBase.position.set(side * 46.2, 2.6, 0);
      const entablature = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.6, 39), chStoneBase);
      entablature.position.set(side * 46.2, 27.6, 0);
      const pediment = new THREE.Mesh(pedGeo, chStoneBase);
      pediment.position.set(side * 46.2, 31.75, 0);
      // Bronze/gold allegorical relief crest centered on each tympanum
      const relief = new THREE.Mesh(new THREE.CircleGeometry(2.6, 12), granitePlinthMat);
      relief.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      relief.position.set(side * 50.9, 31.2, 0);
      ch.add(porticoBase, entablature, pediment, relief);
      for (const cz of [-13.2, -4.4, 4.4, 13.2]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.04, 23.0, 12), chStoneBase);
        col.position.set(side * 48.8, 15.2, cz);
        col.castShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.4), chStoneBase);
        cap.position.set(side * 48.8, 26.2, cz);
        ch.add(col, cap);
      }
    }
    // 3 Polk St ceremonial flagpoles
    for (const fz of [-11, 0, 11]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 11.5, 6), flagpoleMat);
      pole.position.set(47.2, 37.2, fz);
      ch.add(pole);
    }

    // Perimeter Mansard Slate Roof Wings leaving TWO sunken warm-gold Light Courts
    for (const [rx, rz, rw, rd] of [
      [-28.5, 0, 24, 112],
      [28.5, 0, 24, 112],
      [0, -51, 36, 14],
      [0, 51, 36, 14],
      [0, 0, 40, 38],
    ]) {
      const mWing = new THREE.Mesh(new THREE.BoxGeometry(rw, 4.8, rd), slateRoofMat);
      mWing.position.set(rx, 31.8, rz);
      ch.add(mWing);
    }
    for (const cz of [-31.5, 31.5]) {
      const wellFloor = new THREE.Mesh(new THREE.BoxGeometry(31.5, 0.6, 23.5), chCourtGlowMat);
      wellFloor.position.set(0, 29.4, cz);
      const wallN = new THREE.Mesh(new THREE.BoxGeometry(31.5, 4.2, 0.6), chCourtGlowMat); wallN.position.set(0, 31.2, cz - 11.5);
      const wallS = wallN.clone(); wallS.position.set(0, 31.2, cz + 11.5);
      const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 23.5), chCourtGlowMat); wallE.position.set(15.5, 31.2, cz);
      const wallW = wallE.clone(); wallW.position.set(-15.5, 31.2, cz);
      ch.add(wellFloor, wallN, wallS, wallE, wallW);
    }

    // Stepped Rotunda Podium + 4 Corner Classical Urn Pavilions
    const rotBase = new THREE.Mesh(new THREE.BoxGeometry(42, 11.5, 42), chStoneBase);
    rotBase.position.y = 35.8;
    rotBase.castShadow = true;
    ch.add(rotBase);
    for (const ux of [-19.5, 19.5]) {
      for (const uz of [-19.5, 19.5]) {
        const urnBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.0, 4.2), chStoneBase);
        urnBase.position.set(ux, 43.2, uz);
        const urnTop = new THREE.Mesh(new THREE.SphereGeometry(1.35, 8, 8), goldRibMat);
        urnTop.position.set(ux, 46.2, uz);
        ch.add(urnBase, urnTop);
      }
    }

    // Tall Les Invalides-style Peristyle Drum with 16 Paired Corinthian Columns (32 columns!)
    const drumLower = new THREE.Mesh(new THREE.CylinderGeometry(18.6, 19.6, 5.4, 32), chDrumMat);
    drumLower.position.y = 43.8;
    const drumCore = new THREE.Mesh(new THREE.CylinderGeometry(16.0, 16.2, 20.5, 32), chDrumMat);
    drumCore.position.y = 56.2;
    drumCore.castShadow = true;
    const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(19.2, 18.0, 3.0, 32), chDrumMat);
    drumCap.position.y = 67.2;
    const oculusBand = new THREE.Mesh(new THREE.CylinderGeometry(17.6, 18.4, 3.2, 32), chDrumMat);
    oculusBand.position.y = 69.8;
    ch.add(drumLower, drumCore, drumCap, oculusBand);

    const drumColInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.56, 19.4, 8), chDrumMat, 32);
    let colIdx = 0;
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      for (const pOff of [-0.045, 0.045]) {
        const ca = ang + pOff;
        dummy.position.set(Math.cos(ca) * 18.0, 56.0, Math.sin(ca) * 18.0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        drumColInst.setMatrixAt(colIdx++, dummy.matrix);
      }
      const midAng = ((i + 0.5) / 16) * Math.PI * 2;
      const bay = new THREE.Mesh(new THREE.BoxGeometry(1.1, 13.4, 4.3), chBayMats.get(`${i % 2}_${i % 6}`));
      bay.position.set(Math.cos(midAng) * 16.45, 55.6, Math.sin(midAng) * 16.45);
      bay.rotation.y = -midAng;
      // Circular gilded attic oculus + scroll bracket
      const oculus = new THREE.Mesh(new THREE.CircleGeometry(1.0, 12), goldRibMat);
      oculus.position.set(Math.cos(midAng) * 18.2, 69.8, Math.sin(midAng) * 18.2);
      oculus.rotation.y = Math.PI / 2 - midAng;
      ch.add(bay, oculus);
    }
    ch.add(drumColInst);

    // Tall Elliptical Baroque Ribbed Dome with 16 Gilded Ribs, Garland Belt & Oval Dormers
    const domeGeo = new THREE.SphereGeometry(16.6, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeo.scale(1.0, 1.28, 1.0);
    const domeMesh = new THREE.Mesh(domeGeo, chDomeMat);
    domeMesh.position.y = 70.6;
    domeMesh.castShadow = true;
    ch.add(domeMesh);

    const garlandBelt = new THREE.Mesh(new THREE.TorusGeometry(16.8, 0.35, 6, 36), goldRibMat);
    garlandBelt.rotation.x = Math.PI / 2;
    garlandBelt.position.y = 73.2;
    ch.add(garlandBelt);

    for (let r = 0; r < 16; r++) {
      const ang = (r / 16) * Math.PI * 2;
      const ribGeo = new THREE.TorusGeometry(16.85, 0.32, 6, 20, Math.PI / 2);
      ribGeo.scale(1.0, 1.28, 1.0);
      const rib = new THREE.Mesh(ribGeo, goldRibMat);
      rib.position.y = 70.6;
      rib.rotation.y = ang;
      ch.add(rib);
    }
    for (let d = 0; d < 8; d++) {
      const ang = ((d + 0.5) / 8) * Math.PI * 2;
      const med = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), goldRibMat);
      med.scale.set(0.45, 1.25, 0.9);
      med.position.set(Math.cos(ang) * 15.8, 76.2, Math.sin(ang) * 15.8);
      med.rotation.y = -ang;
      ch.add(med);
    }

    // Columned Gilded Lantern Cupola + Golden Orb & Spire Finial
    const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.0, 2.6, 16), goldRibMat);
    lanternBase.position.y = 91.2;
    const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 5.4, 16), chLanternMat);
    lanternCore.position.y = 94.8;
    const lanternColInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.22, 5.2, 6), goldRibMat, 8);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      dummy.position.set(Math.cos(ang) * 3.4, 94.8, Math.sin(ang) * 3.4);
      dummy.updateMatrix();
      lanternColInst.setMatrixAt(i, dummy.matrix);
    }
    const lanternCap = new THREE.Mesh(new THREE.SphereGeometry(3.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), chSpireMat);
    lanternCap.position.y = 97.4;
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), goldRibMat);
    finialOrb.position.y = 100.8;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4.8, 8), chSpireMat);
    finial.position.y = 103.5;
    ch.add(lanternBase, lanternCore, lanternColInst, lanternCap, finialOrb, finial);

    // Subtle green roof-parapet wash strips in Christmas mode
    const chXmas = new THREE.Group();
    chXmas.position.copy(ch.position);
    chXmas.rotation.copy(ch.rotation);
    const chRoofWashMat = new THREE.MeshBasicMaterial({ color: 0x16a84c, transparent: true, opacity: 0.62 });
    for (const [wx, wz, ww, wd] of [[-32, 0, 12, 108], [32, 0, 12, 108]]) {
      const wash = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.28, wd), chRoofWashMat);
      wash.position.set(wx, 34.4, wz);
      chXmas.add(wash);
    }
    christmasProps.add(chXmas);
    civicRoot.add(ch);

    // =========================================================================
    // 11B. WAR MEMORIAL OPERA HOUSE (1932 Arthur Brown Jr. Beaux-Arts Twin)
    // =========================================================================
    {
      const opPt = latLonToXZ(37.77851, -122.42093);
      const op = new THREE.Group();
      op.name = 'WarMemorialOperaHouse';
      op.position.set(opPt.x, getFootprintMaxElev(opPt.x, opPt.z, 102, 72), opPt.z);
      op.rotation.y = CIVIC_ROT_Y;

      const opPlinth = new THREE.Mesh(new THREE.BoxGeometry(102, 6.2, 72), granitePlinthMat);
      opPlinth.position.y = -1.7;
      opPlinth.receiveShadow = true;
      const opBase = new THREE.Mesh(new THREE.BoxGeometry(96, 8.6, 66), rusticatedBaseMat);
      opBase.position.y = 5.4;
      opBase.castShadow = true;
      const opBody = new THREE.Mesh(new THREE.BoxGeometry(94, 17.5, 64), terracottaMat);
      opBody.position.y = 18.2;
      opBody.castShadow = true;
      opBody.receiveShadow = true;
      const opCornice = new THREE.Mesh(new THREE.BoxGeometry(98, 2.0, 68), civicGraniteMat);
      opCornice.position.y = 27.6;
      const opBalus = new THREE.Mesh(new THREE.BoxGeometry(96, 1.6, 66), civicGraniteMat);
      opBalus.position.y = 29.2;
      const opMansard = new THREE.Mesh(new THREE.BoxGeometry(88, 3.8, 56), slateRoofMat);
      opMansard.position.y = 31.6;
      // Tall stepped terracotta stagehouse / fly-tower on the west rear side
      const flyTower = new THREE.Mesh(new THREE.BoxGeometry(34, 18.0, 42), terracottaMat);
      flyTower.position.set(-22, 38.0, 0);
      flyTower.castShadow = true;
      const flyCap = new THREE.Mesh(new THREE.BoxGeometry(36, 1.6, 44), civicGraniteMat);
      flyCap.position.set(-22, 47.4, 0);
      const flyRoof = new THREE.Mesh(new THREE.BoxGeometry(32, 1.4, 40), bronzeRoofMat);
      flyRoof.position.set(-22, 48.6, 0);
      op.add(opPlinth, opBase, opBody, opCornice, opBalus, opMansard, flyTower, flyCap, flyRoof);

      // East Van Ness grand entrance: 5-arch rusticated ground arcade + 8-bay Doric colonnade loggia
      for (let i = -2; i <= 2; i++) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 6.0), chArcadeMat);
        arch.position.set(48.1, 4.8, i * 10.5);
        op.add(arch);
      }
      const loggiaBack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 12.6, 52), baWinMat);
      loggiaBack.position.set(47.2, 17.6, 0);
      op.add(loggiaBack);
      for (let i = 0; i < 8; i++) {
        const lz = -24.5 + i * 7.0;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 15.2, 10), civicGraniteMat);
        col.position.set(48.8, 17.8, lz);
        col.castShadow = true;
        op.add(col);
      }
      // North (Court) & South (Grove) rhythmic classical windows
      for (const sz of [-1, 1]) {
        const sideWin = new THREE.Mesh(new THREE.BoxGeometry(82, 12.0, 0.9), baWinMat);
        sideWin.position.set(2, 17.8, sz * 32.3);
        op.add(sideWin);
        for (let lx = -36; lx <= 38; lx += 10.5) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(1.4, 16.0, 1.3), civicGraniteMat);
          pil.position.set(lx, 18.0, sz * 32.6);
          op.add(pil);
        }
      }
      op.add(makeLamp(52, 0.5, -24, 6.8), makeLamp(52, 0.5, 24, 6.8));
      civicRoot.add(op);
    }

    // =========================================================================
    // 11C. WAR MEMORIAL VETERANS BUILDING / HERBST THEATRE + WAR MEMORIAL COURT
    // =========================================================================
    {
      const vetPt = latLonToXZ(37.77948, -122.42103);
      const vet = new THREE.Group();
      vet.name = 'WarMemorialVeteransBldg';
      vet.position.set(vetPt.x, getFootprintMaxElev(vetPt.x, vetPt.z, 84, 64), vetPt.z);
      vet.rotation.y = CIVIC_ROT_Y;

      const vetPlinth = new THREE.Mesh(new THREE.BoxGeometry(84, 6.2, 64), granitePlinthMat);
      vetPlinth.position.y = -1.8;
      const vetBase = new THREE.Mesh(new THREE.BoxGeometry(78, 8.2, 60), rusticatedBaseMat);
      vetBase.position.y = 5.2;
      vetBase.castShadow = true;
      const vetBody = new THREE.Mesh(new THREE.BoxGeometry(76, 16.4, 58), terracottaMat);
      vetBody.position.y = 17.4;
      vetBody.castShadow = true;
      vetBody.receiveShadow = true;
      const vetCornice = new THREE.Mesh(new THREE.BoxGeometry(80, 1.8, 62), civicGraniteMat);
      vetCornice.position.y = 26.2;
      const vetBalus = new THREE.Mesh(new THREE.BoxGeometry(78, 1.4, 60), civicGraniteMat);
      vetBalus.position.y = 27.6;
      const vetRoof = new THREE.Mesh(new THREE.BoxGeometry(70, 3.2, 50), slateRoofMat);
      vetRoof.position.y = 29.6;
      const vetSky = new THREE.Mesh(new THREE.BoxGeometry(36, 1.2, 22), skylightGlassMat);
      vetSky.position.y = 31.4;
      vet.add(vetPlinth, vetBase, vetBody, vetCornice, vetBalus, vetRoof, vetSky);

      // East Van Ness entrance arcade + twin-order Doric colonnade loggia
      for (let i = -2; i <= 2; i++) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(1.0, 5.8, 5.4), chArcadeMat);
        arch.position.set(39.1, 4.6, i * 9.5);
        vet.add(arch);
      }
      const vLogBack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 11.8, 46), baWinMat);
      vLogBack.position.set(38.2, 17.0, 0);
      vet.add(vLogBack);
      for (let i = 0; i < 8; i++) {
        const lz = -22 + i * 6.28;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.78, 14.4, 10), civicGraniteMat);
        col.position.set(39.7, 17.2, lz);
        vet.add(col);
      }
      for (const sz of [-1, 1]) {
        const sideWin = new THREE.Mesh(new THREE.BoxGeometry(64, 11.2, 0.9), baWinMat);
        sideWin.position.set(0, 17.2, sz * 29.3);
        vet.add(sideWin);
        for (let lx = -28; lx <= 28; lx += 9.3) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(1.3, 15.0, 1.2), civicGraniteMat);
          pil.position.set(lx, 17.4, sz * 29.6);
          vet.add(pil);
        }
      }
      civicRoot.add(vet);

      // Formal symmetrical War Memorial Court draped cleanly between Opera House & Veterans Bldg
      const wcPt = latLonToXZ(37.77898, -122.42098);
      const wc = new THREE.Group();
      wc.name = 'WarMemorialCourt';
      wc.add(createDrapedSurfaceMesh(wcPt.x, wcPt.z, 86, 42, 0.28, 10, 6, granitePlinthMat));
      for (const lz of [-11, 11]) {
        const [lwx, lwz] = localToWorldXZ(wcPt.x, wcPt.z, 0, lz);
        wc.add(createDrapedSurfaceMesh(lwx, lwz, 70, 13, 0.34, 8, 3, lawnMat));
        const hOff = lz + (lz > 0 ? 6.5 : -6.5);
        const [hwx, hwz] = localToWorldXZ(wcPt.x, wcPt.z, 0, hOff);
        const h1 = new THREE.Mesh(new THREE.BoxGeometry(70, 1.3, 1.2), hedgeMat);
        h1.position.set(hwx, Math.max(0.85, getElevation(hwx, hwz)) + 0.9, hwz);
        h1.rotation.y = CIVIC_ROT_Y;
        wc.add(h1);
      }
      for (const tx of [-26, -10, 10, 26]) {
        for (const tz of [-11, 11]) {
          const [twx, twz] = localToWorldXZ(wcPt.x, wcPt.z, tx, tz);
          wc.add(makePollardedTree(twx, Math.max(0.85, getElevation(twx, twz)) + 0.34, twz, 3.0, 4.0));
        }
      }
      for (const lz of [-6, 6]) {
        const [lwx, lwz] = localToWorldXZ(wcPt.x, wcPt.z, 36, lz);
        wc.add(makeLamp(lwx, Math.max(0.85, getElevation(lwx, lwz)) + 0.3, lwz, 6.2));
      }
      civicRoot.add(wc);
    }

    // =========================================================================
    // 11D. LOUISE M. DAVIES SYMPHONY HALL (1980 SOM Contextual Modernism)
    // =========================================================================
    {
      const davPt = latLonToXZ(37.77751, -122.42066);
      const dav = new THREE.Group();
      dav.name = 'DaviesSymphonyHall';
      dav.position.set(davPt.x, getFootprintMaxElev(davPt.x, davPt.z, 102, 76), davPt.z);
      dav.rotation.y = CIVIC_ROT_Y;

      const davGlassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: daviesGlassPBR.map,
        emissive: 0xffd27e,
        emissiveMap: daviesGlassPBR.emissiveMap,
        emissiveIntensity: 0.0,
        roughness: 0.18,
        metalness: 0.62,
      });
      nightMaterials.push({ mat: davGlassMat, max: 1.35 });

      const davConcreteMat = new THREE.MeshStandardMaterial({
        color: 0xdcd3c2,
        map: granitePBR.map,
        roughness: 0.72,
        metalness: 0.06,
      });

      const davPlinth = new THREE.Mesh(new THREE.BoxGeometry(102, 6.0, 76), granitePlinthMat);
      davPlinth.position.y = -1.8;
      davPlinth.receiveShadow = true;
      // Main horizontally scored precast granite auditorium shell
      const davCore = new THREE.Mesh(new THREE.BoxGeometry(92, 26.0, 62), davConcreteMat);
      davCore.position.set(-6, 14.0, 2);
      davCore.castShadow = true;
      davCore.receiveShadow = true;
      // Sweeping curved glass curtain-wall corner lobby rotunda wrapping Van Ness (E) & Grove St (N)
      const lobbyCurve = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 22.5, 28, 1, false, 0, Math.PI * 1.1), davGlassMat);
      lobbyCurve.rotation.y = Math.PI * 0.05;
      lobbyCurve.position.set(22, 12.2, -5);
      lobbyCurve.castShadow = true;
      const lobbyCap = new THREE.Mesh(new THREE.CylinderGeometry(29.2, 29.0, 2.0, 28, 1, false, 0, Math.PI * 1.1), davConcreteMat);
      lobbyCap.rotation.y = Math.PI * 0.05;
      lobbyCap.position.set(22, 24.4, -5);
      // Glowing interior balcony rings visible around curved lobby
      const lobbyBalcony1 = new THREE.Mesh(new THREE.CylinderGeometry(26.6, 26.6, 1.0, 24, 1, false, 0, Math.PI * 1.05), chArcadeMat);
      lobbyBalcony1.rotation.y = Math.PI * 0.05;
      lobbyBalcony1.position.set(22, 10.2, -5);
      const lobbyBalcony2 = lobbyBalcony1.clone();
      lobbyBalcony2.position.y = 16.5;
      // Distinctive stepped dark-bronze mansard fly-roof echoing Beaux-Arts Civic Center roofline
      const davMansard1 = new THREE.Mesh(new THREE.BoxGeometry(84, 7.5, 52), bronzeRoofMat);
      davMansard1.position.set(-8, 30.2, 2);
      davMansard1.castShadow = true;
      const davMansard2 = new THREE.Mesh(new THREE.BoxGeometry(58, 9.0, 38), bronzeRoofMat);
      davMansard2.position.set(-14, 38.0, 4);
      davMansard2.castShadow = true;
      // Modern Grove St entrance canopy & horizontal score ribs
      const groveCanopy = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 8.5), bronzeRoofMat);
      groveCanopy.position.set(16, 6.2, -31.5);
      dav.add(davPlinth, davCore, lobbyCurve, lobbyCap, lobbyBalcony1, lobbyBalcony2, davMansard1, davMansard2, groveCanopy);
      civicRoot.add(dav);
    }

    // =========================================================================
    // 11E. BILL GRAHAM CIVIC AUDITORIUM (1915 7-Arch Beaux-Arts Palace)
    // =========================================================================
    {
      const bgPt = latLonToXZ(37.77794, -122.41733);
      const bg = new THREE.Group();
      bg.name = 'BillGrahamCivicAuditorium';
      bg.position.set(bgPt.x, getFootprintMaxElev(bgPt.x, bgPt.z, 126, 78), bgPt.z);
      bg.rotation.y = CIVIC_ROT_Y;

      const bgPlinth = new THREE.Mesh(new THREE.BoxGeometry(126, 6.2, 78), granitePlinthMat);
      bgPlinth.position.y = -1.8;
      bgPlinth.receiveShadow = true;
      const bgBase = new THREE.Mesh(new THREE.BoxGeometry(120, 8.6, 72), rusticatedBaseMat);
      bgBase.position.y = 5.4;
      bgBase.castShadow = true;
      const bgBody = new THREE.Mesh(new THREE.BoxGeometry(118, 17.6, 70), civicGraniteMat);
      bgBody.position.y = 18.2;
      bgBody.castShadow = true;
      bgBody.receiveShadow = true;
      const bgFrieze = new THREE.Mesh(new THREE.BoxGeometry(122, 2.4, 74), civicGraniteMat);
      bgFrieze.position.y = 27.6;
      const bgBalus = new THREE.Mesh(new THREE.BoxGeometry(120, 1.8, 72), civicGraniteMat);
      bgBalus.position.y = 29.6;
      // Monumental stepped hipped roof + central skylight clerestory monitor
      const bgRoof1 = new THREE.Mesh(new THREE.BoxGeometry(108, 4.2, 62), slateRoofMat);
      bgRoof1.position.y = 32.0;
      const bgMonitor = new THREE.Mesh(new THREE.BoxGeometry(72, 4.8, 34), skylightGlassMat);
      bgMonitor.position.y = 35.6;
      const bgMonitorCap = new THREE.Mesh(new THREE.BoxGeometry(76, 1.4, 38), slateRoofMat);
      bgMonitorCap.position.y = 38.4;
      bg.add(bgPlinth, bgBase, bgBody, bgFrieze, bgBalus, bgRoof1, bgMonitor, bgMonitorCap);

      // Iconic North (Grove St) 7-arch colonnaded facade facing Civic Center Plaza
      for (let i = -3; i <= 3; i++) {
        const ax = i * 12.6;
        const archPortal = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.4, 1.1), chArcadeMat);
        archPortal.position.set(ax, 4.8, -36.1);
        const upperWin = new THREE.Mesh(new THREE.BoxGeometry(6.8, 11.4, 1.0), baWinMat);
        upperWin.position.set(ax, 17.8, -35.2);
        bg.add(archPortal, upperWin);
        for (const pOff of [-5.2, 5.2]) {
          const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 16.0, 10), civicGraniteMat);
          pier.position.set(ax + pOff, 18.0, -36.0);
          pier.castShadow = true;
          bg.add(pier);
        }
      }
      // East, West & South rhythmic arched flank windows
      for (const sx of [-1, 1]) {
        const flankWin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 11.0, 56), baWinMat);
        flankWin.position.set(sx * 59.3, 18.0, 0);
        bg.add(flankWin);
        for (let lz = -26; lz <= 26; lz += 13) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 16.0, 1.8), civicGraniteMat);
          pil.position.set(sx * 59.8, 18.2, lz);
          bg.add(pil);
        }
      }
      bg.add(makeLamp(-42, 0.5, -38.5, 6.6), makeLamp(0, 0.5, -38.5, 6.6), makeLamp(42, 0.5, -38.5, 6.6));
      civicRoot.add(bg);
    }

    // =========================================================================
    // 11F. ASIAN ART MUSEUM (Old Main Library — 1917 Italian Renaissance Revival + wHY Pavilion)
    // =========================================================================
    {
      const aamPt = latLonToXZ(37.78015, -122.41600);
      const aam = new THREE.Group();
      aam.name = 'AsianArtMuseum';
      aam.position.set(aamPt.x, getFootprintMaxElev(aamPt.x, aamPt.z, 104, 56), aamPt.z);
      aam.rotation.y = CIVIC_ROT_Y;

      const pixelMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pixelTilePBR.map,
        bumpMap: pixelTilePBR.bumpMap,
        bumpScale: 0.14,
        roughness: 0.34,
        metalness: 0.12,
      });

      const aamPlinth = new THREE.Mesh(new THREE.BoxGeometry(104, 6.2, 56), granitePlinthMat);
      aamPlinth.position.y = -1.9;
      const aamBase = new THREE.Mesh(new THREE.BoxGeometry(86, 7.6, 50), rusticatedBaseMat);
      aamBase.position.set(-7, 5.0, 0);
      aamBase.castShadow = true;
      const aamBody = new THREE.Mesh(new THREE.BoxGeometry(84, 15.8, 48), civicGraniteMat);
      aamBody.position.set(-7, 16.4, 0);
      aamBody.castShadow = true;
      aamBody.receiveShadow = true;
      const aamCornice = new THREE.Mesh(new THREE.BoxGeometry(88, 2.0, 52), civicGraniteMat);
      aamCornice.position.set(-7, 25.0, 0);
      const aamRoof = new THREE.Mesh(new THREE.BoxGeometry(82, 1.4, 46), slateRoofMat);
      aamRoof.position.set(-7, 26.4, 0);
      // Dual interior glass skylight roof courts
      for (const sx of [-24, 10]) {
        const sky = new THREE.Mesh(new THREE.BoxGeometry(22, 1.6, 26), skylightGlassMat);
        sky.position.set(sx, 27.6, 0);
        aam.add(sky);
      }
      // Contemporary wHY Architecture Akiko Yamazaki & Jerry Yang pixelated-ceramic Pavilion (East/Hyde St wing)
      const whyPav = new THREE.Mesh(new THREE.BoxGeometry(22, 14.5, 42), pixelMat);
      whyPav.position.set(40, 8.6, 2);
      whyPav.castShadow = true;
      const whyGlass = new THREE.Mesh(new THREE.BoxGeometry(22.4, 3.2, 36), skylightGlassMat);
      whyGlass.position.set(40, 12.2, 2);
      aam.add(aamPlinth, aamBase, aamBody, aamCornice, aamRoof, whyPav, whyGlass);

      // Iconic 11-bay West (Larkin St) Ionic Colonnade with colorful hanging museum banners!
      const bannerColors = [0xc92a38, 0x1c7864, 0xd89b24, 0x2d4e8c];
      for (let i = 0; i < 9; i++) {
        const bz = -20 + i * 5.0;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 10.6, 3.6), baWinMat);
        win.position.set(-49.2, 16.0, bz);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.58, 13.6, 8), civicGraniteMat);
        col.position.set(-50.2, 16.2, bz - 2.2);
        aam.add(win, col);
        if (i % 2 === 0 && i < 8) {
          const ban = new THREE.Mesh(
            new THREE.BoxGeometry(0.25, 7.2, 1.8),
            new THREE.MeshStandardMaterial({ color: bannerColors[(i / 2) % 4], roughness: 0.65 })
          );
          ban.position.set(-50.85, 16.2, bz);
          aam.add(ban);
        }
      }
      // South (Fulton Mall) facade windows & pilasters
      const sWin = new THREE.Mesh(new THREE.BoxGeometry(72, 10.4, 0.9), baWinMat);
      sWin.position.set(-7, 16.0, 24.3);
      aam.add(sWin);
      for (let lx = -38; lx <= 24; lx += 8.8) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 13.6, 8), civicGraniteMat);
        col.position.set(lx, 16.2, 25.0);
        aam.add(col);
      }
      civicRoot.add(aam);
    }

    // =========================================================================
    // 11G. SAN FRANCISCO PUBLIC LIBRARY — MAIN LIBRARY (1996 Pei Cobb Freed)
    // =========================================================================
    {
      const libPt = latLonToXZ(37.77904, -122.41578);
      const lib = new THREE.Group();
      lib.name = 'SFMainLibrary';
      lib.position.set(libPt.x, getFootprintMaxElev(libPt.x, libPt.z, 104, 52), libPt.z);
      lib.rotation.y = CIVIC_ROT_Y;

      const libPlinth = new THREE.Mesh(new THREE.BoxGeometry(104, 6.4, 52), granitePlinthMat);
      libPlinth.position.y = -2.0;
      const libBody = new THREE.Mesh(new THREE.BoxGeometry(98, 25.4, 52), civicGraniteMat);
      libBody.position.y = 13.8;
      libBody.castShadow = true;
      libBody.receiveShadow = true;
      const libCornice = new THREE.Mesh(new THREE.BoxGeometry(100, 1.5, 54), civicGraniteMat);
      libCornice.position.y = 26.8;
      const libRoof = new THREE.Mesh(new THREE.BoxGeometry(96, 1.0, 50), slateRoofMat);
      libRoof.position.y = 27.9;
      // Dramatic glass notched corner atrium (Larkin & Fulton corner) + cylindrical rooftop skylight drum
      const libAtrium = new THREE.Mesh(new THREE.BoxGeometry(24, 24.5, 18), skylightGlassMat);
      libAtrium.position.set(-37.35, 13.6, -17.5);
      const libDrum = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 5.2, 20), skylightGlassMat);
      libDrum.position.set(-6, 30.8, 0);
      const libDrumCap = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.2, 0.9, 20), bronzeRoofMat);
      libDrumCap.position.set(-6, 33.6, 0);
      lib.add(libPlinth, libBody, libCornice, libRoof, libAtrium, libDrum, libDrumCap);

      // Rhythmic Sierra white granite pier colonnade along Larkin St (West) echoing Asian Art Museum
      const libWinW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 17.6, 36), baWinMat);
      libWinW.position.set(-49.2, 14.8, 6);
      lib.add(libWinW);
      for (let lz = -10; lz <= 22; lz += 6.4) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 25.0, 1.8), civicGraniteMat);
        pier.position.set(-49.8, 13.8, lz);
        lib.add(pier);
      }
      // Fulton St Mall (North) & Grove St (South) punched modern grid facades + East (Hyde) windows
      const libWinN = new THREE.Mesh(new THREE.BoxGeometry(68, 16.5, 0.9), baWinMat);
      libWinN.position.set(12, 14.8, -26.2);
      const libWinS = new THREE.Mesh(new THREE.BoxGeometry(82, 16.5, 0.9), baWinMat);
      libWinS.position.set(2, 14.8, 26.2);
      const libWinE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 16.5, 40), baWinMat);
      libWinE.position.set(49.2, 14.8, 0);
      lib.add(libWinN, libWinS, libWinE);
      for (let lx = -18; lx <= 42; lx += 10) {
        const pierN = new THREE.Mesh(new THREE.BoxGeometry(1.8, 25.0, 1.8), civicGraniteMat);
        pierN.position.set(lx, 13.8, -26.6);
        lib.add(pierN);
      }
      for (let lx = -38; lx <= 42; lx += 10) {
        const pierS = new THREE.Mesh(new THREE.BoxGeometry(1.8, 25.0, 1.8), civicGraniteMat);
        pierS.position.set(lx, 13.8, 26.6);
        lib.add(pierS);
      }
      for (let lz = -18; lz <= 18; lz += 9) {
        const pierE = new THREE.Mesh(new THREE.BoxGeometry(1.8, 25.0, 1.8), civicGraniteMat);
        pierE.position.set(49.8, 13.8, lz);
        lib.add(pierE);
      }
      civicRoot.add(lib);
    }

    // =========================================================================
    // 11H. EARL WARREN BLDG (CA Supreme Court) & CIVIC CENTER COURTHOUSE (North Edge)
    // =========================================================================
    {
      const ewPt = latLonToXZ(37.78059, -122.41783);
      const ew = new THREE.Group();
      ew.name = 'EarlWarrenBuilding';
      ew.position.set(ewPt.x, getFootprintMaxElev(ewPt.x, ewPt.z, 110, 30), ewPt.z);
      ew.rotation.y = CIVIC_ROT_Y;
      const ewPlinth = new THREE.Mesh(new THREE.BoxGeometry(112, 6.0, 32), granitePlinthMat);
      ewPlinth.position.y = -2.0;
      const ewBody = new THREE.Mesh(new THREE.BoxGeometry(110, 23.0, 28), civicGraniteMat);
      ewBody.position.y = 12.2;
      ewBody.castShadow = true;
      ew.add(ewPlinth);
      const ewCornice = new THREE.Mesh(new THREE.BoxGeometry(113, 1.8, 31), civicGraniteMat);
      ewCornice.position.y = 24.4;
      const ewRoof = new THREE.Mesh(new THREE.BoxGeometry(106, 3.2, 24), slateRoofMat);
      ewRoof.position.y = 26.8;
      // Central 5-bay pedimented portico facing south toward Civic Center Plaza
      const ewPortico = new THREE.Mesh(new THREE.BoxGeometry(36, 22.8, 4.2), civicGraniteMat);
      ewPortico.position.set(0, 12.2, 15.2);
      const ewWin = new THREE.Mesh(new THREE.BoxGeometry(98, 13.5, 0.9), baWinMat);
      ewWin.position.set(0, 14.0, 14.3);
      const ewWinN = ewWin.clone();
      ewWinN.position.z = -14.3;
      const ewPorticoWin = new THREE.Mesh(new THREE.BoxGeometry(30, 13.5, 0.9), baWinMat);
      ewPorticoWin.position.set(0, 14.0, 17.5);
      const ewPedCap = new THREE.Mesh(new THREE.BoxGeometry(38, 1.8, 5.2), civicGraniteMat);
      ewPedCap.position.set(0, 24.2, 15.6);
      ew.add(ewBody, ewCornice, ewRoof, ewPortico, ewWin, ewWinN, ewPorticoWin, ewPedCap);
      for (let i = -2; i <= 2; i++) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 17.5, 8), civicGraniteMat);
        col.position.set(i * 6.8, 13.0, 18.2);
        ew.add(col);
      }
      civicRoot.add(ew);

      const ccPt = latLonToXZ(37.78039, -122.41926);
      const court = new THREE.Group();
      court.name = 'CivicCenterCourthouse';
      court.position.set(ccPt.x, getFootprintMaxElev(ccPt.x, ccPt.z, 82, 34), ccPt.z);
      court.rotation.y = CIVIC_ROT_Y;
      const ctPlinth = new THREE.Mesh(new THREE.BoxGeometry(82, 6.0, 34), granitePlinthMat);
      ctPlinth.position.y = -2.0;
      const ctBody = new THREE.Mesh(new THREE.BoxGeometry(80, 21.5, 32), civicGraniteMat);
      ctBody.position.y = 11.4;
      ctBody.castShadow = true;
      court.add(ctPlinth);
      const ctCornice = new THREE.Mesh(new THREE.BoxGeometry(82.4, 1.6, 34.4), civicGraniteMat);
      ctCornice.position.y = 22.6;
      const ctRoof = new THREE.Mesh(new THREE.BoxGeometry(76, 1.6, 28), slateRoofMat);
      ctRoof.position.y = 24.0;
      const ctWinS = new THREE.Mesh(new THREE.BoxGeometry(68, 12.0, 0.9), baWinMat);
      ctWinS.position.set(0, 12.6, 16.3);
      const ctWinN = ctWinS.clone();
      ctWinN.position.z = -16.3;
      const ctWinE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 12.0, 22), baWinMat);
      ctWinE.position.set(40.3, 12.6, 0);
      const ctWinW = ctWinE.clone();
      ctWinW.position.x = -40.3;
      court.add(ctBody, ctCornice, ctRoof, ctWinS, ctWinN, ctWinE, ctWinW);
      civicRoot.add(court);
    }

    // =========================================================================
    // 11I. FORMAL CIVIC CENTER PLAZA (Re-centered exact block midpoint Goodlett..Larkin, McAllister..Grove!)
    //      100% Terrain-Draped + Ceremonial Polk St Crosswalk + Fulton St Mall + Pioneer Monument
    // =========================================================================
    const ccpPt = latLonToXZ(37.77939, -122.41763);
    const ccp = new THREE.Group();
    ccp.name = 'CivicCenterPlaza';
    ccp.position.set(ccpPt.x, getElevation(ccpPt.x, ccpPt.z), ccpPt.z);
    ccp.rotation.y = CIVIC_ROT_Y;

    const gravelMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b8, roughness: 0.92 });
    // Terrain-draped plaza floor (120 × 178 m => 6+ m clear of Goodlett, Larkin, McAllister & Grove curbs!)
    civicRoot.add(createDrapedSurfaceMesh(ccpPt.x, ccpPt.z, 120, 178, 0.28, 14, 18, gravelMat));
    // Formal symmetric draped bordered lawn panels framing the open central sightline to City Hall
    for (const lz of [-46, 46]) {
      const [lwx, lwz] = localToWorldXZ(ccpPt.x, ccpPt.z, 0, lz);
      civicRoot.add(createDrapedSurfaceMesh(lwx, lwz, 106, 42, 0.31, 10, 5, granitePlinthMat));
      civicRoot.add(createDrapedSurfaceMesh(lwx, lwz, 104, 40, 0.35, 10, 5, lawnMat));
    }
    // Granite reflecting pool seated on a level stone terrace at its footprint's maxElev (zero diagonal clipping!)
    const poolLocalY = getFootprintMaxElev(ccpPt.x, ccpPt.z, 52, 22) - ccp.position.y;
    const poolTerrace = new THREE.Mesh(new THREE.BoxGeometry(52, 4.0, 22), granitePlinthMat);
    poolTerrace.position.set(0, poolLocalY - 1.35, 0);
    const poolWater = new THREE.Mesh(
      new THREE.BoxGeometry(47.2, 0.35, 17.2),
      new THREE.MeshStandardMaterial({ color: 0x3a8fb0, roughness: 0.12, metalness: 0.42 })
    );
    poolWater.position.set(0, poolLocalY + 0.56, 0);
    ccp.add(poolTerrace, poolWater);
    for (const jx of [-10, 10]) {
      const jetBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.9, 10), granitePlinthMat);
      jetBase.position.set(jx, poolLocalY + 0.85, 0);
      const jetSpray = new THREE.Mesh(
        new THREE.ConeGeometry(1.2, 2.8, 8),
        new THREE.MeshBasicMaterial({ color: 0xeef8ff, transparent: true, opacity: 0.65 })
      );
      jetSpray.position.set(jx, poolLocalY + 2.5, 0);
      ccp.add(jetBase, jetSpray);
    }
    // 2 Refined low stone Civic Center garage-entry pavilions seated at exact world elevation
    for (const pz of [-72, 72]) {
      const [gwx, gwz] = localToWorldXZ(ccpPt.x, ccpPt.z, -28, pz);
      const gy = Math.max(0.85, getElevation(gwx, gwz)) - ccp.position.y;
      const gp = new THREE.Mesh(new THREE.BoxGeometry(14, 4.6, 8), civicGraniteMat);
      gp.position.set(-28, gy + 1.3, pz);
      const gpRoof = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.6, 9.2), slateRoofMat);
      gpRoof.position.set(-28, gy + 3.8, pz);
      ccp.add(gp, gpRoof);
    }
    // Twin structured French Beaux-Arts pollarded sycamore bosques seated strictly on terrain
    for (const bz of [-54, -38, 38, 54]) {
      for (let bx = -42; bx <= 42; bx += 14.0) {
        const [twx, twz] = localToWorldXZ(ccpPt.x, ccpPt.z, bx, bz);
        const ty = Math.max(0.85, getElevation(twx, twz)) + 0.35 - ccp.position.y;
        ccp.add(makePollardedTree(bx, ty, bz, 3.8, 4.8));
      }
    }
    // Historic Civic Center boulevard lamps along main promenade
    for (let lx = -50; lx <= 50; lx += 25) {
      for (const lz of [-18, 18]) {
        const [lwx, lwz] = localToWorldXZ(ccpPt.x, ccpPt.z, lx, lz);
        const ly = Math.max(0.85, getElevation(lwx, lwz)) + 0.3 - ccp.position.y;
        ccp.add(makeLamp(lx, ly, lz, 6.8));
      }
    }
    // Ceremonial Polk / Goodlett Pl striped crosswalk bars placed SQUARELY on Goodlett Pl asphalt (lx = +71.6 => localX = -72.4)
    const cwMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f0 });
    for (let cz = -7.0; cz <= 7.0; cz += 2.0) {
      const [cwx, cwz] = localToWorldXZ(ccpPt.x, ccpPt.z, -72.4, cz);
      const cy = Math.max(0.85, getElevation(cwx, cwz)) + 0.59 - ccp.position.y;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.08, 0.85), cwMat);
      bar.position.set(-72.4, cy, cz);
      ccp.add(bar);
    }
    civicRoot.add(ccp);

    // Fulton Street Pedestrian Mall (100% Terrain-Draped!) & Bronze Pioneer Monument
    {
      const fmPt = latLonToXZ(37.77957, -122.41602);
      const fm = new THREE.Group();
      fm.name = 'FultonStreetMall';
      fm.add(createDrapedSurfaceMesh(fmPt.x, fmPt.z, 104, 40, 0.28, 12, 6, gravelMat));
      for (let tx = -42; tx <= 42; tx += 14) {
        for (const tz of [-13, 13]) {
          const [twx, twz] = localToWorldXZ(fmPt.x, fmPt.z, tx, tz);
          fm.add(makePollardedTree(twx, Math.max(0.85, getElevation(twx, twz)) + 0.28, twz, 3.2, 4.4));
        }
      }
      // Pioneer Monument stepped granite pedestal & bronze allegorical spire seated strictly on terrain
      const pmY = Math.max(0.85, getElevation(fmPt.x, fmPt.z)) + 0.28;
      const pmGroup = new THREE.Group();
      pmGroup.position.set(fmPt.x, pmY, fmPt.z);
      pmGroup.rotation.y = CIVIC_ROT_Y;
      const pmStep = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.2, 3.0, 8), granitePlinthMat);
      pmStep.position.y = -0.3;
      const pmPed = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.2, 5.6), civicGraniteMat);
      pmPed.position.y = 3.5;
      const pmCol = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 6.2, 10), bronzeRoofMat);
      pmCol.position.y = 8.9;
      const pmFig = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.4, 8), goldRibMat);
      pmFig.position.y = 13.5;
      pmGroup.add(pmStep, pmPed, pmCol, pmFig);
      fm.add(pmGroup);
      civicRoot.add(fm);
    }

    // =========================================================================
    // 11J. VAN NESS AVE BRT CENTER PLANTER MEDIANS, YELLOW BULLNOSES & BOARDING PLATFORM
    //      Strictly mid-block between real cross-street intersections (zero medians across crosswalks!)
    // =========================================================================
    {
      const vn = new THREE.Group();
      vn.name = 'VanNessBRTMedians';
      const yellowBullMat = new THREE.MeshStandardMaterial({ color: 0xebb838, roughness: 0.62 });
      const mulchBedMat = new THREE.MeshStandardMaterial({ color: 0xc2b290, roughness: 0.95 });
      const grassTuftMat = new THREE.MeshStandardMaterial({ color: 0x628048, roughness: 0.9 });
      const medianTreeMat = new THREE.MeshStandardMaterial({ color: 0x6d8e4e, roughness: 0.88 });
      const brtRedMat = new THREE.MeshStandardMaterial({ color: 0xcf4e3f, roughness: 0.45 });

      // Dynamically sample exact NB/SB Van Ness mathematical midpoint at every z so islands follow real OSM curves
      const vnNBLines = [];
      const vnSBLines = [];
      for (const r of roadsData?.roads || []) {
        if ((r.n || '').toLowerCase() !== 'van ness avenue' || !r.p || r.p.length < 2) continue;
        const isNB = r.p[r.p.length - 1][1] < r.p[0][1];
        const dst = isNB ? vnNBLines : vnSBLines;
        for (let i = 0; i < r.p.length - 1; i++) {
          const [ax, az] = r.p[i];
          const [bx, bz] = r.p[i + 1];
          if (Math.abs(bz - az) > 0.2) dst.push([ax, az, bx, bz]);
        }
      }
      const interpXAtZ = (segs, zT) => {
        for (let i = 0; i < segs.length; i++) {
          const [ax, az, bx, bz] = segs[i];
          const zLo = Math.min(az, bz);
          const zHi = Math.max(az, bz);
          if (zT >= zLo - 0.1 && zT <= zHi + 0.1) {
            const t = (zT - az) / (bz - az);
            return ax + (bx - ax) * Math.max(0, Math.min(1, t));
          }
        }
        return null;
      };
      const sampleVanNessMidXZ = (zT, fallbackX = null) => {
        const xNB = interpXAtZ(vnNBLines, zT);
        const xSB = interpXAtZ(vnSBLines, zT);
        if (xNB !== null && xSB !== null) {
          return { x: (xNB + xSB) * 0.5, z: zT, gap: Math.abs(xNB - xSB) };
        }
        return { x: fallbackX ?? (xNB ?? xSB ?? -1180), z: zT, gap: 17.0 };
      };

      const buildMedianPlanter = (lat0, lon0, lat1, lon1) => {
        const f0 = latLonToXZ(lat0, lon0);
        const f1 = latLonToXZ(lat1, lon1);
        const p0 = sampleVanNessMidXZ(f0.z, f0.x);
        const p1 = sampleVanNessMidXZ(f1.z, f1.x);
        const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
        const curbLen = Math.max(4, len - 2.4);
        const fracStart = (len - curbLen) * 0.5 / len;
        const steps = Math.max(5, Math.ceil(curbLen / 4.0));
        const mg = new THREE.Group();

        // Sample every longitudinal station strictly along the live NB/SB mathematical centerline
        const stations = [];
        for (let i = 0; i <= steps; i++) {
          const f = fracStart + (i / steps) * (curbLen / len);
          const zT = p0.z + (p1.z - p0.z) * f;
          const xFb = p0.x + (p1.x - p0.x) * f;
          stations.push(sampleVanNessMidXZ(zT, xFb));
        }

        const curbHW = 1.15;
        const mulchHW = 0.85;
        const cPos = [];
        const cIdx = [];
        const mPos = [];
        const mIdx = [];
        for (let i = 0; i <= steps; i++) {
          const s = stations[i];
          const sPrev = stations[Math.max(0, i - 1)];
          const sNext = stations[Math.min(steps, i + 1)];
          let ux = sNext.x - sPrev.x;
          let uz = sNext.z - sPrev.z;
          const ul = Math.hypot(ux, uz) || 1;
          ux /= ul;
          uz /= ul;
          const rx = -uz;
          const rz = ux;
          const gy = Math.max(0.85, getElevation(s.x, s.z));
          const topY = gy + 0.80;
          const botY = gy + 0.15;
          const lx = s.x - rx * curbHW, lz = s.z - rz * curbHW;
          const rwx = s.x + rx * curbHW, rwz = s.z + rz * curbHW;
          cPos.push(
            lx, topY, lz, rwx, topY, rwz,
            lx, botY, lz, rwx, botY, rwz
          );
          const mlx = s.x - rx * mulchHW, mlz = s.z - rz * mulchHW;
          const mrx = s.x + rx * mulchHW, mrz = s.z + rz * mulchHW;
          mPos.push(mlx, gy + 0.83, mlz, mrx, gy + 0.83, mrz);

          if (i > 0) {
            const pA = (i - 1) * 4;
            const pB = i * 4;
            cIdx.push(pA, pA + 1, pB, pA + 1, pB + 1, pB);
            cIdx.push(pA, pB, pA + 2, pA + 2, pB, pB + 2);
            cIdx.push(pA + 1, pA + 3, pB + 1, pA + 3, pB + 3, pB + 1);

            const mA = (i - 1) * 2;
            const mB = i * 2;
            mIdx.push(mA, mA + 1, mB, mA + 1, mB + 1, mB);
          }
        }
        const lastBase = steps * 4;
        cIdx.push(0, 2, 1, 1, 2, 3);
        cIdx.push(lastBase, lastBase + 1, lastBase + 2, lastBase + 1, lastBase + 3, lastBase + 2);

        const curbGeo = new THREE.BufferGeometry();
        curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
        curbGeo.setIndex(cIdx);
        curbGeo.computeVertexNormals();
        const curbMesh = new THREE.Mesh(curbGeo, granitePlinthMat);
        curbMesh.receiveShadow = true;
        mg.add(curbMesh);

        const mulchGeo = new THREE.BufferGeometry();
        mulchGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
        mulchGeo.setIndex(mIdx);
        mulchGeo.computeVertexNormals();
        const mulchMesh = new THREE.Mesh(mulchGeo, mulchBedMat);
        mulchMesh.receiveShadow = true;
        mg.add(mulchMesh);

        // Rounded yellow concrete bullnose end-caps snapped to true centerline endpoints
        for (const endSt of [stations[0], stations[steps]]) {
          const eGy = Math.max(0.85, getElevation(endSt.x, endSt.z));
          const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.22, 0.72, 14), yellowBullMat);
          nose.position.set(endSt.x, eGy + 0.45, endSt.z);
          mg.add(nose);
        }

        // Low native-grass tufts + slender median trees snapped along curved centerline
        const treeCount = Math.max(2, Math.floor(curbLen / 11));
        for (let i = 0; i < treeCount; i++) {
          const stIdx = Math.min(steps, Math.max(0, Math.round((0.12 + (treeCount === 1 ? 0.38 : (i / (treeCount - 1)) * 0.76)) * steps)));
          const s = stations[stIdx];
          const tGy = Math.max(0.85, getElevation(s.x, s.z));
          const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), grassTuftMat);
          tuft.scale.set(1.0, 0.48, 1.2);
          tuft.position.set(s.x, tGy + 0.96, s.z);
          mg.add(tuft);
          if (i % 2 === 0) {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 5), sycTrunkMat);
            pole.position.set(s.x, tGy + 2.55, s.z);
            const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), medianTreeMat);
            canopy.scale.set(0.95, 1.25, 0.95);
            canopy.position.set(s.x, tGy + 4.85, s.z);
            mg.add(pole, canopy);
          }
        }
        const lampSt = stations[Math.min(steps, Math.round(steps * 0.9))];
        mg.add(makeLamp(lampSt.x, Math.max(0.85, getElevation(lampSt.x, lampSt.z)) + 0.80, lampSt.z, 7.6));
        vn.add(mg);
      };

      // Dynamically centered mid-block medians strictly between real cross-street intersections
      buildMedianPlanter(37.77555, -122.419363, 37.77602, -122.419460); // South of Fell
      buildMedianPlanter(37.77650, -122.419557, 37.77698, -122.419655); // Fell -> Hayes
      buildMedianPlanter(37.77744, -122.419750, 37.77792, -122.419848); // Hayes -> Grove (Davies front)
      buildMedianPlanter(37.77840, -122.419953, 37.77892, -122.420060); // Grove -> City Hall platform
      buildMedianPlanter(37.77944, -122.420154, 37.77976, -122.420220); // City Hall platform -> McAllister
      buildMedianPlanter(37.78022, -122.420328, 37.78072, -122.420430); // McAllister -> Golden Gate
      buildMedianPlanter(37.78118, -122.420511, 37.78164, -122.420605); // Golden Gate -> Turk

      // Glass-canopy Van Ness BRT Center Boarding Platform dynamically snapped to exact NB/SB centerline & tangent!
      const pS = sampleVanNessMidXZ(latLonToXZ(37.77906, -122.4201).z);
      const pN = sampleVanNessMidXZ(latLonToXZ(37.77930, -122.4201).z);
      const stCx = (pS.x + pN.x) * 0.5;
      const stCz = (pS.z + pN.z) * 0.5;
      const stYaw = Math.atan2(pN.x - pS.x, pN.z - pS.z);
      const st = new THREE.Group();
      const stCos = Math.cos(stYaw);
      const stSin = Math.sin(stYaw);
      let stMinY = Infinity;
      let stMaxY = -Infinity;
      for (const lz of [-13, -6.5, 0, 6.5, 13]) {
        const sy = Math.max(0.85, getElevation(stCx + lz * stSin, stCz + lz * stCos));
        if (sy < stMinY) stMinY = sy;
        if (sy > stMaxY) stMaxY = sy;
      }
      const platTop = stMaxY + 0.92;
      const platBot = stMinY + 0.05;
      const platH = Math.max(1.6, platTop - platBot);
      st.position.set(stCx, 0, stCz);
      st.rotation.y = stYaw;
      const plat = new THREE.Mesh(new THREE.BoxGeometry(3.4, platH, 26), granitePlinthMat);
      plat.position.y = platBot + platH * 0.5;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 26), brtRedMat);
      stripe.position.y = platTop + 0.06;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 22), skylightGlassMat);
      canopy.position.y = platTop + 3.43;
      const postF = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.5, 6), ironLampMat);
      postF.position.set(0, platTop + 1.68, -7.5);
      const postR = postF.clone();
      postR.position.z = 7.5;
      st.add(plat, stripe, canopy, postF, postR);
      vn.add(st);

      civicRoot.add(vn);
    }

    // Civic Center Plaza Christmas: 50-ft warm-white/gold Holiday Tree on Polk St axis + sycamore fairy lights & poles
    const ccpXmas = new THREE.Group();
    ccpXmas.position.copy(ccp.position);
    ccpXmas.rotation.copy(ccp.rotation);

    const ccTree = new THREE.Group();
    const [ccTwx, ccTwz] = localToWorldXZ(ccpPt.x, ccpPt.z, -42, 0);
    ccTree.position.set(-42, Math.max(0.85, getElevation(ccTwx, ccTwz)) + 0.35 - ccp.position.y, 0);
    const ccPlinth = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.2, 10.5), new THREE.MeshStandardMaterial({ color: 0xb59c6c, emissive: 0xd9a84c, emissiveIntensity: 0.45 }));
    ccPlinth.position.y = 0.6;
    ccTree.add(ccPlinth);
    const ccTreeGoldMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd978, emissiveIntensity: 1.65, roughness: 0.4 });
    for (const [ty, tr, th] of [[4.2, 4.8, 6.2], [7.8, 3.8, 5.6], [11.2, 2.7, 4.8], [14.0, 1.6, 3.8]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 12), ccTreeGoldMat);
      cone.position.y = ty;
      ccTree.add(cone);
    }
    const ccStar = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), new THREE.MeshBasicMaterial({ color: 0xfff8d0 }));
    ccStar.position.y = 16.8;
    ccTree.add(ccStar);
    ccpXmas.add(ccTree);

    // Warm-gold fairy-light accents across pollarded sycamore bosques
    const ccFairyMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
    for (const bz of [-54, -38, 38, 54]) {
      for (let bx = -42; bx <= 42; bx += 14.0) {
        const [fwx, fwz] = localToWorldXZ(ccpPt.x, ccpPt.z, bx, bz);
        const fy = Math.max(0.85, getElevation(fwx, fwz)) + 0.35 - ccp.position.y;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 5, 5), ccFairyMat);
        orb.position.set(bx, fy + 6.9, bz);
        ccpXmas.add(orb);
      }
    }
    christmasProps.add(ccpXmas);
    group.add(civicRoot);
  }

  // 12. GHIRARDELLI SQUARE, AQUATIC PARK, HYDE STREET PIER HISTORIC FLEET & FISHERMAN'S WHARF CORRIDOR
  {
    const ghirCenter = byId('ghirardelli-square');
    const ghir = new THREE.Group();
    ghir.name = 'GhirardelliSquareHero';
    ghir.position.set(ghirCenter.x, Math.max(1.2, ghirCenter.y - 1.0), ghirCenter.z);
    ghir.rotation.y = 0.156;

    const brickPBR = createRedBrickFactoryTexture();
    const ghirBrickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brickPBR.map,
      emissive: 0xffd28c,
      emissiveMap: brickPBR.emissiveMap,
      emissiveIntensity: 0.0,
      roughness: 0.78,
    });
    nightMaterials.push({ mat: ghirBrickMat, max: 0.48 });
    const ghirTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.72 });
    const slateRoofMat = new THREE.MeshStandardMaterial({ color: 0x303a44, roughness: 0.56, metalness: 0.16 });
    const plazaBrickMat = new THREE.MeshStandardMaterial({ color: 0x9b6f58, roughness: 0.88 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.45, metalness: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6be4d, roughness: 0.28, metalness: 0.85 });

    // 12A. Terraced Red-Brick Hillside Plaza descending north toward Beach St
    const upperTerrace = new THREE.Mesh(new THREE.BoxGeometry(96, 8.0, 42), plazaBrickMat);
    upperTerrace.position.set(0, -1.5, 16);
    upperTerrace.receiveShadow = true;
    const lowerTerrace = new THREE.Mesh(new THREE.BoxGeometry(96, 6.0, 38), plazaBrickMat);
    lowerTerrace.position.set(0, -2.5, -20);
    lowerTerrace.receiveShadow = true;
    ghir.add(upperTerrace, lowerTerrace);

    // Historic Chocolate & Cocoa Factory Wing (south/west 4-story red-brick block)
    const chocMain = new THREE.Mesh(new THREE.BoxGeometry(64, 20, 20), ghirBrickMat);
    chocMain.position.set(-14, 12.2, 24);
    chocMain.castShadow = true;
    chocMain.receiveShadow = true;
    const chocCornice = new THREE.Mesh(new THREE.BoxGeometry(65.4, 1.1, 21.4), ghirTrimMat);
    chocCornice.position.set(-14, 22.4, 24);
    const chocRoof = new THREE.Mesh(new THREE.BoxGeometry(63, 1.2, 19), slateRoofMat);
    chocRoof.position.set(-14, 23.4, 24);
    ghir.add(chocMain, chocCornice, chocRoof);

    // Woolen Mill Building (west wing cascading down toward Aquatic Park)
    const woolMain = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 58), ghirBrickMat);
    woolMain.position.set(-36, 7.6, -4);
    woolMain.castShadow = true;
    woolMain.receiveShadow = true;
    const woolRoof = new THREE.Mesh(new THREE.BoxGeometry(21.0, 1.4, 59.0), slateRoofMat);
    woolRoof.position.set(-36, 15.2, -4);
    ghir.add(woolMain, woolRoof);

    // Mustard & Wurster East/North Pavilions framing the central courtyard (with proper slate roofs)
    const eastWing = new THREE.Mesh(new THREE.BoxGeometry(22, 12, 46), ghirBrickMat);
    eastWing.position.set(34, 6.6, 4);
    eastWing.castShadow = true;
    const eastCornice = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.9, 47.2), ghirTrimMat);
    eastCornice.position.set(34, 12.8, 4);
    const eastRoof = new THREE.Mesh(new THREE.BoxGeometry(21.4, 1.0, 45.4), slateRoofMat);
    eastRoof.position.set(34, 13.45, 4);
    const northPav = new THREE.Mesh(new THREE.BoxGeometry(28, 9.5, 14), ghirBrickMat);
    northPav.position.set(16, 4.8, -28);
    northPav.castShadow = true;
    const northPavCornice = new THREE.Mesh(new THREE.BoxGeometry(29.0, 0.7, 15.0), ghirTrimMat);
    northPavCornice.position.set(16, 9.65, -28);
    const northPavRoof = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.8, 13.4), slateRoofMat);
    northPavRoof.position.set(16, 10.2, -28);
    const northWestPav = new THREE.Mesh(new THREE.BoxGeometry(20, 9.0, 14), ghirBrickMat);
    northWestPav.position.set(-16, 4.5, -28);
    northWestPav.castShadow = true;
    const northWestPavCornice = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.7, 15.0), ghirTrimMat);
    northWestPavCornice.position.set(-16, 9.15, -28);
    const northWestPavRoof = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.8, 13.4), slateRoofMat);
    northWestPavRoof.position.set(-16, 9.7, -28);
    ghir.add(eastWing, eastCornice, eastRoof, northPav, northPavCornice, northPavRoof, northWestPav, northWestPavCornice, northWestPavRoof);

    // 1916 French Chateau Clock Tower (red-brick shaft + steep slate mansard spire + 4 clock faces)
    const ctGroup = new THREE.Group();
    ctGroup.position.set(32, 0.5, 22);
    const ctShaft = new THREE.Mesh(new THREE.BoxGeometry(9.0, 29, 9.0), ghirBrickMat);
    ctShaft.position.y = 14.5;
    ctShaft.castShadow = true;
    const ctBand = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.2, 10.2), ghirTrimMat);
    ctBand.position.y = 29.2;
    const ctSpire = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 6.6, 9.2, 4), slateRoofMat);
    ctSpire.rotation.y = Math.PI / 4;
    ctSpire.position.y = 34.4;
    const ctFinial = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.6, 6), goldMat);
    ctFinial.position.y = 40.6;
    const ctClockTex = createClockFaceTexture();
    const ctClockMat = new THREE.MeshStandardMaterial({
      map: ctClockTex,
      emissiveMap: ctClockTex,
      emissive: 0xffe8b0,
      emissiveIntensity: 0.35,
    });
    nightMaterials.push({ mat: ctClockMat, max: 1.55 });
    for (const [cx, cz, ry] of [[0, -4.6, Math.PI], [0, 4.6, 0], [4.6, 0, Math.PI / 2], [-4.6, 0, -Math.PI / 2]]) {
      const cf = new THREE.Mesh(new THREE.CircleGeometry(2.1, 20), ctClockMat);
      cf.position.set(cx, 25.0, cz);
      cf.rotation.y = ry;
      ctGroup.add(cf);
    }
    ctGroup.add(ctShaft, ctBand, ctSpire, ctFinial);
    ghir.add(ctGroup);

    // Iconic 152-ft (46 m) Illuminated GHIRARDELLI Rooftop Marquee Sign (facing north toward Bay!)
    ghirSignTexDefault = createGhirardelliSignTexture(false);
    ghirSignTexXmas = createGhirardelliSignTexture(true);
    ghirSignMatRef = new THREE.MeshStandardMaterial({
      map: ghirSignTexDefault,
      emissiveMap: ghirSignTexDefault,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    nightMaterials.push({ mat: ghirSignMatRef, max: 2.0 });
    const gantry = new THREE.Group();
    gantry.position.set(-14, 24.0, 17);
    for (let gx = -21; gx <= 21; gx += 7) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 9.2, 0.45), steelMat);
      leg.position.set(gx, 4.6, 0.4);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.32, 9.0, 0.32), steelMat);
      brace.position.set(gx, 4.2, 2.2);
      brace.rotation.x = -0.35;
      gantry.add(leg, brace);
    }
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(46, 7.6), ghirSignMatRef);
    signBoard.position.set(0, 6.2, -0.1);
    signBoard.rotation.y = Math.PI; // faces north toward Bay & Aquatic Park
    const signBoardS = new THREE.Mesh(new THREE.PlaneGeometry(46, 7.6), ghirSignMatRef);
    signBoardS.position.set(0, 6.2, 0.2);
    gantry.add(signBoard, signBoardS);
    ghir.add(gantry);
    for (const gx of [-15, 0, 15]) addGlow(gantry, [gx, 6.2, -0.6], 17, 0xffd28a, 0.3);

    // Central Courtyard: Ruth Asawa Mermaid Fountain, olive/sycamore trees & warm globe lamps
    const ftnRim = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.8, 1.35, 24), ghirTrimMat);
    ftnRim.position.set(0, 1.2, -6);
    const ftnWater = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 1.42, 24),
      new THREE.MeshStandardMaterial({ color: 0x3da8c4, roughness: 0.14, metalness: 0.32, emissive: 0x165e70, emissiveIntensity: 0.2 })
    );
    ftnWater.position.set(0, 1.24, -6);
    const ftnPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.9, 2.2, 12), ghirTrimMat);
    ftnPedestal.position.set(0, 2.1, -6);
    const ftnSculp = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.45, 0.34, 24, 8),
      new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.34, metalness: 0.78 })
    );
    ftnSculp.position.set(0, 4.1, -6);
    ghir.add(ftnRim, ftnWater, ftnPedestal, ftnSculp);

    const gTreeMat = new THREE.MeshStandardMaterial({ color: 0x4b7e42, roughness: 0.86 });
    const gTrunkMat = new THREE.MeshStandardMaterial({ color: 0x664d3a, roughness: 0.94 });
    const gLampMat = new THREE.MeshStandardMaterial({ color: 0xfff5d8, emissive: 0xffe09c, emissiveIntensity: 0.35 });
    nightMaterials.push({ mat: gLampMat, max: 1.9 });
    for (const [tx, tz] of [[-14, -12], [14, -12], [-14, 2], [14, 2]]) {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 4.2, 6), gTrunkMat);
      tr.position.set(tx, 2.6, tz);
      const cn = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 1), gTreeMat);
      cn.position.set(tx, 6.0, tz);
      cn.castShadow = true;
      ghir.add(tr, cn);
    }
    for (const [lx, lz] of [[-20, -18], [20, -18], [-20, 8], [20, 8]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 5.4, 5), steelMat);
      pole.position.set(lx, 3.2, lz);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), gLampMat);
      globe.position.set(lx, 6.1, lz);
      ghir.add(pole, globe);
    }

    // Christmas Ghirardelli Square: 40-ft Courtyard Christmas Tree + warm festoon string lights
    const ghirXmas = new THREE.Group();
    ghirXmas.position.copy(ghir.position);
    ghirXmas.rotation.copy(ghir.rotation);
    const gcTree = new THREE.Group();
    gcTree.position.set(0, 1.0, 6.0);
    const gcPineMat = new THREE.MeshStandardMaterial({ color: 0x1a5030, roughness: 0.85 });
    for (const [ty, tr, th] of [[3.2, 4.2, 4.8], [6.0, 3.3, 4.2], [8.6, 2.4, 3.6], [10.8, 1.5, 2.8]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 10), gcPineMat);
      cone.position.y = ty;
      gcTree.add(cone);
    }
    const gcStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), new THREE.MeshBasicMaterial({ color: 0xffe880 }));
    gcStar.position.y = 12.8;
    gcTree.add(gcStar);
    const gcCols = [0xef3340, 0x22c55e, 0xffd24c, 0xffffff];
    for (let oi = 0; oi < 24; oi++) {
      const tier = oi % 4;
      const rad = [3.4, 2.6, 1.8, 0.9][tier];
      const oy = [2.6, 5.4, 8.0, 10.3][tier];
      const ang = oi * 2.399;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 5, 5), new THREE.MeshBasicMaterial({ color: gcCols[oi % 4] }));
      orb.position.set(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
      gcTree.add(orb);
    }
    ghirXmas.add(gcTree);
    const gStrMat = new THREE.MeshBasicMaterial({ color: 0xffe6a6 });
    for (const sz of [-18, -10, -2, 6]) {
      const sLine = new THREE.Mesh(new THREE.BoxGeometry(44, 0.22, 0.22), gStrMat);
      sLine.position.set(0, 8.8, sz);
      ghirXmas.add(sLine);
    }
    christmasProps.add(ghirXmas);
    group.add(ghir);

    // 12B. Aquatic Park Bathhouse (Art Deco Maritime Museum) & Sandy Cove Beach
    const bathPt = latLonToXZ(37.80641, -122.42395);
    const bath = new THREE.Group();
    bath.name = 'AquaticParkBathhouse';
    bath.position.set(bathPt.x, Math.max(1.2, getElevation(bathPt.x, bathPt.z)), bathPt.z);
    bath.rotation.y = 0.156;
    const decoWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf0ede6,
      roughness: 0.62,
      emissive: 0xffe8c2,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: decoWhiteMat, max: 0.28 });
    const marineBlueMat = new THREE.MeshStandardMaterial({ color: 0x266284, roughness: 0.42, metalness: 0.28 });
    const bathWinMat = new THREE.MeshStandardMaterial({
      color: 0x2a455a,
      roughness: 0.18,
      metalness: 0.55,
      emissive: 0xffdea0,
      emissiveIntensity: 0.0,
    });
    nightMaterials.push({ mat: bathWinMat, max: 1.0 });

    const bathBody = new THREE.Mesh(new THREE.BoxGeometry(50, 12.2, 20), decoWhiteMat);
    bathBody.position.y = 6.1;
    bathBody.castShadow = true;
    bathBody.receiveShadow = true;
    const bathProW = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 12.2, 20), decoWhiteMat);
    bathProW.position.set(-25, 6.1, 0);
    const bathProE = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 12.2, 20), decoWhiteMat);
    bathProE.position.set(25, 6.1, 0);
    // Streamline Moderne wrap-around ribbon windows + curved end portholes
    const bathRibbon = new THREE.Mesh(new THREE.BoxGeometry(50.3, 2.6, 20.5), bathWinMat);
    bathRibbon.position.y = 7.6;
    const bathLowBand = new THREE.Mesh(new THREE.BoxGeometry(50.2, 1.8, 20.4), bathWinMat);
    bathLowBand.position.y = 3.2;
    const bathEndWinW = new THREE.Mesh(new THREE.CylinderGeometry(10.22, 10.22, 2.4, 20), bathWinMat);
    bathEndWinW.position.set(-25, 7.6, 0);
    const bathEndWinE = new THREE.Mesh(new THREE.CylinderGeometry(10.22, 10.22, 2.4, 20), bathWinMat);
    bathEndWinE.position.set(25, 7.6, 0);
    // Curved Art Deco stepped deck parapets & marine-blue speed-stripe cornices
    const bathTrim = new THREE.Mesh(new THREE.BoxGeometry(50.6, 1.15, 21.0), marineBlueMat);
    bathTrim.position.y = 12.2;
    const bathTrimW = new THREE.Mesh(new THREE.CylinderGeometry(10.55, 10.55, 1.15, 20), marineBlueMat);
    bathTrimW.position.set(-25, 12.2, 0);
    const bathTrimE = new THREE.Mesh(new THREE.CylinderGeometry(10.55, 10.55, 1.15, 20), marineBlueMat);
    bathTrimE.position.set(25, 12.2, 0);
    // Stepped upper bridge deck & curved observation rail
    const bathUpper = new THREE.Mesh(new THREE.BoxGeometry(28, 3.8, 12), decoWhiteMat);
    bathUpper.position.y = 14.3;
    const bathUpperWin = new THREE.Mesh(new THREE.BoxGeometry(28.3, 1.5, 12.3), bathWinMat);
    bathUpperWin.position.y = 14.6;
    const bathUpperCap = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.7, 13.0), marineBlueMat);
    bathUpperCap.position.y = 16.4;
    const bathCanopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.55, 4.2), marineBlueMat);
    bathCanopy.position.set(0, 4.6, -11.4);
    bath.add(
      bathBody, bathProW, bathProE,
      bathRibbon, bathLowBand, bathEndWinW, bathEndWinE,
      bathTrim, bathTrimW, bathTrimE,
      bathUpper, bathUpperWin, bathUpperCap, bathCanopy
    );
    group.add(bath);

    // Curved Sandy Aquatic Park Cove beach + concrete bleachers + swimmer buoys
    const beachPt = latLonToXZ(37.80720, -122.42355);
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xd9c79e, roughness: 0.96 });
    const beachMesh = new THREE.Mesh(new THREE.CylinderGeometry(46, 52, 0.9, 28, 1, false, Math.PI * 0.15, Math.PI * 0.7), sandMat);
    beachMesh.scale.set(1.25, 1.0, 0.55);
    beachMesh.position.set(beachPt.x, 0.58, beachPt.z + 10);
    beachMesh.rotation.y = 0.156 + Math.PI;
    beachMesh.receiveShadow = true;
    const blPt = latLonToXZ(37.80688, -122.42320);
    const bleacherMesh = new THREE.Mesh(new THREE.BoxGeometry(38, 1.4, 6.0), ghirTrimMat);
    bleacherMesh.position.set(blPt.x, getElevation(blPt.x, blPt.z) + 0.55, blPt.z);
    bleacherMesh.rotation.y = 0.156;
    group.add(beachMesh, bleacherMesh);
    for (let bi = 0; bi < 6; bi++) {
      const buoyPt = latLonToXZ(37.80795 + (bi % 2) * 0.0005, -122.4222 - bi * 0.00065);
      const buoy = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 8, 8),
        new THREE.MeshStandardMaterial({ color: bi % 2 === 0 ? 0xe84830 : 0xf2c230, roughness: 0.4 })
      );
      buoy.position.set(buoyPt.x, 0.9, buoyPt.z);
      group.add(buoy);
    }

    // 12C. Fisherman's Wharf Crab-Wheel Sign (at Taylor & Jefferson St), Crab Stands, Cannery Lights & Cable Car Turntable
    const wfSignPt = latLonToXZ(37.80831, -122.41580);
    const wfGate = new THREE.Group();
    wfGate.name = 'FishermansWharfSign';
    wfGate.position.set(wfSignPt.x, Math.max(1.2, getElevation(wfSignPt.x, wfSignPt.z)), wfSignPt.z);
    wfGate.rotation.y = 0.14;
    const wfPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 13.0, 8), steelMat);
    wfPostL.position.set(-8.2, 6.5, 0);
    const wfPostR = wfPostL.clone();
    wfPostR.position.x = 8.2;
    const wfBeam = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.72, 0.72), steelMat);
    wfBeam.position.set(0, 12.6, 0);
    const crabSignTex = createWharfCrabSignTexture();
    const crabSignMat = new THREE.MeshStandardMaterial({
      map: crabSignTex,
      emissiveMap: crabSignTex,
      emissive: 0xffd2a6,
      emissiveIntensity: 0.55,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    nightMaterials.push({ mat: crabSignMat, max: 2.1 });
    const crabWheel = new THREE.Mesh(new THREE.CircleGeometry(5.6, 28), crabSignMat);
    crabWheel.position.set(0, 13.4, 0.45);
    const crabWheelBack = crabWheel.clone();
    crabWheelBack.rotation.y = Math.PI;
    crabWheelBack.position.z = -0.45;
    wfGate.add(wfPostL, wfPostR, wfBeam, crabWheel, crabWheelBack);

    // 4 Sidewalk Dungeness Crab Stands with bright red umbrellas along north edge of Jefferson St east of Taylor St
    const umbMat = new THREE.MeshStandardMaterial({ color: 0xd92c2c, roughness: 0.65 });
    for (let si = 0; si < 4; si++) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 1.8), ghirTrimMat);
      stand.position.set(14 + si * 4.8, 0.9, -6.5);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 5), steelMat);
      pole.position.set(14 + si * 4.8, 2.4, -6.5);
      const umb = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.15, 8), umbMat);
      umb.position.set(14 + si * 4.8, 4.2, -6.5);
      wfGate.add(stand, pole, umb);
    }
    group.add(wfGate);
    addGlow(wfGate, [0, 13.4, 0], 13, 0xffa765, 0.5);

    // Fisherman's Wharf Crab Fishing Fleet (22 colorful trawlers in verified open water basins!)
    const boatColors = [0xd93830, 0xf4f4f0, 0x24568a, 0x2e7548, 0xe8b434];
    const trawlerHullGeo = new THREE.BoxGeometry(3.5, 1.5, 9.6);
    const trawlerCabinGeo = new THREE.BoxGeometry(2.6, 2.2, 3.4);
    const trawlerBoomGeo = new THREE.CylinderGeometry(0.09, 0.11, 7.6, 5);
    const tHullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48 });
    const tCabMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.58 });
    const tHullInst = new THREE.InstancedMesh(trawlerHullGeo, tHullMat, 22);
    const tCabInst = new THREE.InstancedMesh(trawlerCabinGeo, tCabMat, 22);
    const tBoomInst = new THREE.InstancedMesh(trawlerBoomGeo, steelMat, 22);
    const tDummy = new THREE.Object3D();
    const tCol = new THREE.Color();
    const wharfTrawlers = [];
    for (let fi = 0; fi < 22; fi++) {
      let fPt;
      let rot;
      if (fi < 12) {
        // 12 trawlers moored cleanly in open Inner Crab Basin (east of Pier 45, lat 37.80970..37.81010, lon -122.41580..-122.41360)
        const colIdx = fi % 6;
        const rowIdx = Math.floor(fi / 6);
        fPt = latLonToXZ(37.80972 + rowIdx * 0.00032, -122.41575 + colIdx * 0.00036);
        rot = rowIdx === 0 ? 0.18 : Math.PI + 0.18;
      } else {
        // 10 trawlers moored cleanly in open Pier 47 Outer Basin (verified -2.0 m open water)
        const idx = fi - 12;
        const colIdx = idx % 5;
        const rowIdx = Math.floor(idx / 5);
        fPt = latLonToXZ(37.80935 + rowIdx * 0.00027, -122.41930 + colIdx * 0.00028);
        rot = rowIdx === 0 ? 0.25 : Math.PI + 0.25;
      }
      wharfTrawlers.push({ x: fPt.x, z: fPt.z, rot, phase: fi * 1.15 });
      tCol.setHex(boatColors[fi % boatColors.length]);
      tHullInst.setColorAt(fi, tCol);
    }
    if (tHullInst.instanceColor) tHullInst.instanceColor.needsUpdate = true;
    group.add(tHullInst, tCabInst, tBoomInst);
    const rockTrawlers = (t) => {
      wharfTrawlers.forEach((tr, fi) => {
        const bob = Math.sin(t * 0.85 + tr.phase) * 0.08;
        const roll = Math.sin(t * 0.68 + tr.phase * 1.4) * 0.032;
        tDummy.position.set(tr.x, 1.15 + bob, tr.z);
        tDummy.rotation.set(0, tr.rot, roll);
        tDummy.scale.set(1, 1, 1);
        tDummy.updateMatrix();
        tHullInst.setMatrixAt(fi, tDummy.matrix);

        tDummy.position.set(tr.x, 2.65 + bob, tr.z + (Math.cos(tr.rot) > 0 ? -1.4 : 1.4));
        tDummy.rotation.set(0, tr.rot, roll);
        tDummy.updateMatrix();
        tCabInst.setMatrixAt(fi, tDummy.matrix);

        tDummy.position.set(tr.x, 4.9 + bob, tr.z);
        tDummy.rotation.set(0, tr.rot, 0.18 + roll);
        tDummy.updateMatrix();
        tBoomInst.setMatrixAt(fi, tDummy.matrix);
      });
      tHullInst.instanceMatrix.needsUpdate = true;
      tCabInst.instanceMatrix.needsUpdate = true;
      tBoomInst.instanceMatrix.needsUpdate = true;
    };
    rockTrawlers(0); // moor every boat now: with reduced motion the animators never run again
    pier39Animators.push(rockTrawlers);

    // Powell-Hyde Cable Car Wooden Turntable at Victorian Park (Hyde & Beach)
    const ttPt = latLonToXZ(37.80685, -122.42095);
    const ttY = Math.max(1.0, getElevation(ttPt.x, ttPt.z));
    const ttRing = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.8, 0.45, 24),
      new THREE.MeshStandardMaterial({ color: 0x6e5540, roughness: 0.9 })
    );
    ttRing.position.set(ttPt.x, ttY + 0.35, ttPt.z);
    const ttTrack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 10.6), steelMat);
    ttTrack.position.set(ttPt.x, ttY + 0.38, ttPt.z);
    ttTrack.rotation.y = 0.6;
    group.add(ttRing, ttTrack);

    // Warm courtyard holiday string lights floating above The Cannery (Christmas)
    const canneryPt = latLonToXZ(37.80716, -122.41942);
    const canY = Math.max(1.0, getElevation(canneryPt.x, canneryPt.z));
    const canXmas = new THREE.Group();
    const canStrMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
    for (const [px, pz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 5), steelMat);
      post.position.set(canneryPt.x + px, canY + 15.2, canneryPt.z + pz);
      canXmas.add(post);
    }
    for (let k = -2; k <= 2; k++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(28, 0.32, 0.32), canStrMat);
      strip.position.set(canneryPt.x, canY + 17.0, canneryPt.z + k * 6.5);
      canXmas.add(strip);
    }
    christmasProps.add(canXmas);

    // 12D. Hyde Street Pier Historic Ships Fleet (strictly parallel to pier axis rotY = 0.797, clear in -2m water!)
    const hydeShips = new THREE.Group();
    hydeShips.name = 'HydeStreetPierFleet';
    const hydePierRotY = 0.797;

    const balPt = latLonToXZ(37.80958, -122.42228);
    const balclutha = createHydeTallShip();
    balclutha.name = 'Ship_Balclutha';
    balclutha.position.set(balPt.x, 0.65, balPt.z);
    balclutha.rotation.y = hydePierRotY;
    hydeShips.add(balclutha);

    const eurPt = latLonToXZ(37.80932, -122.42105);
    const eureka = createHydeSideWheelFerry(nightMaterials);
    eureka.name = 'Ship_Eureka';
    eureka.position.set(eurPt.x, 0.65, eurPt.z);
    eureka.rotation.y = hydePierRotY;
    hydeShips.add(eureka);

    const thayerPt = latLonToXZ(37.81018, -122.42215);
    const caThayer = createHydeSchooner();
    caThayer.name = 'Ship_CAThayer';
    caThayer.position.set(thayerPt.x, 0.65, thayerPt.z);
    caThayer.rotation.y = hydePierRotY;
    hydeShips.add(caThayer);

    const hydeFleet = [balclutha, eureka, caThayer];
    hydeFleet.forEach((ship) => animatedNodes.add(ship));
    pier39Animators.push((t) => {
      hydeFleet.forEach((ship, i) => {
        ship.position.y = 0.65 + Math.sin(t * 0.8 + i * 1.9) * 0.07;
        ship.rotation.z = Math.sin(t * 0.65 + i * 2.3) * 0.014;
      });
    });

    group.add(hydeShips);
  }

  function setAppearance(themeId) {
    const app = APPEARANCES[themeId] || APPEARANCES.normal;
    const ll = app.landmarkLights;
    salesforceCrownUniforms.uThemeColorA.value.setHex(ll.crownA);
    salesforceCrownUniforms.uThemeColorB.value.setHex(ll.crownB);
    salesforceCrownUniforms.uPatternMode.value = ll.patternMode ?? 0;
    bayBridgeLightUniforms.uThemeColorA.value.setHex(ll.bridgeA);
    bayBridgeLightUniforms.uThemeColorB.value.setHex(ll.bridgeB);
    for (const u of uplightMaterials) {
      u.mat.emissive.setHex(ll.uplightHex);
      const entry = nightMaterials.find((nm) => nm.mat === u.mat);
      if (entry) entry.max = u.baseMax * ll.uplightGain;
    }

    if (app.ferryTower) {
      const isCrimsonHoliday = themeId === 'christmas' || themeId === 'lunar';
      if (fbBelfryMat) {
        fbBelfryMat.color.setHex(0xe7d5b5);
        fbBelfryMat.emissive.setHex(isCrimsonHoliday ? 0x6b2824 : app.ferryTower.belfry);
      }
      if (fbBelfryRecessMat) {
        fbBelfryRecessMat.color.setHex(isCrimsonHoliday ? 0xa81820 : 0x1c2228);
        fbBelfryRecessMat.emissive.setHex(isCrimsonHoliday ? 0xe61e28 : 0x000000);
      }
      if (fbCupolaMat) {
        fbCupolaMat.color.setHex(app.ferryTower.dome);
        fbCupolaMat.emissive.setHex(app.ferryTower.dome);
      }
      if (fbSignMatRef && fbSignTexDefault && fbSignTexXmas) {
        const useXmas = app.ferryTower.signBg === 'christmas';
        const nextTex = useXmas ? fbSignTexXmas : fbSignTexDefault;
        fbSignMatRef.map = nextTex;
        fbSignMatRef.emissiveMap = nextTex;
        fbSignMatRef.emissive.setHex(useXmas ? 0xff6b6b : 0xffe8b0);
        fbSignMatRef.needsUpdate = true;
      }
    }

    const ps = app.pyramidSpire || APPEARANCES.normal.pyramidSpire;
    if (ps) {
      pyramidSpireUniforms.uLow.value.setHex(ps.low);
      pyramidSpireUniforms.uMid.value.setHex(ps.mid);
      pyramidSpireUniforms.uHigh.value.setHex(ps.high);
      pyramidSpireUniforms.uMode.value = ps.mode ?? 0;
      pyramidBeaconScale = ps.beaconScale ?? 20;
      pyramidBeamMaxOpacity = ps.beamOpacity ?? 0.0;
      if (pyramidStarMat) pyramidStarMat.color.setHex(ps.beaconColor ?? 0xfffaf0);
      if (pyramidBeamMat) pyramidBeamMat.color.setHex(ps.beaconColor ?? 0xfffaf0);
    }

    // Coit Tower: authentic warm-white architectural floodlighting + golden-amber loggia on Christmas
    if (coitShaftMatRef) {
      coitShaftMatRef.emissive.setHex(themeId === 'christmas' ? 0xfff2d4 : ll.uplightHex);
    }
    if (coitLoggiaMatRef) {
      const goldenLoggia = themeId === 'normal' || themeId === 'christmas' || themeId === 'fleetweek';
      coitLoggiaMatRef.emissive.setHex(goldenLoggia ? 0xffcf70 : ll.crownA);
    }

    // SF City Hall: keep limestone as stone, light alternating colonnade bays, dome, lantern & spire!
    if (app.cityHallColors) {
      if (cityHallFacadeMat) {
        cityHallFacadeMat.color.setHex(0xe2dccb);
        cityHallFacadeMat.emissive.setHex(0xffdfb0);
      }
      if (cityHallDrumMat) {
        cityHallDrumMat.color.setHex(0xe6e0d0);
        cityHallDrumMat.emissive.setHex(0xffe4b8);
      }
      if (cityHallDomeMat) {
        cityHallDomeMat.color.setHex(themeId === 'christmas' ? 0x16a84c : 0x5c807c);
        cityHallDomeMat.emissive.setHex(
          themeId === 'christmas' ? 0x14e05c
            : themeId === 'pride' ? 0x7b2cbf
            : themeId === 'fleetweek' ? 0x1a3fa8
            : app.cityHallColors.dome
        );
      }
      if (cityHallLanternMat) {
        cityHallLanternMat.color.setHex(themeId === 'christmas' ? 0xe64828 : 0xeee8d8);
        cityHallLanternMat.emissive.setHex(
          themeId === 'christmas' ? 0xff6b2c
            : themeId === 'pride' ? 0xffd43b
            : themeId === 'fleetweek' ? 0xf4f8ff
            : app.cityHallColors.drum
        );
      }
      if (cityHallSpireMat) {
        cityHallSpireMat.color.setHex(themeId === 'christmas' ? 0x1ae060 : 0xe6be4d);
        cityHallSpireMat.emissive.setHex(
          themeId === 'christmas' ? 0x1aff6e
            : themeId === 'pride' ? 0xff5a20
            : themeId === 'fleetweek' ? 0xffcc40
            : app.cityHallColors.dome
        );
      }
      if (chBayMats.size > 0) {
        if (themeId === 'pride') {
          const prideBays = [
            [0x9e1218, 0xe41e24], // red
            [0xb84c08, 0xf57c10], // orange
            [0xb89608, 0xf2cb18], // yellow
            [0x0d6b24, 0x14a838], // green
            [0x123cb8, 0x1c64ff], // blue
            [0x5a1482, 0x9824d8], // violet
          ];
          for (const [key, mat] of chBayMats.entries()) {
            const rainbowIdx = Number(key.split('_')[1]);
            const [baseHex, emHex] = prideBays[rainbowIdx];
            mat.color.setHex(baseHex);
            mat.emissive.setHex(emHex);
          }
        } else {
          const bayPalettes = {
            normal: [0x26384a, 0xffdc96, 0x26384a, 0xffdc96],
            christmas: [0x0f8a42, 0x10c858, 0xa81c22, 0xd82830],
            july4: [0x1d4fd8, 0x2f6ff0, 0xb8222a, 0xe0323a],
            fleetweek: [0x122a66, 0x1d4ab8, 0xb88618, 0xffc838],
            lunar: [0xc81e1e, 0xe82e28, 0xd9a828, 0xf5be38],
          };
          const bp = bayPalettes[themeId] || bayPalettes.normal;
          for (const [key, mat] of chBayMats.entries()) {
            const oldIdx = key.startsWith('0_') ? 0 : 1;
            mat.color.setHex(oldIdx === 0 ? bp[0] : bp[2]);
            mat.emissive.setHex(oldIdx === 0 ? bp[1] : bp[3]);
          }
        }
      }
    }

    // Lombard Street: deep winter evergreens in Christmas mode, hydrangeas otherwise
    if (lombardBushInstRef && lombardBushDefaultHexes.length > 0) {
      const winterGreens = [0x265432, 0x2f643b, 0x3a7042];
      const tc = new THREE.Color();
      for (let i = 0; i < lombardBushDefaultHexes.length; i++) {
        tc.setHex(themeId === 'christmas' ? winterGreens[i % winterGreens.length] : lombardBushDefaultHexes[i]);
        lombardBushInstRef.setColorAt(i, tc);
      }
      if (lombardBushInstRef.instanceColor) lombardBushInstRef.instanceColor.needsUpdate = true;
    }

    if (ghirSignMatRef && ghirSignTexDefault && ghirSignTexXmas) {
      const useXmas = themeId === 'christmas' || themeId === 'lunar';
      const nextGhirTex = useXmas ? ghirSignTexXmas : ghirSignTexDefault;
      ghirSignMatRef.map = nextGhirTex;
      ghirSignMatRef.emissiveMap = nextGhirTex;
      ghirSignMatRef.emissive.setHex(0xffffff);
      ghirSignMatRef.needsUpdate = true;
    }

    christmasProps.visible = themeId === 'christmas';
    lunarProps.visible = themeId === 'lunar';
  }

  // =========================================================================
  // 12. FIDI SIGNATURE SKYLINE TOWERS (555 California, 181 Fremont, 101 California)
  // =========================================================================
  {
    const fidiHeroGroup = new THREE.Group();
    fidiHeroGroup.name = 'FiDiSignatureSkylineTowers';

    const darkGraniteMat = new THREE.MeshStandardMaterial({ color: 0x2c292b, roughness: 0.42, metalness: 0.22 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x283038, roughness: 0.38, metalness: 0.65 });
    const carnelianPierMat = new THREE.MeshStandardMaterial({ color: 0x723d35, roughness: 0.34, metalness: 0.24 });
    const silverSteelMat = new THREE.MeshStandardMaterial({ color: 0xdce4ec, roughness: 0.32, metalness: 0.65 });
    const warmGraniteMat = new THREE.MeshStandardMaterial({ color: 0xc2b0a2, roughness: 0.68, metalness: 0.08 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x4f7c44, roughness: 0.88 });
    const beaconRedMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2218,
      emissiveIntensity: 0.0,
      roughness: 0.3,
    });
    nightMaterials.push({ mat: beaconRedMat, max: 2.2 });

    // --- 12A. 555 California Street (Bank of America Center, 226 m) ---
    {
      const cx = 266.28, cz = 221.23, rotY = 0.1579;
      const baseY = getElevation(cx, cz);
      const t555 = new THREE.Group();
      t555.name = 'Hero555California';
      t555.position.set(cx, baseY, cz);
      t555.rotation.y = rotY;

      const tx555 = create555CaliforniaTexture();
      const mat555 = new THREE.MeshStandardMaterial({
        map: tx555.map,
        emissive: new THREE.Color(0xffdca2),
        emissiveMap: tx555.emissiveMap,
        emissiveIntensity: 0.0,
        roughness: 0.36,
        metalness: 0.28,
      });
      nightMaterials.push({ mat: mat555, max: 0.78 });

      // Deep dark-granite foundation plinth extending -8 m underground
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(80, 10.4, 41), darkGraniteMat);
      plinth.position.y = -3.8;
      plinth.receiveShadow = true;
      t555.add(plinth);

      // Sculptural black granite "Banker's Heart" monolith on the NE California St plaza
      const heart = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 0), darkGraniteMat);
      heart.scale.set(1.25, 0.85, 0.9);
      heart.position.set(28, 3.6, -15.5);
      heart.rotation.set(0.25, 0.65, 0.12);
      heart.castShadow = true;
      t555.add(heart);

      // Lower plaza recess + main shaft (74 × 156 × 34 m)
      const lobby = new THREE.Mesh(new THREE.BoxGeometry(70, 9.5, 30), darkMetalMat);
      lobby.position.y = 5.5;
      t555.add(lobby);

      const mainShaft = new THREE.Mesh(new THREE.BoxGeometry(74, 148, 34), mat555);
      mainShaft.position.y = 82.0;
      mainShaft.castShadow = true;
      mainShaft.receiveShadow = true;
      t555.add(mainShaft);

      // Vertical carnelian-red saw-tooth bay-window pier ribs along all 4 sides
      const ribLongGeo = new THREE.BoxGeometry(1.15, 148, 1.45);
      for (let rx = -33; rx <= 33; rx += 5.5) {
        const ribN = new THREE.Mesh(ribLongGeo, carnelianPierMat);
        ribN.position.set(rx, 82.0, -17.35);
        ribN.rotation.y = Math.PI / 4;
        const ribS = new THREE.Mesh(ribLongGeo, carnelianPierMat);
        ribS.position.set(rx, 82.0, 17.35);
        ribS.rotation.y = Math.PI / 4;
        t555.add(ribN, ribS);
      }
      const ribShortGeo = new THREE.BoxGeometry(1.45, 148, 1.15);
      for (let rz = -13.5; rz <= 13.5; rz += 5.4) {
        const ribW = new THREE.Mesh(ribShortGeo, carnelianPierMat);
        ribW.position.set(-37.35, 82.0, rz);
        ribW.rotation.y = Math.PI / 4;
        const ribE = new THREE.Mesh(ribShortGeo, carnelianPierMat);
        ribE.position.set(37.35, 82.0, rz);
        ribE.rotation.y = Math.PI / 4;
        t555.add(ribW, ribE);
      }

      // Stepped mid-upper setback (58 × 38 × 28 m, y = 156..194 m)
      const midTier = new THREE.Mesh(new THREE.BoxGeometry(58, 38, 28), mat555);
      midTier.position.y = 175.0;
      midTier.castShadow = true;
      t555.add(midTier);
      const midCap = new THREE.Mesh(new THREE.BoxGeometry(74.8, 1.6, 34.8), carnelianPierMat);
      midCap.position.y = 156.2;
      t555.add(midCap);
      const midRibGeo = new THREE.BoxGeometry(1.05, 38, 1.35);
      for (let rx = -25; rx <= 25; rx += 5.0) {
        const rN = new THREE.Mesh(midRibGeo, carnelianPierMat);
        rN.position.set(rx, 175.0, -14.3);
        rN.rotation.y = Math.PI / 4;
        const rS = new THREE.Mesh(midRibGeo, carnelianPierMat);
        rS.position.set(rx, 175.0, 14.3);
        rS.rotation.y = Math.PI / 4;
        t555.add(rN, rS);
      }

      // Upper notched crown setback (42 × 28 × 22 m, y = 194..222 m) + louver cap to 226 m
      const topTier = new THREE.Mesh(new THREE.BoxGeometry(42, 28, 22), mat555);
      topTier.position.y = 208.0;
      topTier.castShadow = true;
      t555.add(topTier);
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(58.8, 1.6, 28.8), carnelianPierMat);
      topCap.position.y = 194.2;
      t555.add(topCap);

      const mechScreen = new THREE.Mesh(new THREE.BoxGeometry(40, 3.8, 20), darkMetalMat);
      mechScreen.position.y = 223.8;
      const crownRim = new THREE.Mesh(new THREE.BoxGeometry(43.2, 1.2, 23.2), carnelianPierMat);
      crownRim.position.y = 225.4;
      t555.add(mechScreen, crownRim);

      const b555 = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), beaconRedMat);
      b555.position.set(17, 227.0, -8);
      t555.add(b555);

      fidiHeroGroup.add(t555);
    }

    // --- 12B. 181 Fremont Tower (244.4 m with silver diagrid exoskeleton & spire) ---
    {
      const cx = 1006.40, cz = 482.50, rotY = 0.7881;
      const baseY = getElevation(cx, cz);
      const t181 = new THREE.Group();
      t181.name = 'Hero181Fremont';
      t181.position.set(cx, baseY, cz);
      t181.rotation.y = rotY;

      const tx181 = create181FremontGlassTexture();
      const glass181Mat = new THREE.MeshStandardMaterial({
        map: tx181.map,
        emissive: new THREE.Color(0xdbeeff),
        emissiveMap: tx181.emissiveMap,
        emissiveIntensity: 0.0,
        roughness: 0.16,
        metalness: 0.72,
      });
      nightMaterials.push({ mat: glass181Mat, max: 0.84 });

      const terraceGlowMat = new THREE.MeshStandardMaterial({
        color: 0x3b5870,
        emissive: new THREE.Color(0xffe0a6),
        emissiveIntensity: 0.0,
        roughness: 0.25,
        metalness: 0.4,
      });
      nightMaterials.push({ mat: terraceGlowMat, max: 1.15 });

      // Deep podium foundation (-8 m underground) + glass lobby podium
      const base181 = new THREE.Mesh(new THREE.BoxGeometry(38, 10.6, 33), darkGraniteMat);
      base181.position.y = -3.7;
      base181.receiveShadow = true;
      const podium181 = new THREE.Mesh(new THREE.BoxGeometry(36, 13.5, 31), glass181Mat);
      podium181.position.y = 7.6;
      podium181.castShadow = true;
      t181.add(base181, podium181);

      // Lower office glass shaft (14..154 m) + sky-terrace notch (154..162 m) + upper residential shaft (162..202 m)
      const lowerShaft = new THREE.Mesh(new THREE.BoxGeometry(33, 140, 28), glass181Mat);
      lowerShaft.position.y = 84.0;
      lowerShaft.castShadow = true;
      lowerShaft.receiveShadow = true;

      const skyNotch = new THREE.Mesh(new THREE.BoxGeometry(30.4, 8.0, 25.4), terraceGlowMat);
      skyNotch.position.y = 158.0;

      const upperShaft = new THREE.Mesh(new THREE.BoxGeometry(32.5, 40, 27.5), glass181Mat);
      upperShaft.position.y = 182.0;
      upperShaft.castShadow = true;
      t181.add(lowerShaft, skyNotch, upperShaft);

      // Heavy vertical corner steel columns
      const colGeo = new THREE.BoxGeometry(1.45, 190, 1.45);
      for (const sx of [-16.6, 16.6]) {
        for (const sz of [-14.1, 14.1]) {
          const col = new THREE.Mesh(colGeo, silverSteelMat);
          col.position.set(sx, 108.0, sz);
          col.castShadow = true;
          t181.add(col);
        }
      }

      // Signature Silver-White Steel Exoskeleton Diagrid X-Bracing (5 mega-tiers)
      const upVec = new THREE.Vector3(0, 1, 0);
      const addStrut = (p0, p1, r = 0.56) => {
        const d = p1.clone().sub(p0);
        const len = d.length();
        if (len < 0.5) return;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), silverSteelMat);
        m.position.copy(p0).add(p1).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(upVec, d.normalize());
        m.castShadow = true;
        t181.add(m);
      };

      const tiersY = [14, 51, 88, 125, 162, 202];
      const hwX = 16.95, hwZ = 14.45;
      for (let ti = 0; ti < tiersY.length - 1; ti++) {
        const y0 = tiersY[ti], y1 = tiersY[ti + 1];
        // North & South X braces
        for (const sz of [-hwZ, hwZ]) {
          addStrut(new THREE.Vector3(-hwX, y0, sz), new THREE.Vector3(hwX, y1, sz), 0.58);
          addStrut(new THREE.Vector3(hwX, y0, sz), new THREE.Vector3(-hwX, y1, sz), 0.58);
        }
        // West & East X braces
        for (const sx of [-hwX, hwX]) {
          addStrut(new THREE.Vector3(sx, y0, -hwZ), new THREE.Vector3(sx, y1, hwZ), 0.58);
          addStrut(new THREE.Vector3(sx, y0, hwZ), new THREE.Vector3(sx, y1, -hwZ), 0.58);
        }
        // Horizontal steel belt ring at tier top
        const belt = new THREE.Mesh(new THREE.BoxGeometry(hwX * 2 + 1.0, 1.35, hwZ * 2 + 1.0), silverSteelMat);
        belt.position.y = y1;
        t181.add(belt);
      }

      // Tapered mechanical crown (202..216 m) + central slender steel spire (216..244.4 m)
      const crown181 = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 18.8, 14.0, 4), glass181Mat);
      crown181.rotation.y = Math.PI / 4;
      crown181.scale.set(1.06, 1.0, 0.92);
      crown181.position.y = 209.0;
      const crownRing = new THREE.Mesh(new THREE.BoxGeometry(22.5, 1.4, 19.5), silverSteelMat);
      crownRing.position.y = 216.0;
      const spire181 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.92, 28.4, 8), silverSteelMat);
      spire181.position.y = 230.2;
      const tipBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 8), beaconRedMat);
      tipBeacon.position.y = 244.6;
      t181.add(crown181, crownRing, spire181, tipBeacon);

      fidiHeroGroup.add(t181);
    }

    // --- 12C. 101 California (183 m faceted cylindrical tower + sloped glass atrium) ---
    {
      const cx = 759.16, cz = 127.44, rotY = 0.1520;
      const baseY = getElevation(cx, cz);
      const t101 = new THREE.Group();
      t101.name = 'Hero101California';
      t101.position.set(cx, baseY, cz);
      t101.rotation.y = rotY;

      const tx101 = create101CaliforniaTexture();
      const mat101 = new THREE.MeshStandardMaterial({
        map: tx101.map,
        emissive: new THREE.Color(0xffe1ae),
        emissiveMap: tx101.emissiveMap,
        emissiveIntensity: 0.0,
        roughness: 0.34,
        metalness: 0.36,
      });
      nightMaterials.push({ mat: mat101, max: 0.76 });

      const atriumGlassMat = new THREE.MeshStandardMaterial({
        color: 0x6ea6c6,
        emissive: new THREE.Color(0xffdfa8),
        emissiveIntensity: 0.0,
        roughness: 0.14,
        metalness: 0.68,
        transparent: true,
        opacity: 0.86,
      });
      nightMaterials.push({ mat: atriumGlassMat, max: 0.72 });

      // Deep stepped warm-granite plaza foundation (-8 m underground)
      const plinth101 = new THREE.Mesh(new THREE.BoxGeometry(78, 10.6, 78), warmGraniteMat);
      plinth101.position.y = -3.7;
      plinth101.receiveShadow = true;
      const plazaStep = new THREE.Mesh(new THREE.BoxGeometry(72, 1.4, 72), warmGraniteMat);
      plazaStep.position.y = 1.9;
      plazaStep.receiveShadow = true;
      t101.add(plinth101, plazaStep);

      // NW corner granite planters with miniature plaza trees
      for (const [px, pz] of [[-26, -24], [-15, -28], [-29, -12]]) {
        const planter = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 1.3, 10), warmGraniteMat);
        planter.position.set(px, 2.9, pz);
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), foliageMat);
        canopy.position.set(px, 6.2, pz);
        canopy.castShadow = true;
        t101.add(planter, canopy);
      }

      // Signature faceted cylindrical drum tower at local (+12, ..., +10)
      const drumX = 12, drumZ = 10;
      const drumMain = new THREE.Mesh(new THREE.CylinderGeometry(24.5, 25.5, 166, 20), mat101);
      drumMain.position.set(drumX, 85.0, drumZ);
      drumMain.castShadow = true;
      drumMain.receiveShadow = true;
      t101.add(drumMain);

      // Vertical granite fin pilasters framing the 20 facets
      const finGeo = new THREE.BoxGeometry(0.95, 164, 1.6);
      for (let k = 0; k < 20; k++) {
        const ang = (k / 20) * Math.PI * 2;
        const fin = new THREE.Mesh(finGeo, warmGraniteMat);
        fin.position.set(drumX + Math.sin(ang) * 25.1, 84.5, drumZ + Math.cos(ang) * 25.1);
        fin.rotation.y = ang;
        t101.add(fin);
      }

      // Stepped upper cylindrical crown setbacks (166..183 m)
      const drumUpperGeo = new THREE.CylinderGeometry(21.5, 22.0, 10.0, 20);
      const duUv = drumUpperGeo.attributes.uv;
      for (let i = 0; i < duUv.count; i++) duUv.setY(i, duUv.getY(i) * (10.0 / 166.0));
      const drumUpper = new THREE.Mesh(drumUpperGeo, mat101);
      drumUpper.position.set(drumX, 171.0, drumZ);
      drumUpper.castShadow = true;
      const drumRim1 = new THREE.Mesh(new THREE.CylinderGeometry(24.9, 24.9, 1.3, 20), warmGraniteMat);
      drumRim1.position.set(drumX, 166.3, drumZ);
      const drumCore = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 16.5, 7.0, 16), darkMetalMat);
      drumCore.position.set(drumX, 179.5, drumZ);
      const drumRim2 = new THREE.Mesh(new THREE.CylinderGeometry(21.9, 21.9, 1.2, 20), warmGraniteMat);
      drumRim2.position.set(drumX, 176.2, drumZ);
      t101.add(drumUpper, drumRim1, drumCore, drumRim2);

      // Signature 45-degree multi-story sloped glass atrium lobby on the NW plaza flank
      const atrium = new THREE.Group();
      atrium.position.set(-10.5, 2.5, -10.5);
      atrium.rotation.y = Math.PI / 4;
      const atriumBody = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 19.5, 24.0, 4), atriumGlassMat);
      atriumBody.rotation.y = Math.PI / 4;
      atriumBody.position.set(0, 12.0, 0);
      atriumBody.scale.set(1.25, 1.0, 0.92);
      atrium.add(atriumBody);
      // Fine structural silver space-frame mullions
      for (const mx of [-11, -5.5, 0, 5.5, 11]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45, 25.0, 0.45), silverSteelMat);
        rib.position.set(mx * 0.85, 12.0, -9.2);
        rib.rotation.x = 0.28;
        atrium.add(rib);
      }
      t101.add(atrium);

      fidiHeroGroup.add(t101);
    }

    group.add(fidiHeroGroup);
  }

  function updateLandmarks(elapsed, nightFactor) {
    for (const item of nightMaterials) {
      item.mat.emissiveIntensity = nightFactor * item.max;
    }
    salesforceCrownUniforms.uTime.value = elapsed;
    salesforceCrownUniforms.uNight.value = nightFactor;
    bayBridgeLightUniforms.uTime.value = elapsed;
    bayBridgeLightUniforms.uNight.value = nightFactor;
    pyramidSpireUniforms.uTime.value = elapsed;
    pyramidSpireUniforms.uNight.value = nightFactor;
    if (pyramidStarMat && pyramidStarSprite) {
      const shimmer = 0.88 + 0.12 * Math.sin(elapsed * 3.1);
      pyramidStarMat.opacity = Math.max(0, (nightFactor - 0.1) * 1.1) * shimmer;
      const sc = pyramidBeaconScale * (0.94 + 0.08 * Math.sin(elapsed * 2.2));
      pyramidStarSprite.scale.set(sc, sc, 1);
    }
    if (pyramidBeamMat) {
      pyramidBeamMat.opacity =
        Math.max(0, (nightFactor - 0.2) * 1.25) *
        pyramidBeamMaxOpacity *
        (0.92 + 0.08 * Math.sin(elapsed * 2.6));
    }
    if (bayBridgeLightsMat && !bayBridgeLightsMat.userData.hasShader) {
      const pulse = 0.7 + 0.3 * Math.sin(elapsed * 1.8);
      bayBridgeLightsMat.emissiveIntensity = 0.1 + nightFactor * 1.6 * pulse;
    }
    halos.update(nightFactor);
    if (!prefersCalm) for (const fn of pier39Animators) fn(elapsed);
  }

  group.updateMatrixWorld(true);
  const halos = createNightHalos(glowSpots.map(([parent, at, radius, color, strength]) => ({
    position: parent.localToWorld(at), radius, color, strength,
  })));
  mergeStatic(group, animatedNodes);
  group.add(halos.points);
  animatedNodes.forEach((node) => mergeStatic(node, animatedNodes));

  return { group, updateLandmarks, setAppearance };
}

function createTiledPlazaTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Rich contrasting charcoal-granite border frame
  ctx.fillStyle = '#5c6064';
  ctx.fillRect(0, 0, size, size);

  // Warm terracotta-brick paver bays separated by slate-granite walkways
  const pad = 20;
  const bays = [
    [pad, pad, 224, 224],
    [268, pad, 224, 224],
    [pad, 268, 224, 224],
    [268, 268, 224, 224],
  ];
  for (const [bx, by, bw, bh] of bays) {
    ctx.fillStyle = '#9c7863';
    ctx.fillRect(bx, by, bw, bh);
    // Subtle brick courses
    for (let ry = 0; ry < bh; ry += 14) {
      const off = ((ry / 14) % 2) * 14;
      for (let rx = -14; rx < bw + 14; rx += 28) {
        const h = Math.sin((bx + rx) * 12.9 + (by + ry) * 78.2) * 43758.5453;
        const t = h - Math.floor(h);
        const r = Math.round(148 + (t - 0.5) * 26);
        const g = Math.round(112 + (t - 0.5) * 20);
        const b = Math.round(92 + (t - 0.5) * 18);
        const x0 = Math.max(bx, bx + rx + off + 1);
        const x1 = Math.min(bx + bw, bx + rx + off + 27);
        if (x1 > x0) {
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(x0, by + ry + 1, x1 - x0, 12);
        }
      }
    }
    ctx.strokeStyle = '#746d66';
    ctx.lineWidth = 4;
    ctx.strokeRect(bx, by, bw, bh);
  }

  // Granite slab grid lines across border walkways
  ctx.strokeStyle = 'rgba(42, 46, 50, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 9);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSandstoneTexture() {
  const size = 512;
  const dC = document.createElement('canvas');
  dC.width = size;
  dC.height = size;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas');
  bC.width = size;
  bC.height = size;
  const b = bC.getContext('2d');

  d.fillStyle = '#efe2cb';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#888888';
  b.fillRect(0, 0, size, size);

  const bh = 24;
  const bw = 56;
  for (let row = 0; row < Math.ceil(size / bh); row++) {
    const y = row * bh;
    const off = (row % 2) * (bw * 0.5);
    for (let col = -1; col <= Math.ceil(size / bw); col++) {
      const h = Math.sin(row * 53.7 + col * 191.3) * 43758.5453;
      const t = h - Math.floor(h);
      const r = Math.round(238 + (t - 0.5) * 18);
      const g = Math.round(224 + (t - 0.5) * 18);
      const bl = Math.round(200 + (t - 0.5) * 18);
      d.fillStyle = `rgb(${r},${g},${bl})`;
      d.fillRect(col * bw + off + 1, y + 1, bw - 2, bh - 2);
      const bv = Math.round(135 + (t - 0.5) * 30);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(col * bw + off + 1, y + 1, bw - 2, bh - 2);
    }
    d.fillStyle = 'rgba(130,115,92,0.22)';
    d.fillRect(0, y, size, 1.5);
    b.fillStyle = '#505050';
    b.fillRect(0, y, size, 2);
  }

  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 1);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/** A round or pointed arch standing on y = 0, `d` deep towards +z. */
function createArchGeometry(w, h, d, pointed = false) {
  const r = w / 2;
  const spring = h - (pointed ? r * 1.5 : r);
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, spring);
  if (pointed) {
    shape.quadraticCurveTo(r * 0.92, spring + r * 0.95, 0, h);
    shape.quadraticCurveTo(-r * 0.92, spring + r * 0.95, -r, spring);
  } else {
    shape.absarc(0, spring, r, 0, Math.PI, false);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 6 });
}

/** The two short ends of the Ferry Building: three arches and pilasters each, like the long sides. */
function addFerryEndArches(fb, { archGlassMat, trimMat, shadowRecessMat }) {
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    fb.add(m);
  };
  const arch = new THREE.CylinderGeometry(2.7, 2.7, 0.7, 16, 1, false, 0, Math.PI);
  arch.rotateZ(Math.PI / 2);
  arch.rotateY(Math.PI / 2);
  const ring = new THREE.TorusGeometry(2.95, 0.3, 6, 16, Math.PI);
  for (const s of [-1, 1]) {
    const z = s * 80.1;
    for (const x of [-8, 0, 8]) {
      add(new THREE.BoxGeometry(5.4, 6.6, 0.7), archGlassMat, x, 4.5, z);
      add(arch, archGlassMat, x, 7.8, z);
      add(ring, trimMat, x, 7.8, z + s * 0.3);
      add(new THREE.BoxGeometry(0.3, 8.8, 0.9), trimMat, x, 5.7, z);
      add(new THREE.BoxGeometry(5.4, 0.3, 0.9), trimMat, x, 7.8, z);
      for (const o of [-1.8, 1.8]) add(new THREE.BoxGeometry(2.2, 4.2, 0.6), archGlassMat, x + o, 14.2, z);
    }
    for (const x of [-12, -4, 4, 12]) add(new THREE.BoxGeometry(1.5, 17, 1.2), trimMat, x, 8.7, z);
    add(new THREE.BoxGeometry(25, 0.8, 1.3), trimMat, 0, 11.4, z);
    add(new THREE.BoxGeometry(25, 0.5, 0.75), shadowRecessMat, 0, 10.8, z);
  }
}

function createClockFaceTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  ctx.fillStyle = '#fffdf6';
  ctx.beginPath();
  ctx.arc(cx, cy, s / 2 - 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#222b33';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Inner minute ring
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (isHour ? 92 : 97), cy + Math.sin(a) * (isHour ? 92 : 97));
    ctx.lineTo(cx + Math.cos(a) * 102, cy + Math.sin(a) * 102);
    ctx.lineWidth = isHour ? 4 : 2;
    ctx.stroke();
  }

  // Crisp Roman numerals I–XII
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#1b2229';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(numerals[i], cx + Math.cos(a) * 74, cy + Math.sin(a) * 74);
  }

  // Ornate clock hands (10:10)
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#151b20';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 42, cy - 26);
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 58, cy - 38);
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#222b33';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGothicStoneTexture() {
  const size = 512;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return [c, c.getContext('2d')];
  };
  const [dCanvas, d] = make();
  const [eCanvas, e] = make();
  const [bCanvas, b] = make();

  d.fillStyle = '#ddd6c8';
  d.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  // Ashlar limestone courses with subtle block variation
  const bh = 16;
  const bw = 40;
  for (let row = 0; row < size / bh; row++) {
    const y = row * bh;
    const off = (row % 2) * (bw * 0.5);
    for (let col = -1; col <= size / bw; col++) {
      const h = Math.sin(row * 71.3 + col * 193.7) * 43758.5453;
      const t = h - Math.floor(h);
      const lum = Math.floor(214 + (t - 0.5) * 24);
      d.fillStyle = `rgb(${lum + 4},${lum},${lum - 10})`;
      d.fillRect(col * bw + off + 1, y + 1, bw - 2, bh - 2);
      b.fillStyle = `rgb(${124 + Math.floor(t * 22)},${124 + Math.floor(t * 22)},${124 + Math.floor(t * 22)})`;
      b.fillRect(col * bw + off + 1, y + 1, bw - 2, bh - 2);
    }
    d.fillStyle = 'rgba(130, 122, 108, 0.25)';
    d.fillRect(0, y, size, 1.5);
    b.fillStyle = '#5a5a5a';
    b.fillRect(0, y, size, 1.5);
  }

  // Tall pointed Gothic lancet stained-glass windows with leaded tracery
  const bays = 4;
  const bayW = size / bays;
  const glassColors = ['#d89b44', '#3b6ea5', '#9e3b45'];
  for (let i = 0; i < bays; i++) {
    const cx = i * bayW + bayW * 0.5;
    const ww = 34;
    const topY = 92;
    const botY = 404;

    const drawArch = (ctx, pad) => {
      ctx.beginPath();
      ctx.moveTo(cx - ww / 2 - pad, botY + pad);
      ctx.lineTo(cx - ww / 2 - pad, topY + 34);
      ctx.quadraticCurveTo(cx - ww / 2 - pad, topY - pad, cx, topY - 12 - pad);
      ctx.quadraticCurveTo(cx + ww / 2 + pad, topY - pad, cx + ww / 2 + pad, topY + 34);
      ctx.lineTo(cx + ww / 2 + pad, botY + pad);
      ctx.closePath();
    };

    // Carved stone arch frame
    drawArch(d, 7);
    d.fillStyle = '#ece6da';
    d.fill();
    drawArch(b, 7);
    b.fillStyle = '#dcdcdc';
    b.fill();

    // Dark stained glass base
    drawArch(d, 0);
    d.fillStyle = '#2d3b4d';
    d.fill();
    drawArch(b, 0);
    b.fillStyle = '#242424';
    b.fill();

    // Subtle colored stained-glass bands + night glow
    drawArch(e, -2);
    const eg = e.createLinearGradient(0, topY, 0, botY);
    eg.addColorStop(0, glassColors[i % glassColors.length]);
    eg.addColorStop(0.5, glassColors[(i + 1) % glassColors.length]);
    eg.addColorStop(1, '#e6b868');
    e.fillStyle = eg;
    e.fill();

    // Leaded stone tracery mullions
    d.fillStyle = '#cfc7b6';
    d.fillRect(cx - 1.5, topY + 6, 3, botY - topY - 6);
    e.fillStyle = '#000000';
    e.fillRect(cx - 1.5, topY + 6, 3, botY - topY - 6);
    for (let my = topY + 56; my < botY; my += 48) {
      d.fillStyle = '#cfc7b6';
      d.fillRect(cx - ww / 2, my, ww, 2.5);
      e.fillStyle = '#000000';
      e.fillRect(cx - ww / 2, my, ww, 2.5);
    }
  }

  const configure = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    diffuseTex: configure(dCanvas, true),
    emissiveTex: configure(eCanvas, true),
    bumpTex: configure(bCanvas, false),
  };
}

function createRoseWindowTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  const r = s / 2 - 4;

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
  grad.addColorStop(0, '#ffe399');
  grad.addColorStop(0.38, '#d44852');
  grad.addColorStop(0.72, '#3565a8');
  grad.addColorStop(1, '#263347');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#d8d0c0';
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.25, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function superellipsePoint(theta, r, n = 3.4) {
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const denom = Math.pow(Math.pow(Math.abs(ct), n) + Math.pow(Math.abs(st), n), 1 / n) || 1;
  return { x: (ct / denom) * r, z: (st / denom) * r };
}

function createSuperellipseObeliskGeometry(yBottom, yTop, rBottom, rTop, radialSegs = 40, heightSegs = 28, openEnded = false) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const y = yBottom + (yTop - yBottom) * t;
    const entasis = openEnded ? 0 : Math.sin(t * Math.PI) * 1.15;
    const r = rBottom + (rTop - rBottom) * t + entasis;
    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const th = u * Math.PI * 2;
      const p = superellipsePoint(th, r, 3.4);
      positions.push(p.x, y, p.z);
      uvs.push(u * 2.0, t);
    }
  }

  const stride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  if (!openEnded) {
    const topCenterIdx = positions.length / 3;
    positions.push(0, yTop, 0);
    uvs.push(0.5, 1.0);
    const topRow = heightSegs * stride;
    for (let ix = 0; ix < radialSegs; ix++) {
      indices.push(topCenterIdx, topRow + ix + 1, topRow + ix);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSuperellipseRingGeometry(radius, tube = 0.34, segs = 44) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const p = superellipsePoint(th, radius, 3.4);
    pts.push(new THREE.Vector3(p.x, 0, p.z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, segs, tube, 5, true);
}

function createSalesforceCurtainWallTextures() {
  const size = 1024;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return [c, c.getContext('2d')];
  };
  const [dC, d] = make();
  const [rC, r] = make();
  const [bC, b] = make();
  const [eC, e] = make();

  // Base silver-blue Pelli glass sky gradient
  const grad = d.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#96bddb');
  grad.addColorStop(0.45, '#7da7ca');
  grad.addColorStop(1, '#5e87aa');
  d.fillStyle = grad;
  d.fillRect(0, 0, size, size);

  r.fillStyle = '#242424'; // ~0.14 glass roughness
  r.fillRect(0, 0, size, size);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  const floors = 58;
  const cols = 32;
  const fh = size / floors;
  const cw = size / cols;

  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    const isMech = f === 1 || f === 18 || f === 38;
    const floorLitBias = Math.sin(f * 3.7 + 1.1) * 0.5 + 0.5;

    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const h = Math.sin(f * 41.3 + c * 113.7) * 43758.5453;
      const t = h - Math.floor(h);

      if (isMech) {
        d.fillStyle = '#4e6375';
        d.fillRect(x, y, cw, fh);
        r.fillStyle = '#888888';
        r.fillRect(x, y, cw, fh);
      } else {
        // Subtle per-pane glass reflection tint
        const alpha = 0.08 + t * 0.14;
        d.fillStyle = t > 0.5 ? `rgba(220,238,255,${alpha})` : `rgba(38,66,94,${alpha})`;
        d.fillRect(x + 2, y + 3, cw - 4, fh - 4);

        // Realistic floor-banded night office lighting
        if (floorLitBias > 0.28 && t > 0.32) {
          const lum = 140 + Math.floor(t * 115);
          e.fillStyle = t > 0.72
            ? `rgb(${lum},${Math.round(lum * 0.9)},${Math.round(lum * 0.74)})`
            : `rgb(${Math.round(lum * 0.85)},${Math.round(lum * 0.92)},${lum})`;
          e.fillRect(x + 3, y + 4, cw - 6, fh - 6);
        }
      }
    }

    // Horizontal aluminum spandrel band / floor slab
    d.fillStyle = '#b9c9d6';
    d.fillRect(0, y, size, 3.2);
    r.fillStyle = '#6c6c6c';
    r.fillRect(0, y, size, 3.2);
    b.fillStyle = '#dcdcdc';
    b.fillRect(0, y, size, 3.2);
    e.fillStyle = '#000000';
    e.fillRect(0, y, size, 3.2);
  }

  // Crisp vertical silver-aluminum mullions
  for (let c = 0; c < cols; c++) {
    const x = c * cw;
    d.fillStyle = '#c8d6e2';
    d.fillRect(x, 0, 2.2, size);
    r.fillStyle = '#6c6c6c';
    r.fillRect(x, 0, 2.2, size);
    b.fillStyle = '#e4e4e4';
    b.fillRect(x, 0, 2.2, size);
    e.fillStyle = '#000000';
    e.fillRect(x, 0, 2.2, size);
  }

  const wrap = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: wrap(dC, true),
    roughnessMap: wrap(rC, false),
    bumpMap: wrap(bC, false),
    emissiveMap: wrap(eC, true),
  };
}

function createSalesforceCrownOverlayTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  // Dark/transparent base lets the LED drum glow cleanly through perforated trellis
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, s, s);

  // Vertical perforated aluminum louvers
  ctx.fillStyle = '#e8edf0';
  for (let x = 0; x < s; x += 8) {
    ctx.fillRect(x, 0, 3.5, s);
  }
  // Horizontal thin trellis rings (sparser toward top for delicate airy crown)
  for (let y = 0; y < s; y += 20) {
    ctx.fillRect(0, y, s, y < 70 ? 2.5 : 4.0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createTransitCenterTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Dark-glazed concourse interior behind the Penrose exoskeleton
  ctx.fillStyle = '#2d4050';
  ctx.fillRect(0, 0, w, h);

  // Signature white perforated Penrose-wave diagonal lattice
  ctx.strokeStyle = '#edf1f5';
  ctx.lineWidth = 6;
  const step = 32;
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h * 0.72, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, h);
    ctx.lineTo(i + h * 0.72, 0);
    ctx.stroke();
  }

  // Secondary undulating aluminum wave bands
  ctx.strokeStyle = '#dce4ec';
  ctx.lineWidth = 4;
  for (let band = 0; band < 4; band++) {
    ctx.beginPath();
    const by = 40 + band * 52;
    for (let x = 0; x <= w; x += 8) {
      const y = by + Math.sin((x / w) * Math.PI * 6 + band * 1.1) * 14;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Top parapet cap & dark ground-level base band
  ctx.fillStyle = '#eef2f5';
  ctx.fillRect(0, 0, w, 18);
  ctx.fillStyle = '#26323d';
  ctx.fillRect(0, h - 22, w, 22);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSalesforceParkTexture() {
  const w = 256;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Rich multi-shade garden bed lawn base
  ctx.fillStyle = '#4a803b';
  ctx.fillRect(0, 0, w, h);

  // Subtle botanical bed patches
  const shades = ['#3e6e31', '#5a9145', '#689c4e', '#467438'];
  for (let i = 0; i < 42; i++) {
    const ph = Math.sin(i * 37.3 + 1.4) * 43758.5453;
    const py = ((i + 0.5) / 42) * h;
    const px = 28 + (ph - Math.floor(ph)) * (w - 56);
    ctx.fillStyle = shades[i % shades.length];
    ctx.beginPath();
    ctx.ellipse(px, py, 36, 48, (i % 3) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central amphitheater lawn oval
  ctx.fillStyle = '#6da652';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, 54, 110, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sinuous tan granite walking paths weaving the length of Salesforce Park
  ctx.strokeStyle = '#c9beab';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y <= h; y += 16) {
    const x = w / 2 + Math.sin((y / h) * Math.PI * 5) * 48;
    if (y === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#d8cebc';
  ctx.lineWidth = 10;
  ctx.beginPath();
  for (let y = 0; y <= h; y += 16) {
    const x = w / 2 - Math.sin((y / h) * Math.PI * 5) * 42;
    if (y === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTruncatedPyramidGeometry(baseW, topW, y0, y1) {
  const hb = baseW / 2;
  const ht = topW / 2;
  const cornersB = [
    [-hb, y0, hb],
    [hb, y0, hb],
    [hb, y0, -hb],
    [-hb, y0, -hb],
  ];
  const cornersT = [
    [-ht, y1, ht],
    [ht, y1, ht],
    [ht, y1, -ht],
    [-ht, y1, -ht],
  ];

  const pos = [];
  const uvs = [];
  // 4 outward-facing trapezoidal faces with planar horizontal UVs
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const b0 = cornersB[i];
    const b1 = cornersB[j];
    const t0 = cornersT[i];
    const t1 = cornersT[j];

    pos.push(
      b0[0], b0[1], b0[2],
      b1[0], b1[1], b1[2],
      t1[0], t1[1], t1[2],
      b0[0], b0[1], b0[2],
      t1[0], t1[1], t1[2],
      t0[0], t0[1], t0[2]
    );
    uvs.push(
      0, 0,
      1, 0,
      1, 1,
      0, 0,
      1, 1,
      0, 1
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createTransamericaTextures() {
  const size = 1024;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return [c, c.getContext('2d')];
  };
  const [dC, d] = make();
  const [bC, b] = make();
  const [eC, e] = make();

  // Crushed-white-quartz precast concrete
  d.fillStyle = '#f1ede4';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#dcdcdc';
  b.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  const floors = 48;
  const fh = size / floors;
  const winCols = 24;
  const cw = size / winCols;

  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    const winY = y + fh * 0.34;
    const winH = fh * 0.44;
    const litRowBias = Math.sin(f * 4.3 + 0.7) * 0.5 + 0.5;

    // Fine recessed dark-bronze horizontal window strip
    d.fillStyle = '#2c3b47';
    d.fillRect(0, winY, size, winH);
    b.fillStyle = '#383838';
    b.fillRect(0, winY, size, winH);

    // Subtle per-window shade + night illumination
    for (let c = 0; c < winCols; c++) {
      const h = Math.sin(f * 61.7 + c * 131.3) * 43758.5453;
      const t = h - Math.floor(h);
      const x = c * cw;
      if (litRowBias > 0.32 && t > 0.36) {
        const lum = 155 + Math.floor(t * 100);
        e.fillStyle = `rgb(${lum},${Math.round(lum * 0.87)},${Math.round(lum * 0.68)})`;
        e.fillRect(x + 3, winY + 1, cw - 6, winH - 2);
      }
      // Fine vertical precast quartz ribs subdividing each window ribbon
      d.fillStyle = '#ece7dc';
      d.fillRect(x, y, 4.5, fh);
      b.fillStyle = '#f2f2f2';
      b.fillRect(x, y, 4.5, fh);
      e.fillStyle = '#000000';
      e.fillRect(x, y, 4.5, fh);
    }

    // Crisp precast floor spandrel joint
    d.fillStyle = 'rgba(130,122,108,0.22)';
    d.fillRect(0, y, size, 1.5);
  }

  const wrap = (c, srgb) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: wrap(dC, true),
    bumpMap: wrap(bC, false),
    emissiveMap: wrap(eC, true),
  };
}

function createHorizontalLouverTexture(slatCol, gapCol) {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = gapCol;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = slatCol;
  for (let y = 0; y < s; y += 8) {
    ctx.fillRect(0, y, s, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPyramidSpireTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, s, s);
  // Crisp horizontal metallic aluminum louvers with translucent gaps
  ctx.fillStyle = '#dfe6ec';
  for (let y = 0; y < s; y += 10) {
    ctx.fillRect(0, y, s, 4.5);
  }
  // Vertical corner ribs
  ctx.fillRect(0, 0, 12, s);
  ctx.fillRect(s - 12, 0, 12, s);
  ctx.fillRect(s / 2 - 4, 0, 8, s);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createBridgeHighwayTexture() {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Dark weathered highway asphalt
  ctx.fillStyle = '#434b54';
  ctx.fillRect(0, 0, w, h);

  // Subtle tire-wear lane tracks
  const laneCount = 5;
  const margin = 16;
  const laneW = (w - margin * 2) / laneCount;
  for (let l = 0; l < laneCount; l++) {
    const lx = margin + l * laneW;
    ctx.fillStyle = 'rgba(28,32,38,0.22)';
    ctx.fillRect(lx + laneW * 0.2, 0, laneW * 0.22, h);
    ctx.fillRect(lx + laneW * 0.58, 0, laneW * 0.22, h);
  }

  // Yellow left shoulder line & white right shoulder line
  ctx.fillStyle = '#e5b842';
  ctx.fillRect(margin - 3, 0, 4, h);
  ctx.fillStyle = '#eef1f4';
  ctx.fillRect(w - margin - 1, 0, 4, h);

  // White dashed lane dividers (4 internal dividers for 5 lanes)
  ctx.fillStyle = 'rgba(238,242,246,0.9)';
  for (let l = 1; l < laneCount; l++) {
    const x = margin + l * laneW - 1.5;
    for (let y = 0; y < h; y += 64) {
      ctx.fillRect(x, y + 8, 3, 30);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArtDecoConcreteTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  d.fillStyle = '#ece6da'; d.fillRect(0, 0, s, s);
  b.fillStyle = '#808080'; b.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 16) {
    d.fillStyle = 'rgba(130,122,108,0.2)'; d.fillRect(x, 0, 2, s);
    b.fillStyle = '#5c5c5c'; b.fillRect(x, 0, 2, s);
    d.fillStyle = 'rgba(255,252,245,0.28)'; d.fillRect(x + 4, 0, 8, s);
    b.fillStyle = '#c0c0c0'; b.fillRect(x + 4, 0, 8, s);
  }
  for (let y = 0; y < s; y += 32) {
    d.fillStyle = 'rgba(120,112,98,0.16)'; d.fillRect(0, y, s, 1.5);
    b.fillStyle = '#626262'; b.fillRect(0, y, s, 1.5);
  }
  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2); t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC, true), bumpMap: wrap(bC, false) };
}

function createPierShopFacadeTexture() {
  const s = 512;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');

  // Weathered coastal grey-brown timber siding with crisp off-white trim
  const plankTones = ['#8e8378', '#7f766d', '#9a8f83', '#756c63', '#887e73', '#83796e'];
  b.fillStyle = '#909090'; b.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);

  const plankW = 16;
  for (let x = 0; x < s; x += plankW) {
    const h = Math.sin(x * 13.7 + 4.1) * 43758.5453;
    const t = h - Math.floor(h);
    const toneIdx = Math.floor(t * plankTones.length);
    d.fillStyle = plankTones[toneIdx];
    d.fillRect(x, 0, plankW, s);
    const bt = Math.round(135 + t * 48);
    b.fillStyle = `rgb(${bt},${bt},${bt})`;
    b.fillRect(x + 1, 0, plankW - 2, s);
    // Subtle vertical wood grain streaks
    d.fillStyle = t > 0.5 ? 'rgba(255,245,230,0.06)' : 'rgba(42,30,20,0.08)';
    d.fillRect(x + 3, 0, 2, s);
    d.fillRect(x + 10, 0, 1.5, s);
    // Crisp dark board-and-batten seam
    d.fillStyle = 'rgba(38,28,20,0.42)';
    d.fillRect(x, 0, 2, s);
    b.fillStyle = '#383838';
    b.fillRect(x, 0, 2, s);
  }
  // Subtle salt-air lower weathering & horizontal floor belt trim
  const grad = d.createLinearGradient(0, s * 0.72, 0, s);
  grad.addColorStop(0, 'rgba(38,30,24,0.0)');
  grad.addColorStop(1, 'rgba(38,30,24,0.22)');
  d.fillStyle = grad; d.fillRect(0, s * 0.72, s, s * 0.28);
  d.fillStyle = '#f0eee9'; d.fillRect(0, 246, s, 10);
  d.fillStyle = 'rgba(42,30,20,0.35)'; d.fillRect(0, 256, s, 3);
  b.fillStyle = '#d8d8d8'; b.fillRect(0, 246, s, 10);

  // Two-story coastal shopfront fenestration (Level-2 multi-pane + Level-1 wide display windows)
  const glowPalette = ['#ffcf7a', '#ffd98c', '#ffe4a4', '#ffc768'];
  // Level 2 windows
  for (let i = 0; i < 4; i++) {
    const wx = 26 + i * 124;
    const wy = 66;
    const ww = 76;
    const wh = 128;
    const h = Math.sin(i * 41.3 + 7.2) * 43758.5453;
    const t = h - Math.floor(h);
    d.fillStyle = '#f0eee9'; d.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
    d.fillStyle = '#243544'; d.fillRect(wx, wy, ww, wh);
    b.fillStyle = '#525252'; b.fillRect(wx, wy, ww, wh);
    if (t > 0.22) {
      e.fillStyle = glowPalette[i % glowPalette.length];
      e.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
    }
    // Crisp window mullions
    d.fillStyle = '#f0eee9';
    d.fillRect(wx + ww / 2 - 2.5, wy, 5, wh);
    d.fillRect(wx, wy + wh * 0.34, ww, 4);
    d.fillRect(wx, wy + wh * 0.67, ww, 4);
    e.fillStyle = '#000000';
    e.fillRect(wx + ww / 2 - 2.5, wy, 5, wh);
    e.fillRect(wx, wy + wh * 0.34, ww, 4);
    e.fillRect(wx, wy + wh * 0.67, ww, 4);
  }
  // Level 1 wide storefront display windows
  for (let i = 0; i < 3; i++) {
    const wx = 22 + i * 164;
    const wy = 290;
    const ww = 136;
    const wh = 166;
    d.fillStyle = '#f0eee9'; d.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
    d.fillStyle = '#5e564e'; d.fillRect(wx - 8, wy + wh + 8, ww + 16, 48);
    d.fillStyle = '#1e2f3d'; d.fillRect(wx, wy, ww, wh);
    b.fillStyle = '#484848'; b.fillRect(wx, wy, ww, wh);
    // Almost all Level-1 shops lit warmly at dusk/night
    e.fillStyle = glowPalette[(i + 1) % glowPalette.length];
    e.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
    // Storefront transom & vertical mullions
    d.fillStyle = '#f0eee9';
    d.fillRect(wx, wy + 42, ww, 5);
    d.fillRect(wx + ww / 3 - 2, wy, 4, wh);
    d.fillRect(wx + (ww * 2) / 3 - 2, wy, 4, wh);
    e.fillStyle = '#000000';
    e.fillRect(wx, wy + 42, ww, 5);
    e.fillRect(wx + ww / 3 - 2, wy, 4, wh);
    e.fillRect(wx + (ww * 2) / 3 - 2, wy, 4, wh);
  }

  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC, true), bumpMap: wrap(bC, false), emissiveMap: wrap(eC, true) };
}

function createBoardwalkPlankTexture() {
  const s = 512;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  const tones = ['#9b856d', '#8d7861', '#a79279', '#836e58', '#968068'];
  b.fillStyle = '#909090'; b.fillRect(0, 0, s, s);
  const pH = 16;
  for (let y = 0; y < s; y += pH) {
    const row = y / pH;
    const h = Math.sin(row * 19.7 + 2.3) * 43758.5453;
    const t = h - Math.floor(h);
    d.fillStyle = tones[Math.floor(t * tones.length)];
    d.fillRect(0, y, s, pH);
    const bv = Math.round(135 + t * 44);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y + 1, s, pH - 2);
    // Subtle grain line
    d.fillStyle = 'rgba(255,244,228,0.06)';
    d.fillRect(0, y + 5, s, 2);
    // Dark seam between planks
    d.fillStyle = 'rgba(42,32,22,0.48)';
    d.fillRect(0, y, s, 2);
    b.fillStyle = '#303030';
    b.fillRect(0, y, s, 2);
    // Staggered butt joints & joist bolt dots
    const jointX = ((row * 137) % (s - 64)) + 32;
    d.fillStyle = 'rgba(38,28,20,0.45)';
    d.fillRect(jointX, y, 2, pH);
    d.fillStyle = 'rgba(35,28,22,0.5)';
    d.fillRect(jointX - 7, y + 4, 2, 2);
    d.fillRect(jointX - 7, y + 10, 2, 2);
    d.fillRect(jointX + 6, y + 4, 2, 2);
    d.fillRect(jointX + 6, y + 10, 2, 2);
  }
  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC, true), bumpMap: wrap(bC, false) };
}

function createStandingSeamRoofTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  d.fillStyle = '#d4dae0'; d.fillRect(0, 0, s, s);
  b.fillStyle = '#808080'; b.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 16) {
    const h = Math.sin(x * 11.3 + 5.7) * 43758.5453;
    const t = h - Math.floor(h);
    const v = Math.round(196 + t * 28);
    d.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    d.fillRect(x + 2, 0, 14, s);
    // Standing seam rib
    d.fillStyle = 'rgba(32,42,54,0.34)'; d.fillRect(x, 0, 2, s);
    d.fillStyle = 'rgba(255,255,255,0.28)'; d.fillRect(x + 2, 0, 2, s);
    b.fillStyle = '#e0e0e0'; b.fillRect(x, 0, 2.5, s);
    b.fillStyle = '#505050'; b.fillRect(x + 2.5, 0, 1.5, s);
  }
  // Subtle salt-air horizontal lap lines
  for (let y = 0; y < s; y += 64) {
    d.fillStyle = 'rgba(40,50,62,0.14)'; d.fillRect(0, y, s, 2);
  }
  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC, true), bumpMap: wrap(bC, false) };
}

function createStripedAwningTexture(hexA, hexB) {
  const s = 128;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const stripes = 8;
  const sw = s / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? hexA : hexB;
    ctx.fillRect(i * sw, 0, sw + 0.5, s);
  }
  // Subtle scalloped bottom trim shadow
  ctx.fillStyle = 'rgba(20,24,28,0.22)';
  for (let i = 0; i < stripes; i++) {
    ctx.beginPath();
    ctx.arc(i * sw + sw / 2, s - 6, sw * 0.55, 0, Math.PI, false);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function createAquariumGlassTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');

  const grad = d.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#1e7898');
  grad.addColorStop(0.5, '#195f7c');
  grad.addColorStop(1.0, '#123e54');
  d.fillStyle = grad; d.fillRect(0, 0, s, s);
  b.fillStyle = '#707070'; b.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);

  // Glowing Pacific aqua interior gallery bands
  const eGrad = e.createLinearGradient(0, 32, 0, s - 28);
  eGrad.addColorStop(0.0, '#2bb8d6');
  eGrad.addColorStop(0.5, '#4ee2f5');
  eGrad.addColorStop(1.0, '#1d86a8');
  e.fillStyle = eGrad;
  e.fillRect(0, 36, s, 86);
  e.fillRect(0, 148, s, 80);

  // Vertical ribbed glass fins & aluminum mullions
  for (let x = 0; x < s; x += 16) {
    d.fillStyle = 'rgba(210,242,250,0.42)'; d.fillRect(x, 0, 3, s);
    d.fillStyle = 'rgba(10,36,52,0.35)'; d.fillRect(x + 3, 0, 2, s);
    b.fillStyle = '#e0e0e0'; b.fillRect(x, 0, 3, s);
    e.fillStyle = '#000000'; e.fillRect(x, 0, 3, s);
  }
  // Horizontal transom ribs
  for (const ty of [34, 124, 146, 228]) {
    d.fillStyle = 'rgba(215,235,244,0.65)'; d.fillRect(0, ty, s, 5);
    b.fillStyle = '#c8c8c8'; b.fillRect(0, ty, s, 5);
    e.fillStyle = '#000000'; e.fillRect(0, ty, s, 5);
  }

  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.repeat.set(2, 1); t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC, true), bumpMap: wrap(bC, false), emissiveMap: wrap(eC, true) };
}

function createCarouselRoofTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const segs = 16;
  const sw = w / segs;
  // Photo 2: light powder-blue & crisp white alternating stripes
  const palette = ['#78a4c8', '#f4f6f8'];
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(i * sw, 0, sw + 1, h);
    ctx.fillStyle = '#b8cad8';
    ctx.fillRect(i * sw, 0, 2, h);
  }
  // Clean slate-blue scalloped rim valence with white trim & warm ivory bead dots
  ctx.fillStyle = '#3a5a78';
  ctx.fillRect(0, h - 42, w, 42);
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, h - 45, w, 5);
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#78a4c8' : '#f4f6f8';
    ctx.beginPath();
    ctx.arc(i * sw + sw / 2, h - 20, sw * 0.48, 0, Math.PI, false);
    ctx.fill();
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath();
    ctx.arc(i * sw + sw / 2, h - 22, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createHerringboneBrickTexture() {
  const s = 128;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b3e30'; ctx.fillRect(0, 0, s, s);
  const colors = ['#b84e39', '#a64231', '#c45b43', '#9d3e2e'];
  for (let y = 0; y < s; y += 16) {
    const off = ((y / 16) % 2) * 16;
    for (let x = -16; x < s + 16; x += 32) {
      ctx.fillStyle = colors[Math.abs((x + y) / 16) % colors.length];
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createLabyrinthTexture() {
  const s = 256;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2, cy = s / 2;
  ctx.fillStyle = '#dbd3c2'; ctx.fillRect(0, 0, s, s);
  for (let r = 118; r >= 18; r -= 16) {
    ctx.strokeStyle = r % 32 === 6 ? '#7f7568' : '#b2a694';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Cross axis paths
  ctx.strokeStyle = '#ece6d8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(cx, 10); ctx.lineTo(cx, s - 10);
  ctx.moveTo(10, cy); ctx.lineTo(s - 10, cy);
  ctx.stroke();
  ctx.fillStyle = '#8b7f6e';
  ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createJadeTileTexture() {
  const s = 256;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const b = document.createElement('canvas'); b.width = s; b.height = s;
  const bctx = b.getContext('2d');
  ctx.fillStyle = '#1f7a58'; ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#707070'; bctx.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#124c38');
    g.addColorStop(0.5, '#3aa67e');
    g.addColorStop(1, '#124c38');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 16, s);
    bctx.fillStyle = '#c8c8c8'; bctx.fillRect(x + 4, 0, 8, s);
    bctx.fillStyle = '#404040'; bctx.fillRect(x, 0, 3, s);
  }
  for (let y = 0; y < s; y += 24) {
    ctx.fillStyle = 'rgba(10,36,28,0.38)'; ctx.fillRect(0, y, s, 3);
    bctx.fillStyle = '#383838'; bctx.fillRect(0, y, s, 2);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping; bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  return { map, bumpMap };
}

function createChinesePlaqueTexture(chars, bgHex, fgHex) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex; ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = fgHex; ctx.lineWidth = 10; ctx.strokeRect(10, 10, 492, 172);
  ctx.strokeStyle = 'rgba(242,207,102,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(22, 22, 468, 148);
  ctx.fillStyle = fgHex;
  ctx.font = 'bold 88px "PingFang TC", "Hiragino Mincho ProN", "Songti TC", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(chars, 256, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function createStarburstTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  ctx.clearRect(0, 0, s, s);

  // Soft core radial glow
  const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, 92);
  core.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  core.addColorStop(0.14, 'rgba(255,255,255,0.85)');
  core.addColorStop(0.45, 'rgba(220,240,255,0.22)');
  core.addColorStop(1.0, 'rgba(200,230,255,0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, s, s);

  // 4 razor-sharp diffraction spikes (horizontal + vertical)
  const drawSpike = (dx, dy, len, width) => {
    const g = ctx.createLinearGradient(cx - dx * len, cy - dy * len, cx + dx * len, cy + dy * len);
    g.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.46, 'rgba(255,255,255,0.78)');
    g.addColorStop(0.5, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.54, 'rgba(255,255,255,0.78)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.save();
    ctx.strokeStyle = g;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(cx - dx * len, cy - dy * len);
    ctx.lineTo(cx + dx * len, cy + dy * len);
    ctx.stroke();
    ctx.restore();
  };
  drawSpike(1, 0, 124, 5.5);
  drawSpike(0, 1, 124, 5.5);
  drawSpike(0.707, 0.707, 68, 2.5);
  drawSpike(-0.707, 0.707, 68, 2.5);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRedBrickFactoryTexture() {
  const s = 512;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');

  d.fillStyle = '#9a4332';
  d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, s, s);

  for (let y = 0; y < s; y += 12) {
    const off = ((y / 12) % 2) * 14;
    for (let x = -14; x < s + 14; x += 28) {
      const h = Math.sin(x * 12.9 + y * 78.2) * 43758.5453;
      const t = h - Math.floor(h);
      d.fillStyle = `rgb(${Math.round(145 + t * 28)},${Math.round(62 + t * 18)},${Math.round(46 + t * 14)})`;
      d.fillRect(x + off + 1, y + 1, 26, 10);
    }
  }
  // 4x6 arched industrial factory windows
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const wx = col * (s / 6) + 18;
      const wy = row * (s / 4) + 22;
      const ww = 48;
      const wh = 82;
      d.fillStyle = '#e4dac8';
      d.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      d.fillStyle = '#24323f';
      d.fillRect(wx, wy, ww, wh);
      if ((row * 7 + col * 5) % 2 === 0 && (row + col) % 3 !== 1) {
        e.fillStyle = (row + col) % 2 === 0 ? '#ffc46e' : '#e0a054';
        e.fillRect(wx + 4, wy + 5, ww - 8, wh - 10);
      }
      d.fillStyle = '#c8beac';
      d.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      d.fillRect(wx, wy + wh / 2 - 1.5, ww, 3);
    }
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.RepeatWrapping; emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createGhirardelliSignTexture(isChristmas = false) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#18202c';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = isChristmas ? '#1ee060' : '#f5f0dc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 1004, 172);
  const word = 'GHIRARDELLI';
  ctx.font = 'bold 116px "Georgia", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startX = 94;
  const step = (1024 - 188) / (word.length - 1);
  for (let i = 0; i < word.length; i++) {
    ctx.fillStyle = isChristmas ? (i % 2 === 0 ? '#ff3636' : '#24e66a') : '#fff8e2';
    ctx.fillText(word[i], startX + i * step, 100);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createWharfCrabSignTexture() {
  const s = 256;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = '#163554';
  ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffdf88'; ctx.lineWidth = 10; ctx.stroke();
  // Red Dungeness crab silhouette
  ctx.fillStyle = '#e6362e';
  ctx.beginPath(); ctx.ellipse(128, 134, 46, 30, 0, 0, Math.PI * 2); ctx.fill();
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#e6362e'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(128 + side * 38, 122); ctx.lineTo(128 + side * 72, 92); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(128 + side * 42, 138); ctx.lineTo(128 + side * 78, 138); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(128 + side * 36, 152); ctx.lineTo(128 + side * 66, 174); ctx.stroke();
  }
  ctx.fillStyle = '#fff8e6';
  ctx.font = 'bold 20px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText("FISHERMAN'S", 128, 62);
  ctx.fillText('WHARF', 128, 206);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createExtrudedHull(halfW, halfLen, height, bowFactor = 0.42, sternRound = 0.85) {
  const s = new THREE.Shape();
  s.moveTo(0, -halfLen); // pointed bow at -Z (after rotateX(PI/2))
  s.quadraticCurveTo(halfW * 0.95, -halfLen * (1 - bowFactor), halfW, -halfLen * 0.25);
  s.lineTo(halfW, halfLen * 0.65);
  s.quadraticCurveTo(halfW * sternRound, halfLen, 0, halfLen);
  s.quadraticCurveTo(-halfW * sternRound, halfLen, -halfW, halfLen * 0.65);
  s.lineTo(-halfW, -halfLen * 0.25);
  s.quadraticCurveTo(-halfW * 0.95, -halfLen * (1 - bowFactor), 0, -halfLen);
  const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height, 0);
  return geo;
}

function createHydeTallShip() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e252c, roughness: 0.68 });
  const redBootMat = new THREE.MeshStandardMaterial({ color: 0x992622, roughness: 0.68 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xa6845c, roughness: 0.86 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf0eadc, roughness: 0.72 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xdfd3be, roughness: 0.62 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.82 });
  const rigMat = new THREE.LineBasicMaterial({ color: 0x2b3036, transparent: true, opacity: 0.55 });

  const hull = new THREE.Mesh(createExtrudedHull(5.2, 33, 5.2, 0.45, 0.9), hullMat);
  hull.castShadow = true;
  const boot = new THREE.Mesh(createExtrudedHull(5.35, 33.4, 1.5, 0.45, 0.9), redBootMat);
  const deck = new THREE.Mesh(createExtrudedHull(4.75, 31.8, 0.45, 0.45, 0.9), deckMat);
  deck.position.y = 5.05;
  // White poop deckhouse & forward deckhouse
  const aftCab = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.2, 10.5), cabinMat);
  aftCab.position.set(0, 6.2, 16);
  const fwdCab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.8, 7.2), cabinMat);
  fwdCab.position.set(0, 6.0, -7);
  // Crisp upward-angled bowsprit straight off the -Z bow
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.44, 13, 6), mastMat);
  bowsprit.rotation.x = Math.PI * 0.42;
  bowsprit.position.set(0, 6.2, -35.8);
  g.add(hull, boot, deck, aftCab, fwdCab, bowsprit);

  const mastTops = [];
  for (const [mz, mh] of [[-15, 30], [1, 35], [17, 27]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.5, mh, 8), mastMat);
    mast.position.set(0, 5.2 + mh / 2, mz);
    mast.castShadow = true;
    g.add(mast);
    mastTops.push(new THREE.Vector3(0, 5.2 + mh * 0.92, mz));
    for (const [fy, fw] of [[0.38, 17], [0.60, 14], [0.80, 10.5], [0.94, 7.2]]) {
      const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, fw, 5), mastMat);
      yard.rotation.z = Math.PI / 2;
      yard.position.set(0, 5.2 + mh * fy, mz - 0.3);
      const furled = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, fw * 0.88, 6), sailMat);
      furled.rotation.z = Math.PI / 2;
      furled.position.set(0, 5.2 + mh * fy - 0.42, mz - 0.3);
      g.add(yard, furled);
    }
  }
  // Fine diagonal stays / rigging lines
  const rigPts = [
    new THREE.Vector3(0, 7.6, -41.5), mastTops[0],
    mastTops[0], mastTops[1],
    mastTops[1], mastTops[2],
    mastTops[2], new THREE.Vector3(0, 7.0, 31),
  ];
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rigPts), rigMat));
  return g;
}

function createHydeSideWheelFerry(nightMats) {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.52 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x354858, roughness: 0.58 });
  const accentRed = new THREE.MeshStandardMaterial({ color: 0xa6342a, roughness: 0.6 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x263848, emissive: 0xffd98a, emissiveIntensity: 0.25 });
  if (nightMats) nightMats.push({ mat: winMat, max: 1.4 });
  const hull = new THREE.Mesh(createExtrudedHull(6.8, 30, 3.6, 0.42, 0.72), whiteMat);
  hull.castShadow = true;
  const rubRail = new THREE.Mesh(createExtrudedHull(7.0, 30.2, 0.55, 0.42, 0.72), accentRed);
  rubRail.position.y = 3.1;
  const upper = new THREE.Mesh(createExtrudedHull(6.0, 24.5, 4.2, 0.42, 0.75), whiteMat);
  upper.position.y = 3.6;
  const wins = new THREE.Mesh(createExtrudedHull(6.15, 22.8, 1.8, 0.42, 0.75), winMat);
  wins.position.y = 4.9;
  const roof = new THREE.Mesh(createExtrudedHull(6.4, 25.2, 0.75, 0.42, 0.75), trimMat);
  roof.position.y = 7.7;
  const pilotHouseF = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 2.4, 10), whiteMat);
  pilotHouseF.position.set(0, 9.6, -11);
  const pilotHouseR = pilotHouseF.clone();
  pilotHouseR.position.z = 11;
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 6.8, 12), new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.42 }));
  stack.position.y = 11.4;
  for (const sx of [-6.9, 6.9]) {
    const pbox = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 1.8, 16, 1, false, 0, Math.PI), whiteMat);
    pbox.rotation.z = Math.PI / 2;
    pbox.position.set(sx, 2.8, 0);
    g.add(pbox);
  }
  g.add(hull, rubRail, upper, wins, roof, pilotHouseF, pilotHouseR, stack);
  return g;
}

function createHydeSchooner() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.72 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xa6845c, roughness: 0.86 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xeae4d6, roughness: 0.74 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xd5c4a8, roughness: 0.62 });
  const rigMat = new THREE.LineBasicMaterial({ color: 0x2b3036, transparent: true, opacity: 0.5 });

  const hull = new THREE.Mesh(createExtrudedHull(4.1, 24, 3.8, 0.46, 0.88), hullMat);
  hull.castShadow = true;
  const deck = new THREE.Mesh(createExtrudedHull(3.75, 23, 0.45, 0.46, 0.88), deckMat);
  deck.position.y = 3.7;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 6.8), cabinMat);
  cab.position.set(0, 4.8, 10);
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 10, 6), mastMat);
  bowsprit.rotation.x = Math.PI * 0.42;
  bowsprit.position.set(0, 4.7, -25.8);
  g.add(hull, deck, cab, bowsprit);

  const tops = [];
  for (const [mz, mh] of [[-11, 22], [1, 24], [13, 21]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, mh, 7), mastMat);
    mast.position.set(0, 3.8 + mh / 2, mz);
    g.add(mast);
    // Horizontal gaff boom along deck
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 9.5, 5), mastMat);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 6.2, mz + 4.8);
    g.add(boom);
    tops.push(new THREE.Vector3(0, 3.8 + mh * 0.92, mz));
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 5.7, -30.5), tops[0], tops[0], tops[1], tops[1], tops[2], tops[2], new THREE.Vector3(0, 5.2, 22),
  ]), rigMat));
  return g;
}

function createSierraGraniteTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  d.fillStyle = '#e4dfd4'; d.fillRect(0, 0, s, s);
  b.fillStyle = '#888888'; b.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const off = ((y / 16) % 2) * 24;
    for (let x = -24; x < s + 24; x += 48) {
      const h = Math.sin(x * 11.7 + y * 53.3) * 43758.5453;
      const t = h - Math.floor(h);
      const tone = Math.round(218 + t * 20);
      d.fillStyle = `rgb(${tone},${tone - 4},${tone - 11})`;
      d.fillRect(x + off + 1, y + 1, 46, 14);
      const bt = Math.round(130 + t * 38);
      b.fillStyle = `rgb(${bt},${bt},${bt})`;
      b.fillRect(x + off + 1, y + 1, 46, 14);
    }
    d.fillStyle = 'rgba(95,88,78,0.22)';
    d.fillRect(0, y, s, 1);
    b.fillStyle = '#505050';
    b.fillRect(0, y, s, 1);
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bC);
  bumpMap.wrapS = THREE.RepeatWrapping; bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  return { map, bumpMap };
}

function createBeauxArtsColonnadeTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');
  d.fillStyle = '#d8d0c0'; d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);
  for (let col = 0; col < 4; col++) {
    const wx = col * 64 + 12;
    d.fillStyle = '#25323f';
    d.fillRect(wx, 24, 40, 206);
    if (col % 2 === 0 || (col === 1)) {
      e.fillStyle = col === 1 ? '#d9a458' : '#ffc972';
      e.fillRect(wx + 4, 30, 32, 194);
    }
    d.fillStyle = '#a89f8e';
    for (let y = 76; y < 224; y += 50) {
      d.fillRect(wx, y, 40, 4);
      e.fillStyle = '#000000'; e.fillRect(wx, y, 40, 4);
      e.fillStyle = col === 1 ? '#d9a458' : '#ffc972';
    }
    d.fillRect(wx + 18, 24, 4, 206);
    e.fillStyle = '#000000'; e.fillRect(wx + 18, 24, 4, 206);
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(2, 1); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createDaviesCurvedGlassTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');
  const grad = d.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#4a6a82');
  grad.addColorStop(0.5, '#2f4c63');
  grad.addColorStop(1.0, '#203242');
  d.fillStyle = grad; d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);
  // 3 glowing golden balcony lobby bands inside curved glass curtain wall
  for (const [by, bh] of [[44, 48], [116, 48], [186, 52]]) {
    e.fillStyle = '#ffcb74';
    e.fillRect(0, by + 6, s, bh - 12);
    d.fillStyle = 'rgba(220,212,196,0.85)';
    d.fillRect(0, by - 5, s, 6);
  }
  d.fillStyle = 'rgba(225,235,244,0.42)';
  for (let x = 0; x < s; x += 24) {
    d.fillRect(x, 0, 2, s);
    e.fillStyle = '#000000'; e.fillRect(x, 0, 2, s);
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(3, 1); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createCeramicPixelTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const bC = document.createElement('canvas'); bC.width = s; bC.height = s;
  const b = bC.getContext('2d');
  for (let y = 0; y < s; y += 16) {
    for (let x = 0; x < s; x += 16) {
      const h = Math.sin(x * 19.3 + y * 41.7) * 43758.5453;
      const t = h - Math.floor(h);
      const v = Math.round(224 + t * 26);
      d.fillStyle = `rgb(${v},${v},${v - 2})`;
      d.fillRect(x + 1, y + 1, 14, 14);
      const bv = Math.round(110 + t * 110);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x + 1, y + 1, 14, 14);
    }
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bC);
  bumpMap.wrapS = THREE.RepeatWrapping; bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);
  return { map, bumpMap };
}

function create555CaliforniaTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');
  d.fillStyle = '#6e3830'; d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);
  const cols = 4, rows = 8;
  const cw = s / cols, rh = s / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = Math.sin(r * 23.1 + c * 47.7) * 43758.5453;
      const t = h - Math.floor(h);
      d.fillStyle = '#252124';
      d.fillRect(c * cw + 10, r * rh + 6, cw - 20, rh - 10);
      d.fillStyle = '#8b4d42';
      d.fillRect(c * cw + 2, r * rh + 1, 6, rh - 2);
      if (t > 0.42) {
        const lum = Math.round(180 + t * 70);
        e.fillStyle = `rgb(${lum},${Math.round(lum * 0.85)},${Math.round(lum * 0.58)})`;
        e.fillRect(c * cw + 12, r * rh + 8, cw - 24, rh - 14);
      }
    }
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 5); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(3, 5); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function create181FremontGlassTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');
  d.fillStyle = '#89adc4'; d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);
  const rows = 10, cols = 6;
  const rh = s / rows, cw = s / cols;
  for (let r = 0; r < rows; r++) {
    const h = Math.sin(r * 17.3 + 5.1) * 43758.5453;
    const rt = h - Math.floor(h);
    d.fillStyle = rt > 0.5 ? '#7ca1ba' : '#96b9cf';
    d.fillRect(0, r * rh + 3, s, rh - 5);
    d.fillStyle = '#c8d6e2';
    d.fillRect(0, r * rh, s, 3);
    for (let c = 0; c < cols; c++) {
      d.fillStyle = 'rgba(220,234,244,0.38)';
      d.fillRect(c * cw, r * rh, 2, rh);
      const hh = Math.sin(r * 31.7 + c * 13.9) * 43758.5453;
      const t = hh - Math.floor(hh);
      if (t > 0.52) {
        const lum = Math.round(180 + t * 72);
        e.fillStyle = `rgb(${Math.round(lum * 0.88)},${Math.round(lum * 0.94)},${lum})`;
        e.fillRect(c * cw + 3, r * rh + 5, cw - 6, rh - 8);
      }
    }
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 6); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(2, 6); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function create101CaliforniaTexture() {
  const s = 256;
  const dC = document.createElement('canvas'); dC.width = s; dC.height = s;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = s; eC.height = s;
  const e = eC.getContext('2d');
  d.fillStyle = '#cbb8a8'; d.fillRect(0, 0, s, s);
  e.fillStyle = '#000000'; e.fillRect(0, 0, s, s);
  const rows = 8, cols = 6;
  const rh = s / rows, cw = s / cols;
  for (let r = 0; r < rows; r++) {
    // Alternating granite spandrel bands and reflective teal-silver glass ribbons
    d.fillStyle = '#5f7e8e';
    d.fillRect(0, r * rh + 10, s, rh - 14);
    d.fillStyle = '#d8c8b8';
    d.fillRect(0, r * rh + 8, s, 2);
    for (let c = 0; c < cols; c++) {
      d.fillStyle = 'rgba(205,190,175,0.45)';
      d.fillRect(c * cw, r * rh + 10, 3, rh - 14);
      const hh = Math.sin(r * 19.3 + c * 29.1) * 43758.5453;
      const t = hh - Math.floor(hh);
      if (t > 0.45) {
        const lum = Math.round(180 + t * 68);
        e.fillStyle = `rgb(${lum},${Math.round(lum * 0.87)},${Math.round(lum * 0.62)})`;
        e.fillRect(c * cw + 4, r * rh + 12, cw - 7, rh - 18);
      }
    }
  }
  const map = new THREE.CanvasTexture(dC);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 5); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(eC);
  emissiveMap.wrapS = THREE.RepeatWrapping; emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(6, 5); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createBeaconBeamTexture() {
  const w = 64;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // In ConeGeometry, v=1 (canvas y=0 with default flipY=true) maps to the narrow apex (seated at y=294.2 after rotateX(Math.PI))
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.25, 'rgba(255,252,240,0.42)');
  g.addColorStop(0.72, 'rgba(255,252,240,0.12)');
  g.addColorStop(1.0, 'rgba(255,252,240,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
