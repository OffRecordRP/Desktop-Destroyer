// Sounds are real recordings (src/sfx, see sources.txt) played with small pitch and level changes through a
// generated room reverb. The laser and the bomb beep are electronic and built here; the noise and resonator
// versions of every other sound remain only as a fallback while the recordings load or if one fails.
const Sfx = (() => {
  let ctx = null;
  let master = null;
  let dry = null;
  let wet = null;
  let muted = false;
  let silent = false;
  const buffers = {};
  const loops = {};
  const lastPlayed = {};
  let width = 1920;
  let meter = null;
  let meterBuf = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const samples = {};
  const lastPick = {};

  async function loadSamples() {
    if (!window.host || !host.sfx) return;
    const { manifest, files } = await host.sfx();
    await Promise.all(Object.entries(manifest).map(async ([group, list]) => {
      const bufs = [];
      for (const f of list) {
        try {
          const bytes = files[f];
          bufs.push(await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
        } catch (e) {
          console.log(`sound ${f} failed to decode: ${e.message}`);
        }
      }
      if (bufs.length) samples[group] = bufs;
    }));
  }

  function pick(group) {
    const list = samples[group];
    if (!list) return null;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === lastPick[group]) i = (i + 1) % list.length;
    lastPick[group] = i;
    return list[i];
  }

  // Plays one variant of a recorded sound. Returns false when it is not loaded, so callers fall back.
  function play(group, x, { gain = 1, rate = 1, jitter = 0.05, send = 0.25, t = 0, lowpass = 0, dest = null } = {}) {
    const buf = pick(group);
    if (!buf) return false;
    const at = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + rand(-jitter, jitter));
    const g = ctx.createGain();
    g.gain.value = gain * rand(0.88, 1.06);
    let node = src.connect(g);
    if (lowpass) node = node.connect(filt('lowpass', lowpass));
    node.connect(dest || out(x, send));
    src.start(at);
    return true;
  }

  function makeNoise(kind, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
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
        } else {
          d[i] = w;
        }
      }
    }
    return buf;
  }

  function makeRoom(seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const env = Math.pow(1 - i / len, decay);
        const k = Math.min(0.9, 0.15 + t * 1.6);
        lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
        d[i] = lp * env * (t < 0.004 ? t / 0.004 : 1);
      }
      for (let r = 0; r < 7; r++) {
        const at = Math.floor(ctx.sampleRate * rand(0.008, 0.06));
        d[at] += rand(-0.6, 0.6);
      }
    }
    return buf;
  }

  function init(opts = {}) {
    if (ctx) return;
    silent = !!opts.silent;
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    master = ctx.createGain();
    master.gain.value = silent ? 0 : 0.85;
    comp.connect(master).connect(ctx.destination);
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    comp.connect(meter);
    meterBuf = new Float32Array(meter.fftSize);
    dry = ctx.createGain();
    dry.connect(comp);
    const verb = ctx.createConvolver();
    verb.buffer = makeRoom(2.4, 3.2);
    wet = ctx.createGain();
    wet.gain.value = 0.32;
    wet.connect(verb).connect(comp);
    buffers.white = makeNoise('white', 2);
    buffers.pink = makeNoise('pink', 3);
    buffers.brown = makeNoise('brown', 3);
    loadSamples().catch((e) => console.log(`sounds failed to load: ${e.message}`));
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function setWidth(w) { width = w; }

  function toggleMute() {
    muted = !muted;
    if (master && !silent) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.03);
    return muted;
  }

  function out(x, send = 0.25) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = x == null ? 0 : Math.max(-0.85, Math.min(0.85, (x / width) * 2 - 1));
    pan.connect(dry);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      pan.connect(s).connect(wet);
    }
    return pan;
  }

  function throttle(key, ms) {
    const now = performance.now();
    if (lastPlayed[key] && now - lastPlayed[key] < ms) return false;
    lastPlayed[key] = now;
    return true;
  }

  function noise({ kind = 'white', t = 0, dur = 0.1, gain = 0.5, attack = 0.001, filters = [], dest, rate = 1, curve = 3 }) {
    const at = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = buffers[kind];
    src.playbackRate.value = rate;
    let node = src;
    for (const f of filters) {
      const bq = ctx.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.setValueAtTime(f.freq, at);
      if (f.to) bq.frequency.exponentialRampToValueAtTime(f.to, at + dur);
      if (f.Q != null) bq.Q.value = f.Q;
      if (f.gain != null) bq.gain.value = f.gain;
      node.connect(bq);
      node = bq;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.setTargetAtTime(0.0001, at + attack, dur / curve);
    node.connect(g).connect(dest);
    src.start(at, Math.random() * 1.5);
    src.stop(at + attack + dur * 1.6 + 0.05);
  }

  function body({ t = 0, from = 120, to = 45, dur = 0.2, gain = 0.6, dest }) {
    const at = ctx.currentTime + t;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  // Modal resonator: inharmonic partials of a struck object, each decaying on its own.
  function modes({ t = 0, base = 3000, ratios = [1, 2.76, 5.4, 8.93], decay = 0.2, gain = 0.1, dest }) {
    const at = ctx.currentTime + t;
    ratios.forEach((r, i) => {
      const f = base * r * rand(0.985, 1.015);
      if (f > 18000) return;
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      const d = decay / (1 + i * 0.7);
      const a = gain / (1 + i * 0.9);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(a, at + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d);
      o.connect(g).connect(dest);
      o.start(at);
      o.stop(at + d + 0.02);
    });
    noise({ t, dur: 0.006, gain: gain * 0.8, filters: [{ type: 'highpass', freq: base * 0.8 }], dest });
  }

  const glassRatios = [1, 1.71, 2.98, 4.32, 5.9];

  function tinkles(x, count, spread, gain) {
    const d = out(x, 0.35);
    for (let i = 0; i < count; i++) {
      modes({ t: Math.pow(Math.random(), 1.6) * spread, base: rand(2400, 6800), ratios: glassRatios, decay: rand(0.05, 0.22), gain: gain * rand(0.3, 1), dest: d });
    }
  }

  const synth = {
    hammer(x, power) {
      if (!ctx) return;
      const d = out(x, 0.3);
      body({ from: 150, to: 52, dur: 0.16, gain: 0.55, dest: d });
      noise({ dur: 0.05, gain: 0.7, filters: [{ type: 'highpass', freq: 1400 }], dest: d });
      for (let i = 0; i < 9; i++) {
        noise({ t: Math.random() * 0.08, dur: 0.008, gain: rand(0.1, 0.35), filters: [{ type: 'bandpass', freq: rand(2200, 5200), Q: 1.2 }], dest: d });
      }
      tinkles(x, 4 + Math.round(power * 6), 0.35, 0.07);
    },
    punch(x) {
      if (!ctx) return;
      const d = out(x, 0.4);
      noise({ dur: 0.25, gain: 0.5, filters: [{ type: 'bandpass', freq: 3200, Q: 0.6 }], dest: d });
      tinkles(x, 16, 0.9, 0.08);
    },
    gun(x) {
      if (!ctx) return;
      const d = out(x, 0.38);
      const r = rand(0.92, 1.08);
      noise({ dur: 0.035, gain: 0.9, filters: [{ type: 'highpass', freq: 900 * r }], dest: d });
      noise({ dur: 0.14, gain: 0.55, rate: r, filters: [{ type: 'bandpass', freq: 520 * r, Q: 0.9 }], dest: d });
      body({ from: 130 * r, to: 44, dur: 0.11, gain: 0.5, dest: d });
      noise({ t: 0.028, dur: 0.004, gain: 0.25, filters: [{ type: 'highpass', freq: 3500 }], dest: d });
    },
    impact(x) {
      if (!ctx || !throttle('impact', 25)) return;
      const d = out(x, 0.15);
      noise({ dur: 0.03, gain: 0.22, filters: [{ type: 'bandpass', freq: rand(1800, 3400), Q: 1.5 }], dest: d });
      if (Math.random() < 0.35) modes({ t: 0.004, base: rand(3000, 5200), ratios: glassRatios, decay: 0.06, gain: 0.04, dest: d });
    },
    shell(x) {
      if (!ctx || !throttle('shell', 30)) return;
      const d = out(x, 0.2);
      modes({ base: rand(2900, 3700), ratios: [1, 2.76, 5.4, 8.93], decay: rand(0.18, 0.32), gain: 0.05, dest: d });
    },
    debris(x, mass) {
      if (!ctx || !throttle('debris', 45)) return;
      const d = out(x, 0.25);
      const m = Math.min(1, mass);
      noise({ kind: 'pink', dur: 0.05 + m * 0.08, gain: 0.15 + m * 0.3, filters: [{ type: 'bandpass', freq: rand(500, 1400) * (1.3 - m * 0.6), Q: 1.1 }], dest: d });
      body({ from: 110, to: 50, dur: 0.06 + m * 0.1, gain: 0.12 + m * 0.3, dest: d });
      if (Math.random() < 0.5) tinkles(x, 2, 0.05, 0.035);
    },
    stamp(x) {
      if (!ctx) return;
      const d = out(x, 0.2);
      body({ from: 190, to: 70, dur: 0.12, gain: 0.6, dest: d });
      noise({ kind: 'pink', dur: 0.06, gain: 0.45, filters: [{ type: 'lowpass', freq: 1300 }], dest: d });
      noise({ t: 0.006, dur: 0.02, gain: 0.15, filters: [{ type: 'highpass', freq: 2500 }], dest: d });
    },
    beep(x, high) {
      if (!ctx) return;
      const d = out(x, 0.12);
      const at = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = high ? 3100 : 2600;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = o.frequency.value;
      f.Q.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.12, at + 0.004);
      g.gain.setValueAtTime(0.12, at + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
      o.connect(f).connect(g).connect(d);
      o.start(at);
      o.stop(at + 0.09);
    },
    plant(x) {
      if (!ctx) return;
      const d = out(x, 0.15);
      noise({ dur: 0.03, gain: 0.3, filters: [{ type: 'bandpass', freq: 1600, Q: 2 }], dest: d });
      body({ from: 220, to: 120, dur: 0.05, gain: 0.25, dest: d });
    },
    explode(x, size = 1) {
      if (!ctx) return;
      const d = out(x, 0.55);
      noise({ dur: 0.05, gain: 1, filters: [{ type: 'highpass', freq: 600 }], dest: d });
      body({ from: 80, to: 24, dur: 1.4 * size, gain: 1, dest: d });
      noise({ kind: 'brown', dur: 2.2 * size, gain: 1, attack: 0.004, curve: 4, filters: [{ type: 'lowpass', freq: 1400, to: 140 }], dest: d });
      noise({ kind: 'pink', dur: 0.6, gain: 0.5, filters: [{ type: 'bandpass', freq: 900, to: 300, Q: 0.7 }], dest: d });
      for (let i = 0; i < 14; i++) {
        const t = 0.25 + Math.pow(Math.random(), 0.7) * 1.4;
        noise({ t, kind: 'pink', dur: rand(0.03, 0.09), gain: rand(0.05, 0.18), filters: [{ type: 'bandpass', freq: rand(600, 2400), Q: 1.2 }], dest: d });
      }
      tinkles(x, 10, 1.6, 0.05);
    },
    crackle(x) {
      if (!ctx || !throttle('crackle', 60)) return;
      const d = out(x, 0.3);
      noise({ dur: 0.6, gain: 0.35, filters: [{ type: 'highpass', freq: 1800 }], dest: d });
      for (let i = 0; i < 26; i++) {
        noise({ t: Math.random() * 0.5, dur: 0.006, gain: rand(0.08, 0.3), filters: [{ type: 'bandpass', freq: rand(2500, 7000), Q: 2 }], dest: d });
      }
      tinkles(x, 10, 0.5, 0.05);
    },
    shatter() {
      if (!ctx) return;
      const d = out(null, 0.6);
      noise({ dur: 1.8, gain: 0.7, filters: [{ type: 'bandpass', freq: 3800, to: 1800, Q: 0.5 }], dest: d });
      body({ from: 90, to: 35, dur: 0.8, gain: 0.7, dest: d });
      noise({ kind: 'brown', dur: 1.2, gain: 0.6, filters: [{ type: 'lowpass', freq: 600 }], dest: d });
      for (let i = 0; i < 60; i++) {
        modes({ t: Math.pow(Math.random(), 1.3) * 2.4, base: rand(2000, 7500), ratios: glassRatios, decay: rand(0.06, 0.3), gain: rand(0.02, 0.08), dest: d });
      }
    },
    chew(x, amount) {
      if (!ctx || !throttle('chew', 35)) return;
      const d = out(x, 0.05);
      noise({ dur: 0.005, gain: Math.min(0.12, 0.03 + amount * 0.004), filters: [{ type: 'bandpass', freq: rand(1800, 4200), Q: 3 }], dest: d });
    },
    click() {
      if (!ctx) return;
      const d = out(null, 0);
      noise({ dur: 0.012, gain: 0.12, filters: [{ type: 'bandpass', freq: 4200, Q: 2 }], dest: d });
    },
    splat(x, size = 0.5) {
      if (!ctx || !throttle('splat', 40)) return;
      const d = out(x, 0.22);
      const s = Math.max(0.2, Math.min(1, size));
      noise({ kind: 'pink', dur: 0.08 + s * 0.12, gain: 0.25 + s * 0.4, filters: [{ type: 'lowpass', freq: 1400, to: 300 }, { type: 'peaking', freq: 520, Q: 4, gain: 9 }], dest: d });
      body({ from: 95, to: 38, dur: 0.08 + s * 0.1, gain: 0.2 + s * 0.35, dest: d });
      for (let i = 0; i < 3 + Math.round(s * 5); i++) {
        noise({ t: rand(0.01, 0.12), dur: 0.012, gain: rand(0.05, 0.14) * s, filters: [{ type: 'bandpass', freq: rand(700, 1600), Q: 6 }], dest: d });
      }
    },
    snap(x, wet = 1) {
      if (!ctx || !throttle('snap', 30)) return;
      const d = out(x, 0.18);
      noise({ dur: 0.008, gain: 0.35, filters: [{ type: 'highpass', freq: 1800 }], dest: d });
      noise({ t: 0.012, dur: 0.006, gain: 0.2, filters: [{ type: 'bandpass', freq: 2600, Q: 3 }], dest: d });
      if (wet > 0) noise({ t: 0.005, kind: 'pink', dur: 0.06, gain: 0.18 * wet, filters: [{ type: 'lowpass', freq: 900 }], dest: d });
    },
    thud(x) {
      if (!ctx || !throttle('thud', 60)) return;
      const d = out(x, 0.12);
      body({ from: 120, to: 55, dur: 0.07, gain: 0.25, dest: d });
      noise({ kind: 'pink', dur: 0.03, gain: 0.1, filters: [{ type: 'lowpass', freq: 800 }], dest: d });
    },
    ignite(x) {
      if (!ctx || !throttle('ignite', 120)) return;
      const d = out(x, 0.3);
      noise({ kind: 'brown', dur: 0.5, gain: 0.6, attack: 0.04, filters: [{ type: 'lowpass', freq: 400, to: 1400 }], dest: d });
      noise({ dur: 0.3, gain: 0.12, attack: 0.03, filters: [{ type: 'bandpass', freq: 3000, Q: 0.6 }], dest: d });
    },
    sizzle(x) {
      if (!ctx || !throttle('sizzle', 70)) return;
      const d = out(x, 0.1);
      for (let i = 0; i < 4; i++) noise({ t: Math.random() * 0.06, dur: 0.004, gain: rand(0.05, 0.14), filters: [{ type: 'highpass', freq: 4500 }], dest: d });
    },
  };

  const recorded = {
    hammer(x, power) {
      if (!play('hammer', x, { gain: 0.55 + power * 0.25, send: 0.3, rate: 1.05 - power * 0.1 })) return false;
      play('glasshit', x, { gain: 0.3 + power * 0.25, send: 0.3, t: 0.004 });
      if (power > 0.6) play('debris', x, { gain: 0.25, t: rand(0.05, 0.12), send: 0.3 });
      return true;
    },
    punch(x) {
      if (!play('punch', x, { gain: 0.7, send: 0.4 })) return false;
      play('shatter', x, { gain: 0.35, send: 0.4, rate: 1.15 });
      return true;
    },
    gun(x) {
      return play('gun', x, { gain: 0.75, send: 0.38, jitter: 0.04 });
    },
    impact(x) {
      if (!throttle('impact', 25)) return true;
      return play('impact', x, { gain: 0.22, send: 0.15, rate: 1.1, jitter: 0.12 });
    },
    shell(x) {
      if (!throttle('shell', 30)) return true;
      return play('shell', x, { gain: 0.16, send: 0.2, rate: 1.7, jitter: 0.1 });
    },
    debris(x, mass) {
      if (!throttle('debris', 45)) return true;
      const m = Math.min(1, mass);
      return play(m > 0.55 ? 'debrisbig' : 'debris', x, { gain: 0.15 + m * 0.35, send: 0.25, rate: 1.25 - m * 0.35, jitter: 0.1 });
    },
    stamp(x) {
      return play('stamp', x, { gain: 0.8, send: 0.2, rate: 0.85 });
    },
    plant(x) {
      if (!play('plant', x, { gain: 0.3, send: 0.15, rate: 1.3 })) return false;
      play('click', x, { gain: 0.25, t: 0.03, send: 0.1 });
      return true;
    },
    explode(x, size = 1) {
      if (!play('explode', x, { gain: 0.9 + size * 0.1, send: 0.55, rate: 1.05 - size * 0.12, jitter: 0.04 })) return false;
      play('debrisbig', x, { gain: 0.35, t: rand(0.35, 0.6), send: 0.4 });
      play('debris', x, { gain: 0.25, t: rand(0.6, 1.0), send: 0.4 });
      return true;
    },
    crackle(x) {
      if (!throttle('crackle', 60)) return true;
      return play('crackle', x, { gain: 0.35, send: 0.3, jitter: 0.1 });
    },
    shatter() {
      if (!play('shatter', null, { gain: 0.95, send: 0.6, rate: 0.92 })) return false;
      play('shatter', -width, { gain: 0.6, send: 0.6, t: 0.12, rate: 1.05 });
      play('shatter', width * 2, { gain: 0.6, send: 0.6, t: 0.22, rate: 0.98 });
      play('debrisbig', null, { gain: 0.5, t: 0.9, send: 0.6 });
      for (let i = 0; i < 26; i++) {
        const t = 0.6 + Math.pow(Math.random(), 0.8) * 3.6;
        const fade = 1 - t / 4.6;
        play(Math.random() < 0.7 ? 'glasshit' : 'debris', rand(0, width), { gain: rand(0.12, 0.3) * fade, t, send: 0.5, rate: rand(1, 1.35) });
      }
      return true;
    },
    chew(x, amount) {
      if (!throttle('chew', 35)) return true;
      return play('chew', x, { gain: Math.min(0.1, 0.03 + amount * 0.004), send: 0.05, rate: 2.2, jitter: 0.15 });
    },
    click() {
      return play('click', null, { gain: 0.25, send: 0, rate: 1.4 });
    },
    splat(x, size = 0.5) {
      if (!throttle('splat', 40)) return true;
      const s = Math.max(0.2, Math.min(1, size));
      return play('splat', x, { gain: 0.3 + s * 0.45, send: 0.22, rate: 1.15 - s * 0.3, lowpass: 2600, jitter: 0.1 });
    },
    snap(x, wet = 1) {
      if (!throttle('snap', 30)) return true;
      if (!play('snap', x, { gain: 0.45, send: 0.18, jitter: 0.1 })) return false;
      if (wet > 0) play('splat', x, { gain: 0.15 * wet, send: 0.15, rate: 1.4, lowpass: 1800, t: 0.005 });
      return true;
    },
    thud(x) {
      if (!throttle('thud', 60)) return true;
      return play('thud', x, { gain: 0.3, send: 0.12, jitter: 0.1 });
    },
    ignite(x) {
      if (!throttle('ignite', 120)) return true;
      return play('ignite', x, { gain: 0.55, send: 0.3 });
    },
    sizzle(x) {
      if (!throttle('sizzle', 70)) return true;
      return play('sizzle', x, { gain: 0.18, send: 0.1, jitter: 0.15 });
    },
  };

  const fellBack = new Set();
  const api = { beep: (...a) => ctx && synth.beep(...a) };
  for (const name of Object.keys(synth)) {
    if (name === 'beep') continue;
    api[name] = (...a) => {
      if (!ctx) return;
      if (recorded[name] && recorded[name](...a)) return;
      fellBack.add(name);
      synth[name](...a);
    };
  }

  // Continuous sources: started on press, faded on release.
  function loopNode(name, build) {
    if (!ctx) return null;
    if (loops[name]) return loops[name];
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const pan = ctx.createStereoPanner();
    g.connect(pan);
    pan.connect(dry);
    const s = ctx.createGain();
    s.gain.value = 0.25;
    pan.connect(s).connect(wet);
    const parts = (recordedLoops[name] && recordedLoops[name](g)) || build(g);
    loops[name] = { g, pan, parts, on: false };
    return loops[name];
  }

  function loopSource(kind, rate = 1) {
    const src = ctx.createBufferSource();
    src.buffer = buffers[kind];
    src.loop = true;
    src.playbackRate.value = rate;
    src.start();
    return src;
  }

  function filt(type, freq, Q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = Q;
    return f;
  }

  function sampleLoop(group, dest, gain = 1, rate = 1) {
    const buf = samples[group] && samples[group][0];
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest);
    src.start(ctx.currentTime, Math.random() * buf.duration);
    return src;
  }

  const recordedLoops = {
    flame(g) {
      const roar = sampleLoop('loop_flame', g, 1.6, 0.9);
      if (!roar) return null;
      sampleLoop('loop_crackle', g, 0.8);
      return { level: 0.7 };
    },
    saw(g) {
      const lp = filt('lowpass', 9000);
      lp.connect(g);
      const eng = sampleLoop('loop_saw', lp, 1.1);
      if (!eng) return null;
      return { rate: eng.playbackRate, lp, grind: ctx.createGain(), level: 0.6 };
    },
    spray(g) {
      return sampleLoop('loop_spray', g, 0.9) ? { level: 0.45 } : null;
    },
  };

  const builders = {
    flame(g) {
      const roar = loopSource('brown');
      const lp = filt('lowpass', 700);
      const rg = ctx.createGain();
      rg.gain.value = 1.4;
      roar.connect(lp).connect(rg).connect(g);
      const hiss = loopSource('white');
      const bp = filt('bandpass', 2600, 0.5);
      const hg = ctx.createGain();
      hg.gain.value = 0.12;
      hiss.connect(bp).connect(hg).connect(g);
      const flick = ctx.createOscillator();
      flick.frequency.value = 7;
      const fg = ctx.createGain();
      fg.gain.value = 180;
      flick.connect(fg).connect(lp.frequency);
      flick.start();
      return { level: 0.7 };
    },
    saw(g) {
      const eng = ctx.createOscillator();
      eng.type = 'sawtooth';
      eng.frequency.value = 62;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = Math.tanh(x * 4);
      }
      shaper.curve = curve;
      const bp = filt('bandpass', 900, 0.8);
      const lp = filt('lowpass', 3200);
      const eg = ctx.createGain();
      eg.gain.value = 0.32;
      eng.connect(shaper).connect(bp).connect(lp).connect(eg).connect(g);
      const rasp = loopSource('white');
      const am = ctx.createGain();
      am.gain.value = 0;
      const amDepth = ctx.createGain();
      amDepth.gain.value = 0.5;
      eng.connect(amDepth).connect(am.gain);
      const rbp = filt('bandpass', 2400, 0.9);
      rasp.connect(rbp).connect(am).connect(g);
      const grind = loopSource('white', 0.8);
      const gbp = filt('bandpass', 3800, 1.4);
      const gg = ctx.createGain();
      gg.gain.value = 0;
      grind.connect(gbp).connect(gg).connect(g);
      eng.start();
      return { eng, grind: gg, level: 0.55 };
    },
    laser(g) {
      const hum = ctx.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 58;
      const lp = filt('lowpass', 420);
      const hg = ctx.createGain();
      hg.gain.value = 0.35;
      hum.connect(lp).connect(hg).connect(g);
      const whine = ctx.createOscillator();
      whine.frequency.value = 1760;
      const vib = ctx.createOscillator();
      vib.frequency.value = 9;
      const vg = ctx.createGain();
      vg.gain.value = 14;
      vib.connect(vg).connect(whine.frequency);
      const wg = ctx.createGain();
      wg.gain.value = 0.03;
      whine.connect(wg).connect(g);
      const fry = loopSource('white');
      const fbp = filt('highpass', 3500);
      const fg = ctx.createGain();
      fg.gain.value = 0.1;
      fry.connect(fbp).connect(fg).connect(g);
      hum.start();
      whine.start();
      vib.start();
      return { level: 0.6 };
    },
    spray(g) {
      const hiss = loopSource('white');
      const bp = filt('bandpass', 6500, 0.6);
      const hs = filt('highshelf', 9000);
      hs.gain.value = -6;
      const hg = ctx.createGain();
      hg.gain.value = 0.5;
      hiss.connect(bp).connect(hs).connect(hg).connect(g);
      return { level: 0.45 };
    },
  };

  api.loopStart = (name, x) => {
    const l = loopNode(name, builders[name]);
    if (!l) return;
    if (!l.on) {
      l.on = true;
      l.g.gain.cancelScheduledValues(ctx.currentTime);
      l.g.gain.setTargetAtTime(l.parts.level, ctx.currentTime, 0.03);
      if (name === 'saw' && l.parts.eng) l.parts.eng.frequency.setTargetAtTime(118, ctx.currentTime, 0.12);
      if (name === 'saw' && l.parts.rate) l.parts.rate.setTargetAtTime(1, ctx.currentTime, 0.15);
      if (name === 'spray') {
        const d = out(x, 0.1);
        for (let i = 0; i < 3; i++) modes({ t: i * 0.06, base: rand(3200, 4200), ratios: [1, 2.3], decay: 0.05, gain: 0.04, dest: d });
      }
    }
    api.loopMove(name, x);
  };

  api.loopMove = (name, x, intensity = 0) => {
    const l = loops[name];
    if (!l || !l.on) return;
    l.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, (x / width) * 2 - 1)), ctx.currentTime, 0.05);
    if (name === 'saw') {
      l.parts.grind.gain.setTargetAtTime(intensity * (l.parts.rate ? 0.12 : 0.3), ctx.currentTime, 0.04);
      if (l.parts.eng) l.parts.eng.frequency.setTargetAtTime(118 - intensity * 22, ctx.currentTime, 0.08);
      if (l.parts.rate) {
        l.parts.rate.setTargetAtTime(1 - intensity * 0.14, ctx.currentTime, 0.08);
        l.parts.lp.frequency.setTargetAtTime(9000 - intensity * 4500, ctx.currentTime, 0.08);
      }
    }
  };

  api.loopStop = (name) => {
    const l = loops[name];
    if (!l || !l.on) return;
    l.on = false;
    l.g.gain.cancelScheduledValues(ctx.currentTime);
    l.g.gain.setTargetAtTime(0.0001, ctx.currentTime, name === 'flame' ? 0.12 : 0.05);
    if (name === 'saw') {
      if (l.parts.eng) l.parts.eng.frequency.setTargetAtTime(62, ctx.currentTime, 0.2);
      if (l.parts.rate) l.parts.rate.setTargetAtTime(0.7, ctx.currentTime, 0.2);
      l.parts.grind.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    }
  };

  api.stopAll = () => Object.keys(loops).forEach(api.loopStop);

  function peak() {
    if (!meter) return 0;
    meter.getFloatTimeDomainData(meterBuf);
    let m = 0;
    for (let i = 0; i < meterBuf.length; i++) m = Math.max(m, Math.abs(meterBuf[i]));
    return m;
  }

  return Object.assign(api, { init, resume, setWidth, toggleMute, peak, isMuted: () => muted, loaded: () => Object.keys(samples).length, fellBack: () => [...fellBack] });
})();
