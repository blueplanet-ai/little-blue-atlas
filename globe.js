const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Colours of the sky, the globe and its shading at each hour of the day.
const LIGHT = {
  "8 am": { sky: "linear-gradient(#cfdfea, #e8edf0 55%)", sea: [116, 164, 193], land: [240, 232, 217], sun: [0.85, -0.35], shade: 0.3 },
  "1 pm": { sky: "linear-gradient(#bfd9ea, #e8edf0 60%)", sea: [91, 151, 189], land: [241, 234, 219], sun: [-0.15, -0.75], shade: 0.24 },
  "6 pm": { sky: "linear-gradient(#cf9f90, #d9c3ba 38%, #d6d6d8 72%, #e8edf0)", sea: [70, 109, 146], land: [231, 201, 176], sun: [-0.9, -0.2], shade: 0.42 },
  "8 pm": { sky: "linear-gradient(#343f52, #0b111c 60%)", sea: [21, 42, 66], land: [66, 80, 94], sun: [-0.95, -0.1], shade: 0.6 },
};

// Page text
document.title = SITE.name;
document.querySelectorAll("[data-site-name]").forEach((n) => (n.textContent = SITE.name));
document.querySelector("[data-site-intro]").textContent = SITE.intro;
Object.assign(document.querySelector("[data-sister]"), { textContent: SITE.sister.name, href: SITE.sister.url });

$("entries").append(...DIORAMAS.map((d) => el("article", { className: "entry" },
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

const facing = (d) => [-d.lon - 3, -14];
let rotation = facing(place);
let goal = rotation; // where the globe is resting or heading

const rgb = (c) => `rgb(${c.map(Math.round)})`;
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const visible = (d) => geoDistance([d.lon, d.lat], [-rotation[0], -rotation[1]]) < 1.4;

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
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - size * 0.075);
      ctx.strokeStyle = PIN; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 8, 0, 7);
    ctx.fillStyle = PIN; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
  }
  const [px, py] = projection([place.lon, place.lat]);
  lift.style.transform = `translate(${px - size * 0.473}px, ${py - size * 0.56}px)`;
  lift.style.opacity = visible(place) ? 1 : 0;
  $("return").hidden = visible(place);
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

function showHour(name) {
  label = name;
  $("hero-link").href = linkTo(place, name);
  Object.keys(LIGHT).forEach((k, i) => $("skies").children[i].classList.toggle("on", k === name));
  [...$("lift").children].forEach((img) => img.classList.toggle("on", img.dataset.hour === name));
  $("hero").dataset.sky = place.hours.find((h) => h.label === name).sky;
}

function choose(d) {
  place = d;
  $("hero-name").textContent = d.name;
  $("hero-summary").textContent = d.summary;
  Object.assign($("hero-link"), { textContent: `Explore ${d.name}` });
  $("return").textContent = `Back to ${d.name}`;
  $("lift").replaceChildren(...d.hours.map((h) => {
    const img = el("img", { src: h.cutout, alt: h.label === d.startHour ? d.alt : "" });
    img.dataset.hour = h.label;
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

// What is under the pointer: a pin, or the raised slab.
function hit(event) {
  const box = canvas.getBoundingClientRect();
  const x = event.clientX - box.left, y = event.clientY - box.top;
  const pin = DIORAMAS.find((d) => { const p = projection([d.lon, d.lat]); return visible(d) && Math.hypot(p[0] - x, p[1] - y) < 20; });
  if (pin) return pin;
  if (!visible(place)) return null;
  const slab = $("lift").getBoundingClientRect(); // a diamond inside this box
  const u = Math.abs(event.clientX - slab.left - slab.width / 2) / (slab.width / 2);
  const v = Math.abs(event.clientY - slab.top - slab.height / 2) / (slab.height / 2);
  return u + v < 0.95 ? place : null;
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
  if (!target) return;
  if (target === place) location.href = linkTo(place, label);
  else { choose(target); turnTo(facing(target)); }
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
  if (!calm) { rotation = [facing(place)[0] - 60, -14]; draw(); turnTo(facing(place), 1700); }
} catch (error) {
  console.warn("The globe could not load", error);
  canvas.hidden = true;
}
