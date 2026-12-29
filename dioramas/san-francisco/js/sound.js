import * as THREE from 'three';
import { MAP, PIER39_DECK, latLonToXZ } from './config.js';
import { FLOCKS, PARROTS } from './living.js';

/**
 * City sounds, made in the browser except for fireworks and firecrackers, which are CC0 recordings (sources in
 * README.md) loaded the first time sound is turned on. Off until someone turns them on, and silent while the tab is hidden. Each sound comes from a place in the model, so it has a side and fades with distance.
 *
 * Beds play all the time and only change volume: surf, wind, streets, rain, jets, crowd and the vehicle being ridden.
 * Calls are short and start on their own: fireworks, gulls, horns, bells, sea lions and the holiday sounds.
 */

const RECORDINGS = ['firework-1', 'firework-2', 'firework-3', 'firework-4', 'rocket', 'firecrackers'];
const TICK = 0.12; // seconds between updates of the beds
const at = ({ lat, lon }, y) => { const { x, z } = latLonToXZ(lat, lon); return new THREE.Vector3(x, y, z); };
const GULL_SPOTS = FLOCKS.map((f) => at(f, f.height));
const PARROT_SPOT = at(PARROTS[0], PARROTS[0].height);
const between = (a, b) => a + Math.random() * (b - a);

// K-Dock, measured along Pier 39's own axes in landmarks.js
const pier = latLonToXZ(37.80979, -122.41024);
const [cos, sin] = [Math.cos(PIER39_DECK.bearing), Math.sin(PIER39_DECK.bearing)];
const onPier = (x, z, y) => new THREE.Vector3(pier.x + x * cos + z * sin, y, pier.z - x * sin + z * cos);
const SEA_LIONS = onPier(-68, -108, 3);
const TREE = new THREE.Vector3(-307, 15, -1747); // the Christmas view looks at Pier 39's tree
const CHINATOWN = new THREE.Vector3(84, 40, 223); // the lanterns over Grant Avenue
const PARADE = new THREE.Line3(new THREE.Vector3(866, 6, 146), new THREE.Vector3(-699, 20, 1705));

// The chorus of "Jingle Bells" (James Pierpont, 1857): [semitones above A4, beats]
const JINGLE = [[7, 1], [7, 1], [7, 2], [7, 1], [7, 1], [7, 2], [7, 1], [10, 1], [3, 1.5], [5, 0.5], [7, 4]];

// Motor of each vehicle to ride: pitch in Hz, tone level, rumble level, rumble brightness in Hz
const MOTORS = {
  Car: [62, 0.05, 0.16, 420],
  SUV: [54, 0.06, 0.18, 380],
  Taxi: [62, 0.05, 0.16, 420],
  'Delivery van': [48, 0.07, 0.18, 340],
  Robotaxi: [210, 0.018, 0.12, 480],
  Bus: [150, 0.02, 0.2, 320], // the city's trolley and hybrid buses whine more than they roar
  'Historic streetcar': [96, 0.035, 0.26, 520],
  'Cable car': [39, 0.05, 0.28, 760], // no motor: the rattle of the car and the cable
  'Bay ferry': [41, 0.05, 0.14, 300],
};

