import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';

const DECK_Y = 8.4;
const FLAT = 58.5; // half of the level part
const REACH = { '-1': 90, 1: 83 }; // each approach stops at the kerb of its quay

/** The roadway over the bridge, for the cars. */
export function alexandreRoad(getElevation) {
  const pos = latLonToXZ(48.86364, 2.31355);
  const a = (-4.5 * Math.PI) / 180;
  const at = (d, y) => ({ x: pos.x + d * Math.sin(a), y, z: pos.z + d * Math.cos(a) });
  const street = (d) => { const p = at(d, 0); return at(d, getElevation(p.x, p.z) + 0.37); };
  return { points: [street(-REACH['-1']), at(-FLAT, DECK_Y + 0.47), at(FLAT, DECK_Y + 0.47), street(REACH[1])], halfW: 13 };
}

/**
 * Landmark 7: Pont Alexandre III (1896–1900 Exposition Universelle)
 * Verified facts:
 * - Single-span low steel arch (107.5 m river span, ~154 m total with abutments, 40 m wide)
 * - Links Champs-Élysées / Grand Palais to Les Invalides along the -4.5° monumental axis
 * - 4 monumental 17 m limestone pylons topped with gilded bronze winged Pegasi (Renommées)
 * - Ornate Belle Époque dark-bronze balustrade and 32 candelabra streetlamps with white globes
 * - Clear central navigation arch rising cleanly above water (y = 0.65) for Seine river boats
 */
