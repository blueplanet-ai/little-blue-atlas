import { BRIDGES, bridgeLine, bankLine, isOnBridge } from './bridges.js';
import { getRoadWidth } from './config.js';
import { isLite } from './device.js';
import { ALEXANDRE_ENDS } from './landmarks/pont_alexandre_iii.js';

/**
 * Bridge ends: the piece of road or paving between the end of a deck and the street in front of it.
 * It starts as wide as the deck, follows the ground, and narrows or widens until it matches the street.
 * planBridgeEnds() works them out before anything is placed beside the streets; layBridgeEnds() draws them.
 */

const MARGIN = 2; // pavement beside a street, as in streets.js
const NARROWING = 0.45; // most that each side may move in per metre
const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const mix = (a, b, f) => a + (b - a) * f;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

const crossesWater = (p, isWater) => p.some((a, i) => {
  const b = p[i + 1];
  if (!b) return false;
  const n = Math.max(1, Math.ceil(dist(a, b) / 8));
  for (let k = 1; k < n; k++) if (isWater(mix(a[0], b[0], k / n), mix(a[1], b[1], k / n))) return true;
  return false;
});

/** Follows a street from one of its ends, straight on from piece to piece, up to the first street that crosses it. */
function follow(roads, road, fromStart, reach) {
  const pts = [];
  const used = new Set();
  let len = 0;
  let [r, forward] = [road, fromStart];
  for (let guard = 0; guard < 12; guard++) {
    used.add(r);
    const p = forward ? r.p : [...r.p].reverse();
    for (const q of p) {
      const last = pts[pts.length - 1];
      if (last && dist(last, q) < 0.05) continue;
      if (last) len += dist(last, q);
      pts.push(q);
      if (!last) continue;
      const dir = unit(last, q);
      let crossing = 0;
      let next = null;
      for (const o of roads) {
        o.p.forEach((c, i) => {
          if (dist(c, q) > 0.12) return;
          for (const j of [i - 1, i + 1]) {
            if (!o.p[j]) continue;
            const aim = dot(unit(c, o.p[j]), dir);
            if (Math.abs(aim) < 0.75) crossing = Math.max(crossing, getRoadWidth(o) / 2);
            const isEnd = (i === 0 && j === 1) || (i === o.p.length - 1 && j === i - 1);
            if (isEnd && aim > 0.8 && !used.has(o) && (!next || aim > next.aim)) next = { road: o, forward: i === 0, aim };
          }
        });
      }
      if (crossing) return { pts, len, crossing, used };
      if (len > reach) return { pts, len, crossing: 0, used };
      if (q === p[p.length - 1]) {
        if (!next) return { pts, len, crossing: 0, used };
        [r, forward] = [next.road, next.forward];
      }
    }
  }
  return { pts, len, crossing: 0, used };
}

const pointAlong = (pts, d) => {
  for (let i = 0; i < pts.length - 1; i++) {
    const l = dist(pts[i], pts[i + 1]);
    if (d <= l || i === pts.length - 2) {
      const f = Math.min(1, d / (l || 1));
      return { p: [mix(pts[i][0], pts[i + 1][0], f), mix(pts[i][1], pts[i + 1][1], f)], dir: unit(pts[i], pts[i + 1]) };
    }
    d -= l;
  }
  return null;
};