export function createSound({ camera, controller, environment, transit, state, getElevation }) {
  let ctx = null;
  let master = null;
  let noise = null;
  const samples = {};
  let beds = null;
  let on = false;
  let wait = 0;
  let lastStrike = 0;
  let sleepTimer = 0;
  const due = {};
  const right = new THREE.Vector3();
  const toward = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const ridePos = new THREE.Vector3();
  let rideOf = null;
  const cars = transit.vehicles.filter((v) => v.keep);
  const cableCars = transit.vehicles.filter((v) => v.label === 'Cable car');
  const streetcars = transit.vehicles.filter((v) => v.label === 'Historic streetcar');
  const ferries = transit.vehicles.filter((v) => v.label === 'Bay ferry');

  // ---- Building blocks ----

  function buffer(seconds, fill) {
    const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
    fill(buf.getChannelData(0));
    return buf;
  }

  /** Steady noise through a filter, silent until its level is set. */
  function bed(type, frequency, q = 0.7) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    source.connect(filter).connect(gain).connect(pan).connect(master);
    source.start(0, Math.random() * noise.duration);
    return { filter, gain, pan };
  }

  /** Slow rise and fall of a bed, `depth` as a share of its level. */
  function sway(b, rate, depth) {
    const swell = ctx.createGain();
    const lfo = ctx.createOscillator();
    const amount = ctx.createGain();
    lfo.frequency.value = rate;
    amount.gain.value = depth;
    lfo.connect(amount).connect(swell.gain);
    lfo.start();
    b.gain.disconnect();
    b.gain.connect(swell).connect(b.pan);
  }

  const glide = (param, value, time = 0.5) => param.setTargetAtTime(value, ctx.currentTime, time);
  const setBed = (b, level, from = null, time = 0.5) => {
    glide(b.gain.gain, level, time);
    glide(b.pan.pan, from ? sideOf(from) : 0, time);
  };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Keeps several loud sounds at once from distorting
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.3;
    limit.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(limit);

    noise = buffer(5, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    beds = {
      surf: bed('lowpass', 520),
      wind: bed('bandpass', 340),
      streets: bed('lowpass', 240),
      tyres: bed('bandpass', 850, 0.5),
      rain: bed('highpass', 2400),
      jets: bed('lowpass', 500),
      crowd: bed('bandpass', 620, 0.9),
      voices: bed('bandpass', 1350, 1.6),
      ride: bed('lowpass', 400),
    };
    sway(beds.surf, 0.13, 0.4);
    sway(beds.wind, 0.07, 0.35);
    sway(beds.crowd, 0.31, 0.3);
    sway(beds.voices, 0.19, 0.5);

    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    motor.connect(soft).connect(gain).connect(master);
    motor.start();
    beds.motor = { motor, gain };
  }

  // ---- Where sounds are ----

  /** 1 beside the camera, 0.5 at `reach` metres, and less beyond. */
  const loudness = (pos, reach) => 1 / (1 + (pos.distanceTo(camera.position) / reach) ** 1.5);
  /** -1 is left, 1 is right. Never fully to one side, which is tiring on headphones. */
  function sideOf(pos) {
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    return THREE.MathUtils.clamp(toward.subVectors(pos, camera.position).normalize().dot(right) * 0.8, -0.8, 0.8);
  }
  const nearest = (list, of = (p) => p) => list.reduce((a, b) =>
    (of(a).distanceToSquared(camera.position) <= of(b).distanceToSquared(camera.position) ? a : b));

  /** One call's way out: everything a call plays goes through here, and is let go when it ends. */
  function voice(pos, level, length) {
    const out = ctx.createGain();
    out.gain.value = level;
    const pan = ctx.createStereoPanner();
    pan.pan.value = pos ? sideOf(pos) : 0;
    out.connect(pan).connect(master);
    setTimeout(() => pan.disconnect(), (length + 1) * 1000);
    return out;
  }

  /** Rises over `attack`, stays level for the share `hold` of its length, then dies away. */
  function envelope(out, start, length, level, attack, hold) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    if (hold) gain.gain.setValueAtTime(level, start + Math.max(attack, length * hold));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(out);
    return gain;
  }

  function tone(out, { type = 'sine', from, to = from, delay = 0, length, level, attack = Math.min(0.06, length * 0.2), hold = 0, filter }) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    let last = osc;
    if (filter) {
      const f = ctx.createBiquadFilter();
      [f.type, f.frequency.value, f.Q.value] = filter;
      last = osc.connect(f);
    }
    last.connect(envelope(out, start, length, level, attack, hold));
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  function hiss(out, { type = 'lowpass', from, to = from, q = 0.7, delay = 0, length, level, attack = 0.005, hold = 0 }) {
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, start);
    f.frequency.exponentialRampToValueAtTime(to, start + length);
    src.connect(f).connect(envelope(out, start, length, level, attack, hold));
    src.start(start, Math.random() * (noise.duration - 0.1));
    src.stop(start + length + 0.05);
  }

  /** Fetches the recordings that are still missing. Until one arrives, or if it can't, its sound stays out. */
  function loadRecordings() {
    for (const name of RECORDINGS) {
      if (samples[name]) continue;
      fetch(new URL(`../assets/sounds/${name}.mp3`, import.meta.url))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((data) => ctx.decodeAudioData(data))
        .then((decoded) => { samples[name] = decoded; })
        .catch((e) => console.warn(`Sound ${name} did not load:`, e.message));
    }
  }

  /** `rate` changes speed and pitch together, so one recording can pass for several. */
  function play(out, name, { delay = 0, rate = 1, level = 1 } = {}) {
    if (!samples[name]) return;
    const src = ctx.createBufferSource();
    src.buffer = samples[name];
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(gain).connect(out);
    src.start(ctx.currentTime + delay);
  }

  // ---- Calls ----

  function gull(pos) {
    const out = voice(pos, loudness(pos, 260), 2);
    const calls = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < calls; i++) tone(out, { type: 'triangle', from: between(1500, 1750), to: 850, delay: i * 0.32, length: 0.26, level: 0.13 });
  }

  function parrots() {
    const out = voice(PARROT_SPOT, loudness(PARROT_SPOT, 160), 2);
    for (let i = 0; i < 6; i++) {
      tone(out, { type: 'sawtooth', from: between(2300, 2900), to: between(1500, 1900), delay: i * 0.17 + between(0, 0.08), length: 0.11, level: 0.06, hold: 0.5, filter: ['bandpass', 2500, 2] });
    }
  }

  function foghorn() {
    const out = voice(null, 1, 6);
    tone(out, { type: 'triangle', from: 98, length: 2.6, level: 0.16, hold: 0.7 });
    tone(out, { type: 'triangle', from: 73, delay: 2.3, length: 2.8, level: 0.16, hold: 0.7 });
  }

  /** A crack if it is close, then a long low roll. Sound takes about 3 seconds per kilometre. */
  function thunder(distance) {
    const delay = distance / 340;
    const near = THREE.MathUtils.clamp(1 - (distance - 500) / 1200, 0, 1);
    const out = voice(null, 0.7 + near * 0.5, delay + 7);
    if (near > 0.4) hiss(out, { type: 'bandpass', from: 1300, to: 300, delay, length: 0.7, level: 0.7 * near, attack: 0.02 });
    hiss(out, { from: 210, to: 60, delay: delay + 0.05, length: 3.2, level: 3.4, attack: 0.12, hold: 0.2 });
    hiss(out, { from: 130, to: 48, delay: delay + between(0.8, 1.5), length: 4.4, level: 3.2, attack: 0.6, hold: 0.3 });
  }

  /** `pitch` in Hz: low for a big ship, higher for a ferry. */
  function shipHorn(pos, pitch, blasts = 1) {
    const out = voice(pos, loudness(pos, 700), blasts * 2.4);
    for (let i = 0; i < blasts; i++) {
      for (const [k, level] of [[1, 0.2], [1.5, 0.12], [2.01, 0.06]]) {
        tone(out, { type: 'sawtooth', from: pitch * k, delay: i * 2.3, length: 1.9, level, attack: 0.16, hold: 0.75, filter: ['lowpass', pitch * 5, 0.7] });
      }
    }
  }

  function cableBell(pos) {
    const out = voice(pos, loudness(pos, 150), 2);
    for (const delay of [0, 0.22, 0.62]) {
      tone(out, { from: 1180, delay, length: 0.9, level: 0.26, attack: 0.004 });
      tone(out, { from: 2790, delay, length: 0.5, level: 0.1, attack: 0.004 });
    }
  }

  function streetcarGong(pos) {
    const out = voice(pos, loudness(pos, 150), 2);
    for (const delay of [0, 0.34]) {
      tone(out, { from: 690, delay, length: 1.1, level: 0.22, attack: 0.004 });
      tone(out, { from: 1630, delay, length: 0.6, level: 0.09, attack: 0.004 });
    }
  }

  /** One sea lion barking a few times: a rough low voice through an open mouth. */
  function seaLion(level) {
    const barks = 3 + Math.floor(Math.random() * 5);
    const pitch = between(210, 330);
    const pace = between(0.3, 0.42);
    const out = voice(SEA_LIONS, level * between(1.4, 2.6), barks * pace);
    for (let i = 0; i < barks; i++) {
      const delay = i * pace + between(0, 0.03);
      const length = between(0.17, 0.23);
      tone(out, { type: 'sawtooth', from: pitch * 1.12, to: pitch * 0.8, delay, length, level: 0.5, attack: 0.025, hold: 0.55, filter: ['bandpass', 680, 1.8] });
      tone(out, { type: 'sawtooth', from: pitch * 1.15, to: pitch * 0.82, delay, length, level: 0.22, attack: 0.025, hold: 0.55, filter: ['bandpass', 1500, 3] });
      hiss(out, { type: 'bandpass', from: 900, q: 1, delay, length, level: 0.12, attack: 0.02, hold: 0.5 });
    }
  }

  /** Now and then a rocket whistles on its way up. */
  function launch(pos) {
    if (Math.random() < 0.35) play(voice(pos, loudness(pos, 900), 1.5), 'rocket', { rate: between(0.9, 1.2), level: 0.16 });
  }

  function boom(pos) {
    const out = voice(pos, loudness(pos, 1000) * between(0.7, 1), 5);
    // Sound trails the light. The true gap, near 3 s from the July 4 view, would tie each boom to the wrong burst
    const delay = Math.min(0.35, pos.distanceTo(camera.position) / 3430);
    play(out, `firework-${1 + Math.floor(Math.random() * 4)}`, { delay, rate: between(0.72, 1.02), level: 1.6 });
  }

  /** Lion dance drum with cymbals, then a string of firecrackers. */
  function lunarDrums() {
    const out = voice(CHINATOWN, loudness(CHINATOWN, 260) * 1.6, 13);
    const beat = 0.21;
    const rhythm = 'D..dD.d.D.ddD...D..dD.d.DdDdD...';
    [...rhythm].forEach((hit, i) => {
      if (hit === '.') return;
      const hard = hit === 'D';
      tone(out, { from: hard ? 150 : 210, to: hard ? 62 : 120, delay: i * beat, length: 0.34, level: hard ? 0.6 : 0.28, attack: 0.004 });
      if (hard) hiss(out, { type: 'highpass', from: 4200, delay: i * beat, length: 0.32, level: 0.09 });
    });
    play(out, 'firecrackers', { delay: 32 * beat, level: 0.55 });
  }

  function jingleBells() {
    const out = voice(TREE, loudness(TREE, 280), 9);
    const beat = 0.34;
    let t = 0;
    for (const [step, beats] of JINGLE) {
      const pitch = 880 * 2 ** (step / 12);
      tone(out, { from: pitch, delay: t, length: 1.3, level: 0.14, attack: 0.004 });
      tone(out, { from: pitch * 2.76, delay: t, length: 0.5, level: 0.035, attack: 0.004 });
      t += beats * beat;
    }
    for (let i = 0; i < 18; i++) hiss(out, { type: 'bandpass', from: 6800, q: 5, delay: i * beat, length: 0.14, level: i % 2 ? 0.05 : 0.1 });
  }

  /** The crowd on Market Street: a cheer, or a whistle. */
  function cheer(pos, level) {
    const out = voice(pos, level, 3);
    if (Math.random() < 0.3) {
      tone(out, { from: 1900, to: 2700, length: 0.28, level: 0.06, hold: 0.7 });
      tone(out, { from: 2700, to: 1800, delay: 0.3, length: 0.4, level: 0.06, hold: 0.6 });
      return;
    }
    hiss(out, { type: 'bandpass', from: 700, to: 1250, q: 1.4, length: 2.2, level: 0.5, attack: 0.6, hold: 0.45 });
    hiss(out, { type: 'bandpass', from: 1500, to: 2300, q: 2.5, delay: 0.1, length: 1.9, level: 0.25, attack: 0.5, hold: 0.45 });
  }

  // ---- Every frame ----

  /** Share of the surroundings that is water, 0 to 1. */
  function waterAround(x, z, radius) {
    let wet = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (getElevation(x + Math.cos(a) * radius, z + Math.sin(a) * radius) < 0.5) wet++;
    }
    return wet / 8;
  }

  /** True when the call `name` should play now. The first one comes within `min` seconds, the next ones every `min` to `max`. */
  function isDue(name, min, max) {
    const now = ctx.currentTime;
    if (due[name] === undefined) due[name] = now + Math.random() * min;
    if (now < due[name]) return false;
    due[name] = now + between(min, max);
    return true;
  }

  /** Booms follow the drawn bursts, so this runs on every frame. */
  function fireworks(bursts) {
    for (const b of bursts) {
      const was = b.heardAge;
      b.heardAge = b.age;
      if (was === undefined || was === b.age) continue; // just switched on, or held still by Reduce Motion
      spot.set(b.originX, b.originY, b.originZ);
      if (b.age < was) boom(spot);
      const start = b.period - 0.75;
      if (was < start && b.age >= start) launch(spot);
    }
  }

  function updateJets(flights) {
    let best = null;
    let level = 0;
    for (const f of flights ?? []) {
      if (!f.on) continue;
      f.heardAt ??= f.at.clone();
      if (f.at.distanceToSquared(f.heardAt) > 0.01) { // with Reduce Motion they hang still, and silent
        const near = loudness(f.at, 420);
        level += near;
        if (!best || near > best.near) best = { f, near, leaving: toward.subVectors(f.at, camera.position).dot(spot.subVectors(f.at, f.heardAt)) > 0 };
      }
      f.heardAt.copy(f.at);
    }
    // A high whine on the way in, a deep roar once they have passed
    setBed(beds.jets, best ? Math.min(1.1, level * (best.leaving ? 0.7 : 0.42)) : 0, best?.f.at, best ? 0.2 : 0.7);
    if (best) glide(beds.jets.filter.frequency, best.leaving ? 420 : 1300, 0.35);
  }

  function updateRide(passed) {
    controller.getFocusTarget(focus);
    const ride = controller.getMode() === 'follow'
      ? transit.vehicles.find((v) => v.object.position.distanceToSquared(focus) < 0.01) : null;
    const [pitch, hum, rumble, bright] = MOTORS[ride?.label] ?? [60, 0, 0, 400];
    if (ride && ride === rideOf) {
      const speed = Math.min(1, focus.distanceTo(ridePos) / Math.max(passed, 0.001) / 12);
      glide(beds.motor.motor.frequency, pitch * (0.72 + 0.5 * speed), 0.3);
      glide(beds.motor.gain.gain, hum * (0.55 + 0.45 * speed), 0.3);
      glide(beds.ride.filter.frequency, bright, 0.3);
      setBed(beds.ride, rumble * speed, null, 0.3);
    } else if (!ride) {
      glide(beds.motor.gain.gain, 0, 0.3);
      setBed(beds.ride, 0, null, 0.3);
    }
    rideOf = ride;
    ridePos.copy(focus);
  }

  /** `dt` is the time since the last frame, in seconds. */
  function update(dt) {
    if (!on || !ctx) return;
    const { theme, night, rain, fog, wind, strike, bursts, flights, ships } = environment.getSoundCues();
    fireworks(bursts);
    if (strike && strike.id !== lastStrike) {
      lastStrike = strike.id;
      if (strike.age < 1) thunder(strike.distance); // not one from before Sound was turned on
    }
    wait += dt;
    if (wait < TICK) return;
    const passed = wait;
    wait = 0;

    updateRide(passed); // also fills `focus`
    updateJets(flights);
    const { x, y, z } = camera.position;
    const height = Math.max(0, y - Math.max(0, getElevation(x, z)));
    const nearness = 1 / (1 + height / 700);

    // Waves under the camera, or fainter from the water it looks at
    const under = waterAround(x, z, 160 + height * 0.4) * nearness;
    const ahead = waterAround(focus.x, focus.z, 220) * loudness(focus, 700) * 0.7;
    setBed(beds.surf, Math.max(under, ahead) * 0.6);
    setBed(beds.wind, (0.06 + Math.min(1, height / 900) * 0.16) * THREE.MathUtils.clamp(wind, 0.6, 2));
    setBed(beds.rain, rain * 0.16 * (0.5 + 0.5 * nearness));

    // Streets: the moving cars near the camera, all of them quieter when traffic is paused
    let traffic = 0;
    if (state.trafficPlaying) {
      for (const v of cars) {
        const d2 = v.object.position.distanceToSquared(camera.position);
        if (d2 < 360000 && v.isOut()) traffic += 1 / (1 + d2 / 6400);
      }
    }
    const inCity = x > MAP.minX && x < MAP.maxX && z > MAP.minZ && z < MAP.maxZ && getElevation(x, z) > 0.5;
    setBed(beds.streets, Math.min(1, traffic / 5) * 0.6 + (inCity ? 0.1 * nearness : 0), null, 0.8);
    setBed(beds.tyres, Math.min(1, traffic / 5) * 0.1, null, 0.8);

    PARADE.closestPointToPoint(camera.position, true, spot);
    const crowd = theme === 'pride' ? loudness(spot, 200) : 0;
    setBed(beds.crowd, crowd * 0.5, spot);
    setBed(beds.voices, crowd * 0.26, spot);
    if (crowd > 0.05 && isDue('cheer', 4, 10)) cheer(spot, crowd);

    if (night < 0.7) { // the birds settle for the night
      const flock = nearest(GULL_SPOTS);
      if (flock.distanceTo(camera.position) < 1600 && isDue('gull', 7, 19)) gull(flock);
      if (PARROT_SPOT.distanceTo(camera.position) < 450 && isDue('parrots', 9, 22)) parrots();
    }
    if (fog > 0.25 && isDue('foghorn', 20, 45)) foghorn();

    const sea = loudness(SEA_LIONS, 130);
    if (sea > 0.06 && isDue('seaLion', night > 0.7 ? 3 : 0.8, night > 0.7 ? 9 : 3)) seaLion(sea);

    // A vehicle in the list may be off the map or, in Pride, off the street
    const cable = nearest(cableCars, (v) => v.object.position).object.position;
    if (cable.distanceTo(camera.position) < 260 && isDue('cable', 9, 18)) cableBell(cable);
    const streetcar = streetcars.find((v) => v.isOut() && v.object.position.distanceTo(camera.position) < 260);
    if (streetcar && isDue('streetcar', 9, 20)) streetcarGong(streetcar.object.position);
    const ferry = nearest(ferries, (v) => v.object.position).object.position;
    if (ferry.distanceTo(camera.position) < 1500 && isDue('ferry', 40, 90)) shipHorn(ferry, 165);

    if (ships?.length && isDue('ships', 14, 32)) {
      const out = ships.filter((s) => s.visible);
      if (out.length) shipHorn(out[Math.floor(Math.random() * out.length)].position, between(78, 118), Math.random() < 0.3 ? 3 : 1);
    }
    if (theme === 'lunar' && CHINATOWN.distanceTo(camera.position) < 1500 && isDue('drums', 15, 25)) lunarDrums();
    if (theme === 'christmas' && !bursts.length && TREE.distanceTo(camera.position) < 1200 && isDue('jingle', 18, 34)) jingleBells();
  }

  function toggle() {
    on = !on;
    if (on && !ctx) build();
    if (on) loadRecordings();
    clearTimeout(sleepTimer);
    if (on) ctx.resume();
    else sleepTimer = setTimeout(() => ctx.suspend(), 1200); // after the fade
    glide(master.gain, on ? 0.9 : 0, 0.2);
    return on;
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  return { toggle, update };
}
