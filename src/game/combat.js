// Le combat au tour par tour, repris du prototype validé et généralisé :
// tu choisis une action, puis tu suis une suite de gestes au bon moment.
import * as THREE from 'three';
import { clamp, lerp, smooth, wait } from '../core/util.js';
import { sfx } from '../core/audio.js';
import { ENEMY_ATTACKS, HERO_MOVES, SKILLS, GESTURES } from './data.js';
import { judge, heroHitDamage, damageTaken } from './rules.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Gestes du héros : animation et instants clés (armé, recul, impact, fin). */
const MOVES = {
  tap: { c: 'thrust', w: 0.5, r: 0.64, h: 0.8, e: 1.02 },
  left: { c: 'attack', w: 0.18, r: 0.4, h: 0.6, e: 0.8 },
  right: { c: 'slashr', w: 0.92, r: 1.12, h: 1.4, e: 1.62 },
  up: { c: 'upper', w: 0.72, r: 0.96, h: 1.12, e: 1.22 },
  down: { c: 'finish', w: 0.55, r: 0.76, h: 1.05, e: 1.2, ground: true },
};
const FINISHER = { c: 'finish', w: 0.2, r: 0.74, h: 1.05, e: 1.75 };
const RECOIL = { tap: [-0.9, 0, 0], left: [-0.3, 1.5, 0.5], right: [-0.3, -1.5, -0.5], up: [-1.6, 0, 0], down: [1.5, 0, 0] };

/** Plans de caméra (relatifs au centre du combat). [pos x,y,z, cible x,y,z, fov] */
const SHOTS = {
  wide: [0.6, 2.25, 5.6, -0.14, 0.3, -0.6, 48],
  push: [1.15, 1.75, 4.3, 0.12, 0.45, -1, 46],
  foe: [0.7, 2.05, 5.3, -0.3, 0.4, -0.2, 48],
  final: [2.5, 1.2, 3.2, 0.42, 0.8, -0.8, 50],
  scream: [0.3, 1.45, 2.1, 0.55, 0.95, -1.4, 42],
  dead: [1.6, 2.4, 4.2, 0.1, 0.1, -0.6, 44],
  win: [2.5, 2.7, 2.3, 0.85, -0.1, -1.9, 50],
};

function setClipPhase(action, m, t, total, split = 0.6) {
  const r = total * split;
  action.time = t < r ? lerp(m.w, m.r, smooth(t / r)) : lerp(m.r, m.h, Math.pow(clamp((t - r) / (total - r)), 1.6));
}

export class Combat {
  /**
   * @param ctx { engine, fx, ui, hero, foe, def, stats, skills, hp, onEnd, rng, auto }
   */
  constructor(ctx) {
    Object.assign(this, ctx);
    // Un combat oppose le héros à 1, 2 ou 3 créatures.
    const foes = ctx.foes ?? [{ ch: ctx.foe, def: ctx.def }];
    this.list = foes.map((f) => ({ ch: f.ch, def: f.def, ehp: f.def.maxHp, emax: f.def.maxHp, poison: 0, burn: 0, stun: false, phase2: false, lastFoe: '', dead: false, g: f.ch.root.position.clone().setY(0) }));
    this.cur = 0;
    this.foe = this.list[0].ch;
    this.def = this.list[0].def;
    const d = this.def;
    this.s = {
      hp: ctx.hp,
      max: ctx.stats.maxHp,
      ehp: d.maxHp,
      emax: d.maxHp,
      breath: Math.min(4, ctx.stats.breath),
      guard: false,
      perf: 0,
      turn: 0,
      lastFoe: '',
      lateT: 0,
      poison: 0,
      burn: 0,
      stun: false,
      empowered: false,
      phase2: false,
    };
    this.cue = null;
    this.co = null;
    this.mode = 'intro';
    this.slow = 0;
    this.timeScale = 1;
    this.dir = V();
    const sizeOf = (def) => (def.boss ? 1.3 : def.id === 'jailer' ? 1.18 : 1);
    this.size = sizeOf(d);
    this.zoom = this.list.length > 1 ? 1.25 : 1;
    // Centre du combat : la créature principale est au fond, le héros devant.
    this.c = this.foe.root.position.clone().sub(V(0.5, 0, -1.2).multiplyScalar(this.size));
    this.c.y = 0;
    this.h = V(-0.5, 0, 0.95).multiplyScalar(this.size).add(this.c);
    this.list[0].g = V(0.5, 0, -1.2).multiplyScalar(this.size).add(this.c);
    this.g = this.list[0].g;
    this.off = V();
    this.offT = V();
    // Marque au sol sous la créature visée (combat de groupe).
    this.marker = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: ctx.glow, color: new THREE.Color(1.4, 0.12, 0.05), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.04;
    this.engine.scene.add(this.marker);
    this.voice(this.def);
    this.ui.bindCombat(this);
  }

