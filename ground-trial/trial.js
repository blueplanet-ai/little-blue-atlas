// Runs inside the page: paints a ground map and adds greenery. Trial only.
async (g, city) => {
  // Unpack: whole numbers of half metres, each pair a step from the one before
  const un = (a) => { const o = []; let x = 0, z = 0; for (let i = 0; i < a.length; i += 2) o.push([(x += a[i]) * g.unit, (z += a[i + 1]) * g.unit]); return o; };
  const size = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
  g = { areas: g.areas.map((a) => { const p = un(a.p); return { ...a, p, a: size(p) }; }), lines: g.lines.map((l) => ({ ...l, p: un(l.p) })), trees: un(g.trees), street: un(g.street), bench: un(g.bench) };
  const d = window.__d, T = d.THREE, base = '/dioramas/' + city + '/', SF = city === 'san-francisco';
  const cfg = await import(base + 'js/config.js'), sp = await import(base + 'js/spatial.js');
  const J = async (f) => (await fetch(base + 'data/' + f)).json();
  const roads = await J('osm_roads.json'), blds = await J(SF ? 'osm_buildings.json' : 'buildings.json');
  const box = SF ? cfg.MAP : { minX: -cfg.WORLD_WIDTH / 2, minZ: -cfg.WORLD_DEPTH / 2, width: cfg.WORLD_WIDTH, depth: cfg.WORLD_DEPTH };
  const inB = (x, z) => x > box.minX + 3 && z > box.minZ + 3 && x < box.minX + box.width - 3 && z < box.minZ + box.depth - 3;
  const ri = sp.createRoadIndex(roads), bi = sp.createBuildingIndex(blds);
  const S = 4096, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  x.setTransform(S / box.width, 0, 0, S / box.depth, -box.minX * S / box.width, -box.minZ * S / box.depth);
  x.lineCap = x.lineJoin = 'round';
  const K = { slab: '#f00', grass: '#0f0', gravel: '#00f', brick: '#f0f', bed: '#0ff', court: '#ff0' };
  const trace = (p) => { x.beginPath(); p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); };
  const fill = (p, k) => { x.fillStyle = K[k]; trace(p); x.closePath(); x.fill(); };
  const line = (p, k, w) => { x.strokeStyle = K[k]; x.lineWidth = w; trace(p); x.stroke(); };
  const inside = (p, X, Z) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > Z) !== (p[j][1] > Z) && X < (p[j][0] - p[i][0]) * (Z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
  const mid = (p) => p.reduce((m, q) => [m[0] + q[0] / p.length, m[1] + q[1] / p.length], [0, 0]);
  const greens = g.areas.filter((a) => a.k === 'grass' || a.k === 'bed').map((a) => ({ ...a, m: mid(a.p) }));
  for (const r of roads.roads) if (r.p) line(r.p, 'slab', (r.t === 1 ? 24 : r.t === 2 ? 16 : 10) + 9);
  const parks = [];
  for (const a of g.areas) {
    let k = { grass: 'grass', bed: 'bed', play: 'court', pitch: 'court', plaza: 'slab' }[a.k];
    if (a.k === 'park') {
      const inner = greens.reduce((s, q) => s + (inside(a.p, ...q.m) ? q.a : 0), 0);
      k = inner > a.a * 0.12 || /gravel|compacted/.test(a.s || '') ? 'gravel' : 'grass';
      if (/Embarcadero Plaza/.test(a.n || '')) k = 'brick';
      parks.push(a);
    }
    if (a.k === 'plaza' && /gravel|compacted|dirt|ground/.test(a.s || '')) k = 'gravel';
    if (a.k === 'plaza' && /brick/.test(a.s || '')) k = 'brick';
    if (k) fill(a.p, k);
  }
  for (const l of g.lines) if (l.k !== 'row' && l.k !== 'hedge') line(l.p, /asphalt|paving|concrete/.test(l.s || '') || SF ? 'slab' : 'gravel', l.k === 'pedestrian' ? 5 : 3);
  const px = x.getImageData(0, 0, S, S).data;
  const at = (X, Z) => { const i = (Math.floor((Z - box.minZ) / box.depth * S) * S + Math.floor((X - box.minX) / box.width * S)) * 4; return (px[i] > 127 ? 4 : 0) + (px[i + 1] > 127 ? 2 : 0) + (px[i + 2] > 127 ? 1 : 0); };
  const tex = new T.CanvasTexture(c); tex.flipY = false; tex.anisotropy = 8; tex.colorSpace = T.NoColorSpace;
  window.__painted = c;
  const U = { uGMap: { value: tex }, uGBox: { value: new T.Vector4(box.minX, box.minZ, box.width, box.depth) }, uSlab: { value: new T.Color(SF ? 0xbdb6a9 : 0xbab2a3) } };
  const paint = (mesh, lawn) => {
    const m = mesh.material, before = m.onBeforeCompile, key = 'ground-' + lawn + m.customProgramCacheKey();
    m.customProgramCacheKey = () => key;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r); Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;').replace('#include <project_vertex>', '#include <project_vertex>\nvGW=(modelMatrix*vec4(transformed,1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uGMap; uniform vec4 uGBox; uniform vec3 uSlab; varying vec3 vGW;
float gh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
float joint(vec2 p,float w){vec2 a=fwidth(p),f=abs(fract(p-.5)-.5);vec2 l=1.-smoothstep(vec2(w),vec2(w)+a*1.2,f);return max(l.x,l.y)*(1.-smoothstep(.12,.45,max(a.x,a.y)));}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if(vGW.y>0.6){
vec3 gm=smoothstep(vec3(.38),vec3(.62),texture2D(uGMap,(vGW.xz-uGBox.xy)/uGBox.zw).rgb);
float r=gm.r,g=gm.g,b=gm.b,far=smoothstep(300.,1500.,distance(cameraPosition,vGW));
vec2 q=mat2(.97,.24,-.24,.97)*vGW.xz;
float n1=gn(q/26.),n2=gn(q/7.),n3=mix(gn(q/1.1),.5,smoothstep(80.,350.,distance(cameraPosition,vGW)));
vec3 slab=uSlab*(.9+.16*mix(gh(floor(q/3.)),.5,smoothstep(120.,500.,distance(cameraPosition,vGW)))+.06*(n1-.5));slab*=1.-.28*joint(q/3.,.02);
vec3 grass=mix(vec3(.10,.23,.05),vec3(.21,.36,.09),clamp(.2+.5*n1+.35*n2,0.,1.))*(.84+.32*n3);
vec3 gravel=vec3(.52,.42,.29)*(.88+.12*n1+.1*n2+.14*n3);
vec3 brick=vec3(.52,.24,.17)*(.86+.2*gh(floor(q/4.))+.1*n3)*(1.-.35*joint(q/4.,.03));
vec3 bed=mix(vec3(.08,.2,.06),vec3(.2,.36,.1),n2*.7+.3*n3);
vec3 court=mix(vec3(.12,.33,.27),vec3(.42,.23,.15),step(.6,gh(floor(vGW.xz/90.))));
vec3 none=${lawn ? 'grass' : 'mix(diffuseColor.rgb*vec3(.8,.8,.78),grass*.85,smoothstep(.45,.6,.55*n1+.45*n2+ clamp((vGW.y-14.)/50.,-.12,.22)))'};
vec3 k=none*(1.-r)*(1.-g)*(1.-b)+slab*r*(1.-g)*(1.-b)+grass*g*(1.-r)*(1.-b)+gravel*b*(1.-r)*(1.-g)+brick*r*b*(1.-g)+bed*g*b*(1.-r)+court*r*g*(1.-b);
diffuseColor.rgb=mix(k,k*(.97+.06*n1),far);}`);
    };
    m.needsUpdate = true;
  };
  let old = [];
  d.scene.traverse((o) => { if (o.name === 'TerrainMesh') paint(o, false); if (o.name === 'OSMParkLawns') paint(o, true); if (/ParkTreeCrowns/.test(o.name)) old.push(o); });
  // Greenery. Soft crowns: normals point out from the middle, darker below
  const crown = (parts, det) => { const pos = [], nor = [], col = []; for (const [px, py, pz, s, h] of parts) { let q = det ? new T.IcosahedronGeometry(s, 0) : new T.OctahedronGeometry(s * 1.08, 0); q = q.index ? q.toNonIndexed() : q; const P = q.attributes.position; for (let i = 0; i < P.count; i++) { const X = P.getX(i), Y = P.getY(i) * h, Z = P.getZ(i); pos.push(X + px, Y + py, Z + pz); const N = new T.Vector3(X + px * .6, Y + (py - 6) * .6 + 1, Z + pz * .6).normalize(); nor.push(N.x, N.y, N.z); const v = .62 + .42 * Math.min(1, Math.max(0, (Y + py - 3) / 7)); col.push(v, v, v); } } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); G.setAttribute('color', new T.Float32BufferAttribute(col, 3)); return G; };
  const hash = (i, k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
  const put = (name, geo, list, colors, scale, cast = true) => { if (!list.length) return; const m = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ vertexColors: Boolean(geo.attributes.color), roughness: .9 }), list.length); const o = new T.Object3D(), cc = new T.Color(); list.forEach((e, i) => { const [X, Z, s = 1, r = hash(i, 3) * 6.28] = e; o.position.set(X, d.elev(X, Z) - .1, Z); const z = scale * s * (.8 + .4 * hash(i, 1)); o.scale.set(z * (.92 + .16 * hash(i, 5)), z * (.88 + .26 * hash(i, 6)), z); o.rotation.y = r; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, cc.set(colors[Math.floor(hash(i, 2) * colors.length)])); }); m.castShadow = cast; m.receiveShadow = true; m.name = name; m.frustumCulled = false; d.scene.add(m); };
  const ok = (X, Z, p = 1) => inB(X, Z) && d.elev(X, Z) > 1 && !ri.isOnRoadAsphalt(X, Z, p) && !bi.isInsideBuilding(X, Z, 1.2);
  let trees = [], bushes = [], flowers = [];
  const seen = new Set(), add = (X, Z, s) => { const k = Math.round(X / 4) + ',' + Math.round(Z / 4); if (seen.has(k) || !ok(X, Z)) return; seen.add(k); trees.push([X, Z, s]); };
  if (SF) { g.trees.forEach(([a, b]) => add(a, b, 1.15)); g.street.forEach(([a, b]) => add(a, b, .72)); }
  const scatter = (p, area, per, f) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); const n = Math.min(4000, (x1 - x0) * (z1 - z0) / per); for (let i = 0; i < n; i++) { const X = x0 + hash(i + area, 11) * (x1 - x0), Z = z0 + hash(i + area, 12) * (z1 - z0); if (inside(p, X, Z)) f(X, Z, i); } };
  for (const a of g.areas) {
    if (a.k === 'bed') scatter(a.p, a.a, a.a > 900 ? 60 : 9, (X, Z, i) => { if (ok(X, Z, 0)) (i % 3 ? bushes : flowers).push([X, Z, .8]); });
    if (SF && a.k === 'park' && g.trees.filter((t) => inside(a.p, ...t)).length < a.a / 900) scatter(a.p, a.a, 420, (X, Z) => { if (at(X, Z) === 2) add(X, Z, 1.2); });
    if (a.k === 'park' || a.k === 'grass') { let run = 0; for (let i = 0; i < a.p.length; i++) { const [ax, az] = a.p[i], [bx, bz] = a.p[(i + 1) % a.p.length], L = Math.hypot(bx - ax, bz - az), m = a.k === 'grass' && !SF ? 9 : 5; for (run; run < L; run += m) { const X = ax + (bx - ax) * run / L, Z = az + (bz - az) * run / L; const [mx, mz] = mid(a.p), q = Math.hypot(mx - X, mz - Z) || 1, XX = X + (mx - X) / q * 2, ZZ = Z + (mz - Z) / q * 2, kk = at(XX, ZZ); if ((kk === 2 || kk === 3) && ok(XX, ZZ, .5) && hash(run + i, 9) > .35) (hash(run + i, 8) > .8 ? flowers : bushes).push([XX, ZZ, .7]); } run -= L; } }
  }
  const benches = g.bench.filter(([a, b]) => ok(a, b, 0));
  const hedge = []; for (const l of g.lines) if (l.k === 'hedge') for (let i = 0; i + 1 < l.p.length; i++) { const [a, b] = [l.p[i], l.p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = .8; s < L; s += 1.7) { const X = a[0] + (b[0] - a[0]) * s / L, Z = a[1] + (b[1] - a[1]) * s / L; if (ok(X, Z, 0)) hedge.push([X, Z, 1, Math.atan2(b[0] - a[0], b[1] - a[1])]); } }
  if (SF) {
    for (const o of old) { o.visible = false; const i = o.parent.children.indexOf(o); for (const q of o.parent.children) if (q.isInstancedMesh && q.count * 3 === o.count) q.visible = false; }
    const cam = window.__focus || [0, 0], near = [], farT = []; for (const t of trees) (Math.hypot(t[0] - cam[0], t[1] - cam[1]) < 420 ? near : farT).push(t);
    const G = [0x6f9a3f, 0x5d8a3a, 0x82a94a, 0x4c7a38, 0x91a852, 0x3f6b3c];
    put('NewTreeCrowns', crown([[0, 7.4, 0, 3.5, .95], [2, 5.9, .8, 2.5, .85], [-1.7, 6.1, -1.3, 2.4, .85]], 1), near, G, 1);
    put('FarTreeCrowns', crown([[0, 7, 0, 3.7, .9], [1.7, 5.9, .4, 2.6, .8]], 0), farT, G, 1);
    const tr = new T.CylinderGeometry(.22, .42, 5, 4, 1, true).translate(0, 2.5, 0); put('NewTrunks', tr, near, [0x6b5038], 1);
  }
  const bg = crown([[0, .9, 0, 1.5, .75]], 1); put('Bushes', bg, bushes, [0x4f7d36, 0x5f8f3d, 0x3f6b33, 0x76a047], .95); put('Flowers', bg, flowers, [0xd98aa0, 0xe8c45a, 0xc85a4a, 0xf0e6d8, 0x9a7fc0], .6);
  put('Hedges', new T.BoxGeometry(1, 1.3, 1.8).translate(0, .6, 0), hedge, [0x3f6b33, 0x47743a], 1);
  put('Benches', new T.BoxGeometry(.6, .5, 1.9).translate(0, .4, 0), benches, [0x7a4f32, 0x5b4a3c], 1.15);
  return { trees: trees.length, bushes: bushes.length, flowers: flowers.length, hedge: hedge.length, bench: benches.length };
}
