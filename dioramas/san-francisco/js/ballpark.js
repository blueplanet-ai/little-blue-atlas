import * as THREE from 'three';
import { mergeStatic } from './batch.js';

/**
 * Oracle Park, drawn from its OpenStreetMap outlines (stands, field, towers, light banks, scoreboard, bottle).
 * The heights follow the mapped 45 m total. The brick arcade on the cove side is the park's 24-foot (7.3 m) right-field wall.
 */

// Whole footprint. Trees and walkers keep out of it (main.js)
export const BALLPARK_OUTLINE = [
  [1536.1, 1597.4], [1461.6, 1672.6], [1396.2, 1739.7], [1397.9, 1757.5], [1394.4, 1776.2], [1369.6, 1811.8], [1407.7, 1839.7],
  [1433.6, 1850.4], [1450.5, 1861.4], [1468.7, 1859.1], [1486.2, 1852.6], [1652.1, 1772.6], [1650.6, 1743.9], [1656.9, 1740.3],
  [1662.4, 1732.4], [1665.2, 1725.7], [1615.6, 1674.8], [1572.3, 1631.9],
];
// Edge of the playing area
const FIELD_HOLE = [
  [1468.3, 1753.1], [1471.6, 1761.9], [1475.0, 1765.2], [1523, 1800.5], [1537.6, 1801.7], [1552.2, 1812.4], [1581.4, 1798.0],
  [1603.3, 1783.1], [1601.1, 1719.9], [1555.7, 1674.7], [1548.9, 1672.4], [1536.5, 1683.4], [1508.7, 1704.8], [1472.5, 1740.8],
  [1469.9, 1744.8],
];
const GRASS = [
  [1472.1, 1751.5], [1473.6, 1756.9], [1483.0, 1765.8], [1526.7, 1795.7], [1542.9, 1797.4], [1552.0, 1804.7], [1597.6, 1781.0],
  [1592.3, 1720.6], [1551.7, 1679.9], [1548.7, 1678.8], [1544.6, 1683.6], [1509.2, 1710.0], [1498.6, 1720.5], [1477.6, 1741.2],
  [1473.2, 1747.1],
];
const DIRT = [
  [1529.0, 1747.5], [1528.1, 1742.7], [1526.5, 1738.2], [1524.1, 1733.9], [1521.0, 1730.1], [1517.5, 1727.0], [1513.6, 1724.4],
  [1509.3, 1722.6], [1504.9, 1721.4], [1481.8, 1747.8], [1478.4, 1749.4], [1477.7, 1751.5], [1479.0, 1754.7], [1482.5, 1755.6],
  [1509.9, 1777.6], [1514.3, 1775.6], [1518.3, 1772.8], [1521.8, 1769.6], [1524.6, 1765.8], [1526.7, 1761.6], [1528.2, 1757.2], [1529.0, 1752.3],
];
const INFIELD = [
  [1484.5, 1748.9], [1485.6, 1751.4], [1484.9, 1754.0], [1501.1, 1767.8], [1504.7, 1764.9], [1517.1, 1750.9], [1516.4, 1747.5],
  [1502.9, 1734.8], [1498.1, 1732.6],
];
const HOME = [1480.2, 1751.6];
// The grandstand from the left-field corner round home plate to the right-field corner
const FRONT = [
  [1553, 1676], [1548.9, 1673.5], [1536.5, 1683.4], [1508.7, 1704.8], [1472.5, 1740.8], [1468.3, 1753.1], [1471.6, 1761.9], [1523, 1800.5], [1537.6, 1801.7], [1545, 1807],
];
const MIDDLE = [
  [1560, 1662.5], [1544.9, 1646.2], [1536, 1652], [1484.0, 1683.7], [1444.1, 1726.0], [1436.6, 1750.4], [1447.2, 1782.6], [1493, 1817.5], [1506, 1827.8], [1514.1, 1834.3],
];
const BACK = [
  [1570.3, 1652.6], [1556.2, 1630.1], [1534, 1633], [1475.4, 1668.0], [1429.5, 1716.1], [1418.6, 1757.6], [1436.4, 1797.2], [1470, 1822.6], [1488.9, 1837.1], [1497, 1843.3],
];
const KING_STREET = [
  [1536.1, 1597.4], [1461.6, 1672.6], [1396.2, 1739.7], [1418.6, 1762.6], [1420.7, 1734.4], [1429.5, 1716.1], [1475.4, 1668.0],
  [1512.1, 1638.7], [1534, 1633], [1556.2, 1630.1], [1560.7, 1643.1], [1572.3, 1631.9],
];
const HOME_OFFICES = [
  [1405.9, 1748.6], [1418.6, 1762.6], [1420.1, 1775.5], [1436.4, 1797.2], [1450.0, 1807.9], [1488.9, 1837.1], [1494.2, 1844.8],
  [1468.7, 1859.1], [1449.6, 1845.7], [1458.9, 1832.6], [1424.4, 1824.1], [1423.4, 1817.3], [1385.7, 1788.7], [1401.0, 1766.9], [1397.9, 1757.5],
];
const CLUB_BLOCKS = [
  [[1451.9, 1842.5], [1458.9, 1832.6], [1466.7, 1838.2], [1472.6, 1829.7], [1437.8, 1805.8], [1424.4, 1824.1]],
  [[1423.4, 1817.3], [1407.7, 1839.7], [1403.5, 1845.7], [1369.6, 1811.8], [1385.7, 1788.7]],
];
const TOWERS = [
  [[1524.3, 1609.3], [1534.0, 1618.3], [1545.2, 1606.4], [1536.1, 1597.4]],
  [[1396.2, 1739.7], [1405.9, 1748.6], [1397.9, 1757.5], [1387.8, 1748.3]],
];
const LIGHT_BANKS = [[[1481.9, 1659.6], [1511.0, 1637.3]], [[1438.6, 1698.6], [1462.9, 1673.8]], [[1449.4, 1808.8], [1488.2, 1838.0]]];
const SCOREBOARD = [[1628.9, 1718], [1632.6, 1764]];
const BOTTLE = [[1599.5, 1673.8], [1619.5, 1683.4]];
const GLOVE = [1617.5, 1697.5];

