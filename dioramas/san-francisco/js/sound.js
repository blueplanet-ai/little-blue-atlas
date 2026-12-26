import * as THREE from 'three';

/**
 * Quiet city sounds, made in the browser rather than downloaded: surf near the water,
 * wind up high, gulls and a foghorn over the bay, and the bell of a nearby cable car.
 * Off until someone turns it on, and silent while the tab is hidden.
 */
export function createSound({ camera, transit, getElevation }) {
  let ctx = null;
  let master = null;
  let surf = null;
  let wind = null;
  let on = false;
  let nextUpdate = 0;
  let nextGull = 0;
  let nextHorn = 0;
  let nextBell = 0;
  const carPos = new THREE.Vector3();

  function noiseLoop(filterType, frequency) {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain);
    source.start();
    return gain;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    surf = noiseLoop('lowpass', 520);
    const swell = ctx.createGain(); // slow rise and fall, like waves arriving
    swell.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 0.35;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    surf.connect(swell).connect(master);

    wind = noiseLoop('bandpass', 340);
    wind.connect(master);
  }

  function tone({ type = 'sine', from, to = from, at = 0, length, level }) {
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(0.06, length * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  const gull = (level) => {
    const calls = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < calls; i++) {
      tone({ type: 'triangle', from: 1500 + Math.random() * 250, to: 850, at: i * 0.32, length: 0.26, level: level * 0.05 });
    }
  };
  const foghorn = (level) => {
    tone({ type: 'triangle', from: 98, length: 2.6, level: level * 0.16 });
    tone({ type: 'triangle', from: 73, at: 2.3, length: 2.8, level: level * 0.16 });
  };
  const bell = (level) => {
    for (const at of [0, 0.22, 0.62]) {
      tone({ from: 1180, at, length: 0.9, level: level * 0.12 });
      tone({ from: 2790, at, length: 0.5, level: level * 0.05 });
    }
  };

  /** Share of the surroundings that is water, 0 to 1. */
  function waterAround(x, z, radius) {
    let wet = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (getElevation(x + Math.cos(a) * radius, z + Math.sin(a) * radius) < 0.5) wet++;
    }
    return wet / 8;
  }

  function update() {
    if (!on || !ctx) return;
    const now = performance.now();
    if (now < nextUpdate) return;
    nextUpdate = now + 250;

    const { x, y, z } = camera.position;
    const height = Math.max(0, y - Math.max(0, getElevation(x, z)));
    const nearness = 1 / (1 + height / 350);
    const water = waterAround(x, z, 160 + height * 0.4);
    surf.gain.setTargetAtTime(water * nearness * 0.5, ctx.currentTime, 0.6);
    wind.gain.setTargetAtTime(0.03 + Math.min(1, height / 900) * 0.09, ctx.currentTime, 0.6);

    if (now > nextGull) {
      if (nextGull && water > 0.1) gull(0.3 + nearness * 0.7);
      nextGull = now + 7000 + Math.random() * 12000;
    }
    if (now > nextHorn) {
      if (nextHorn && water > 0) foghorn(0.4 + water * 0.6);
      nextHorn = now + 35000 + Math.random() * 30000;
    }
    transit.cableCar.getWorldPosition(carPos);
    const carDist = carPos.distanceTo(camera.position);
    if (carDist < 220 && now > nextBell) {
      bell(1 - carDist / 260);
      nextBell = now + 9000 + Math.random() * 9000;
    }
  }

  function toggle() {
    on = !on;
    if (on && !ctx) build();
    if (on) ctx.resume();
    master.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.2);
    return on;
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  return { toggle, update };
}
