// Low-level WebAudio synthesis helpers: noise, tones, formant voices, reverb.
const NOISE_SECONDS = 4;
const MIN_GAIN = 0.0001;

export class Synth {
  constructor(ctx) {
    this.ctx = ctx;
    this.noiseBuf = {
      white: this.makeNoise('white'),
      pink: this.makeNoise('pink'),
      brown: this.makeNoise('brown'),
    };
    this.shaperCurve = this.makeShaper(6);
    this.impulse = this.makeImpulse(2.2, 2.6);
  }

  makeNoise(type) {
    const { ctx } = this;
    const n = Math.floor(ctx.sampleRate * NOISE_SECONDS);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w;
      else if (type === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    // Crossfade the seam so looped buffers do not click.
    const f = 2000;
    for (let i = 0; i < f; i++) {
      const k = i / f;
      d[i] = d[i] * k + d[n - f + i] * (1 - k);
    }
    return buf;
  }

  makeShaper(amount) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(x * amount);
    }
    return c;
  }

  makeImpulse(seconds, decay) {
    const { ctx } = this;
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return buf;
  }

  noiseSource(type, loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf[type] ?? this.noiseBuf.white;
    s.loop = loop;
    return s;
  }
}

// Per-sound builder. All times are relative to `t`; `p` scales every frequency.
export class Kit {
  constructor(sy, dest, t, o = {}) {
    this.sy = sy;
    this.ctx = sy.ctx;
    this.dest = dest;
    this.t = t;
    this.o = o;
    this.p = (o.pitch ?? 1) * (0.94 + Math.random() * 0.12);
  }

  r(a = 0, b = 1) { return a + Math.random() * (b - a); }

  // Attack/decay gain envelope on a GainNode param.
  env(g, at, a, dur, peak, hold = 0) {
    const t = this.t + at;
    g.cancelScheduledValues(t);
    g.setValueAtTime(MIN_GAIN, t);
    g.linearRampToValueAtTime(Math.max(peak, MIN_GAIN), t + Math.max(a, 0.001));
    if (hold > 0) g.setValueAtTime(Math.max(peak, MIN_GAIN), t + a + hold);
    g.exponentialRampToValueAtTime(MIN_GAIN, t + Math.max(dur, a + hold + 0.01));
  }

  // filters: [[type, freq, q, freqEnd?]]
  chain(src, filters, at, dur) {
    let node = src;
    const t = this.t + at;
    for (const f of filters ?? []) {
      const b = this.ctx.createBiquadFilter();
      b.type = f[0];
      b.frequency.setValueAtTime(f[1] * this.p, t);
      if (f[3]) b.frequency.exponentialRampToValueAtTime(Math.max(20, f[3] * this.p), t + dur);
      b.Q.value = f[2] ?? 1;
      node.connect(b);
      node = b;
    }
    return node;
  }

  noise({ type = 'white', at = 0, dur = 0.1, a = 0.003, gain = 0.5, filters = [], hold = 0, am = null, dest = this.dest } = {}) {
    const src = this.sy.noiseSource(type);
    const t = this.t + at;
    const tail = this.chain(src, filters, at, dur);
    const g = this.ctx.createGain();
    tail.connect(g);
    let out = g;
    if (am) {
      const amp = this.ctx.createGain();
      amp.gain.value = 1 - am[1] * 0.5;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = am[0];
      const lg = this.ctx.createGain();
      lg.gain.value = am[1] * 0.5;
      lfo.connect(lg).connect(amp.gain);
      g.connect(amp);
      out = amp;
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }
    out.connect(dest);
    this.env(g.gain, at, a, dur, gain, hold);
    src.start(t, Math.random() * (NOISE_SECONDS - 1));
    src.stop(t + dur + 0.05);
  }

  // f: [startHz, endHz] exponential sweep, or number.
  tone({ type = 'sine', f = 440, at = 0, dur = 0.15, a = 0.003, gain = 0.4, filters = null, vib = null, hold = 0, dest = this.dest } = {}) {
    const t = this.t + at;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    const f0 = (Array.isArray(f) ? f[0] : f) * this.p;
    osc.frequency.setValueAtTime(f0, t);
    if (Array.isArray(f)) osc.frequency.exponentialRampToValueAtTime(Math.max(10, f[1] * this.p), t + dur);
    if (vib) {
      const l = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      l.frequency.value = vib[0];
      lg.gain.value = vib[1] * this.p;
      l.connect(lg).connect(osc.frequency);
      l.start(t);
      l.stop(t + dur + 0.1);
    }
    const g = this.ctx.createGain();
    (filters ? this.chain(osc, filters, at, dur) : osc).connect(g);
    g.connect(dest);
    this.env(g.gain, at, a, dur, gain, hold);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Formant voice. f: [[time, hz], ...]; formants: [[hz, q, gain, hzEnd?]]
  voice({
    f, dur = 0.4, wave = 'sawtooth', formants = [[700, 6, 1]], vib = null, noise = 0, gain = 0.5,
    a = 0.02, hold = 0, at = 0, am = null, dist = false, lowpass = 5000, dest = this.dest,
  }) {
    const ctx = this.ctx, t = this.t + at;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(f[0][1] * this.p, t);
    for (let i = 1; i < f.length; i++) osc.frequency.linearRampToValueAtTime(f[i][1] * this.p, t + f[i][0]);
    if (vib) {
      const l = ctx.createOscillator();
      const lg = ctx.createGain();
      l.frequency.value = vib[0];
      lg.gain.value = vib[1] * this.p;
      l.connect(lg).connect(osc.frequency);
      l.start(t);
      l.stop(t + dur + 0.1);
    }
    const src = ctx.createGain();
    osc.connect(src);
    let nz = null;
    if (noise > 0) {
      nz = this.sy.noiseSource('white');
      const ng = ctx.createGain();
      ng.gain.value = noise;
      nz.connect(ng);
      ng.connect(src);
      nz.start(t, Math.random() * 2);
      nz.stop(t + dur + 0.05);
    }
    const mix = ctx.createGain();
    for (const fm of formants) {
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.setValueAtTime(fm[0] * this.p, t);
      if (fm[3]) b.frequency.linearRampToValueAtTime(fm[3] * this.p, t + dur);
      b.Q.value = fm[1];
      const fg = ctx.createGain();
      fg.gain.value = fm[2] * 2.2;
      src.connect(b);
      b.connect(fg);
      fg.connect(mix);
    }
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lowpass;
    mix.connect(lp);
    let tail = lp;
    if (dist) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.sy.shaperCurve;
      tail.connect(ws);
      tail = ws;
    }
    const g = ctx.createGain();
    tail.connect(g);
    let out = g;
    if (am) {
      const amp = ctx.createGain();
      amp.gain.value = 1 - am[1] * 0.5;
      const l = ctx.createOscillator();
      const lg = ctx.createGain();
      l.frequency.value = am[0];
      lg.gain.value = am[1] * 0.5;
      l.connect(lg).connect(amp.gain);
      g.connect(amp);
      out = amp;
      l.start(t);
      l.stop(t + dur + 0.1);
    }
    out.connect(dest);
    this.env(g.gain, at, a, dur, gain, hold);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Short filtered click, used for rattles and ticks.
  click({ at = 0, f = 3000, q = 4, gain = 0.4, dur = 0.02 } = {}) {
    this.noise({ at, dur, a: 0.001, gain, filters: [['bandpass', f, q]] });
  }
}