/** One tapering strip. sides are the corners of the deck; the far end is a point, a direction and a half width. */
function makeStrip({ centre, out, sides, half, walk, to, dir, toHalf, toWalk, kind, drop }) {
  const length = dist(centre, to);
  const steps = Math.max(3, Math.ceil(length / 2.5));
  const rows = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [t2, t3] = [t * t, t * t * t];
    const at = (n) => (2 * t3 - 3 * t2 + 1) * centre[n] + (t3 - 2 * t2 + t) * length * out[n]
      + (3 * t2 - 2 * t3) * to[n] + (t3 - t2) * length * dir[n];
    const slope = (n) => (6 * t2 - 6 * t) * centre[n] + (3 * t2 - 4 * t + 1) * length * out[n]
      + (6 * t - 6 * t2) * to[n] + (3 * t2 - 2 * t) * length * dir[n];
    const [dx, dz] = unit([0, 0], [slope(0), slope(1)]);
    const c = [at(0), at(1)];
    const h = mix(half, toHalf, smooth(t));
    const w = mix(walk, toWalk, smooth(t));
    const fade = 1 - smooth(t);
    // k: -1 and 1 are the kerbs, -2 and 2 the outer edges of the pavements
    const spot = (k) => {
      const e = Math.sign(k) * (Math.abs(k) <= 1 ? Math.abs(k) * h : h + (Math.abs(k) - 1) * w);
      const deck = Math.sign(k) * (Math.abs(k) <= 1 ? Math.abs(k) * half : half + (Math.abs(k) - 1) * walk);
      const f = (deck / (half + walk) + 1) / 2; // where the bank cuts the deck here
      const skew = mix(sides[0], sides[1], f) * fade;
      return [c[0] - dz * e + out[0] * skew, c[1] + dx * e + out[1] * skew];
    };
    rows.push({ t, d: t * length, c, h, w, spot });
  }
  return { rows, kind, length, drop };
}

/**
 * Works out every bridge end. Adds roadsData.bridgeEnds (what to draw) and roadsData.strips
 * (centre lines with widths, so that trees, lamps and people keep clear), and marks paths that lie under an end.
 */
