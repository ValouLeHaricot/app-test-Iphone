// Sons synthétisés (aucun fichier audio) : ambiance, coups, parades, cris.
let ctx = null;
let master = null;
let noise = null;
let ambience = [];
let muted = false;

export const sfx = {
  init() {
    if (ctx) return ctx.resume?.();
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.drone('crypt');
    } catch {
      ctx = null;
    }
  },
  setMuted(m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.8;
  },
  suspend(on) {
    if (!ctx) return;
    on ? ctx.suspend() : ctx.resume();
  },
  /** Bourdon d’ambiance, différent au camp et dans le donjon. */
  drone(kind) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const n of ambience) {
      n.g.gain.setTargetAtTime(0, now, 0.6);
      n.src.stop(now + 3);
    }
    ambience = [];
    const notes = kind === 'camp' ? [[55, 0.03], [82.4, 0.015], [110, 0.008]] : kind === 'boss' ? [[41, 0.06], [43.6, 0.05], [61.7, 0.03], [82, 0.015]] : [[46, 0.05], [46.4, 0.05], [69.3, 0.022], [92, 0.012]];
    for (const [f, v] of notes) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = kind === 'camp' ? 160 : 210;
      g.gain.value = 0;
      g.gain.setTargetAtTime(v, now, 1.2);
      o.connect(lp).connect(g).connect(master);
      o.start();
      ambience.push({ src: o, g });
    }
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = kind === 'camp' ? 'lowpass' : 'bandpass';
    bp.frequency.value = kind === 'camp' ? 900 : 330;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(kind === 'camp' ? 0.03 : 0.018, now, 1.2);
    src.connect(bp).connect(g).connect(master);
    src.start();
    ambience.push({ src, g });
  },
  n(dur, f0, f1, vol, type = 'bandpass', q = 1) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random());
    s.stop(t + dur);
  },
  o(dur, f0, f1, vol, type = 'sine', delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur);
  },
  whoosh() {
    this.n(0.28, 500, 2600, 0.3);
  },
  hit(s = 1) {
    this.o(0.28, 150, 42, 0.8 * s);
    this.n(0.16, 1800, 260, 0.65 * s, 'lowpass');
    this.n(0.3, 700, 150, 0.3 * s);
  },
  clang(s = 1) {
    for (const f of [523, 811, 1370, 2190, 3310]) this.o(0.5 + Math.random() * 0.4, f * 1.01, f, 0.1 * s, 'triangle');
    this.n(0.06, 5200, 3000, 0.4 * s, 'highpass');
  },
  growl(pitch = 1) {
    this.o(0.7, 95 * pitch, 52 * pitch, 0.22, 'sawtooth');
    this.n(0.6, 420 * pitch, 170 * pitch, 0.35, 'bandpass', 3);
  },
  scream(pitch = 1) {
    if (!ctx) return;
    for (const [f, v] of [[310, 0.16], [467, 0.1], [233, 0.14]]) this.o(1.1, f * 1.5 * pitch, f * 0.7 * pitch, v, 'sawtooth');
    this.n(1.2, 2400 * pitch, 700 * pitch, 0.5, 'bandpass', 2.5);
    this.n(1, 900, 400, 0.35);
  },
  rattle() {
    for (let i = 0; i < 6; i++) this.n(0.05, 2500, 1500, 0.2, 'bandpass', 4), this.o(0.06, 900 + Math.random() * 600, 600, 0.05, 'square', i * 0.06);
  },
  perfect() {
    this.o(0.9, 1244, 1240, 0.13);
    this.o(1.1, 1866, 1860, 0.07);
  },
  step() {
    this.n(0.07, 320, 120, 0.16, 'lowpass');
  },
  heart() {
    this.o(0.25, 62, 38, 0.6);
  },
  miss() {
    this.n(0.08, 300, 200, 0.2);
  },
  chest() {
    this.n(0.5, 200, 90, 0.4, 'lowpass');
    this.o(0.6, 660, 640, 0.08, 'triangle', 0.25);
    this.o(0.8, 990, 980, 0.06, 'triangle', 0.4);
    this.o(1.2, 1320, 1310, 0.05, 'triangle', 0.55);
  },
  coin() {
    this.o(0.18, 1900, 1850, 0.06, 'triangle');
    this.o(0.25, 2850, 2800, 0.04, 'triangle', 0.06);
  },
  forge() {
    this.clang(1.2);
    this.o(0.4, 120, 60, 0.4);
  },
  holy() {
    for (const [f, d] of [[440, 0], [554, 0.12], [659, 0.24], [880, 0.36]]) this.o(1.4, f, f, 0.05, 'sine', d);
  },
  ui() {
    this.o(0.06, 900, 700, 0.05, 'triangle');
  },
};
