/**
 * Procedural Web Audio soundscape for Sydney Harbour:
 * gentle harbour water wash, coastal breeze, occasional ferry horn, silver gulls,
 * and reactive steel-deck Harbour Bridge train rumble.
 */
export function createSound({ camera, transit, getElevation }) {
  let ctx = null;
  let master = null;
  let windGain = null;
  let waterGain = null;
  let trainGain = null;
  let on = false;
  let nextGull = 4.0;
  let nextHorn = 18.0;
  let hornLatch = false;

  function init() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // Filtered noise buffer for harbour water wash, coastal breeze, and bridge train rumble
    const sr = ctx.sampleRate;
    const len = sr * 2;
    const buf = ctx.createBuffer(1, len, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf; windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 420; windFilter.Q.value = 0.8;
    windGain = ctx.createGain(); windGain.gain.value = 0.06;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();

    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = buf; waterSrc.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass'; waterFilter.frequency.value = 260;
    waterGain = ctx.createGain(); waterGain.gain.value = 0.09;
    waterSrc.connect(waterFilter).connect(waterGain).connect(master);
    waterSrc.start();

    const trainSrc = ctx.createBufferSource();
    trainSrc.buffer = buf; trainSrc.loop = true;
    const trainFilter = ctx.createBiquadFilter();
    trainFilter.type = 'bandpass'; trainFilter.frequency.value = 95; trainFilter.Q.value = 1.4;
    trainGain = ctx.createGain(); trainGain.gain.value = 0.0;
    trainSrc.connect(trainFilter).connect(trainGain).connect(master);
    trainSrc.start();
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
    g.gain.exponentialRampToValueAtTime(0.028, now + 0.05);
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
      g.gain.linearRampToValueAtTime(0.045, now + 0.14);
      g.gain.linearRampToValueAtTime(0.04, now + 0.9);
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
    if (master) master.gain.setTargetAtTime(on ? 0.55 : 0.0, ctx.currentTime, 0.25);
    return on;
  }

  function update() {
    if (!ctx || !on) return;
    const now = ctx.currentTime;
    const alt = Math.max(0, camera.position.y - Math.max(0, getElevation(camera.position.x, camera.position.z)));
    if (windGain) windGain.gain.setTargetAtTime(0.04 + Math.min(0.14, alt / 1600), now, 0.3);
    if (waterGain) waterGain.gain.setTargetAtTime(Math.max(0.02, 0.14 - alt / 900), now, 0.3);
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
    if (trainGain) {
      const ts = transit?.getTrainState?.();
      let rumble = 0;
      if (ts?.active && ts.pos && ts.speed > 1) {
        const dist = camera.position.distanceTo(ts.pos);
        const prox = Math.max(0, 1 - dist / 620);
        const onSteel = ts.onBridge ? 1.0 : 0.45;
        rumble = prox * prox * onSteel * 0.24;
      }
      trainGain.gain.setTargetAtTime(rumble, now, 0.18);
    }
  }

  return { toggle, update };
}
