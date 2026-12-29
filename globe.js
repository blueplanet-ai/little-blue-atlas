const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Colours of the sky, the globe and its shading at each hour of the day.
const LIGHT = {
  "8 am": { sky: "var(--sky-8am)", sea: [116, 164, 193], land: [240, 232, 217], sun: [0.85, -0.35], shade: 0.3 },
  "1 pm": { sky: "var(--sky-1pm)", sea: [91, 151, 189], land: [241, 234, 219], sun: [-0.15, -0.75], shade: 0.24 },
  "6 pm": { sky: "var(--sky-6pm)", sea: [70, 109, 146], land: [231, 201, 176], sun: [-0.9, -0.2], shade: 0.42 },
  "8 pm": { sky: "var(--sky-8pm)", sea: [21, 42, 66], land: [66, 80, 94], sun: [-0.95, -0.1], shade: 0.6 },
};

// Page text
document.title = `${SITE.name}: ${SITE.tagline}`;
document.querySelectorAll("[data-site-name]").forEach((n) => (n.textContent = SITE.name));
document.querySelector("[data-site-intro]").textContent = SITE.intro;

$("entries").replaceChildren(...DIORAMAS.map((d) => el("article", { className: "entry" },
  el("a", { className: "slab", href: d.url, ariaLabel: `Explore ${d.name}` }, el("img", { src: d.cover, alt: "", loading: "lazy" })),
  el("div", {},
    el("h3", {}, el("a", { href: d.url, textContent: d.name })),
    el("p", { className: "facts" }, el("span", { textContent: d.region }), el("span", { textContent: d.size })),
    el("p", { textContent: d.summary })),
  el("ul", { className: "details" }, ...d.details.map((x) => el("li", {}, el("figure", {},
    el("img", { src: x.image, alt: `${x.name} in the ${d.name} diorama`, loading: "lazy" }),
    el("figcaption", { textContent: x.name }))))))));

// Globe
const canvas = $("globe");
const ctx = canvas.getContext("2d");
let projection, path, graticule, land, geoDistance; // set once the map library has loaded
const PIN = "#b83f25";
let W = 0, H = 0;
let place = DIORAMAS[0];
let label = place.startHour;
let look = { ...LIGHT[label] };
let motion = 0; // id of the running animation; a new one cancels the last

const facing = (d) => [-d.lon - 3, d.lat < 0 ? 58 : -14];
let rotation = facing(place);
let goal = rotation; // where the globe is resting or heading

const rgb = (c) => `rgb(${c.map(Math.round)})`;
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const visible = (d) => geoDistance([d.lon, d.lat], [-rotation[0], -rotation[1]]) < 1.4;

// Name tags: one per city, beside its pin. The chosen city gets its tag first; a tag with no
// free spot stays hidden, and its pin can still be tapped.
const tags = new Map(DIORAMAS.map((d) => {
  const tag = el("button", { type: "button", textContent: d.name });
  tag.addEventListener("click", () => pick(d));
  return [d, tag];
}));
$("labels").append(...tags.values());

function placeTags() {
  const pins = new Map(DIORAMAS.filter(visible).map((d) => [d, projection([d.lon, d.lat])]));
  const left = innerWidth <= 760 ? 4 : W * 0.44; // clear of the text on wide screens
  const taken = [...pins].map(([d, [x, y]]) => ({ d, x: x - 11, y: y - 11, w: 22, h: 22 }));
  const sizes = new Map(DIORAMAS.map((d) => [d, [tags.get(d).offsetWidth, tags.get(d).offsetHeight]]));
  for (const d of [place, ...DIORAMAS.filter((other) => other !== place)]) {
    const tag = tags.get(d), pin = pins.get(d), [w, h] = sizes.get(d);
    const free = (a) => a.x >= left && a.x + w <= W - 4 && a.y >= 0 && a.y + h <= H
      && ![0, 0.5, 1].some((u) => onSlab(a.x + w * u, a.y) || onSlab(a.x + w * u, a.y + h));
    const clear = (a) => !taken.some((b) => b.d !== d && a.x < b.x + b.w + 3 && b.x < a.x + w + 3 && a.y < b.y + b.h + 3 && b.y < a.y + h + 3);
    const spots = pin && [[15, -h / 2], [-15 - w, -h / 2], [-w / 2, 15], [-w / 2, -15 - h]]
      .map(([dx, dy]) => ({ d, x: pin[0] + dx, y: pin[1] + dy, w, h }))
      .filter(free);
    // The chosen city keeps its tag even where neighbouring pins leave no clear spot
    const spot = spots?.find(clear) ?? (d === place ? spots?.[0] : undefined);
    if (spot) {
      taken.push(spot);
      tag.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    }
    tag.classList.toggle("on", !!spot);
    tag.classList.toggle("current", d === place);
  }
}

