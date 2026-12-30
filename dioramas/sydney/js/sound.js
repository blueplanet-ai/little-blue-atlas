/**
 * Procedural Web Audio soundscape for Sydney Harbour:
 * gentle harbour water wash, coastal breeze, occasional ferry horn, silver gulls,
 * and reactive steel-deck Harbour Bridge train rumble.
 */
export function createSound({ camera, environment, transit, getElevation }) {
  let ctx = null;
  let master = null;
  let windGain = null;
  let waterGain = null;
  let trainLowGain = null;
  let trainClatterGain = null;
  let rainfall = null;
  let lastStrike = 0;
  let on = false;
  let nextGull = 4.0;
  let nextHorn = 18.0;
  let hornLatch = false;
  let noiseBuf = null;
  const levels = { master: 0, water: 0, wind: 0, trainLow: 0, trainClatter: 0, rain: 0 };

  function makeNoiseSource() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuf;
    source.loop = true;
    return source;
  }

  function init() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.0;
    // Holds loud thunder and steel-bridge rumble below speaker distortion
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);

    // Filtered noise buffer for harbour water wash, coastal breeze, rain, thunder and bridge train rumble
    const sr = ctx.sampleRate;
    const len = sr * 4;
    noiseBuf = ctx.createBuffer(1, len, sr);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    const windSrc = makeNoiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 340; windFilter.Q.value = 0.9;
    windGain = ctx.createGain(); windGain.gain.value = 0.0;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();

    // Gentle Sydney Harbour lap with slow swell at balanced atlas loudness
    const waterSrc = makeNoiseSource();
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass'; waterFilter.frequency.value = 420;
    waterGain = ctx.createGain(); waterGain.gain.value = 0.0;
    const swell = ctx.createGain();
    swell.gain.value = 0.65;
    const swellLfo = ctx.createOscillator();
    swellLfo.frequency.value = 0.16;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.25;
    swellLfo.connect(swellDepth).connect(swell.gain);
    swellLfo.start();
    waterSrc.connect(waterFilter).connect(waterGain).connect(swell).connect(master);
    waterSrc.start();

    // Harbour Bridge train: deep steel deck resonance + rhythmic 4.2 Hz rail-joint clatter
    const trainLowSrc = makeNoiseSource();
    const trainLowFilter = ctx.createBiquadFilter();
    trainLowFilter.type = 'bandpass'; trainLowFilter.frequency.value = 95; trainLowFilter.Q.value = 1.3;
    trainLowGain = ctx.createGain(); trainLowGain.gain.value = 0.0;
    trainLowSrc.connect(trainLowFilter).connect(trainLowGain).connect(master);
    trainLowSrc.start();

    const trainClatterSrc = makeNoiseSource();
    const trainClatterFilter = ctx.createBiquadFilter();
    trainClatterFilter.type = 'bandpass'; trainClatterFilter.frequency.value = 240; trainClatterFilter.Q.value = 2.0;
    trainClatterGain = ctx.createGain(); trainClatterGain.gain.value = 0.0;
    const clatterMod = ctx.createGain();
    clatterMod.gain.value = 0.8;
    const clatterLfo = ctx.createOscillator();
    clatterLfo.frequency.value = 4.2;
    const clatterDepth = ctx.createGain();
    clatterDepth.gain.value = 0.2;
    clatterLfo.connect(clatterDepth).connect(clatterMod.gain);
    clatterLfo.start();
    trainClatterSrc.connect(trainClatterFilter).connect(trainClatterGain).connect(clatterMod).connect(master);
    trainClatterSrc.start();

    const rainSrc = makeNoiseSource();
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass'; rainFilter.frequency.value = 2400;
    rainfall = ctx.createGain(); rainfall.gain.value = 0.0;
    rainSrc.connect(rainFilter).connect(rainfall).connect(master);
    rainSrc.start();
  }

  function waterAround(x, z, radius) {
    let wet = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (getElevation(x + Math.cos(a) * radius, z + Math.sin(a) * radius) < 0.5) wet++;
    }
    return wet / 8;
  }

  function rumble({ type = 'lowpass', from, to, at, length, level, attack }) {
    const start = ctx.currentTime + at;
    const source = makeNoiseSource();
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

  function thunder(distance) {
    const at = distance / 340;
    const near = Math.min(1, Math.max(0, 1 - (distance - 500) / 1200));
    const loud = 0.7 + near * 0.5;
    if (near > 0.4) rumble({ type: 'bandpass', from: 1300, to: 300, at, length: 0.7, level: 0.7 * near * loud, attack: 0.02 });
    rumble({ from: 210, to: 60, at: at + 0.05, length: 3.2, level: 3.4 * loud, attack: 0.12 });
    rumble({ from: 130, to: 48, at: at + 0.8 + Math.random() * 0.7, length: 4.4, level: 3.2 * loud, attack: 0.6 });
  }

  function playGull() {
    if (!ctx || !on) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1650 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.34);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.045, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(g).connect(master);
    osc.start(now); osc.stop(now + 0.42);
  }

  function playFerryHorn() {
    if (!ctx || !on) return;
    const now = ctx.currentTime;
    for (const freq of [138, 174]) {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filt.type = 'lowpass'; filt.frequency.value = 460;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.068, now + 0.14);
      g.gain.linearRampToValueAtTime(0.058, now + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      osc.connect(filt).connect(g).connect(master);
      osc.start(now); osc.stop(now + 1.4);
    }
  }

  function toggle() {
    init();
    if (!ctx) return false;
    on = !on;
    if (ctx.state === 'suspended' && on) ctx.resume().catch(() => {});
    levels.master = on ? 0.8 : 0.0;
    if (master) master.gain.setTargetAtTime(levels.master, ctx.currentTime, 0.2);
    return on;
  }

  function update() {
    if (!ctx || !on) return;
    const now = ctx.currentTime;
    const { x, y, z } = camera.position;
    const alt = Math.max(0, y - Math.max(0, getElevation(x, z)));
    const nearness = 1 / (1 + alt / 350);
    const water = waterAround(x, z, 140 + alt * 0.35);
    if (environment?.getSoundCues) {
      const { rain, strike } = environment.getSoundCues();
      if (strike && strike.id !== lastStrike) {
        lastStrike = strike.id;
        if (strike.age < 1) thunder(strike.distance);
      }
      levels.rain = rain * 0.16 * (0.5 + 0.5 * nearness);
      if (rainfall) rainfall.gain.setTargetAtTime(levels.rain, now, 0.6);
    }
    levels.wind = 0.025 + Math.min(1, alt / 950) * 0.085;
    levels.water = water * nearness * 0.38;
    if (windGain) windGain.gain.setTargetAtTime(levels.wind, now, 0.6);
    if (waterGain) waterGain.gain.setTargetAtTime(levels.water, now, 0.6);
    if (now > nextGull) {
      nextGull = now + 7 + Math.random() * 11;
      if (alt < 420) playGull();
    }
    const bs = transit?.getBoatState?.();
    if (bs?.horn > 0.5 && !hornLatch) {
      hornLatch = true;
      nextHorn = now + 26 + Math.random() * 22;
      playFerryHorn();
    } else if (!bs || bs.horn <= 0.5) {
      hornLatch = false;
      if (now > nextHorn) {
        nextHorn = now + 28 + Math.random() * 24;
        playFerryHorn();
      }
    }
    if (trainLowGain && trainClatterGain) {
      const ts = transit?.getTrainState?.();
      let low = 0;
      let clatter = 0;
      if (ts?.active && ts.pos && ts.speed > 1) {
        const dist = camera.position.distanceTo(ts.pos);
        const prox = Math.max(0, 1 - dist / 650);
        const p = prox * prox;
        low = p * (ts.onBridge ? 0.54 : 0.18);
        clatter = p * (ts.onBridge ? 0.24 : 0.06);
      }
      levels.trainLow = low;
      levels.trainClatter = clatter;
      trainLowGain.gain.setTargetAtTime(low, now, 0.18);
      trainClatterGain.gain.setTargetAtTime(clatter, now, 0.18);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  return { toggle, update, getLevels: () => ({ on, ...levels }) };
}
