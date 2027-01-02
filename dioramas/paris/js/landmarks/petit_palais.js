import * as THREE from 'three';
import { isLite } from '../device.js';
import { addExtrudedRing, signedAreaXZ } from './grand_palais.js';

// Exact mapped outlines in Grand/Petit Palais local frame (x east, z south)
// Source: OpenStreetMap (ODbL)
export const PP_OUTER_RING = [
  [148.1,68.8],[151.5,68.4],[155.3,66.9],[157.5,65.6],[159.2,65.6],[159.2,63.8],[210.4,43.6],[213.1,44.4],
  [216.1,44.2],[218.1,43.3],[220.1,41.6],[221.4,38.6],[221.6,36.2],[220.7,33.2],[218.9,31.0],[218.9,9.4],
  [219.1,8.9],[220.0,8.9],[220.0,5.8],[219.9,-2.3],[219.1,-2.3],[218.9,-3.0],[218.8,-24.4],[221.1,-27.1],
  [222.0,-30.8],[221.6,-32.9],[220.5,-35.0],[219.2,-36.4],[217.1,-37.68],[213.5,-38.1],[210.2,-36.9],[159.0,-56.8],
  [159.0,-58.7],[157.2,-58.7],[154.3,-60.3],[151.8,-61.2],[147.9,-61.7],[142.9,-60.9],[138.4,-58.6],[136.6,-58.6],
  [136.6,-56.8],[135.8,-56.8],[135.8,-45.9],[136.7,-45.9],[136.7,-44.1],[138.6,-44.1],[138.6,-8.4],[138.0,-7.2],
  [137.2,-6.7],[137.3,-7.5],[133.7,-7.5],[133.7,-6.7],[132.4,-6.7],[132.4,-2.3],[133.9,-2.3],[133.9,-1.5],
  [135.2,-1.4],[135.9,-0.7],[136.1,0.5],[135.1,3.6],[135.8,8.5],[135.1,9.2],[132.5,9.2],[132.6,13.8],
  [133.7,13.8],[133.7,14.6],[137.3,14.6],[137.3,13.7],[138.6,15.4],[138.7,51.1],[136.8,51.1],[136.9,52.9],
  [136.0,52.9],[136.1,63.8],[136.9,63.9],[136.9,65.7],[138.7,65.7],[140.9,67.1],[144.5,68.6],
];

export const PP_COURT_RING = [
  [162.6,30.0],[171.2,29.2],[177.4,26.9],[182.7,23.1],[184.6,21.2],[184.2,20.8],[185.1,19.7],[186.7,20.0],
  [188.1,19.0],[188.4,17.7],[187.5,16.2],[188.2,15.0],[188.7,15.1],[189.6,13.1],[191.3,6.6],[191.4,3.1],
  [191.0,-1.6],[188.7,-8.2],[188.2,-8.1],[187.5,-9.4],[188.2,-10.8],[187.8,-12.1],[186.4,-13.1],[185.1,-12.9],
  [184.1,-14.1],[184.5,-14.5],[180.4,-18.0],[175.3,-20.9],[171.0,-22.3],[166.3,-22.9],[162.2,-22.8],[162.2,-22.3],
  [158.4,-22.8],[156.4,-22.3],[156.4,-7.2],[159.7,-3.2],[161.2,-3.2],[161.3,10.1],[159.7,10.2],[156.4,14.1],
  [156.6,29.1],[162.2,28.9],
];

export const PP_POOLS = [
  [[173.7,11.9],[171.4,14.5],[168.6,16.3],[169.2,17.0],[168.8,17.6],[169.0,18.8],[170.4,19.7],[170.8,20.7],[172.4,20.1],[177.0,17.2],[178.0,14.7]],
  [[172.3,-13.1],[170.6,-13.8],[170.2,-12.8],[168.9,-12.2],[168.6,-11.5],[169.0,-10.2],[168.4,-9.6],[171.6,-7.4],[173.7,-5.0],[177.9,-7.9],[177.4,-9.8]],
  [[175.7,-1.3],[176.6,3.9],[176.3,6.6],[175.5,8.1],[179.9,11.2],[182.2,9.7],[183.0,7.7],[183.2,3.9],[184.1,3.9],[184.8,4.5],[186.4,4.3],[186.4,2.7],[185.5,2.2],[183.3,2.6],[182.8,-1.0],[182.2,-2.8],[180.3,-4.4]],
];

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Move every edge of a convex ring (clockwise seen from above) outward by d metres; negative moves it inward. */
function offsetConvex(ring, d) {
  const n = ring.length;
  const edge = (i) => {
    const [x1, z1] = ring[(i + n) % n], [x2, z2] = ring[(i + 1 + n) % n];
    const l = Math.hypot(x2 - x1, z2 - z1);
    const nx = (z2 - z1) / l, nz = -(x2 - x1) / l;
    return [nx, nz, x1 * nx + z1 * nz + d];
  };
  return ring.map((_, i) => {
    const [a, b, c] = edge(i - 1), [e, f, g] = edge(i);
    const det = a * f - b * e;
    return [(c * f - b * g) / det, (a * g - c * e) / det];
  });
}