function draw() {
  if (!W || !land) return;
  projection.rotate(rotation);
  ctx.clearRect(0, 0, W, H);
  const fill = (shape, colour) => { ctx.beginPath(); path(shape); ctx.fillStyle = colour; ctx.fill(); };
  fill({ type: "Sphere" }, rgb(look.sea));
  ctx.beginPath(); path(graticule); ctx.strokeStyle = "#ffffff30"; ctx.lineWidth = 1; ctx.stroke();
  fill(land, rgb(look.land));

  // Daylight falls from the side the sun is on.
  const [cx, cy] = projection.translate(), r = projection.scale();
  const shade = ctx.createRadialGradient(cx + look.sun[0] * r * 0.5, cy + look.sun[1] * r * 0.5, r * 0.35, cx, cy, r * 1.25);
  shade.addColorStop(0, "rgba(10,25,45,0)");
  shade.addColorStop(1, `rgba(10,25,45,${look.shade})`);
  fill({ type: "Sphere" }, shade);

  const lift = $("lift"), size = lift.offsetWidth;
  for (const d of DIORAMAS) {
    if (!visible(d)) continue;
    const [x, y] = projection([d.lon, d.lat]);
    if (d === place) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - size * 0.2); // its top is behind the slab
      ctx.strokeStyle = PIN; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 8, 0, 7);
    ctx.fillStyle = PIN; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
  }
  const [px, py] = projection([place.lon, place.lat]);
  lift.style.transform = `translate(${px - size * 0.473}px, ${py - size * 0.56}px)`;
  lift.style.opacity = visible(place) ? 1 : 0;
  $("return").hidden = visible(place);
  placeTags();
}