export function planBridgeEnds(roadsData, isWater) {
  const ends = [];
  const all = roadsData.roads.filter((r) => r.p?.length > 1);
  const streets = all.filter((r) => r.t <= 3 && !(r.b && crossesWater(r.p, isWater)));
  const paths = all.filter((r) => r.t === 4 && !r.b);

  /** The nearest line that runs across the way ahead. */
  const ahead = (from, out, list, reach) => {
    let best = null;
    for (const r of list) {
      for (let i = 0; i < r.p.length - 1; i++) {
        const [a, b] = [r.p[i], r.p[i + 1]];
        const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
        const cross = out[0] * ez - out[1] * ex;
        if (Math.abs(cross) < 0.5 * Math.hypot(ex, ez)) continue;
        const s = ((a[0] - from[0]) * ez - (a[1] - from[1]) * ex) / cross;
        const f = ((a[0] - from[0]) * out[1] - (a[1] - from[1]) * out[0]) / cross;
        if (s > 2 && s < reach && f >= 0 && f <= 1 && (!best || s < best.s)) best = { s, half: getRoadWidth(r) / 2, street: r.t <= 3 };
      }
    }
    return best;
  };

  const addEnd = ({ name, centre, mapEnd, out, sides, half, walk, drop = null }) => {
    const strips = [];
    const land = Math.max(0, dot([mapEnd[0] - centre[0], mapEnd[1] - centre[1]], out));
    const list = walk ? streets : paths;
    const starts = [];
    for (const r of list) {
      for (const forward of [true, false]) {
        const [a, b] = forward ? [r.p[0], r.p[1]] : [r.p[r.p.length - 1], r.p[r.p.length - 2]];
        const rel = [a[0] - mapEnd[0], a[1] - mapEnd[1]];
        const along = dot(rel, out);
        const side = Math.abs(rel[0] * out[1] - rel[1] * out[0]);
        if (along < -14 || along > (walk ? 9 : 4) || side > (walk ? half + 1 : half * 0.6) || dot(unit(a, b), out) < 0.6) continue;
        starts.push({ r, forward, along, off: Math.hypot(along, side) });
      }
    }
    starts.sort((p, q) => p.off - q.off);
    const taken = new Set();
    const branches = [];
    for (const s of starts) {
      if (taken.has(s.r)) continue;
      const way = follow(walk ? streets : all.filter((r) => !r.b), s.r, s.forward, 60);
      way.used.forEach((r) => taken.add(r));
      branches.push({ ...s, way });
    }
    const forked = branches.length > 1;
    for (const { r, along, way } of branches) {
      const toHalf = getRoadWidth(r) / 2;
      // The street starts this far from the deck; the taper goes on along it
      const gap = land + along;
      const wish = walk ? (forked ? Math.max(gap + 8, 14) : Math.max(land + 10, 22)) : Math.max(gap + 10, 16);
      let d = Math.min(Math.max(wish - gap, 1), way.len);
      let end = toHalf;
      if (way.crossing && d > way.len - way.crossing - 3) {
        // The next street is close: run into it, or up to its kerb on foot
        d = walk ? way.len : Math.max(0.5, way.len - way.crossing - 0.3);
        end = Math.min(half, Math.max(toHalf, half - (gap + d - way.crossing) * NARROWING));
      } else {
        end = half > toHalf ? Math.max(toHalf, half - (gap + d) * NARROWING) : toHalf;
      }
      const spot = pointAlong(way.pts, d);
      if (!spot || dist(spot.p, centre) < 2) continue;
      strips.push(makeStrip({ centre, out, sides, half, walk, to: spot.p, dir: spot.dir, toHalf: end, toWalk: walk ? (r.t <= 2 ? MARGIN : 1.2) : 0, kind: walk ? 'road' : 'paving', drop }));
    }
    if (!strips.length) {
      // Nothing carries on from here: go straight on to the first street or path across the way
      const hit = ahead(centre, out, walk ? streets : [...streets, ...paths], walk ? 60 : 48);
      const reach = hit ? (hit.street && !walk ? hit.s - hit.half - 0.3 : hit.s) : land;
      if (reach > 1.5) {
        const to = [centre[0] + out[0] * reach, centre[1] + out[1] * reach];
        strips.push(makeStrip({ centre, out, sides, half, walk, to, dir: out, toHalf: walk ? half : Math.max(2.6, half * 0.7), toWalk: walk ? MARGIN : 0, kind: walk ? 'road' : 'paving', drop }));
      }
    }
    ends.push({ name, centre, out, half, walk, strips });
  };

  for (const spec of BRIDGES) {
    const line = bridgeLine(spec, isWater);
    const bank = bankLine(spec, isWater);
    const [ux, uz] = line.dir;
    const on = (s) => [line.a[0] + ux * s, line.a[1] + uz * s];
    const walk = spec.walk ?? 0;
    const half = spec.w / 2 - walk;
    // Seen from the bridge, looking out: left and right swap at the first end
    addEnd({ name: spec.name, centre: on(bank.s0), mapEnd: line.a, out: [-ux, -uz], sides: [-bank.skew0[1], -bank.skew0[0]], half, walk });
    addEnd({ name: spec.name, centre: on(bank.s1), mapEnd: line.b, out: [ux, uz], sides: bank.skew1, half, walk });
  }
  for (const end of ALEXANDRE_ENDS) addEnd({ name: 'Pont Alexandre III', sides: [0, 0], ...end });

  // Paths mapped along the pavements of a bridge, or across its end, are part of the bridge
  for (const r of all) {
    if (r.t !== 4) continue;
    const covered = ends.some(({ centre, out, half, walk, strips }) => r.p.every(([x, z]) => {
      const rel = [x - centre[0], z - centre[1]];
      const along = dot(rel, out);
      const side = Math.abs(rel[0] * out[1] - rel[1] * out[0]);
      const reach = Math.max(...strips.map((s) => s.length), 6);
      return along > (r.b ? -30 : -60) && along < (r.b ? reach + 4 : walk ? 0 : 3) && side < half + walk + 9;
    }));
    if (covered) r.under = true;
  }

  roadsData.bridgeEnds = ends;
  roadsData.strips = ends.flatMap(({ strips }) => strips.flatMap(({ rows }) => rows.slice(1).map((row, i) => ({
    p: [rows[i].c, row.c], w: (rows[i].h + row.h), t: 2,
  }))));
}

