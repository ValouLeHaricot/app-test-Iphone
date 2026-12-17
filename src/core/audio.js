// Sons synthétisés (aucun fichier audio). Tout passe par un écho de donjon
// (réverbération générée) ; chaque créature a sa voix et sa matière (chair,
// os, métal) ; chaque étage a son ambiance ; des tambours battent en combat.
let ctx = null;
let master = null;
let dry = null;
let wet = null;
let verb = null;
let noise = null;
let ambience = [];
let timers = [];
let drums = null;
let muted = false;
const rnd = (a, b) => a + Math.random() * (b - a);

/** Réponse impulsionnelle d’une salle de pierre : bruit qui décroît, plus sourd avec le temps. */
function makeImpulse(seconds, decay, dark) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const k = dark * t;
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
      d[i] = lp * Math.pow(1 - t, decay) * (i < rate * 0.012 ? i / (rate * 0.012) : 1);
    }
  }
  return buf;
}

const VOICES = {
  ghoul: { f: 1.25, hiss: 1, q: 4 },
  skeleton: { f: 1.6, hiss: 0.4, q: 6, rattle: true },
  jailer: { f: 0.7, hiss: 0.5, q: 3 },
  king: { f: 0.55, hiss: 0.6, q: 2.5, choir: true },
};

export const sfx = {
  mat: 'flesh',
  voice: 'ghoul',
  init() {
    if (ctx) return ctx.resume?.();
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      dry = ctx.createGain();
      dry.connect(master);
      verb = ctx.createConvolver();
      verb.buffer = makeImpulse(2.6, 2.4, 0.55);
      wet = ctx.createGain();
      wet.gain.value = 0.32;
      verb.connect(wet).connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
  },
  setMuted(m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.85;
  },
  suspend(on) {
    if (!ctx) return;
    on ? ctx.suspend() : ctx.resume();
  },
  /** Sortie : un peu de son direct, un peu d’écho. */
  out(node, send = 1) {
    node.connect(dry);
    if (send > 0) {
      const g = ctx.createGain();
      g.gain.value = send;
      node.connect(g).connect(verb);
    }
  },
  n(dur, f0, f1, vol, type = 'bandpass', q = 1, delay = 0, send = 1) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
    s.connect(f).connect(g);
    this.out(g, send);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  },
  o(dur, f0, f1, vol, type = 'sine', delay = 0, send = 1) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(8e-4, t + dur);
    o.connect(g);
    this.out(g, send);
    o.start(t);
    o.stop(t + dur + 0.05);
  },

  // ————— Ambiances —————
  /** Ambiance d’un lieu : camp, crypt, prison, throne (ou boss). */
  drone(kind) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const n of ambience) {
      n.g.gain.setTargetAtTime(0, now, 0.5);
      n.src.stop(now + 3);
    }
    ambience = [];
    timers.forEach(clearInterval);
    timers = [];
    if (kind === 'boss') kind = 'throne';
    wet.gain.setTargetAtTime(kind === 'camp' ? 0.12 : kind === 'throne' ? 0.42 : 0.32, now, 0.5);
    const pad = (f, v, type = 'sawtooth', cut = 200, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cut;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(v, now, 1.5);
      o.connect(lp).connect(g);
      this.out(g, 0.5);
      o.start();
      ambience.push({ src: o, g });
      return lp;
    };
    const wind = (vol, f, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lg = ctx.createGain();
      lg.gain.value = f * 0.4;
      lfo.connect(lg).connect(bp.frequency);
      lfo.start();
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(vol, now, 1.5);
      src.connect(bp).connect(g);
      this.out(g, 0.3);
      src.start();
      ambience.push({ src, g }, { src: lfo, g: lg });
    };
    const every = (ms, fn) => timers.push(setInterval(() => !muted && fn(), ms));
    if (kind === 'camp') {
      pad(55, 0.025, 'sawtooth', 150);
      wind(0.03, 500);
      // Feu qui crépite.
      every(90, () => Math.random() < 0.35 && this.n(rnd(0.01, 0.04), rnd(1500, 5000), 800, rnd(0.02, 0.08), 'highpass', 1, 0, 0.1));
      every(2500, () => Math.random() < 0.3 && this.n(0.5, 300, 120, 0.05, 'lowpass', 1, 0, 0.1));
    } else if (kind === 'crypt') {
      pad(46, 0.045);
      pad(46.4, 0.04);
      pad(69.3, 0.018);
      wind(0.03, 330);
      // Gouttes d’eau qui résonnent.
      every(700, () => Math.random() < 0.3 && this.o(rnd(0.05, 0.09), rnd(1200, 2200), rnd(600, 900), rnd(0.02, 0.05), 'sine', 0, 1.6));
    } else if (kind === 'prison') {
      pad(41, 0.04);
      pad(61.5, 0.025, 'square', 140);
      wind(0.025, 260, 1.2);
      // Chaînes et grincements au loin.
      every(1800, () => Math.random() < 0.35 && this.chains(0.04));
      every(3100, () => Math.random() < 0.25 && this.o(rnd(0.8, 1.4), rnd(300, 420), rnd(240, 300), 0.012, 'sawtooth', 0, 1.8));
    } else if (kind === 'throne') {
      pad(41, 0.05);
      pad(43.6, 0.04);
      pad(61.7, 0.025);
      // Chœur lointain : voyelles sur des dents de scie désaccordées.
      for (const [f, d] of [[164.8, -8], [196, 6], [246.9, -4]]) {
        const lp = pad(f, 0.012, 'sawtooth', 900, d);
        lp.type = 'bandpass';
        lp.Q.value = 4;
      }
      wind(0.02, 400);
    }
  },

  /** Tambours de combat (battement lent, plus rapide quand la vie est basse). */
  combatDrums(on, fast = false) {
    if (!ctx) return;
    if (drums) clearInterval(drums);
    drums = null;
    if (!on) return;
    let beat = 0;
    drums = setInterval(() => {
      if (muted) return;
      const b = beat++ % 8;
      if (b === 0 || b === 3 || b === 6) this.o(0.5, 70, 40, b === 0 ? 0.32 : 0.2, 'sine', 0, 0.6);
      if (b === 0 || b === 6) this.n(0.2, 200, 80, 0.12, 'lowpass', 1, 0, 0.6);
      if (b === 4) this.n(0.08, 900, 500, 0.05, 'bandpass', 2, 0, 0.8);
    }, fast ? 230 : 300);
  },

  // ————— Bruitages —————
  whoosh(heavy = false) {
    this.n(heavy ? 0.36 : 0.26, rnd(400, 600), rnd(2200, 3000), heavy ? 0.34 : 0.26, 'bandpass', 1.4, 0, 0.3);
    this.n(0.18, 2000, 6000, 0.05, 'highpass', 1, 0.05, 0.2);
  },
  /** Impact d’une arme sur la créature, selon sa matière. */
  hit(s = 1) {
    const m = this.mat;
    this.o(0.26, 140, 40, 0.75 * s, 'sine', 0, 0.5);
    if (m === 'flesh') {
      this.n(0.14, 1600, 200, 0.6 * s, 'lowpass');
      this.n(0.22, 700, 160, 0.35 * s, 'bandpass', 2);
      this.n(0.25, 400, 150, 0.15 * s, 'bandpass', 4, 0.03); // giclée
    } else if (m === 'bone') {
      this.n(0.05, 3200, 1800, 0.5 * s, 'bandpass', 3);
      this.n(0.08, 2000, 900, 0.35 * s, 'bandpass', 5, 0.03);
      this.n(0.12, 900, 300, 0.25 * s, 'lowpass');
    } else {
      this.n(0.12, 1800, 300, 0.4 * s, 'lowpass');
      for (const f of [420, 690, 1130]) this.o(0.3, f * rnd(0.98, 1.03), f * 0.97, 0.05 * s, 'triangle');
    }
  },
  clang(s = 1) {
    const base = rnd(0.95, 1.06);
    for (const f of [523, 811, 1370, 2190, 3310]) this.o(0.5 + Math.random() * 0.5, f * base * 1.01, f * base, 0.09 * s, 'triangle', 0, 1.2);
    this.n(0.06, 5200, 3000, 0.4 * s, 'highpass');
  },
  /** Grognement selon la voix de la créature. */
  growl(pitch = 1) {
    const v = VOICES[this.voice] ?? VOICES.ghoul;
    const p = pitch * v.f;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(95 * p, t);
    o.frequency.exponentialRampToValueAtTime(55 * p, t + 0.7);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 28;
    const lg = ctx.createGain();
    lg.gain.value = 18 * p;
    lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500 * p;
    f.Q.value = v.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.06);
    g.gain.exponentialRampToValueAtTime(8e-4, t + 0.75);
    o.connect(f).connect(g);
    this.out(g, 0.8);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.8);
    lfo.stop(t + 0.8);
    this.n(0.6, 420 * p, 170 * p, 0.3 * v.hiss, 'bandpass', 3);
    if (v.rattle) this.rattle(0.5);
  },
  scream(pitch = 1) {
    if (!ctx) return;
    const v = VOICES[this.voice] ?? VOICES.ghoul;
    const p = pitch * v.f;
    for (const [f, vol] of [[310, 0.14], [467, 0.08], [233, 0.12]]) this.o(1.1, f * 1.5 * p, f * 0.7 * p, vol, 'sawtooth', 0, 1.2);
    this.n(1.2, 2400 * p, 700 * p, 0.45 * v.hiss, 'bandpass', 2.5);
    this.n(1, 900, 400, 0.3);
    if (v.choir) for (const f of [110, 138.6, 164.8]) this.o(2, f, f * 0.98, 0.06, 'sawtooth', 0.1, 1.5);
    if (v.rattle) this.rattle(1);
  },
  rattle(s = 1) {
    for (let i = 0; i < 7; i++) this.n(0.04, rnd(2200, 3200), 1500, 0.18 * s, 'bandpass', 5, i * rnd(0.04, 0.07), 0.6);
  },
  chains(s = 0.1) {
    for (let i = 0; i < 5; i++) this.o(0.12, rnd(2500, 4200), rnd(2000, 3000), s, 'triangle', i * rnd(0.05, 0.1), 1.5);
  },
  perfect() {
    this.o(0.9, 1244, 1240, 0.12, 'sine', 0, 1.2);
    this.o(1.1, 1866, 1860, 0.06, 'sine', 0, 1.2);
  },
  /** Pas sur la pierre, avec cliquetis d’armure en courant. */
  step(run = false) {
    this.o(0.06, rnd(90, 120), 50, 0.12, 'sine', 0, 0.3);
    this.n(0.06, rnd(500, 800), 150, run ? 0.14 : 0.1, 'lowpass', 1, 0, 0.3);
    if (run && Math.random() < 0.6) this.n(0.03, rnd(4000, 6000), 3000, 0.035, 'bandpass', 6, 0.02, 0.3);
  },
  heart() {
    this.o(0.22, 62, 38, 0.55, 'sine', 0, 0.2);
    this.o(0.2, 58, 36, 0.4, 'sine', 0.22, 0.2);
  },
  miss() {
    this.n(0.1, 300, 200, 0.2);
  },
  /** Porte de pierre qui racle en entrant dans une salle. */
  door() {
    this.n(0.9, 180, 90, 0.18, 'lowpass', 1, 0, 0.8);
    this.o(0.9, 55, 40, 0.12, 'sawtooth', 0, 0.8);
  },
  chest() {
    this.o(0.5, 300, 220, 0.05, 'sawtooth', 0, 0.8); // grincement
    this.n(0.5, 200, 90, 0.35, 'lowpass');
    this.o(0.6, 660, 640, 0.07, 'triangle', 0.25);
    this.o(0.8, 990, 980, 0.05, 'triangle', 0.4);
    this.o(1.2, 1320, 1310, 0.045, 'triangle', 0.55);
  },
  coin() {
    for (let i = 0; i < 3; i++) this.o(0.2, rnd(1800, 2600), 1800, 0.05, 'triangle', i * 0.07, 0.6);
  },
  forge() {
    this.clang(1.2);
    this.o(0.4, 120, 60, 0.4);
    this.n(0.8, 3000, 800, 0.08, 'highpass', 1, 0.1); // vapeur
  },
  holy() {
    for (const [f, d] of [[440, 0], [554, 0.12], [659, 0.24], [880, 0.36]]) this.o(1.4, f, f, 0.05, 'sine', d, 1.5);
  },
  death() {
    this.o(2.5, 80, 30, 0.4, 'sine', 0, 1.5);
    for (const f of [220, 261.6, 311]) this.o(3, f, f * 0.97, 0.04, 'triangle', 0.3, 2);
  },
  victory() {
    for (const [f, d] of [[293.7, 0], [370, 0.2], [440, 0.4], [587.3, 0.7]]) this.o(1.8, f, f, 0.07, 'triangle', d, 1.5);
  },
  ui() {
    this.o(0.06, 900, 700, 0.05, 'triangle', 0, 0);
  },
};