  // ————— Groupe —————
  static FIELDS = ['ehp', 'emax', 'poison', 'burn', 'stun', 'phase2', 'lastFoe'];
  /** Change la créature « courante » (visée par le héros ou qui attaque). */
  bind(i) {
    const s = this.s;
    const a = this.list[this.cur];
    for (const k of Combat.FIELDS) a[k] = s[k];
    const b = this.list[i];
    for (const k of Combat.FIELDS) s[k] = b[k];
    this.cur = i;
    this.voice(b.def);
    this.foe = b.ch;
    this.def = b.def;
    this.g = b.g;
    this.size = b.def.boss ? 1.3 : b.def.id === 'jailer' ? 1.18 : 1;
  }
  voice(def) {
    sfx.voice = def.id;
    sfx.mat = def.id === 'ghoul' ? 'flesh' : def.id === 'skeleton' ? 'bone' : 'metal';
  }
  alive() {
    return this.list.map((f, i) => i).filter((i) => (i === this.cur ? this.s.ehp > 0 : !this.list[i].dead && this.list[i].ehp > 0));
  }
  markDead() {
    this.list[this.cur].dead = true;
  }
  /** Le joueur touche une créature pour la viser (pendant le choix d’action). */
  setTarget(i) {
    if (this.mode !== 'choose' || i === this.cur || !this.alive().includes(i)) return false;
    this.bind(i);
    this.bars();
    sfx.ui?.();
    return true;
  }