/** Draws the ends. deckY gives the road level where a strip leaves its deck; skirt closes the sides of a raised one. */
export function layBridgeEnds({ ends, streets, heightAt, levels, deckYAt, skirt }) {
  for (const { strips, name } of ends) {
    for (const { rows, kind, drop } of strips) {
      const start = deckYAt([-2, -1, 0, 1, 2].map((k) => rows[0].spot(k)), name);
      const paved = kind === 'paving';
      const sheet = paved ? streets.cobble : streets.asphalt;
      const lift = paved ? levels.cobble : levels.asphalt;
      // Level with the deck at first, then on the ground
      const height = (d, [x, z], extra) => {
        const ground = heightAt(x, z, lift + extra);
        return mix(start + extra, ground, smooth(d / (drop || 5)));
      };
      for (let i = 0; i < rows.length - 1; i++) {
        const [p, q] = [rows[i], rows[i + 1]];
        const at = (row, k, extra) => { const s = row.spot(k); return [s[0], height(row.d, s, extra), s[1]]; };
        const n = Math.max(2, Math.ceil(p.h / 4));
        for (let j = -n; j < n; j++) sheet.quad(at(p, j / n, 0), at(p, (j + 1) / n, 0), at(q, (j + 1) / n, 0), at(q, j / n, 0));
        if (!paved) {
          const low = levels.pavement - levels.asphalt;
          for (const e of [-1, 1]) {
            streets.pavement.quad(at(p, e * 0.98, low), at(p, e * 2, low), at(q, e * 2, low), at(q, e * 0.98, low));
            if (!drop || p.d > drop + 3) continue;
            const foot = (row) => { const s = row.spot(e * 2); return [s[0], heightAt(s[0], s[1], -0.6), s[1]]; };
            skirt.quad(foot(p), foot(q), at(q, e * 2, low), at(p, e * 2, low));
          }
        }
      }
    }
  }
}

/**
 * Closes the scraps that are left between lanes where they fork: small holes and narrow notches in the asphalt.
 * Also hides ground and pavement edging that show through the asphalt on sloping ground.
 * Real traffic islands are larger than MAX_SCRAP and stay.
 */
export function closeScraps({ ends, asphalt, pavement, heightAt, drawnHeight, level }) {
  const CELL = 0.4;
  const R = 34;
  const N = Math.round((2 * R) / CELL);
  const MAX_SCRAP = 16; // square metres
  const total = asphalt.positions.length;

  /** The highest point of the asphalt over each cell, or -Infinity. */
  const heights = (pos, x0, z0) => {
    const top = new Float32Array(N * N).fill(-Infinity);
    for (let i = 0; i < total; i += 9) {
      const [ax, az, bx, bz, cx, cz] = [pos[i], pos[i + 2], pos[i + 3], pos[i + 5], pos[i + 6], pos[i + 8]];
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL));
      const gx1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL));
      if (gx0 > gx1) continue;
      const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CELL));
      const gz1 = Math.min(N - 1, Math.floor((Math.max(az, bz, cz) - z0) / CELL));
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const [x, z] = [x0 + (gx + 0.5) * CELL, z0 + (gz + 0.5) * CELL];
          const c = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / area;
          const a = ((cx - bx) * (z - bz) - (cz - bz) * (x - bx)) / area;
          const b = 1 - a - c;
          if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
          const y = a * pos[i + 1] + b * pos[i + 4] + c * pos[i + 7];
          if (y > top[gz * N + gx]) top[gz * N + gx] = y;
        }
      }
    }
    return top;
  };

  for (const { centre, walk } of ends) {
    if (!walk) continue;
    const [x0, z0] = [centre[0] - R, centre[1] - R];
    const top = heights(asphalt.positions, x0, z0);
    const road = top.map((y) => (y > -Infinity ? 1 : 0));
    tuckUnder(pavement.positions, (x, z) => {
      const [gx, gz] = [Math.floor((x - x0) / CELL), Math.floor((z - z0) / CELL)];
      return gx < 0 || gz < 0 || gx >= N || gz >= N ? -Infinity : top[gz * N + gx];
    }, x0, z0, 2 * R);
    // Small enclosed holes
    const fill = new Uint8Array(N * N);
    const seen = new Uint8Array(N * N);
    for (let start = 0; start < N * N; start++) {
      if (road[start] || seen[start]) continue;
      const cells = [start];
      seen[start] = 1;
      let open = false;
      for (let i = 0; i < cells.length; i++) {
        const [gx, gz] = [cells[i] % N, Math.floor(cells[i] / N)];
        if (gx === 0 || gz === 0 || gx === N - 1 || gz === N - 1) { open = true; continue; }
        for (const next of [cells[i] - 1, cells[i] + 1, cells[i] - N, cells[i] + N]) {
          if (!road[next] && !seen[next]) { seen[next] = 1; cells.push(next); }
        }
      }
      if (!open && cells.length * CELL * CELL < MAX_SCRAP) for (const c of cells) fill[c] = 1;
    }
    // Ground that rises through the middle of the road
    for (let gz = 1; gz < N - 1; gz++) {
      for (let gx = 1; gx < N - 1; gx++) {
        const i = gz * N + gx;
        const [x, z] = [x0 + (gx + 0.5) * CELL, z0 + (gz + 0.5) * CELL];
        if (!road[i] || drawnHeight(x, z) < top[i] - 0.03 || isOnBridge(x, z)) continue;
        if ([-1, 1, -N, N].every((n) => road[i + n])) fill[i] = 1;
      }
    }
    // Overlap the asphalt around them, then lay short runs of cells just below its surface
    const wide = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) {
      if (!fill[i]) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const j = i + dz * N + dx;
        if (j >= 0 && j < N * N && (road[j] || fill[j])) wide[j] = 1;
      }
    }
    for (let gz = 0; gz < N; gz++) {
      for (let gx = 0; gx < N; gx++) {
        if (!wide[gz * N + gx]) continue;
        const from = gx;
        while (gx + 1 < N && wide[gz * N + gx + 1] && gx - from < 5) gx++;
        const [xa, xb, za, zb] = [x0 + from * CELL, x0 + (gx + 1) * CELL, z0 + gz * CELL, z0 + (gz + 1) * CELL];
        const at = (x, z) => [x, Math.max(heightAt(x, z, level - 0.02), drawnHeight(x, z) + 0.06), z];
        asphalt.quad(at(xa, za), at(xa, zb), at(xb, zb), at(xb, za));
      }
    }
  }
}

