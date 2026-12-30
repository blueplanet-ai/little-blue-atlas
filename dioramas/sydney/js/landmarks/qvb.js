import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * Queen Victoria Building (George McRae, opened 1898):
 * - Full 190 x 30 m golden sandstone Romanesque Revival block along George Street
 * - Real SEMICIRCULAR ARCHED arcade walls and gallery openings (extruded with arch cutouts,
 *   NOT plain rectangles!)
 * - Grand central 19 m-diameter / 60 m-high verdigris copper dome with cupola
 * - 20 smaller copper domes flanking the roofline balustrade
 */
export function buildQVB(getElevation) {
  const group = new THREE.Group();
  group.name = 'QueenVictoriaBuilding';

  const cx = -537.2, cz = 1393.8;
  const gY = Math.max(18.0, getElevation(cx, cz));
  group.position.set(cx, gY - 0.8, cz);
  group.rotation.y = 0.05; // aligned smoothly with George St
  addPedestrianObstacle(cx, cz, 22);

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd9b77c,
    map: sandstoneTex,
    roughness: 0.82,
    emissive: new THREE.Color(0xffd288),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 28, span: 190, baseBoost: 1.2, topKeep: 0.36 });

  const copperMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x4d8c78, // aged verdigris copper domes
    roughness: 0.42,
    metalness: 0.48,
  });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x3b4148, roughness: 0.78 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x26323d,
    emissive: new THREE.Color(0xffcf78),
    emissiveIntensity: 0.0,
    roughness: 0.2,
    metalness: 0.45,
  });

  const staticGroup = new THREE.Group();
  const L = 190.0, W = 30.0, H = 20.5;

  // Inner warm-glazed arcade core recessed behind the true arched sandstone facades
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(W - 2.4, H - 0.6, L - 2.4), glassMat);
  innerCore.position.y = H * 0.5;
  staticGroup.add(innerCore);

  // Build real extruded Romanesque Revival facade wall with semicircular arched cutouts!
  const makeArchedWall = (length, height, archCount, thickness = 1.6) => {
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0);
    shape.lineTo(length / 2, 0);
    shape.lineTo(length / 2, height);
    shape.lineTo(-length / 2, height);
    shape.closePath();

    const bayW = length / archCount;
    const archR = Math.min(bayW * 0.33, 2.3);
    for (let i = 0; i < archCount; i++) {
      const bx = -length / 2 + (i + 0.5) * bayW;
      // Ground-floor grand semicircular arcade arch
      const h1 = new THREE.Path();
      h1.moveTo(bx - archR, 0.4);
      h1.lineTo(bx - archR, 4.4);
      h1.absarc(bx, 4.4, archR, Math.PI, 0, true);
      h1.lineTo(bx + archR, 0.4);
      h1.closePath();
      shape.holes.push(h1);

      // Upper gallery twin semicircular window arch
      const r2 = archR * 0.85;
      const h2 = new THREE.Path();
      h2.moveTo(bx - r2, 10.6);
      h2.lineTo(bx - r2, 14.5);
      h2.absarc(bx, 14.5, r2, Math.PI, 0, true);
      h2.lineTo(bx + r2, 10.6);
      h2.closePath();
      shape.holes.push(h2);
    }

    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 8 });
    geo.translate(0, 0, -thickness * 0.5);
    return geo;
  };

  // East & West long arched colonnades (190 m, 24 semicircular bays each!)
  const sideWallGeo = makeArchedWall(L, H, 24, 1.8);
  const westWall = new THREE.Mesh(sideWallGeo, stoneMat);
  westWall.rotation.y = Math.PI / 2;
  westWall.position.set(-W * 0.5 + 0.8, 0, 0);
  westWall.castShadow = true;
  westWall.receiveShadow = true;
  const eastWall = new THREE.Mesh(sideWallGeo, stoneMat);
  eastWall.rotation.y = Math.PI / 2;
  eastWall.position.set(W * 0.5 - 0.8, 0, 0);
  eastWall.castShadow = true;
  eastWall.receiveShadow = true;
  staticGroup.add(westWall, eastWall);

  // North & South arched end facades (30 m, 4 bays each)
  const endWallGeo = makeArchedWall(W, H, 4, 1.8);
  const northWall = new THREE.Mesh(endWallGeo, stoneMat);
  northWall.position.set(0, 0, -L * 0.5 + 0.8);
  const southWall = new THREE.Mesh(endWallGeo, stoneMat);
  southWall.position.set(0, 0, L * 0.5 - 0.8);
  staticGroup.add(northWall, southWall);

  // Cornice, parapet & roof slab
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 1.8, L + 1.6), stoneMat);
  cornice.position.y = H + 0.6;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 2.2, L - 1.2), slateMat);
  roof.position.y = H + 1.4;
  staticGroup.add(cornice, roof);

  // Grand central verdigris copper dome: 19 m diameter, rising to 60 m high!
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.6, 11.5, 16), stoneMat);
  drum.position.y = H + 7.2;
  drum.castShadow = true;
  const centralDome = new THREE.Mesh(new THREE.SphereGeometry(9.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), copperMat);
  centralDome.scale.set(1.0, 1.55, 1.0);
  centralDome.position.y = H + 12.2;
  centralDome.castShadow = true;
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, 8.5, 8), stoneMat);
  cupola.position.y = 49.5;
  const finial = new THREE.Mesh(new THREE.ConeGeometry(1.8, 11.0, 8), copperMat);
  finial.position.y = 55.2; // tip ~60.7 m!
  staticGroup.add(drum, centralDome, cupola, finial);

  // 20 smaller verdigris copper domes distributed along the roofline balustrade!
  const smallDomeGeo = new THREE.SphereGeometry(2.6, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const smallDrumGeo = new THREE.CylinderGeometry(2.6, 2.8, 3.0, 10);
  const smallPositions = [
    // 4 corner pairs (8 domes)
    [-11.5, -88], [11.5, -88], [-11.5, -72], [11.5, -72],
    [-11.5, 72], [11.5, 72], [-11.5, 88], [11.5, 88],
    // 4 flanking central dome (4 domes)
    [-11.5, -16], [11.5, -16], [-11.5, 16], [11.5, 16],
    // 8 along intermediate bays
    [-11.5, -48], [11.5, -48], [-11.5, -34], [11.5, -34],
    [-11.5, 34], [11.5, 34], [-11.5, 48], [11.5, 48],
  ];
  for (const [dx, dz] of smallPositions) {
    const sDrum = new THREE.Mesh(smallDrumGeo, stoneMat);
    sDrum.position.set(dx, H + 2.8, dz);
    const sDome = new THREE.Mesh(smallDomeGeo, copperMat);
    sDome.scale.set(1.0, 1.35, 1.0);
    sDome.position.set(dx, H + 4.1, dz);
    staticGroup.add(sDrum, sDome);
  }

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const halos = [
    { position: [0, 40, 0], radius: 34, color: 0xffd088, strength: 0.30 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.62 : 0.32);
    glassMat.emissiveIntensity = nightFactor * 0.85;
  }

  return { group, halos, update, setAppearance };
}
