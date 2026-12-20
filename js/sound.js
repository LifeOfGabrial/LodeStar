// Ambient sound made on the fly with WebAudio, so there are no audio files to ship.

let ctx = null;
let master = null;
let current = null;

function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noiseBuffer(kind) {
  const c = ensure();
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else d[i] = w;
  }
  return buf;
}

function loopNoise(kind) {
  const c = ensure();
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(kind);
  src.loop = true;
  src.start();
  return src;
}

const builders = {
  brown() {
    const c = ensure();
    const src = loopNoise('brown');
    const g = c.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(master);
    return { stop: () => src.stop() };
  },
  rain() {
    const c = ensure();
    const src = loopNoise('pink');
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0.55;
    src.connect(hp).connect(g).connect(master);
    const drops = c.createBufferSource();
    drops.buffer = noiseBuffer('white');
    drops.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3800;
    bp.Q.value = 1.2;
    const dg = c.createGain();
    dg.gain.value = 0;
    drops.connect(bp).connect(dg).connect(master);
    drops.start();
    const iv = setInterval(() => {
      const t = c.currentTime;
      dg.gain.cancelScheduledValues(t);
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.18 + Math.random() * 0.15, t + 0.004);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      bp.frequency.setValueAtTime(2500 + Math.random() * 4000, t);
    }, 95);
    return { stop: () => { clearInterval(iv); src.stop(); drops.stop(); } };
  },
  ocean() {
    const c = ensure();
    const src = loopNoise('brown');
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    const swell = c.createGain();
    swell.gain.value = 0.55;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = c.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    src.connect(lp).connect(swell).connect(master);
    return { stop: () => { src.stop(); lfo.stop(); } };
  },
  pad() {
    const c = ensure();
    const bus = c.createGain();
    bus.gain.value = 0.16;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const delay = c.createDelay(1);
    delay.delayTime.value = 0.42;
    const fb = c.createGain();
    fb.gain.value = 0.45;
    delay.connect(fb).connect(delay);
    bus.connect(lp);
    lp.connect(master);
    lp.connect(delay).connect(master);
    const oscs = [];
    [110, 164.81, 220, 261.63, 329.63, 392].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 14;
      const g = c.createGain();
      g.gain.value = 0.5;
      const l = c.createOscillator();
      l.frequency.value = 0.05 + Math.random() * 0.08;
      const ld = c.createGain();
      ld.gain.value = 0.35;
      l.connect(ld).connect(g.gain);
      l.start();
      o.connect(g).connect(bus);
      o.start();
      oscs.push(o, l);
    });
    return { stop: () => oscs.forEach((o) => o.stop()) };
  },
};

export const SOUNDS = [
  { id: 'off', label: 'Silence' },
  { id: 'brown', label: 'Deep hum' },
  { id: 'rain', label: 'Rain' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'pad', label: 'Warm pad' },
];

export const ambient = {
  start(kind, volume = 0.5) {
    this.stop(true);
    if (!kind || kind === 'off' || !builders[kind]) return;
    const c = ensure();
    current = { kind, node: builders[kind]() };
    master.gain.cancelScheduledValues(c.currentTime);
    master.gain.setTargetAtTime(volume * 0.6, c.currentTime, 0.8);
  },
  setVolume(v) {
    if (ctx && master) master.gain.setTargetAtTime(v * 0.6, ctx.currentTime, 0.1);
  },
  stop(now = false) {
    if (!current) return;
    const old = current;
    current = null;
    if (now || !ctx) return old.node.stop();
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    setTimeout(() => {
      try { old.node.stop(); } catch (e) { /* already stopped */ }
    }, 1800);
  },
  get playing() {
    return current && current.kind;
  },
};

export function chime() {
  try {
    const c = ensure();
    const t = c.currentTime;
    [659.25, 880, 1318.5].forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.22, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 1.4);
      o.connect(g).connect(c.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 1.5);
    });
  } catch (e) {
    // Audio is optional.
  }
}