export function buildPontAlexandreIII(getElevation) {
  const pos = latLonToXZ(48.86364, 2.31355); // Exact midpoint between OSM abutments (-381.3, -127.15)
  const root = new THREE.Group();
  root.name = 'Landmark_PontAlexandreIII';
  root.position.set(pos.x, 0, pos.z);
  // Aligns along Avenue Winston-Churchill -> Esplanade des Invalides (+4.5 deg east of north)
  root.rotation.y = (-4.5 * Math.PI) / 180;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8c3,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 28, span: 154, baseBoost: 1.15, topKeep: 0.35, roofDamp: 0.84 });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x3b4744, // Deep Paris bronze-grey painted steelwork
    roughness: 0.45,
    metalness: 0.62,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x5c6066,
    roughness: 0.88,
  });
  const walkMat = new THREE.MeshStandardMaterial({
    color: 0xd2cab9,
    roughness: 0.86,
  });
  const markingMat = new THREE.MeshStandardMaterial({
    color: 0xe6e4dc,
    roughness: 0.72,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xeec148,
    roughness: 0.24,
    metalness: 0.86,
    emissive: new THREE.Color(0xffcf55),
    emissiveIntensity: 0.0,
  });
  const globeMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e8,
    emissive: new THREE.Color(0xffdf99),
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });

  const deckY = DECK_Y; // Clears Seine water (y=0.65) by > 6.5 m under the central arch for river boats
  const halfSpan = 56; // 112 m main clear span over the Seine
  const halfW = 19.8; // ~40 m wide Beaux-Arts bridge

  // 1. Roadway deck & wide stone pedestrian sidewalks (level past shore abutments, then smooth ramp to avenues)
  const flat = FLAT;
  const reach = REACH;
  const rampEnds = {};
  for (const sz of [-1, 1]) {
    const a = root.rotation.y;
    const end = sz * reach[sz];
    const street = getElevation(pos.x + end * Math.sin(a), pos.z + end * Math.cos(a)) + 0.35;
    rampEnds[sz] = { street, drop: deckY + 0.45 - street, run: reach[sz] - flat };
  }

  const slab = (w, h, x, lift, mat) => {
    const level = new THREE.Mesh(new THREE.BoxGeometry(w, h, flat * 2), mat);
    level.position.set(x, deckY + lift, 0);
    level.receiveShadow = true;
    root.add(level);
    for (const sz of [-1, 1]) {
      const { drop, run } = rampEnds[sz];
      const slope = new THREE.Mesh(new THREE.BoxGeometry(w, h, Math.hypot(run, drop) + 0.35), mat);
      slope.position.set(x, deckY + lift - drop / 2, sz * (flat + run / 2));
      slope.rotation.x = sz * Math.atan2(drop, run);
      slope.receiveShadow = true;
      root.add(slope);
    }
  };
  slab(26, 0.9, 0, 0, deckMat);

  // European white dashed centerline & lane dividers on level deck + approaches
  for (let lz = -52; lz <= 52; lz += 8.0) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 3.6), markingMat);
    dash.position.set(0, deckY + 0.46, lz);
    root.add(dash);
    for (const lx of [-6.4, 6.4]) {
      const lane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 3.0), markingMat);
      lane.position.set(lx, deckY + 0.46, lz);
      root.add(lane);
    }
  }
  for (const sz of [-1, 1]) {
    const { drop, run } = rampEnds[sz];
    const slopeAng = sz * Math.atan2(drop, run);
    for (let k = 0; k < 3; k++) {
      const frac = (k + 0.5) / 3.2;
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 3.4), markingMat);
      d.position.set(0, deckY + 0.47 - drop * frac, sz * (flat + run * frac));
      d.rotation.x = slopeAng;
      root.add(d);
    }
  }

  for (const sx of [-1, 1]) {
    slab(7.2, 1.15, sx * 16.4, 0.12, walkMat);
    // Decorative steel parapet balustrade along river span
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, flat * 2), ironMat);
    rail.position.set(sx * halfW, deckY + 1.25, 0);
    root.add(rail);
  }

  // 2. Massive masonry shore abutments cleanly below roadway level at north & south banks
  for (const sz of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(43, 9.0, 9), stoneMat);
    abut.position.set(0, deckY - 5.1, sz * 57.5);
    abut.castShadow = true;
    abut.receiveShadow = true;
    root.add(abut);
  }

  // 3. Single sweeping Belle Époque steel arch ribs spanning 112 m across the Seine
  // Parabolic profile: y = 3.2 at abutments (|z|=56), peaking cleanly at y = 7.4 at crown (z=0)
  const archSegs = 16;
  const ribXs = [-19.4, -12.5, 0, 12.5, 19.4];
  for (const rx of ribXs) {
    const isOuter = Math.abs(rx) > 18;
    const thickX = isOuter ? 1.15 : 0.75;
    for (let i = 0; i < archSegs; i++) {
      const t0 = -1 + (2 * i) / archSegs;
      const t1 = -1 + (2 * (i + 1)) / archSegs;
      const z0 = t0 * halfSpan;
      const z1 = t1 * halfSpan;
      const y0 = 7.4 - 4.2 * t0 * t0;
      const y1 = 7.4 - 4.2 * t1 * t1;
      const dz = z1 - z0;
      const dy = y1 - y0;
      const len = Math.hypot(dz, dy);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(thickX, 1.1, len + 0.2), ironMat);
      seg.position.set(rx, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      seg.rotation.x = -Math.atan2(dy, dz);
      root.add(seg);

      // Vertical spandrel struts + gilded Belle Époque rosettes along outer faces
      if (isOuter && i > 0 && i < archSegs) {
        const spH = deckY - y0 - 0.4;
        if (spH > 0.35) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.55, spH, 0.55), ironMat);
          strut.position.set(rx, y0 + spH * 0.5, z0);
          root.add(strut);
        }
        if (i % 2 === 0 && i !== archSegs / 2) {
          const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), goldMat);
          boss.position.set(rx + Math.sign(rx) * 0.55, (y0 + deckY) * 0.5, z0);
          root.add(boss);
        }
      }
    }
  }

  // Gilded central crest escutcheons (Nymphs of the Seine & Neva) + flanking garlands at bridge crown
  for (const sx of [-1, 1]) {
    const ox = sx * (halfW + 0.38);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.65, 0.9, 8), goldMat);
    shield.rotation.z = Math.PI / 2;
    shield.position.set(ox, deckY - 0.3, 0);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.6, 6), goldMat);
    crown.position.set(ox, deckY + 1.65, 0);
    root.add(shield, crown);
    for (const gz of [-3.6, 3.6]) {
      const swag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 3.8), goldMat);
      swag.position.set(ox, deckY - 0.55, gz);
      swag.rotation.x = Math.sign(gz) * 0.22;
      root.add(swag);
    }
  }

  // 4. Four Monumental 17 m Beaux-Arts Stone Pylons crowned with sculpted Gilded Winged Pegasi!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 21.6;
      const pz = sz * 59.5;
      const faceDir = -sz; // Pegasi rear inward toward the Seine span
      // Lower plinth pedestal
      const ped = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.4, 7.2), stoneMat);
      ped.position.set(px, deckY + 2.7, pz);
      ped.castShadow = true;
      root.add(ped);
      // Fluted monumental column shaft rising to 17 m above deck
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(5.0, 11.4, 5.0), stoneMat);
      shaft.position.set(px, deckY + 11.0, pz);
      shaft.castShadow = true;
      root.add(shaft);
      // Corner stone pilasters on the pylon shaft
      for (const cx of [-2.35, 2.35]) {
        for (const cz of [-2.35, 2.35]) {
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.95, 11.2, 0.95), stoneMat);
          pil.position.set(px + cx, deckY + 11.0, pz + cz);
          root.add(pil);
        }
      }
      // Ornate stone capital & frieze
      const cap = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.0, 6.6), stoneMat);
      cap.position.set(px, deckY + 17.4, pz);
      const bronzeBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 4.8), goldMat);
      bronzeBase.position.set(px, deckY + 18.8, pz);
      root.add(cap, bronzeBase);

      // Sculpted gilded bronze Winged Pegasus & Fame (Renommée)
      // Rearing Pegasus torso, chest, arched neck & head
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 3.4, 6), goldMat);
      torso.position.set(px, deckY + 20.6, pz + faceDir * 0.2);
      torso.rotation.x = faceDir * 0.98;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 2.1, 6), goldMat);
      neck.position.set(px, deckY + 22.3, pz + faceDir * 1.45);
      neck.rotation.x = faceDir * 0.35;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.75, 1.35), goldMat);
      head.position.set(px, deckY + 23.1, pz + faceDir * 2.05);
      head.rotation.x = faceDir * 0.45;
      root.add(torso, neck, head);

      // Planted hind legs & raised forelegs
      for (const lx of [-0.55, 0.55]) {
        const hind = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.20, 2.1, 5), goldMat);
        hind.position.set(px + lx, deckY + 19.8, pz - faceDir * 1.15);
        const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 1.8, 5), goldMat);
        fore.position.set(px + lx, deckY + 21.1, pz + faceDir * 1.65);
        fore.rotation.x = faceDir * 0.85;
        root.add(hind, fore);
      }

      // Multi-tier swept feathered wings rising dramatically above Pegasus
      for (const ws of [-1, 1]) {
        const wingInner = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.1, 1.9), goldMat);
        wingInner.position.set(px + ws * 1.2, deckY + 22.4, pz - faceDir * 0.25);
        wingInner.rotation.z = ws * -0.46;
        wingInner.rotation.x = -faceDir * 0.28;
        const wingOuter = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 1.35), goldMat);
        wingOuter.position.set(px + ws * 2.15, deckY + 24.1, pz - faceDir * 0.85);
        wingOuter.rotation.z = ws * -0.78;
        wingOuter.rotation.x = -faceDir * 0.42;
        root.add(wingInner, wingOuter);
      }

      // Standing Fame (Renommée) figure guiding Pegasus with raised arm & gilded wreath
      const fameBody = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.55, 3.0, 6), goldMat);
      fameBody.position.set(px - sx * 0.95, deckY + 20.6, pz - faceDir * 0.4);
      const fameHead = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
      fameHead.position.set(px - sx * 0.95, deckY + 22.35, pz - faceDir * 0.4);
      root.add(fameBody, fameHead);

      // Seated allegorical limestone figure (La France) on carved plinth at pylon base
      const seatPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 3.2), stoneMat);
      seatPlinth.position.set(px - sx * 2.2, deckY + 1.8, pz - sz * 2.2);
      const seatBody = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.15, 2.8, 6), stoneMat);
      seatBody.position.set(px - sx * 2.2, deckY + 4.3, pz - sz * 2.2);
      const seatHead = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), stoneMat);
      seatHead.position.set(px - sx * 2.2, deckY + 6.0, pz - sz * 2.2);
      root.add(seatPlinth, seatBody, seatHead);
    }
  }

  // 5. Belle Époque Bronze Candelabra Streetlamps with Multi-Globe Clusters (12 per side)
  for (const sx of [-1, 1]) {
    for (let lz = -49.5; lz <= 49.5; lz += 9.9) {
      const lx = sx * (halfW - 0.1);
      const basePed = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.3, 6), ironMat);
      basePed.position.set(lx, deckY + 1.65, lz);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 4.2, 6), ironMat);
      post.position.set(lx, deckY + 3.6, lz);
      const armZ = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.55), ironMat);
      armZ.position.set(lx, deckY + 5.15, lz);
      const armX = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.16), ironMat);
      armX.position.set(lx, deckY + 5.15, lz);
      root.add(basePed, post, armZ, armX);
      // Central crown white glass globe + 4 side globes
      const topGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.52, 7, 5), globeMat);
      topGlobe.position.set(lx, deckY + 6.0, lz);
      root.add(topGlobe);
      for (const [gx, gz] of [[0, -0.75], [0, 0.75], [-0.55, 0], [0.55, 0]]) {
        const sideGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 4), globeMat);
        sideGlobe.position.set(lx + gx, deckY + 5.45, lz + gz);
        root.add(sideGlobe);
      }
    }
  }

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneUplight.uUplightMode.value = id === 'christmas' ? 1 : 0;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.34;
    goldMat.emissiveIntensity = g * 1.10;
    globeMat.emissiveIntensity = Math.min(2.3, g * 2.1 + 0.14);
  }

  return { group: root, update, setAppearance };
}