function animate(duration, step) {
  const id = ++motion;
  if (calm) { step(1); draw(); return; }
  const from = performance.now();
  const frame = (now) => {
    if (id !== motion) return;
    const u = Math.min(1, Math.max(0, (now - from) / duration));
    step(1 - (1 - u) ** 3);
    draw();
    if (u < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function turnTo(target, duration = 1100) {
  goal = target;
  const start = [...rotation];
  const delta = ((target[0] - start[0] + 540) % 360 + 360) % 360 - 180; // the short way round
  const finish = LIGHT[label], from = { ...look };
  animate(duration, (t) => {
    rotation = [start[0] + delta * t, mix(start[1], target[1], t)];
    look = blend(from, finish, t);
  });
}
const blend = (a, b, t) => ({ sea: mix(a.sea, b.sea, t), land: mix(a.land, b.land, t), sun: mix(a.sun, b.sun, t), shade: mix(a.shade, b.shade, t) });

// The diorama opens at the hour chosen here: "6 pm" becomes #t=18.
const linkTo = (d, name) => `${d.url}#t=${(parseInt(name) % 12) + (name.endsWith("pm") ? 12 : 0)}`;

// Only the chosen hour's picture loads with the page. The others wait until someone reaches for the hours.
const fetchSlab = (img) => { if (!img.src) img.src = img.dataset.src; };
["pointerenter", "pointerdown", "focusin"].forEach((type) =>
  $("hours").addEventListener(type, () => [...$("lift").children].forEach(fetchSlab)));

function showHour(name) {
  label = name;
  $("hero-link").href = linkTo(place, name);
  Object.keys(LIGHT).forEach((k, i) => $("skies").children[i].classList.toggle("on", k === name));
  const slabs = [...$("lift").children], next = slabs.find((img) => img.dataset.hour === name);
  const reveal = () => { if (label === name && next.isConnected) slabs.forEach((img) => img.classList.toggle("on", img === next)); };
  fetchSlab(next);
  // Keep the last picture up until the next one has arrived
  if (next.complete || !slabs.some((img) => img.classList.contains("on"))) reveal();
  else next.decode().then(reveal, reveal);
  $("hero").dataset.sky = place.hours.find((h) => h.label === name).sky;
}

function choose(d) {
  place = d;
  $("hero-name").textContent = d.name;
  $("hero-summary").textContent = d.summary;
  Object.assign($("hero-link"), { textContent: `Explore ${d.name}` });
  $("return").textContent = `Back to ${d.name}`;
  $("lift").replaceChildren(...d.hours.map((h) => {
    const img = el("img", { alt: h.label === d.startHour ? d.alt : "" });
    img.dataset.hour = h.label;
    img.dataset.src = h.cutout;
    return img;
  }));
  document.querySelectorAll("#hours label").forEach((n) => n.remove());
  $("hours").append(...d.hours.map((h) => {
    const input = el("input", { type: "radio", name: "hour", checked: h.label === label });
    input.addEventListener("change", () => { showHour(h.label); turnTo(goal, 900); });
    return el("label", {}, input, el("span", { textContent: h.label }));
  }));
  showHour(label);
}

// Whether a point on the canvas falls on the raised slab, read from its picture's transparency.
const probe = el("canvas", { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
function onSlab(x, y) {
  const lift = $("lift"), img = lift.querySelector(".on");
  if (!visible(place) || !img?.complete || !img.naturalWidth) return false;
  const size = lift.offsetWidth, [px, py] = projection([place.lon, place.lat]);
  const u = x - (px - size * 0.473), v = y - (py - size * 0.56);
  if (u < 0 || v < 0 || u > size || v > lift.offsetHeight) return false;
  probe.clearRect(0, 0, 1, 1);
  probe.drawImage(img, -u, -v, size, lift.offsetHeight);
  return probe.getImageData(0, 0, 1, 1).data[3] > 40;
}

// What is under the pointer: the raised slab, or the nearest pin.
function hit(event) {
  if (!land) return null;
  const box = canvas.getBoundingClientRect();
  const x = event.clientX - box.left, y = event.clientY - box.top;
  if (onSlab(x, y)) return place;
  const away = (d) => { const p = projection([d.lon, d.lat]); return Math.hypot(p[0] - x, p[1] - y); };
  return DIORAMAS.filter((d) => visible(d) && away(d) < 20).sort((a, b) => away(a) - away(b))[0] ?? null;
}

// The chosen city opens its diorama; any other city is brought to the front.
function pick(d) {
  if (d === place) location.href = linkTo(place, label);
  else { choose(d); turnTo(facing(d)); }
}

let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  motion++;
  look = { ...LIGHT[label] };
  drag = { x: e.clientX, y: e.clientY, from: [...rotation], moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) { canvas.classList.toggle("over-place", !!hit(e)); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 5) drag.moved = true;
  if (!drag.moved) return;
  canvas.classList.add("turning");
  const k = 60 / projection.scale();
  rotation = [drag.from[0] + dx * k, Math.max(-65, Math.min(65, drag.from[1] - dy * k))];
  draw();
});
canvas.addEventListener("pointerup", (e) => {
  const target = drag && !drag.moved && hit(e);
  drag = null;
  goal = [...rotation];
  canvas.classList.remove("turning");
  if (target) pick(target);
});
canvas.addEventListener("pointercancel", () => { drag = null; goal = [...rotation]; canvas.classList.remove("turning"); });
canvas.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
  if (!step) return;
  e.preventDefault();
  turnTo([rotation[0] + step[0], Math.max(-65, Math.min(65, rotation[1] + step[1]))], 250);
});
$("return").addEventListener("click", () => { canvas.focus({ preventScroll: true }); turnTo(facing(place)); });

function resize() {
  if (!land) return;
  const ratio = Math.min(devicePixelRatio, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = W * ratio; canvas.height = H * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const small = innerWidth <= 760;
  projection.scale(small ? W * 0.45 : Math.min(W * 0.34, H * 0.62))
    .translate(small ? [W / 2, H * 0.6] : [W * 0.71, H * 0.93]);
  draw();
}

$("skies").append(...Object.values(LIGHT).map((l) => { const i = el("i"); i.style.background = l.sky; return i; }));
choose(place);

// The page is already readable here. The globe joins when it arrives, and is left out if it can't load.
try {
  const [geo, { feature }, coast] = await Promise.all([
    import("https://cdn.jsdelivr.net/npm/d3-geo@3.1.1/+esm"),
    import("https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm"),
    fetch(new URL("land-110m.json", import.meta.url)).then((r) => r.json()),
  ]);
  projection = geo.geoOrthographic().clipAngle(90);
  path = geo.geoPath(projection, ctx);
  graticule = geo.geoGraticule10();
  geoDistance = geo.geoDistance;
  land = feature(coast, coast.objects.land);
  $("hero").classList.add("has-globe");
  resize();
  addEventListener("resize", resize);
  document.fonts.ready.then(draw); // the name tags change width with the font
  if (!calm) { rotation = [facing(place)[0] - 60, facing(place)[1]]; draw(); turnTo(facing(place), 1700); }
} catch (error) {
  console.warn("The globe could not load", error);
  canvas.hidden = true;
}