/** Where pavement edging pokes through the asphalt inside a square, cuts it finer, drops what is covered and sinks the rest. */
function tuckUnder(pos, roadY, x0, z0, size) {
  const CLEAR = 0.08;
  const kept = [];
  const put = (a, b, c) => {
    const edges = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => [Math.hypot(p[0] - q[0], p[2] - q[2]), p, q, r]);
    const [len, p, q, r] = edges.reduce((m, e) => (e[0] > m[0] ? e : m));
    if (len > (isLite ? 3.2 : 1.4)) {
      const mid = [0, 1, 2].map((n) => (p[n] + q[n]) / 2);
      put(p, mid, r);
      put(mid, q, r);
      return;
    }
    const road = [a, b, c].map((v) => roadY(v[0], v[2]));
    if (road.every((y) => y > -Infinity)) return;
    [a, b, c].forEach((v, i) => kept.push(v[0], road[i] > -Infinity ? Math.min(v[1], road[i] - CLEAR) : v[1], v[2]));
  };
  let changed = false;
  for (let i = 0; i < pos.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => [pos[i + k], pos[i + k + 1], pos[i + k + 2]]);
    const outside = (n, o) => Math.max(a[n], b[n], c[n]) < o || Math.min(a[n], b[n], c[n]) > o + size;
    let pokes = false;
    if (!outside(0, x0) && !outside(2, z0)) {
      const n = Math.min(14, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[2] - b[2]), Math.hypot(b[0] - c[0], b[2] - c[2]), Math.hypot(c[0] - a[0], c[2] - a[2])) / 0.8));
      for (let p = 0; p <= n && !pokes; p++) {
        for (let q = 0; q <= n - p && !pokes; q++) {
          const [f, g] = [p / n, q / n];
          const at = (k) => a[k] + (b[k] - a[k]) * f + (c[k] - a[k]) * g;
          pokes = at(1) > roadY(at(0), at(2)) - 0.05 && roadY(at(0), at(2)) > -Infinity;
        }
      }
    }
    if (pokes) { put(a, b, c); changed = true; } else kept.push(...a, ...b, ...c);
  }
  if (!changed) return;
  pos.length = 0;
  for (const v of kept) pos.push(v);
}
