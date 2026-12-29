import * as THREE from 'three';

/**
 * Quiet Paris city sounds synthesized in the browser with Web Audio (zero audio files):
 * - Gentle Seine river lapping near the water
 * - Soft breeze up high
 * - Distant cathedral bells (Notre-Dame bourdon overtones)
 * - Soft electric rail hum when close to the elevated Métro Line 6 train
 * - Rain and thunder in live weather
 */
export function createSound({ camera, environment, transit, getElevation }) {
  let ctx = null;
  let master = null;
  let river = null;
  let wind = null;
  let metroHum = null;
  let rainfall = null;
  let lastStrike = 0;
  let on = false;
  let nextUpdate = 0;
  let nextBell = 0;
  const metroPos = new THREE.Vector3();

  function noiseSource() {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    return source;
  }

  function noiseLoop(filterType, frequency, q = 1) {
    const source = noiseSource();
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;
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
    // Holds loud thunder below the point where speakers distort
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);

    // Gentle Seine river flow
    river = noiseLoop('lowpass', 460);
    const swell = ctx.createGain();
    swell.gain.value = 0.65;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.16;
    const depth = ctx.createGain();
    depth.gain.value = 0.25;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    river.connect(swell).connect(master);

    // High-altitude Paris breeze
    wind = noiseLoop('bandpass', 320, 0.9);
    wind.connect(master);

    // Rubber-tired / elevated Métro Line 6 soft rolling hum
    metroHum = noiseLoop('bandpass', 185, 2.2);
    metroHum.connect(master);

    rainfall = noiseLoop('highpass', 2400);
    rainfall.connect(master);
  }

  function tone({ type = 'sine', from, to = from, at = 0, length, level }) {
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(0.05, length * 0.12));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  // Distant Parisian cathedral bell (deep F# bourdon + fifth + octave shimmer)
  const distantBell = (level) => {
    const strikes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < strikes; i++) {
      const at = i * 2.1;
      tone({ type: 'sine', from: 185, at, length: 3.6, level: level * 0.09 });
      tone({ type: 'sine', from: 370, at, length: 2.8, level: level * 0.05 });
      tone({ type: 'sine', from: 554, at, length: 1.9, level: level * 0.025 });
    }
  };

  /** A burst of noise that sinks from one pitch to another. */
  function rumble({ type = 'lowpass', from, to, at, length, level, attack }) {
    const start = ctx.currentTime + at;
    const source = noiseSource();
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(master);
    source.start(start);
    source.stop(start + length + 0.05);
  }

  /** A crack if it is close, then a long low roll. Sound takes about 3 seconds per kilometre. */
  function thunder(distance) {
    const at = distance / 340;
    const near = Math.min(1, Math.max(0, 1 - (distance - 500) / 1200));
    const loud = 0.7 + near * 0.5;
    if (near > 0.4) rumble({ type: 'bandpass', from: 1300, to: 300, at, length: 0.7, level: 0.7 * near * loud, attack: 0.02 });
    rumble({ from: 210, to: 60, at: at + 0.05, length: 3.2, level: 3.4 * loud, attack: 0.12 });
    rumble({ from: 130, to: 48, at: at + 0.8 + Math.random() * 0.7, length: 4.4, level: 3.2 * loud, attack: 0.6 });
  }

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
    const { rain, strike } = environment.getSoundCues();
    if (strike.id !== lastStrike) {
      lastStrike = strike.id;
      if (strike.age < 1) thunder(strike.distance); // not one from before Sound was turned on
    }
    const now = performance.now();
    if (now < nextUpdate) return;
    nextUpdate = now + 250;

    const { x, y, z } = camera.position;
    const height = Math.max(0, y - Math.max(0, getElevation(x, z)));
    const nearness = 1 / (1 + height / 350);
    const water = waterAround(x, z, 140 + height * 0.35);

    river.gain.setTargetAtTime(water * nearness * 0.42, ctx.currentTime, 0.6);
    wind.gain.setTargetAtTime(0.025 + Math.min(1, height / 950) * 0.085, ctx.currentTime, 0.6);

    rainfall.gain.setTargetAtTime(rain * 0.16 * (0.5 + 0.5 * nearness), ctx.currentTime, 0.6);

    if (transit?.metro) {
      transit.metro.getWorldPosition(metroPos);
      const mDist = metroPos.distanceTo(camera.position);
      const mLevel = mDist < 380 ? Math.pow(1 - mDist / 380, 1.8) * 0.24 : 0;
      metroHum.gain.setTargetAtTime(mLevel, ctx.currentTime, 0.35);
    }

    if (now > nextBell) {
      if (nextBell) distantBell(0.35 + nearness * 0.55);
      nextBell = now + 18000 + Math.random() * 22000;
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