const BRICK_TOP = 17;
const DECK = 6;

function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Brick with a row of arches, `arches` across, as on the King Street front and the cove-side arcade. */
function drawArcade(ctx, w, h, { arches, spring, sill, glass }) {
  ctx.fillStyle = '#b5705a';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 5) {
    ctx.fillStyle = y % 10 ? 'rgba(255,225,205,0.09)' : 'rgba(80,30,20,0.10)';
    ctx.fillRect(0, y, w, 2);
  }
  const step = w / arches;
  for (let i = 0; i < arches; i++) {
    const cx = (i + 0.5) * step;
    const r = step * 0.33;
    ctx.beginPath();
    ctx.arc(cx, h * spring, r + 5, Math.PI, 0);
    ctx.lineTo(cx + r + 5, h * sill);
    ctx.lineTo(cx - r - 5, h * sill);
    ctx.fillStyle = '#e6d9c4';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, h * spring, r, Math.PI, 0);
    ctx.lineTo(cx + r, h * sill);
    ctx.lineTo(cx - r, h * sill);
    ctx.fillStyle = glass;
    ctx.fill();
  }
  ctx.fillStyle = '#e6d9c4';
  ctx.fillRect(0, 0, w, h * 0.05);
}

export function createBallpark(getElevation) {
  const group = new THREE.Group();
  group.name = 'OraclePark';

  // The field is level, just above the highest ground under it
  let floor = 0;
  for (const [x, z] of [...FIELD_HOLE, ...BALLPARK_OUTLINE]) floor = Math.max(floor, getElevation(x, z));
  for (let x = 1475; x < 1600; x += 12) for (let z = 1685; z < 1800; z += 12) floor = Math.max(floor, getElevation(x, z));
  floor += 0.3;

  // Parts in one flat colour share a material and carry the colour in their vertices, so together they cost one draw call
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const flatColor = (hex) => ({ color: new THREE.Color(hex) });
  const matte = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, ...extra });
  const brickArches = matte(0xffffff, { map: canvasTexture(512, 256, (c, w, h) => drawArcade(c, w, h, { arches: 4, spring: 0.42, sill: 0.8, glass: '#33505e' })) });
  const coveArches = matte(0xffffff, { map: canvasTexture(512, 256, (c, w, h) => drawArcade(c, w, h, { arches: 4, spring: 0.5, sill: 1, glass: '#5d4a42' })) });
  const roof = flatColor(0x8f9294);
  const concrete = flatColor(0xb8ab98);
  const steel = flatColor(0x2f5a4e);
  const cream = flatColor(0xeee5d3);
  const grassMat = matte(0xffffff, {
    map: canvasTexture(128, 128, (c) => {
      c.fillStyle = '#4f9442';
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#5ea34e';
      c.fillRect(0, 0, 64, 64);
      c.fillRect(64, 64, 64, 64);
    }),
  });
  const dirtMat = flatColor(0xb98258);
  const white = flatColor(0xf7f7f4);
  // Rows of green seats with aisles and a sprinkle of fans in orange, black and cream
  const seats = matte(0xffffff, {
    side: THREE.DoubleSide,
    map: canvasTexture(256, 256, (c) => {
      const rnd = (n) => Math.abs(Math.sin(n * 78.23) * 43758.5) % 1;
      c.fillStyle = '#3f6f5c';
      c.fillRect(0, 0, 256, 256);
      for (let row = 0; row < 16; row++) {
        c.fillStyle = 'rgba(16,38,32,0.45)';
        c.fillRect(0, row * 16 + 11, 256, 5);
        for (let i = 0; i < 40; i++) {
          if (rnd(row * 41 + i) < 0.7) continue;
          c.fillStyle = ['#f0793a', '#26292c', '#efe6d2', '#f0793a', '#8fa6b5'][Math.floor(rnd(row * 97 + i * 3) * 5)];
          c.fillRect(i * 6.4 + 1, row * 16 + 3, 4, 7);
        }
      }
      c.fillStyle = '#cfc9bd';
      c.fillRect(0, 0, 9, 256);
    }),
  });

  const paint = (geo, color) => {
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return plain;
  };
  const add = (geo, mat, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geo, mat.isMaterial ? mat : paint(geo, mat.color));
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
    return mesh;
  };
  const triangles = (list, uv) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  };

  /** A flat surface at height y (above the field) with an optional hole. */
  function flat(ring, y, mat, { hole = null, tile = 12, cast = false } = {}) {
    const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    if (hole) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, floor + y, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, (p.getX(i) - HOME[0]) / tile, (p.getZ(i) - HOME[1]) / tile);
    return add(geo, mat, { cast });
  }
  /** Upright walls along a line of points. `bay` is the width of one repeat of the texture. */
  function wall(line, y0, y1, mat, { closed = false, bay = 20 } = {}) {
    const pos = [];
    const uv = [];
    let area = 0;
    line.forEach(([x, z], i) => {
      const [nx, nz] = line[(i + 1) % line.length];
      area += x * nz - nx * z;
    });
    const pts = closed && area > 0 ? line.slice().reverse() : line;
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[(i + 1) % pts.length];
      const u = Math.max(0.25, Math.round((Math.hypot(bx - ax, bz - az) / bay) * 4) / 4);
      pos.push(ax, floor + y0, az, bx, floor + y0, bz, bx, floor + y1, bz, ax, floor + y0, az, bx, floor + y1, bz, ax, floor + y1, az);
      uv.push(0, 0, u, 0, u, 1, 0, 0, u, 1, 0, 1);
    }
    return add(triangles(pos, uv), mat);
  }
  // Blocks stand on the concourse (`from`), whose own arcade already closes the outside below them
  const block = (ring, top, mat, roofMat = roof, bay = 20, from = DECK - 1.2) => {
    wall(ring, from, top, mat, { closed: true, bay });
    if (from === 0) wall(ring, -4, 0, concrete, { closed: true });
    flat(ring, top, roofMat, { cast: true });
  };
  /** A sloped or level band between two lines with the same number of points. */
  function band(lineA, yA, lineB, yB, mat, rows = 1) {
    const pos = [];
    const uv = [];
    let run = 0;
    for (let i = 0; i < lineA.length - 1; i++) {
      const next = run + Math.hypot(lineB[i + 1][0] - lineB[i][0], lineB[i + 1][1] - lineB[i][1]) / 16;
      const a = [lineA[i][0], floor + yA, lineA[i][1]];
      const b = [lineA[i + 1][0], floor + yA, lineA[i + 1][1]];
      const c = [lineB[i + 1][0], floor + yB, lineB[i + 1][1]];
      const d = [lineB[i][0], floor + yB, lineB[i][1]];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      uv.push(run, 0, next, 0, next, rows, run, 0, next, rows, run, rows);
      run = next;
    }
    return add(triangles(pos, uv), mat);
  }
  const lerpLine = (a, b, t) => a.map(([x, z], i) => [x + (b[i][0] - x) * t, z + (b[i][1] - z) * t]);
  const box = (w, h, d, x, y, z, mat, turn = 0) => {
    const mesh = add(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, floor + y, z);
    mesh.rotation.y = turn;
    return mesh;
  };

  // Field
  flat(FIELD_HOLE, 0, dirtMat);
  flat(GRASS, 0.08, grassMat, { tile: 14 });
  flat(DIRT, 0.16, dirtMat);
  flat(INFIELD, 0.24, grassMat, { tile: 14 });
  const mound = add(new THREE.CylinderGeometry(1.4, 2.8, 0.35, 16), dirtMat, { cast: false });
  mound.position.set(1499.6, floor + 0.36, 1750.3);
  for (const [x, z] of [HOME, [1500.6, 1769.3], [1519.6, 1748.9], [1499.6, 1732.3]]) box(0.7, 0.1, 0.7, x, 0.3, z, white, 0.8);
  for (const [x, z] of [[1547.5, 1677.2], [1550.5, 1806.5]]) {
    const l = Math.hypot(x - HOME[0], z - HOME[1]);
    box(l, 0.04, 0.22, (x + HOME[0]) / 2, 0.29, (z + HOME[1]) / 2, white, -Math.atan2(z - HOME[1], x - HOME[0])).castShadow = false;
    box(0.3, 14, 0.3, x, 7, z, flatColor(0xf0a030));
  }

  // Ground-level concourse round the field, with the brick arcade facing the cove
  flat(BALLPARK_OUTLINE, DECK - 1.2, concrete, { hole: FIELD_HOLE });
  wall(BALLPARK_OUTLINE, -1, DECK - 1.2, brickArches, { closed: true, bay: 26 });
  wall(BALLPARK_OUTLINE, -5, -1, concrete, { closed: true });
  wall(FIELD_HOLE.slice().reverse(), 0, 2.4, steel, { closed: false });
  const wallFront = [[1545, 1807], [1552.2, 1812.4], [1581.4, 1798.0], [1603.3, 1783.1]];
  const wallBack = wallFront.map(([x, z]) => [x + 1.3, z + 2.6]);
  wall(wallFront.slice().reverse(), 0, 7.3, coveArches, { bay: 24 });
  wall(wallFront, 0, 7.3, coveArches, { bay: 24 });
  wall(wallBack, 0, 7.3, coveArches, { bay: 24 });
  band(wallFront, 7.3, wallBack, 7.3, cream);

  // Stands: lower bowl, club level, upper deck
  const club = lerpLine(MIDDLE, FRONT, 0.12);
  band(FRONT, 1.3, MIDDLE, 11.5, seats, 3);
  band(club, 14.2, lerpLine(MIDDLE, BACK, 0.35), 18, seats, 1);
  wall(club, 12.8, 14.9, cream);
  wall(club.slice().reverse(), 12.8, 14.9, cream);
  band(MIDDLE, 20.2, BACK, 34, seats, 3);
  wall(MIDDLE, 18.6, 21, steel);
  wall(MIDDLE.slice().reverse(), 18.6, 21, steel);
  band(lerpLine(MIDDLE, BACK, 0.02), 18.6, BACK, 30, flatColor(0x8b8f90));
  const rim = lerpLine(BACK, MIDDLE, -0.04);
  for (const line of [BACK, BACK.slice().reverse()]) wall(line, 0, 35.4, cream, { bay: 12 });
  band(rim, 38, lerpLine(BACK, MIDDLE, 0.3), 37.2, steel);
  for (let i = 0; i < BACK.length - 1; i++) {
    const n = Math.max(1, Math.round(Math.hypot(BACK[i + 1][0] - BACK[i][0], BACK[i + 1][1] - BACK[i][1]) / 12));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      box(0.5, 4, 0.5, BACK[i][0] + (BACK[i + 1][0] - BACK[i][0]) * t, 36, BACK[i][1] + (BACK[i + 1][1] - BACK[i][1]) * t, steel);
    }
  }
  // Closed ends of the grandstand
  for (const i of [0, FRONT.length - 1]) {
    const side = [[FRONT[i], 0, 1.3], [MIDDLE[i], 0, 11.5], [BACK[i], 0, 34]];
    const pos = [];
    for (let k = 0; k < 2; k++) {
      const [[ax, az], a0, a1] = side[k];
      const [[bx, bz], b0, b1] = side[k + 1];
      pos.push(ax, floor + a0, az, bx, floor + b0, bz, bx, floor + b1, bz, ax, floor + a0, az, bx, floor + b1, bz, ax, floor + a1, az);
    }
    add(triangles(pos, new Array((pos.length / 3) * 2).fill(0.5)), cream);
  }

  // Bleachers beyond left and center field
  const bleacherFront = [[1557.5, 1676.5], [1601.1, 1719.9], [1602.6, 1752], [1603.3, 1780]];
  const bleacherBack = [[1573, 1661], [1620, 1707.5], [1624, 1748], [1626, 1772]];
  band(bleacherFront, 3, bleacherBack, 11, seats, 2);
  wall(bleacherFront.slice().reverse(), 0, 3, steel);
  wall(bleacherBack, 0, 11, concrete);

  // Brick buildings on King Street and behind home plate
  block(KING_STREET, BRICK_TOP, brickArches, roof, 34);
  block(HOME_OFFICES, 20, brickArches, roof, 34);
  for (const ring of CLUB_BLOCKS) block(ring, 25, brickArches, roof, 34);

  // Clock towers with green pyramid roofs
  const dial = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#b5705a';
    c.fillRect(0, 0, 128, 128);
    c.beginPath();
    c.arc(64, 64, 50, 0, Math.PI * 2);
    c.fillStyle = '#fbf6e8';
    c.fill();
    c.lineWidth = 7;
    c.strokeStyle = '#3b3f40';
    c.stroke();
    c.beginPath();
    c.moveTo(64, 26);
    c.lineTo(64, 64);
    c.lineTo(90, 78);
    c.stroke();
  }, false);
  const dialMat = matte(0xffffff, { map: dial, emissive: 0xffe2a8, emissiveMap: dial, emissiveIntensity: 0 });
  for (const ring of TOWERS) {
    const cx = ring.reduce((s, p) => s + p[0], 0) / 4;
    const cz = ring.reduce((s, p) => s + p[1], 0) / 4;
    // A little larger than mapped, so the tower stands proud of the walls beside it
    block(ring.map(([x, z]) => [cx + (x - cx) * 1.05, cz + (z - cz) * 1.05]), 26, brickArches, roof, 27, 0);
    const turn = -Math.atan2(ring[1][1] - ring[0][1], ring[1][0] - ring[0][0]);
    const size = 9.6;
    box(size, 9, size, cx, 30.5, cz, flatColor(0xb5705a), turn);
    box(size + 1.4, 0.8, size + 1.4, cx, 35.3, cz, cream, turn);
    const cap = add(new THREE.ConeGeometry(7.6, 7.5, 4), steel);
    cap.position.set(cx, floor + 39.4, cz);
    cap.rotation.y = turn + Math.PI / 4;
    for (let i = 0; i < 4; i++) {
      const face = add(new THREE.PlaneGeometry(6.6, 6.6), dialMat, { cast: false });
      const a = turn + (i * Math.PI) / 2;
      face.position.set(cx + Math.sin(a) * (size / 2 + 0.06), floor + 30.8, cz + Math.cos(a) * (size / 2 + 0.06));
      face.rotation.y = a;
    }
  }

  // Light banks above the upper deck, facing the field
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xf6f8fa,
    emissive: 0xf4f8ff,
    emissiveIntensity: 0,
    map: canvasTexture(128, 64, (c) => {
      c.fillStyle = '#7b8790';
      c.fillRect(0, 0, 128, 64);
      c.fillStyle = '#ffffff';
      for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) {
        c.beginPath();
        c.arc(x * 16 + 8, y * 16 + 8, 6, 0, Math.PI * 2);
        c.fill();
      }
    }),
  });
  lampMat.emissiveMap = lampMat.map;
  const facing = ([ax, az], [bx, bz]) => {
    const x = (ax + bx) / 2;
    const z = (az + bz) / 2;
    const along = -Math.atan2(bz - az, bx - ax);
    const nx = Math.sin(along);
    const nz = Math.cos(along);
    return { x, z, turn: nx * (1525 - x) + nz * (1745 - z) > 0 ? along : along + Math.PI, l: Math.hypot(bx - ax, bz - az) };
  };
  for (const [a, b] of LIGHT_BANKS) {
    const { x, z, turn, l } = facing(a, b);
    const out = [Math.sin(turn), Math.cos(turn)];
    box(l, 6.4, 0.9, x, 45, z, steel, turn);
    const panel = add(new THREE.PlaneGeometry(l - 1, 5.6), lampMat, { cast: false });
    panel.position.set(x + out[0] * 0.55, floor + 45, z + out[1] * 0.55);
    panel.rotation.y = turn;
    for (const t of [0.15, 0.85]) box(1, 30, 1, a[0] + (b[0] - a[0]) * t, 28, a[1] + (b[1] - a[1]) * t, steel, turn);
  }

  // Center-field scoreboard
  const screen = canvasTexture(1024, 460, (c, w, h) => {
    c.fillStyle = '#12181d';
    c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    c.fillStyle = '#f58a45';
    c.font = 'bold 112px Georgia, serif';
    c.fillText('ORACLE PARK', w / 2, 190);
    c.fillStyle = '#efe6d2';
    c.font = 'bold 74px Georgia, serif';
    c.fillText('SAN FRANCISCO', w / 2, 320);
    c.fillStyle = '#2f5a4e';
    c.fillRect(60, 370, w - 120, 40);
  }, false);
  const screenMat = matte(0xffffff, { map: screen, emissive: 0xffffff, emissiveMap: screen, emissiveIntensity: 0.25 });
  const board = facing(...SCOREBOARD);
  const boardOut = [Math.sin(board.turn), Math.cos(board.turn)];
  box(board.l + 2, 23, 2.4, board.x, 25.5, board.z, steel, board.turn);
  const face = add(new THREE.PlaneGeometry(board.l, 21), screenMat, { cast: false });
  face.position.set(board.x + boardOut[0] * 1.3, floor + 25.5, board.z + boardOut[1] * 1.3);
  face.rotation.y = board.turn;
  for (const t of [0.12, 0.5, 0.88]) {
    box(1.6, 15, 1.6, SCOREBOARD[0][0] + (SCOREBOARD[1][0] - SCOREBOARD[0][0]) * t, 7.5, SCOREBOARD[0][1] + (SCOREBOARD[1][1] - SCOREBOARD[0][1]) * t, steel);
  }

  // The 80-foot slide shaped like a soda bottle, and the old four-fingered glove to its right as seen from home plate
  const [[bx0, bz0], [bx1, bz1]] = BOTTLE;
  const bottle = add(
    new THREE.LatheGeometry([[0, 0], [2.6, 0.1], [2.9, 2], [2.4, 6], [2.9, 10], [2.6, 13], [1.3, 17.5], [1, 21], [1.15, 21.2], [1.15, 22.4], [0, 22.4]].map(([r, y]) => new THREE.Vector2(r, y)), 14),
    flatColor(0x6fa08a)
  );
  bottle.position.set(bx0, floor + 12.5, bz0);
  bottle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx1 - bx0, 8, bz1 - bz0).normalize());
  for (const t of [0.15, 0.6]) box(0.7, 14, 0.7, bx0 + (bx1 - bx0) * t, 6.5, bz0 + (bz1 - bz0) * t, steel);
  const leather = flatColor(0x9c6238);
  const glove = new THREE.Group();
  glove.add(add(new THREE.SphereGeometry(3.1, 12, 8).scale(1, 0.95, 0.4), leather));
  for (let i = 0; i < 4; i++) {
    const finger = add(new THREE.CapsuleGeometry(0.85, 3.2, 3, 7), leather);
    finger.position.set(-2.2 + i * 1.45, 3.4 - Math.abs(i - 1.5) * 0.35, 0);
    finger.rotation.z = 0.24 - i * 0.16;
    glove.add(finger);
  }
  const thumb = add(new THREE.CapsuleGeometry(0.95, 2.6, 3, 7), leather);
  thumb.position.set(3.4, 0.9, 0.2);
  thumb.rotation.z = -0.75;
  glove.add(thumb);
  glove.position.set(GLOVE[0], floor + 12.6, GLOVE[1]);
  glove.rotation.y = Math.atan2(HOME[0] - GLOVE[0], HOME[1] - GLOVE[1]);
  group.add(glove);
  box(2, 8, 2, GLOVE[0], 6.5, GLOVE[1], steel);

  for (const mat of [grassMat, seats]) {
    mat.emissive.set(0xffffff);
    mat.emissiveMap = mat.map;
    mat.emissiveIntensity = 0;
  }
  mergeStatic(group);

  return {
    group,
    update(night) {
      lampMat.emissiveIntensity = night * 1.6;
      dialMat.emissiveIntensity = night * 0.7;
      screenMat.emissiveIntensity = 0.25 + night * 0.45;
      // The floodlit field and stands
      for (const mat of [grassMat, seats]) mat.emissiveIntensity = night * 0.42;
    },
  };
}