  // ————— Outils —————
  shot(name, speed = 2.6) {
    const t = SHOTS[name];
    const k = this.size;
    const z = name === 'final' || name === 'scream' ? 1 : this.zoom;
    const p = V(t[0], t[1], t[2]).multiplyScalar(k * z).add(this.c);
    const l = V(t[3], t[4] * (k > 1 ? 1.15 : 1), t[5]).multiplyScalar(k).add(this.c);
    this.engine.shot(p, l, t[6], speed);
  }
  setCue(T, kind, g, who, bone, on) {
    this.cue = { T, t: 0, kind, g, who, bone, on, res: null };
    this.ui.ring(this.cue);
  }
  /** Appelé par les entrées : un geste du joueur. */
  gesture(g, nowMs, lag = 0) {
    const c = this.cue;
    if (!c || c.res) return false;
    const t = c.t + clamp((nowMs - this.frameMs) / 1000, -0.05, 0.05) * this.timeScale - lag;
    if (t < c.T - 0.36) return false;
    const ok = g === c.g;
    const kind = c.kind;
    c.res = judge(ok, t - c.T, kind, this.stats.focus);
    c.why = !ok ? 'Mauvais geste' : t < c.T ? 'Trop tôt' : 'Trop tard';
    this.ui.ringResult(c.res);
    c.on?.(c.res, g);
    if (c.res === 'miss') sfx.miss();
    return true;
  }
  closeCue() {
    const res = this.cue?.res || 'miss';
    const why = this.cue?.res ? this.cue.why : 'Trop tard';
    this.cue = null;
    this.ui.ring(null);
    this.ui.seqMark(res);
    return [res, why];
  }
  *run(ch, to, dur, clip, face) {
    const from = ch.root.position.clone();
    const r0 = ch.root.rotation.y;
    const dist = from.distanceTo(to);
    let dr = face == null ? 0 : ((face - r0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (dr < -Math.PI) dr += Math.PI * 2;
    ch.play(clip, 0.12);
    let t = 0;
    while (t < dur) {
      t += yield;
      if (ch.act[clip] && ch.nat[clip]) ch.act[clip].timeScale = dist / dur / ch.nat[clip];
      ch.root.position.lerpVectors(from, to, clamp(t / dur));
      ch.root.rotation.y = r0 + dr * smooth((t / dur) * 1.6);
    }
  }
  *hop(ch, to, dur, height, clip, at) {
    const from = ch.root.position.clone();
    if (clip) ch.play(clip, 0.1, at);
    sfx.step();
    ch.squash = 0.5;
    let t = 0;
    while (t < dur) {
      t += yield;
      const k = clamp(t / dur);
      ch.root.position.lerpVectors(from, to, 1 - Math.pow(1 - k, 1.7));
      ch.root.position.y = Math.sin(k * Math.PI) * height;
    }
    ch.root.position.y = 0;
    ch.imp(0.9, 0, 0);
    sfx.step();
    this.fx.dust(ch.root.position);
  }
  /** Point de contact des lames lors d'une parade. */
  contact(fallback) {
    const w = this.hero.weapon?.mid;
    return w ? w.getWorldPosition(new THREE.Vector3()) : fallback;
  }
  impact(pos, result, heavy, dir, finisher) {
    const k = finisher ? 2 : result === 'perfect' ? 1.4 : result === 'good' ? 1 : 0.5;
    sfx.hit(heavy ? 1.2 : 0.9);
    if (finisher) {
      this.slow = 0.5;
      sfx.boom(0.5);
      sfx.o(0.9, 70, 26, 0.9);
    } else if (result === 'perfect') {
      sfx.perfect();
      this.slow = 0.13;
    } else this.slow = 0.05;
    this.fx.hit(pos, sfx.mat, k, dir);
    if (sfx.mat === 'metal') sfx.clang(0.35 + 0.15 * k);
    this.engine.shake = (heavy ? 0.15 : 0.1) * k;
    this.engine.flash = Math.min(1.5, k);
  }
  bars() {
    const low = this.s.hp > 0 && this.s.hp <= this.s.max * 0.3;
    if (low !== this.lowDrums && this.mode !== 'end') {
      this.lowDrums = low;
      sfx.combatDrums(true, low);
    }
    const n = this.alive().length;
    this.ui.combatBars(this.s, n > 1 ? { ...this.def, name: `${this.def.name} (+${n - 1})` } : this.def, this.skills);
  }

  // ————— Déroulé —————
  start() {
    this.co = this.intro();
    this.co.next();
  }

  update(dt) {
    this.frameMs = performance.now();
    if (this.slow > 0) {
      this.slow -= dt;
      this.timeScale = this.slow > 0.12 ? 0.18 : 0.12;
    } else this.timeScale = Math.min(1, this.timeScale + dt * 6);
    const sdt = dt * this.timeScale;
    if (this.co && this.mode !== 'choose' && this.mode !== 'end') {
      const r = this.co.next(sdt);
      if (r.done) this.co = null;
    }
    if (this.cue) this.ui.ringFollow(this.cue, this.cue.who.pos(this.cue.bone));
    const showMark = this.list.length > 1 && this.mode === 'choose';
    this.marker.material.opacity += ((showMark ? 0.8 : 0) - this.marker.material.opacity) * Math.min(1, dt * 8);
    this.marker.position.x = this.foe.root.position.x;
    this.marker.position.z = this.foe.root.position.z;
    this.marker.scale.setScalar(this.size * (1 + Math.sin(performance.now() / 250) * 0.06));
    // Jeu automatique (tests) : geste parfait au bon moment.
    if (this.auto && this.cue && !this.cue.res && this.cue.t >= this.cue.T + (this.auto.offset ?? 0)) {
      const g = this.auto.wrong ? GESTURES.find((x) => x !== this.cue.g) : this.cue.g;
      this.gesture(g, this.frameMs);
    }
    return sdt;
  }

  *intro() {
    this.mode = 'battle';
    const d = this.def;
    this.foe.lean = d.lean ?? 0;
    this.gr = Math.atan2(this.h.x - this.g.x, this.h.z - this.g.z) + 0.3;
    const face = Math.atan2(this.g.x - this.h.x, this.g.z - this.h.z);
    this.shot('wide');
    const dur = Math.max(0.35, this.hero.root.position.distanceTo(this.h) / 2.6);
    this.foe.root.rotation.y = this.gr;
    for (const f of this.list.slice(1)) f.ch.root.rotation.y = Math.atan2(this.h.x - f.g.x, this.h.z - f.g.z);
    yield* this.run(this.hero, this.h, dur, 'run', face);
    this.hero.play('idle', 0.2);
    this.shot('scream', 4.5);
    const cry = this.foe.has('scream') ? 'scream' : 'hit';
    this.foe.play(cry, 0.15, cry === 'scream' ? (d.id === 'ghoul' ? 0.35 : 0.2) : 0);
    if (this.foe.act[cry]) this.foe.act[cry].timeScale = 1.25;
    for (const f of this.list.slice(1)) f.ch.play(f.ch.has('scream') ? 'scream' : 'idle', 0.2, 0.3);
    yield* wait(0.35);
    if (d.id === 'skeleton') sfx.rattle();
    else sfx.scream(d.boss ? 0.6 : d.id === 'jailer' ? 0.75 : 1);
    this.engine.shake = 0.07;
    this.ui.msg(this.list.length > 1 ? `${this.list.length} ennemis !` : d.cry, 'foe', 1.4);
    let t = 0;
    const len = d.boss ? 1.9 : 1.1;
    while (t < len) {
      t += yield;
      if (t < 0.8) this.engine.shake = Math.max(this.engine.shake, d.boss ? 0.06 : 0.035);
    }
    for (const f of this.list) f.ch.play('idle', 0.3);
    this.shot('wide', 3.2);
    this.ui.showCombatHud(true);
    if (this.list.length > 1) this.ui.toast('Touche une créature pour la viser', 2.4);
    this.bars();
    yield* wait(0.55);
    this.choose();
  }

  choose() {
    this.s.guard = false;
    this.s.turn++;
    this.bars();
    this.ui.seq(null);
    this.shot('wide');
    this.mode = 'choose';
    const acts = [
      { id: 'light', name: 'Frapper', sub: `${2 + (this.skills.double ?? 0)} gestes, +1 souffle` },
      { id: 'heavy', name: 'Coup lourd', sub: '3 gestes, −2 souffles', cost: 2 },
      { id: 'guard', name: 'Garde', sub: 'Soigne, dégâts ÷ 2' },
    ];
    for (const id of ['tourbillon', 'sang', 'bouclier'])
      if (this.skills[id]) acts.push({ id, name: SKILLS[id].name, sub: `${SKILLS[id].cost} souffle${SKILLS[id].cost > 1 ? 's' : ''}`, cost: SKILLS[id].cost, skill: true });
    this.ui.actions(acts, this.s.breath, (id) => this.act(id));
    if (this.auto) {
      const pick = this.auto.pick?.(acts, this.s) ?? (this.s.breath >= 2 && this.s.turn % 2 === 0 ? 'heavy' : 'light');
      setTimeout(() => this.act(pick), 0);
    }
  }

  act(id) {
    if (this.mode !== 'choose') return;
    const cost = id === 'heavy' ? 2 : SKILLS[id]?.cost ?? 0;
    if (this.s.breath < cost) return;
    this.ui.actions(null);
    this.mode = 'battle';
    this.co = id === 'guard' ? this.guard() : this.attack(id);
    this.co.next();
  }

  *guard() {
    const s = this.s;
    s.guard = true;
    s.breath = Math.min(4, s.breath + 1);
    const heal = 8 + Math.round(this.stats.maxHp * 0.03);
    s.hp = Math.min(s.max, s.hp + heal);
    this.ui.num(this.hero.pos('Head'), '+' + heal, 'heal');
    this.bars();
    this.hero.play('block', 0.2, 0);
    this.hero.imp(0.8, 0, 0);
    this.ui.msg('En garde', '', 0.9);
    yield* wait(0.8);
    yield* this.foeTurn();
  }

  *attack(kind) {
    const s = this.s;
    const sk = this.skills;
    let n = 2 + (sk.double ?? 0);
    let gapMul = 1;
    let dmgBase = HERO_MOVES.light.dmg;
    let heavy = false;
    if (kind === 'heavy') (n = 3), (heavy = true), (dmgBase = HERO_MOVES.heavy.dmg);
    if (kind === 'tourbillon') (n = 4), (gapMul = 0.72), (dmgBase = 9 * (1 + 0.4 * sk.tourbillon));
    if (kind === 'sang') (n = 3), (dmgBase = 10);
    if (kind === 'bouclier') (n = 1), (dmgBase = 6 + (sk.bouclier > 1 ? 15 : 0));
    const seq = [];
    while (seq.length < n) {
      const g = GESTURES[Math.floor(this.rng.next() * GESTURES.length)];
      if (kind === 'bouclier') {
        seq.push('tap');
        break;
      }
      if (g !== seq.at(-1) && !(seq.length === 0 && s.turn === 1 && g !== 'tap')) seq.push(g);
    }
    if (kind === 'light') s.breath = Math.min(4, s.breath + 1);
    else if (kind === 'heavy') s.breath -= 2;
    else s.breath -= SKILLS[kind].cost;
    this.bars();
    this.ui.seq(seq, false);
    if (s.turn === 1) this.ui.msg('Suis la suite : touche, puis glisse', '', 1.8);
    this.shot('push', 2);
    this.dir.subVectors(this.g, this.h).setY(0).normalize();
    const reach = 1.28 * this.size;
    const spot = this.g.clone().addScaledVector(this.dir, -reach);
    const ease = s.turn === 1 ? 1.25 : 1;
    const results = [];
    let dead = false;
    let dealt = 0;
    const firstT = 1.12 * ease;
    const runT = 0.44;
    const cueKind = heavy ? 'heavy' : kind === 'light' ? 'light' : 'skill';
    this.setCue(firstT, cueKind, seq[0], this.foe, 'Spine02');
    {
      const r = this.run(this.hero, spot, runT, 'run');
      r.next();
      let t = 0;
      while (t < runT) {
        const dt = yield;
        t += dt;
        this.cue.t = t;
        r.next(dt);
      }
      this.hero.root.position.copy(spot);
    }
    for (let i = 0; i < n && !dead; i++) {
      const g = seq[i];
      const m = MOVES[g];
      const a = this.hero.act[m.c];
      const T = i ? (heavy ? 0.6 : 0.74) * ease * gapMul : firstT;
      const start = i ? 0 : runT;
      if (i) this.setCue(T, cueKind, g, this.foe, 'Spine02');
      this.hero.play(m.c, i ? 0.11 : 0.14, m.w);
      a.timeScale = 0;
      this.hero.ground = !!m.ground;
      let t = start;
      let swung = false;
      while (t < T) {
        const dt = yield;
        t += dt;
        this.cue.t = t;
        setClipPhase(a, m, t - start, T - start);
        if (!swung && t - start > (T - start) * 0.6) {
          swung = true;
          this.fx.trailOn = true;
          sfx.whoosh(heavy);
          sfx.step();
        }
      }
      let late = 0;
      while (!this.cue.res && late < 0.155) {
        const dt = yield;
        late += dt;
        this.cue.t += dt;
        a.time = m.h + late * 0.25;
      }
      const [res, why] = this.closeCue();
      results.push(res);
      const out = this.hitFoe(res, why, dmgBase, g, heavy, false, kind);
      dead = out.dead;
      dealt += out.dmg;
      let r = 0;
      while (r < 0.17) {
        r += yield;
        a.time = lerp(m.h, m.e, 1 - Math.pow(1 - clamp(r / 0.17), 2));
      }
      this.fx.trailOn = false;
    }
    this.hero.ground = false;
    if (kind === 'sang' && dealt > 0) {
      const heal = Math.round(dealt * 0.25 * sk.sang);
      s.hp = Math.min(s.max, s.hp + heal);
      this.ui.num(this.hero.pos('Head'), '+' + heal, 'heal');
      this.fx.emit(this.hero.pos('Spine02'), 20, 'holy');
    }
    if (kind === 'bouclier' && results[0] === 'perfect' && !dead) {
      s.stun = true;
      this.ui.msg('Étourdi', 'perfect', 1);
    }
    const noMiss = !results.includes('miss');
    const allPerfect = results.every((r) => r === 'perfect');
    if (!dead && (kind === 'light' || kind === 'heavy') && (heavy ? noMiss : allPerfect)) {
      const a = this.hero.act.finish;
      this.ui.seq(null);
      this.ui.msg('Coup final', 'perfect', 1);
      this.shot('final', 5);
      this.hero.play('finish', 0.12, FINISHER.w);
      a.timeScale = 0;
      let t = 0;
      let swung = false;
      const T = 0.82;
      while (t < T) {
        t += yield;
        setClipPhase(a, FINISHER, t, T, 0.62);
        if (!swung && t > T * 0.6) {
          swung = true;
          this.fx.trailOn = true;
          sfx.whoosh();
          sfx.o(0.4, 90, 200, 0.2, 'sawtooth');
        }
      }
      dead = this.hitFoe('perfect', '', heavy ? 26 : 16, 'down', true, true, kind).dead;
      if (this.stats.burn) s.burn = Math.max(s.burn, this.stats.burn);
      this.fx.dust(this.foe.root.position);
      let p = 0;
      while (p < 0.55) {
        p += yield;
        a.time = lerp(FINISHER.h, FINISHER.e, smooth(p / 0.55));
      }
      this.fx.trailOn = false;
      yield* wait(0.12);
    }
    this.ui.seq(null);
    if (dead) {
      this.markDead();
      const rest = this.alive();
      if (!rest.length) {
        yield* wait(0.25);
        this.hero.play('stand', 0.4);
        this.shot('win', 1.7);
        yield* wait(2.1);
        this.finish(true);
        return;
      }
      // D’autres créatures restent : le héros recule et elles attaquent.
      yield* wait(0.5);
      this.shot('wide', 3);
      yield* this.hop(this.hero, this.h, 0.42, 0.2, 'dodge', 0.35);
      this.hero.play('idle', 0.2);
      this.bind(rest[0]);
      this.bars();
      yield* wait(0.2);
      yield* this.foeTurn();
      return;
    }
    this.shot('wide', 3);
    yield* this.hop(this.hero, this.h, 0.42, 0.2, 'dodge', 0.35);
    this.hero.play('idle', 0.2);
    this.foe.play('idle', 0.3);
    if (this.foe.root.position.distanceTo(this.g) > 0.05) yield* this.run(this.foe, this.g, 0.35, 'walk');
    this.foe.play('idle', 0.2);
    yield* wait(0.15);
    yield* this.foeTurn();
  }

  hitFoe(res, why, base, g, heavy, finisher, kind) {
    const s = this.s;
    const pos = this.foe.pos(g === 'up' ? 'Head' : 'Spine02');
    pos.z += 0.15;
    const dmg = heroHitDamage({ base, result: res, stats: this.stats, skills: this.skills, hp: s.hp, maxHp: s.max, finisher, heavy, empowered: s.empowered, rand: this.rng.next() });
    s.empowered = false;
    s.ehp = Math.max(0, s.ehp - dmg);
    if (res === 'perfect') s.perf++;
    if (res !== 'miss' && this.skills.poison) s.poison += 2 * this.skills.poison;
    if (res === 'perfect' && this.skills.vampire) {
      const h = 2 * this.skills.vampire;
      s.hp = Math.min(s.max, s.hp + h);
    }
    if (res === 'perfect' && this.stats.stun && this.rng.next() < this.stats.stun) {
      s.stun = true;
      this.ui.msg('Étourdi', 'perfect', 0.9);
    }
    const dead = s.ehp <= 0;
    const k = res === 'perfect' ? 1.25 : res === 'good' ? 1 : 0.5;
    this.impact(pos, res, heavy, this.dir, finisher);
    this.ui.num(pos, dmg, res);
    if (!finisher) this.ui.msg(res === 'perfect' ? 'Parfait' : res === 'good' ? 'Bien' : why, res, 0.6);
    this.bars();
    const rc = RECOIL[g];
    if (dead) {
      const clip = this.foe.has('knock') && (finisher || heavy) ? 'knock' : 'death';
      this.foe.play(clip, 0.05, clip === 'knock' ? 0.22 : this.def.id === 'ghoul' ? 0.55 : 0.1);
      this.foe.act[clip].timeScale = 1.15;
      sfx.foeDeath();
    } else {
      this.foe.imp(rc[0] * 9 * k, rc[1] * 9 * k, rc[2] * 9 * k);
      if (finisher || res === 'perfect') {
        this.foe.play('hit', 0.06, this.def.id === 'jailer' ? 0.05 : 0.12);
        this.foe.act.hit.timeScale = 1.25;
      }
      this.foe.pushDir.copy(this.dir);
      this.foe.push = (finisher ? 0.45 : 0.1 * k) / this.size;
    }
    this.hero.imp(0.6 * k, 0, 0);
    return { dead, dmg };
  }

  pickFoeAttack() {
    const d = this.def;
    const s = this.s;
    let list = d.attacks.filter((a) => !ENEMY_ATTACKS[a].phase2 || s.phase2);
    if (s.turn <= list.length && !d.boss) return list[s.turn - 1];
    if (s.phase2 && s.lastFoe !== 'decret' && this.rng.next() < 0.4) return 'decret';
    const opts = list.filter((a) => a !== s.lastFoe);
    return opts[Math.floor(this.rng.next() * opts.length)];
  }

  /** Tour ennemi : chaque créature vivante attaque à son tour. */
  *foeTurn() {
    const target = this.cur;
    const order = this.alive().sort((a, b) => (a === target ? -1 : b === target ? 1 : a - b));
    for (const i of order) {
      if (this.list[i].dead) continue;
      this.bind(i);
      this.bars();
      const r = yield* this.foeAttack();
      if (r === 'hero') return;
      if (r === 'dead') this.markDead();
      if (!this.alive().length) {
        this.shot('win', 1.7);
        yield* wait(2);
        this.finish(true);
        return;
      }
    }
    const rest = this.alive();
    this.bind(rest.includes(target) ? target : rest[0]);
    this.choose();
  }

  *foeAttack() {
    const s = this.s;
    const d = this.def;
    // Poison et brûlure au début du tour ennemi.
    const dot = s.poison + s.burn;
    if (dot > 0) {
      s.ehp = Math.max(0, s.ehp - dot);
      const p = this.foe.pos('Spine02');
      this.ui.num(p, dot, 'poison');
      this.fx.emit(p, 14, 'blood');
      s.burn = Math.max(0, s.burn - 2);
      this.bars();
      yield* wait(0.5);
      if (s.ehp <= 0) {
        this.foe.play('death', 0.08, 0.1);
        sfx.foeDeath();
        yield* wait(0.8);
        return 'dead';
      }
    }
    if (d.boss && !s.phase2 && s.ehp < s.emax * 0.5) {
      s.phase2 = true;
      this.shot('scream', 4);
      this.foe.play(this.foe.has('scream') ? 'scream' : 'idle', 0.15, 0.2);
      sfx.scream(0.5);
      this.engine.shake = 0.12;
      this.ui.msg('Le roi entre en fureur', 'foe', 1.6);
      this.fx.emit(this.foe.pos('Spine02'), 40, 'holy');
      yield* wait(1.6);
      this.foe.play('idle', 0.3);
    }
    if (s.stun) {
      s.stun = false;
      this.ui.msg(`${d.name} est étourdi`, 'perfect', 1.2);
      this.foe.imp(3, 0, 2);
      yield* wait(1.2);
      return 'ok';
    }
    const id = this.pickFoeAttack();
    const A = ENEMY_ATTACKS[id];
    const anim = this.foe.act[A.clip] ?? this.foe.act.attack;
    s.lastFoe = id;
    this.ui.seq(A.hits.map((h) => h.g), true);
    this.shot('foe', 2.6);
    sfx.growl(d.boss ? 0.6 : d.id === 'jailer' ? 0.8 : 1);
    const hint = s.turn === 1 ? 'Touche pour parer, glisse pour esquiver' : A.hint;
    if (hint) this.ui.msg(hint, 'foe', 1.5);
    this.dir.subVectors(this.h, this.g).setY(0).normalize();
    const home = this.g.clone();
    const reach = 1.18 * this.size;
    const spot = this.h.clone().addScaledVector(this.dir, -reach);
    this.off.set(0, 0, 0);
    this.offT.set(0, 0, 0);
    this.hero.play('block', 0.2, this.hero.cur === 'block' ? null : 0);
    const speed = (d.boss && s.phase2 ? 0.88 : 1) * (s.turn <= 3 ? 1.08 : 1);
    const T = ((A.run ? 1.2 : 1.55) + this.rng.next() * 0.4 + (s.turn === 1 ? 0.25 : 0)) * speed;
    const follow = (dt) => {
      this.off.lerp(this.offT, 1 - Math.exp(-dt * 15));
      this.hero.root.position.copy(this.h).add(this.off);
    };
    const react = (res, g) => {
      if (res === 'miss') return;
      if (g === 'tap') {
        this.hero.play('parry', 0.06, 0.45);
        this.hero.act.parry.timeScale = 1.4;
        this.hero.imp(5, -3, 0);
      } else {
        sfx.n(0.22, 900, 300, 0.25);
        this.hero.play('dodge', 0.07, 0.3);
        this.hero.act.dodge.timeScale = 1.7;
        const side = V().crossVectors(this.dir, V(0, 1, 0));
        this.offT.set(0, 0, 0).addScaledVector(side, g === 'left' ? 0.62 : g === 'right' ? -0.62 : 0).addScaledVector(this.dir, g === 'down' ? -0.85 : g === 'up' ? 0.0 : 0);
        if (g === 'up') this.offT.addScaledVector(side, 0.7);
        this.hero.imp(g === 'down' ? -5 : 0, 0, g === 'left' ? 5 : g === 'right' ? -5 : 0);
      }
    };
    this.setCue(T, 'foe', A.hits[0].g, this.hero, 'Spine02', react);
    const runT = 0.42;
    let t = 0;
    let started = false;
    let leapt = false;
    let r = null;
    if (A.run) {
      r = this.run(this.foe, spot, runT, 'run');
      r.next();
    }
    while (t < T) {
      const dt = yield;
      t += dt;
      this.cue.t = t;
      follow(dt);
      if (r && t < runT) {
        r.next(dt);
        continue;
      }
      if (!started) {
        started = true;
        this.foe.play(A.clip, 0.14, A.s0);
        anim.timeScale = 0;
        if (A.run) this.foe.root.position.copy(spot);
      }
      const f = A.run ? runT : 0;
      const g0 = T - A.tail;
      anim.time = t < g0 ? lerp(A.s0, A.r0, smooth((t - f) / (g0 - f))) : lerp(A.r0, A.hits[0].h, clamp((t - g0) / A.tail));
      if (!A.run && t > g0) {
        const k = clamp((t - g0 - 0.06) / (A.tail - 0.06));
        this.foe.root.position.lerpVectors(home, spot, k);
        if (!leapt) {
          leapt = true;
          sfx.growl();
          this.fx.dust(home);
        }
      }
    }
    for (let i = 0; i < A.hits.length; i++) {
      const hit = A.hits[i];
      if (i) {
        const from = A.hits[i - 1].h + s.lateT * 0.6;
        const gap = hit.gap * (s.turn <= 3 ? 1.1 : lerp(0.88, 1.1, this.rng.next())) * speed;
        this.setCue(gap, 'foe', hit.g, this.hero, 'Spine02', react);
        let c = 0;
        while (c < gap) {
          const dt = yield;
          c += dt;
          this.cue.t = c;
          follow(dt);
          const b = c / gap;
          anim.time = lerp(from, hit.h, b < 0.55 ? b * 0.75 : lerp(0.4125, 1, (b - 0.55) / 0.45));
          if (c > 0.16 && !this.cue.res) this.offT.set(0, 0, 0);
        }
      }
      let late = 0;
      while (!this.cue.res && late < 0.155) {
        const dt = yield;
        late += dt;
        this.cue.t += dt;
        follow(dt);
        anim.time = hit.h + late * 0.6;
      }
      s.lateT = late;
      sfx.n(0.16, 1200, 400, 0.22);
      this.foeHits(hit.g, A.dmg * d.dmgMul, !A.run);
      if (!A.run) {
        this.engine.shake = Math.max(this.engine.shake, 0.16);
        this.fx.dust(this.foe.root.position);
        this.fx.ring(this.foe.root.position, 0.9, 0xb08060);
        sfx.thud(0.8);
      }
      if (s.hp <= 0) break;
    }
    anim.timeScale = 0.9;
    if (s.hp <= 0) {
      this.ui.seq(null);
      yield* this.heroDeath();
      return 'hero';
    }
    let c = 0;
    while (c < 0.4) {
      const dt = yield;
      c += dt;
      if (c > 0.2) this.offT.set(0, 0, 0);
      follow(dt);
    }
    this.ui.seq(null);
    if (s.ehp <= 0) {
      this.foe.play('death', 0.08, 0.1);
      sfx.foeDeath();
      yield* wait(1);
      return 'dead';
    }
    this.shot('wide', 3);
    this.hero.play('idle', 0.25);
    this.hero.root.position.copy(this.h);
    yield* this.hop(this.foe, this.g, 0.45, 0.28 / this.size, 'idle');
    yield* wait(0.15);
    return 'ok';
  }

  foeHits(g, dmg, heavyBlow) {
    const s = this.s;
    const [res, why] = this.closeCue();
    const pos = this.hero.pos('Spine02');
    const dir = this.dir.clone();
    const taken = damageTaken({ dmg, result: res, stats: this.stats, guard: s.guard });
    s.hp = Math.max(0, s.hp - taken);
    pos.addScaledVector(dir, -0.3);
    const parry = g === 'tap';
    if (res === 'perfect') {
      s.perf++;
      s.breath = Math.min(4, s.breath + 1);
      this.slow = 0.24;
      this.ui.num(pos, parry ? 'Paré' : 'Esquivé', 'perfect');
      sfx.perfect();
      if (parry) {
        const rip = 4 + 6 * (this.skills.riposte ?? 0) + (this.stats.riposte ?? 0);
        s.ehp = Math.max(0, s.ehp - rip);
        if (rip > 4) this.ui.num(this.foe.pos('Spine02'), rip, 'good');
        sfx.clang();
        const at = this.contact(pos);
        this.fx.spark(at, 60, dir.clone().negate(), 1.5);
        this.fx.flare(at, 2.4);
        this.fx.ring(at, 1.4, 0xffc070);
        this.fx.embers(at, 14);
        this.fx.impact(at, 1.4);
        this.engine.flash = 1;
        this.engine.shake = 0.06;
        this.foe.imp(-11, 4, 0);
      } else {
        this.engine.shake = 0.02;
        if (this.skills.fantome) {
          s.breath = Math.min(4, s.breath + this.skills.fantome);
          s.empowered = true;
        }
      }
    } else if (res === 'good') {
      if (parry) {
        sfx.clang(0.6);
        const at = this.contact(pos);
        this.fx.spark(at, 26, dir.clone().negate(), 1);
        this.fx.flare(at, 1.3);
        this.fx.impact(at, 0.7);
      }
      sfx.hurt(0.5);
      this.engine.shake = 0.08;
      this.engine.hurt = 0.3;
      this.ui.num(pos, '-' + taken, 'good');
      this.hero.imp(-4, 0, 2);
    } else {
      sfx.hurt(heavyBlow ? 1.2 : 1);
      this.fx.hit(pos, 'metal', heavyBlow ? 1.5 : 1.1, this.dir);
      this.fx.emit(pos, 18, 'blood', this.dir);
      this.fx.splat(this.hero.root.position, 0.8);
      this.engine.shake = heavyBlow ? 0.3 : 0.2;
      this.engine.hurt = 1;
      this.slow = 0.06;
      this.ui.num(pos, '-' + taken, 'miss');
      this.ui.msg(why, 'foe', 0.6);
      if (s.hp > 0) {
        this.hero.play('hit', 0.05, 0.1);
        this.hero.act.hit.timeScale = 1.3;
      }
      this.hero.imp(g === 'right' ? -4 : -9, g === 'right' ? -9 : 0, 4);
      this.ui.vibrate(40);
    }
    this.bars();
    if (s.hp > 0 && s.hp <= s.max * 0.25) sfx.heart();
  }

  *heroDeath() {
    sfx.combatDrums(false);
    sfx.death();
    sfx.heart();
    this.slow = 0.35;
    this.shot('dead', 1.4);
    this.hero.play('death', 0.1, 0.25);
    this.hero.act.death.timeScale = 1.15;
    this.foe.play('idle', 0.5);
    const from = this.foe.root.position.clone();
    let t = 0;
    while (t < 0.7) {
      t += yield;
      this.foe.root.position.lerpVectors(from, this.g, smooth(t / 0.7));
    }
    yield* wait(1.4);
    sfx.thud(0.6);
    this.fx.dust(this.hero.root.position);
    yield* wait(0.9);
    this.finish(false);
  }

  finish(won) {
    sfx.combatDrums(false);
    if (won) sfx.victory();
    this.engine.scene.remove(this.marker);
    this.mode = 'end';
    this.cue = null;
    this.ui.ring(null);
    this.ui.seq(null);
    this.ui.actions(null);
    this.ui.showCombatHud(false);
    this.fx.trailOn = false;
    this.onEnd({ won, hp: Math.ceil(this.s.hp), perfects: this.s.perf });
  }
}
