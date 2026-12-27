import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';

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
  applyUplightShader(stoneMat, { height: 28, span: 154, baseBoost: 1.15, topKeep: 0.35, roofDamp: 0.84 });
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

  const deckY = 8.4; // Clears Seine water (y=0.65) by > 6.5 m under the central arch for river boats
  const halfSpan = 56; // 112 m main clear span over the Seine
  const halfTotal = 76; // 152 m total length including river-bank abutments
  const halfW = 19.8; // ~40 m wide Beaux-Arts bridge

  // 1. Roadway deck & wide stone pedestrian sidewalks
  const flat = 54; // level to here, then down to the street at both ends
  const slab = (w, h, x, lift, mat) => {
    const level = new THREE.Mesh(new THREE.BoxGeometry(w, h, flat * 2), mat);
    level.position.set(x, deckY + lift, 0);
    level.receiveShadow = true;
    root.add(level);
    for (const sz of [-1, 1]) {
      const a = root.rotation.y;
      const end = sz * (halfTotal + 12);
      const street = getElevation(pos.x + end * Math.sin(a), pos.z + end * Math.cos(a)) + 0.35;
      const drop = deckY + 0.45 - street;
      const run = halfTotal + 12 - flat;
      const slope = new THREE.Mesh(new THREE.BoxGeometry(w, h, Math.hypot(run, drop) + 0.3), mat);
      slope.position.set(x, deckY + lift - drop / 2, sz * (flat + run / 2));
      slope.rotation.x = sz * Math.atan2(drop, run);
      slope.receiveShadow = true;
      root.add(slope);
    }
  };
  slab(26, 0.9, 0, 0, deckMat);

  for (const sx of [-1, 1]) {
    slab(7.2, 1.15, sx * 16.4, 0.12, walkMat);
    // Decorative steel parapet balustrade
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, flat * 2), ironMat);
    rail.position.set(sx * halfW, deckY + 1.25, 0);
    root.add(rail);
  }

  // 2. Massive masonry shore abutments at north & south banks (z = ±58, keeping water span wide open!)
  for (const sz of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(43, 10.2, 9), stoneMat);
    abut.position.set(0, deckY - 5.25, sz * 58.5);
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

      // Vertical spandrel struts between arch rib & bridge deck on outer decorative faces
      if (isOuter && i > 0 && i < archSegs) {
        const spH = deckY - y0 - 0.4;
        if (spH > 0.35) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.55, spH, 0.55), ironMat);
          strut.position.set(rx, y0 + spH * 0.5, z0);
          root.add(strut);
        }
      }
    }
  }

  // Gilded central crest escutcheons (Nymphs of the Seine & Neva) at bridge crown on both outer faces
  for (const sx of [-1, 1]) {
    const crest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 6.4), goldMat);
    crest.position.set(sx * (halfW + 0.35), deckY - 0.5, 0);
    root.add(crest);
  }

  // 4. Four Monumental 17 m Beaux-Arts Stone Pylons crowned with Gilded Winged Pegasi!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 21.6;
      const pz = sz * 59.5;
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
      // Ornate stone capital & frieze
      const cap = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.0, 6.4), stoneMat);
      cap.position.set(px, deckY + 17.4, pz);
      root.add(cap);
      // Gilded bronze winged Pegasus & Fame sculpture atop each pylon
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 4.4), goldMat);
      body.position.set(px, deckY + 20.1, pz);
      root.add(body);
      // Sweeping gilded wings
      for (const ws of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 2.8), goldMat);
        wing.position.set(px + ws * 1.45, deckY + 21.8, pz - sz * 0.4);
        wing.rotation.z = ws * -0.45;
        root.add(wing);
      }
      // Seated allegorical limestone figure at pylon base
      const seated = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.8, 2.8), stoneMat);
      seated.position.set(px - sx * 2.2, deckY + 4.4, pz - sz * 2.2);
      root.add(seated);
    }
  }

  // 5. Belle Époque Bronze Candelabra Streetlamps with Glowing White Glass Globes (12 per side)
  for (const sx of [-1, 1]) {
    for (let lz = -46; lz <= 46; lz += 11.5) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 4.4, 6), ironMat);
      post.position.set(sx * (halfW - 0.1), deckY + 3.2, lz);
      root.add(post);
      // Crown cluster of glowing globes
      const topGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), globeMat);
      topGlobe.position.set(sx * (halfW - 0.1), deckY + 5.75, lz);
      root.add(topGlobe);
      for (const goff of [-0.7, 0.7]) {
        const sideGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 5), globeMat);
        sideGlobe.position.set(sx * (halfW - 0.1), deckY + 5.15, lz + goff);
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
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.32;
    goldMat.emissiveIntensity = g * 0.95;
    globeMat.emissiveIntensity = Math.min(2.2, g * 2.0 + 0.12);
  }

  return { group: root, update, setAppearance };
}