function addFlatPoly(parent, ring, y, mat, uvScale = 0.08) {
  const outer = signedAreaXZ(ring) > 0 ? ring.slice().reverse() : ring;
  const contour = outer.map(([x, z]) => new THREE.Vector2(x, -z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = [];
  const uv = [];
  for (let i = 0; i < tris.length; i++) {
    const [a, b, c] = tris[i];
    const pa = contour[a], pb = contour[b], pc = contour[c];
    pos.push(pa.x, y, -pa.y, pb.x, y, -pb.y, pc.x, y, -pc.y);
    uv.push(pa.x * uvScale, -pa.y * uvScale, pb.x * uvScale, -pb.y * uvScale, pc.x * uvScale, -pc.y * uvScale);
  }
  if (!pos.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/**
 * Builds the Petit Palais (Charles Girault, 1900) inside `root` from exact mapped outlines.
 */
export function addPetitPalais(root, mats) {
  const { stoneMat, galleryMat, slateMat, goldMat, recessMat, gardenMat, poolMat } = mats;
  const colSegs = isLite ? 6 : 8;
  const domeSegs = isLite ? 12 : 20;

  const zincDomeMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x525d68,
    roughness: 0.48,
    metalness: 0.36,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x6f7b86,
    roughness: 0.42,
    metalness: 0.48,
  });
  const paveMat = new THREE.MeshStandardMaterial({
    color: 0xd8d0c0,
    roughness: 0.88,
    metalness: 0.02,
  });
  const foliageDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e3c,
    roughness: 0.88,
  });
  const foliageLightMat = new THREE.MeshStandardMaterial({
    color: 0x558c48,
    roughness: 0.86,
  });

  // =========================================================================
  // 1. MAIN PALACE WALLS & ROOF (exact PP_OUTER_RING with PP_COURT_RING hole)
  // =========================================================================
  // Base plinth carried 6 m below ground so nothing ever hovers
  addExtrudedRing(root, PP_OUTER_RING, -6.0, 1.8, stoneMat, {
    holes: [PP_COURT_RING],
    uScale: 1 / 12,
  });
  // Main gallery facade (1.8 m to 17.8 m) with tall Beaux-Arts windows
  addExtrudedRing(root, PP_OUTER_RING, 1.8, 17.8, galleryMat, {
    holes: [PP_COURT_RING],
    uScale: 1 / 16,
  });
  // Stone entablature & cornice (17.8 m to 19.2 m) + slate/zinc roof deck
  addExtrudedRing(root, PP_OUTER_RING, 17.8, 19.2, stoneMat, {
    holes: [PP_COURT_RING],
    roofMat: slateMat,
    uScale: 1 / 14,
  });

  // One hipped roof around the courtyard: slopes up from the cornice, flat on top, slopes down to the court
  const roofFoot = [[139.6,-55.6],[157.4,-56.4],[213.4,-35.2],[218.0,-29.6],[218.0,35.4],[213.2,41.6],[157.4,63.4],[139.6,64.0]];
  const roofCourt = [
    [155.6,-23.8],[171.3,-23.2],[181.0,-18.9],[188.6,-13.6],[192.2,-1.8],[192.3,3.2],[190.5,13.5],[189.0,19.8],
    [183.3,24.0],[171.6,30.2],[155.6,30.9],
  ];
  const roofTopOuter = offsetConvex(roofFoot, -3.6);
  const roofTopCourt = offsetConvex(roofCourt, 3.0);
  const roofPos = [];
  const roofUv = [];
  const ROOF_Y0 = 19.15, ROOF_Y1 = 21.9;
  const addSlope = (foot, top, outward) => {
    for (let i = 0; i < foot.length; i++) {
      const k = (i + 1) % foot.length;
      const a = [foot[i][0], ROOF_Y0, foot[i][1]], b = [foot[k][0], ROOF_Y0, foot[k][1]];
      const c = [top[k][0], ROOF_Y1, top[k][1]], d = [top[i][0], ROOF_Y1, top[i][1]];
      const quad = outward ? [a, d, c, a, c, b] : [a, b, c, a, c, d];
      for (const p of quad) {
        roofPos.push(...p);
        roofUv.push(p[0] * 0.05, p[2] * 0.05);
      }
    }
  };
  addSlope(roofFoot, roofTopOuter, true);
  addSlope(roofCourt, roofTopCourt, false);
  const topContour = roofTopOuter.slice().reverse().map(([x, z]) => new THREE.Vector2(x, -z));
  const topHole = roofTopCourt.map(([x, z]) => new THREE.Vector2(x, -z));
  const topPts = topContour.concat(topHole);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(topContour, [topHole])) {
    const [p, q, t] = [topPts[a], topPts[b], topPts[c]];
    const up = (q.x - p.x) * (t.y - p.y) - (q.y - p.y) * (t.x - p.x) > 0;
    for (const v of up ? [p, q, t] : [p, t, q]) {
      roofPos.push(v.x, ROOF_Y1, -v.y);
      roofUv.push(v.x * 0.05, -v.y * 0.05);
    }
  }
  const hipGeo = new THREE.BufferGeometry();
  hipGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  hipGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUv, 2));
  hipGeo.computeVertexNormals();
  const hipRoof = new THREE.Mesh(hipGeo, slateMat);
  hipRoof.castShadow = true;
  hipRoof.receiveShadow = true;
  root.add(hipRoof);

  // =========================================================================
  // 2. FRONT COLONNADE (Tall windows between columns along Avenue Winston-Churchill)
  // =========================================================================
  for (const [zStart, zEnd] of [[-41.0, -11.5], [18.5, 48.0]]) {
    const count = isLite ? 6 : 8;
    for (let i = 0; i < count; i++) {
      const cz = zStart + (i / (count - 1)) * (zEnd - zStart);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 15.6, colSegs), stoneMat);
      col.position.set(138.0, 9.8, cz);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.5), stoneMat);
      cap.position.set(138.0, 17.7, cz);
      root.add(col, cap);
    }
  }

  // =========================================================================
  // 3. FOUR ROUNDED CORNER PAVILIONS WITH SMALL DOMES
  // =========================================================================
  const addCornerDome = (cx, cz, r, hBase, hDome) => {
    const segs = isLite ? 12 : 20;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.98, 2.6, segs), stoneMat);
    drum.position.set(cx, hBase + 1.3, cz);
    const prof = [
      new THREE.Vector2(r * 0.92, 0),
      new THREE.Vector2(r * 0.88, hDome * 0.35),
      new THREE.Vector2(r * 0.66, hDome * 0.70),
      new THREE.Vector2(r * 0.32, hDome * 0.92),
      new THREE.Vector2(r * 0.14, hDome),
    ];
    const dome = new THREE.Mesh(new THREE.LatheGeometry(prof, segs), zincDomeMat);
    dome.position.set(cx, hBase + 2.5, cz);
    dome.castShadow = !isLite;
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.55, 2.4, 6), goldMat);
    fin.position.set(cx, hBase + 2.5 + hDome + 1.1, cz);
    root.add(drum, dome, fin);
  };
  addCornerDome(147.8, -50.2, 8.4, 19.2, 6.2); // NW pavilion
  addCornerDome(147.8,  57.2, 8.4, 19.2, 6.2); // SW pavilion
  addCornerDome(212.5, -30.0, 7.2, 19.2, 5.0); // NE pavilion
  addCornerDome(212.5,  36.8, 7.2, 19.2, 5.0); // SE pavilion

  // =========================================================================
  // 4. MONUMENTAL ENTRANCE PORTAL (Porte Dorée), STEPS & RICHLY SHAPED GREY DOME
  // =========================================================================
  const pz = 3.5;
  const portalShape = new THREE.Shape();
  portalShape.moveTo(-13.5, -4.0);
  portalShape.lineTo(-6.4, -4.0);
  portalShape.lineTo(-6.4, 10.6);
  portalShape.absarc(0, 10.6, 6.4, Math.PI, 0, true);
  portalShape.lineTo(6.4, -4.0);
  portalShape.lineTo(13.5, -4.0);
  portalShape.lineTo(13.5, 24.4);
  portalShape.lineTo(-13.5, 24.4);
  portalShape.closePath();
  const portalGeo = new THREE.ExtrudeGeometry(portalShape, {
    depth: 9.0,
    bevelEnabled: false,
    curveSegments: isLite ? 8 : 12,
  });
  portalGeo.translate(0, 0, -4.5);
  portalGeo.rotateY(Math.PI / 2);
  const ppPortal = new THREE.Mesh(portalGeo, stoneMat);
  ppPortal.position.set(137.0, 0, pz);
  ppPortal.castShadow = true;
  root.add(ppPortal);

  // Warm recessed foyer + gilded Porte Dorée wrought-iron gate
  const ppDoorBack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 17.5, 13.0), recessMat);
  ppDoorBack.position.set(135.2, 8.8, pz);
  const gateShape = new THREE.Shape();
  gateShape.moveTo(-4.8, 0);
  gateShape.lineTo(-4.8, 8.4);
  gateShape.absarc(0, 8.4, 4.8, Math.PI, 0, true);
  gateShape.lineTo(4.8, 0);
  gateShape.closePath();
  const gateGeo = new THREE.ExtrudeGeometry(gateShape, { depth: 0.45, bevelEnabled: false, curveSegments: 10 });
  gateGeo.rotateY(Math.PI / 2);
  const ppGate = new THREE.Mesh(gateGeo, goldMat);
  ppGate.position.set(133.9, 1.8, pz);
  root.add(ppDoorBack, ppGate);
  for (const gz of [-1.6, 1.6]) {
    const gap = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.0, 0.35), recessMat);
    gap.position.set(133.85, 5.8, pz + gz);
    root.add(gap);
  }
  const fanBar = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 9.6), recessMat);
  fanBar.position.set(133.85, 10.2, pz);
  root.add(fanBar);

  // Bars and rays of the wrought-iron gate
  for (const gz of [-3.9, -3.1, -2.35, -0.8, 0, 0.8, 2.35, 3.1, 3.9]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 7.6, 0.12), recessMat);
    bar.position.set(133.88, 5.9, pz + gz);
    root.add(bar);
  }
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    const ray = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.0, 0.14), recessMat);
    ray.position.set(133.88, 10.2 + Math.sin(a) * 2.6, pz + Math.cos(a) * 2.6);
    ray.rotation.x = Math.PI / 2 - a;
    root.add(ray);
  }

  // Entablature carried by the columns, and the cornice along the top of the portal
  const ppBeam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 27.6), stoneMat);
  ppBeam.position.set(132.5, 20.3, pz);
  const ppCornice = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.8, 28.6), stoneMat);
  ppCornice.position.set(136.8, 24.5, pz);
  root.add(ppBeam, ppCornice);

  // Paired Ionic columns flanking the Porte Dorée arch
  for (const cz of [-11.5, -8.8, 8.8, 11.5]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 18.2, colSegs), stoneMat);
    col.position.set(132.2, 10.6, pz + cz);
    root.add(col);
  }

  // Grand descending entrance steps (carried 2.5 m below y=0 so every side rests solidly on the ground!)
  for (let s = 0; s < 4; s++) {
    const stepTop = 1.8 - s * 0.42;
    const stepBot = -2.5;
    const stepH = stepTop - stepBot;
    const st = new THREE.Mesh(new THREE.BoxGeometry(2.8, stepH, 19.0 + s * 3.0), stoneMat);
    st.position.set(131.6 - s * 1.9, stepBot + stepH * 0.5, pz);
    st.receiveShadow = true;
    root.add(st);
  }

  // Richly shaped, ribbed grey zinc entrance dome (NOT a smooth green ball!)
  const domeX = 147.8;
  const drumBaseY = 19.2;
  const ppDrum = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 11.4, 5.6, domeSegs), stoneMat);
  ppDrum.position.set(domeX, drumBaseY + 2.8, pz);
  const ppDrumCornice = new THREE.Mesh(new THREE.CylinderGeometry(11.3, 10.8, 1.0, domeSegs), stoneMat);
  ppDrumCornice.position.set(domeX, drumBaseY + 5.8, pz);
  root.add(ppDrum, ppDrumCornice);
  // Sculpted stone pilasters around the drum
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.4, 1.1), stoneMat);
    pil.position.set(domeX + Math.cos(a) * 10.9, drumBaseY + 2.8, pz + Math.sin(a) * 10.9);
    pil.rotation.y = -a;
    root.add(pil);
  }

  // Beaux-Arts curved ogee-bell grey zinc dome profile (y = 25.4 to 38.4 m)
  const domeY0 = drumBaseY + 6.2;
  const domePts = [
    [10.4, 0.0],
    [10.2, 2.2],
    [9.4,  4.8],
    [7.8,  7.6],
    [5.6, 10.0],
    [3.6, 11.6],
    [2.4, 12.8],
  ];
  const domeGeo = new THREE.LatheGeometry(domePts.map(([r, y]) => new THREE.Vector2(r, y)), domeSegs);
  const ppDome = new THREE.Mesh(domeGeo, zincDomeMat);
  ppDome.position.set(domeX, domeY0, pz);
  ppDome.castShadow = true;
  root.add(ppDome);

  // Raised meridian ribs + decorative cornice collar on the grey dome
  const ribCount = isLite ? 8 : 16;
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const curvePts = domePts.map(([r, y]) => new THREE.Vector3(domeX + ca * (r + 0.18), domeY0 + y, pz + sa * (r + 0.18)));
    const rib = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), isLite ? 6 : 10, 0.22, 4, false),
      ribMat
    );
    root.add(rib);
  }
  const domeCollar = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.28, 4, domeSegs), goldMat);
  domeCollar.rotation.x = Math.PI / 2;
  domeCollar.position.set(domeX, domeY0 + 3.4, pz);
  const ppLantern = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 4.2, 8), stoneMat);
  ppLantern.position.set(domeX, domeY0 + 14.8, pz);
  const ppLanternCap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.8, 8), zincDomeMat);
  ppLanternCap.position.set(domeX, domeY0 + 18.2, pz);
  const ppFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 3.2, 6), goldMat);
  ppFinial.position.set(domeX, domeY0 + 21.0, pz);
  root.add(domeCollar, ppLantern, ppLanternCap, ppFinial);

  // =========================================================================
  // 5. SEMICIRCULAR COURTYARD, CURVED PERISTYLE COLONNADE, 3 POOLS & PLANTING
  // =========================================================================
  // Courtyard stone floor covering the exact PP_COURT_RING
  addFlatPoly(root, PP_COURT_RING, 0.25, paveMat, 0.12);

  // Central garden lawn bed inside the peristyle (inset clear of the curved colonnade)
  const lawnRing = [];
  const courtCx = 162.0;
  const courtCz = 3.5;
  lawnRing.push([162.5, -18.5], [162.5, 25.5]);
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * 0.48 - (i / 14) * Math.PI * 0.96;
    lawnRing.push([courtCx + Math.cos(a) * 23.6, courtCz + Math.sin(a) * 22.0]);
  }
  addFlatPoly(root, lawnRing, 0.34, gardenMat, 0.1);

  // Curved colonnade with gallery roof around the semicircular east perimeter of the courtyard
  // Inner colonnade radius ~25.5 m (all 3 pools stay <= 24.4 m, verified per column below!)
  const periInnerR = 25.4;
  const periOuterR = 29.8;
  const periH = 8.4;
  const periArcSegs = isLite ? 14 : 22;
  const periRoofPos = [];
  const periRoofUv = [];
  const periEntPos = [];
  const periEntUv = [];

  for (let i = 0; i < periArcSegs; i++) {
    const a0 = -Math.PI * 0.48 + (i / periArcSegs) * Math.PI * 0.96;
    const a1 = -Math.PI * 0.48 + ((i + 1) / periArcSegs) * Math.PI * 0.96;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const ix0 = courtCx + c0 * periInnerR, iz0 = courtCz + s0 * periInnerR;
    const ix1 = courtCx + c1 * periInnerR, iz1 = courtCz + s1 * periInnerR;
    const ox0 = courtCx + c0 * periOuterR, oz0 = courtCz + s0 * periOuterR;
    const ox1 = courtCx + c1 * periOuterR, oz1 = courtCz + s1 * periOuterR;

    // Curved gallery roof sloping gently inward from outer wall (y=9.9) to colonnade entablature (y=9.2)
    periRoofPos.push(
      ix0, periH + 0.8, iz0,  ox1, periH + 1.5, oz1,  ox0, periH + 1.5, oz0,
      ix0, periH + 0.8, iz0,  ix1, periH + 0.8, iz1,  ox1, periH + 1.5, oz1
    );
    periRoofUv.push(i / 4, 0, (i + 1) / 4, 1, i / 4, 1, i / 4, 0, (i + 1) / 4, 0, (i + 1) / 4, 1);

    // Inner stone entablature frieze band (y = 7.6 to 9.2) facing the garden
    periEntPos.push(
      ix0, periH - 0.8, iz0,  ix1, periH - 0.8, iz1,  ix1, periH + 0.8, iz1,
      ix0, periH - 0.8, iz0,  ix1, periH + 0.8, iz1,  ix0, periH + 0.8, iz0
    );
    periEntUv.push(i / 4, 0, (i + 1) / 4, 0, (i + 1) / 4, 1, i / 4, 0, (i + 1) / 4, 1, i / 4, 1);
  }
  const periRoofGeo = new THREE.BufferGeometry();
  periRoofGeo.setAttribute('position', new THREE.Float32BufferAttribute(periRoofPos, 3));
  periRoofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(periRoofUv, 2));
  periRoofGeo.computeVertexNormals();
  root.add(new THREE.Mesh(periRoofGeo, slateMat));

  const periEntGeo = new THREE.BufferGeometry();
  periEntGeo.setAttribute('position', new THREE.Float32BufferAttribute(periEntPos, 3));
  periEntGeo.setAttribute('uv', new THREE.Float32BufferAttribute(periEntUv, 2));
  periEntGeo.computeVertexNormals();
  root.add(new THREE.Mesh(periEntGeo, stoneMat));

  // Curved peristyle columns (explicitly verified not inside any pool!)
  const inAnyPool = (x, z) => PP_POOLS.some((pool) => pointInRing(x, z, pool));
  const periCols = isLite ? 11 : 17;
  for (let i = 0; i < periCols; i++) {
    const a = -Math.PI * 0.46 + (i / (periCols - 1)) * Math.PI * 0.92;
    const cx = courtCx + Math.cos(a) * (periInnerR + 0.45);
    const cz = courtCz + Math.sin(a) * (periInnerR + 0.45);
    if (inAnyPool(cx, cz)) continue;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, periH - 1.0, colSegs), stoneMat);
    col.position.set(cx, 0.3 + (periH - 1.0) * 0.5, cz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), stoneMat);
    base.position.set(cx, 0.45, cz);
    root.add(col, base);
  }

  // Three mapped mosaic reflecting pools (PP_POOLS)
  for (const pool of PP_POOLS) {
    // Low stone coping rim
    addExtrudedRing(root, pool, 0.25, 0.72, stoneMat, { uScale: 1 / 4, castShadow: false });
    // Water surface slightly below rim
    addFlatPoly(root, pool, 0.64, poolMat, 0.15);
  }

  // Lush courtyard garden planting between the pools (never inside a pool!)
  const shrubSpots = [
    [166.0, -4.0, 2.2, 1.8], [166.5, 10.5, 2.3, 1.9], [165.0, 3.2, 2.6, 2.4],
    [172.0, -1.5, 2.0, 1.6], [172.5, 8.2, 2.0, 1.6], [174.5, 23.0, 2.4, 2.0],
    [174.5, -16.5, 2.4, 2.0], [181.5, 15.8, 2.1, 1.7], [181.5, -9.8, 2.1, 1.7],
    [166.0, 22.0, 2.2, 1.8], [166.0, -16.0, 2.2, 1.8],
  ];
  for (let i = 0; i < shrubSpots.length; i++) {
    const [sx, sz, sr, sh] = shrubSpots[i];
    if (inAnyPool(sx, sz)) continue;
    const mat = i % 2 === 0 ? foliageDarkMat : foliageLightMat;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(sr, 0), mat);
    bush.scale.set(1.0, sh / sr, 1.0);
    bush.position.set(sx, 0.35 + sh * 0.55, sz);
    root.add(bush);
  }
}
