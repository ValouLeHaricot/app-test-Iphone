// Point d’entrée : chargement, écran titre, camp, descente dans le donjon,
// combats, butin, mort et retour au camp.
import './style.css';
import * as THREE from 'three';
import { Engine } from './render/engine.js';
import { Fx } from './render/fx.js';
import { textures } from './render/textures.js';
import { UI } from './ui/ui.js';
import { Input } from './core/input.js';
import { sfx } from './core/audio.js';
import { loadCharacter } from './world/character.js';
import { makeCape, makeFur } from './world/cape.js';
import { makeSockets, dressHero, makeWeapon, pulseGlow, swingPendulum } from './world/gear.js';
import { buildRoom, glowMat } from './world/rooms.js';
import { makeRig } from './world/lighting.js';
import { buildCamp, CAMP } from './world/camp.js';
import { ITEMS, ENEMIES, SKILLS } from './game/data.js';
import { heroStats, enemyScaled, offerSkills } from './game/rules.js';
import * as Save from './game/save.js';
import * as Run from './game/run.js';
import { Combat } from './game/combat.js';
import { Explore } from './game/explore.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms / (G.speed || 1)));
const lookOf = (id) => ITEMS[id]?.look;
const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
const TEST = params.has('test');

// ————— État global (exposé pour les tests automatiques) —————
const G = (window.G = {
  state: 'load',
  profile: null,
  run: null,
  combat: null,
  explore: null,
  room: null,
  camp: null,
  foe: null,
  bot: TEST && params.has('bot'),
  speed: +params.get('speed') || 1,
  log: [],
  errors: [],
});
addEventListener('error', (e) => G.errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => G.errors.push(String(e.reason?.stack || e.reason)));

const stage = $('stage');
const engine = new Engine(stage, $('c'), { test: TEST });
const scene = engine.scene;
const ui = new UI(engine);
const fx = new Fx(scene);
const input = new Input(stage, $('stick'));

// Lumière principale qui suit la caméra (comme dans le prototype).
const key = new THREE.SpotLight(0xd8dce8, 0, 14, 0.6, 1, 1.2);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.bias = -0.0004;
scene.add(key, key.target);
let keyTarget = 75;
const rig = makeRig(scene);

let hero = null;
let cape = null;
const foes = (G.foes = {});
const foeLoads = {};
let driver = null; // séquence pilotée image par image (marche automatique)

// ————— Chargement —————
function progress(k, text) {
  $('loadBar').style.width = Math.round(k * 100) + '%';
  if (text) $('loadTxt').textContent = text;
}

const ENEMY_WEAPON = { skeleton: 'boneSword', jailer: 'flail', king: 'greatsword' };

/** Charge (une fois) la k-ième créature de ce modèle : un groupe peut en compter plusieurs. */
function loadFoe(id, k = 0) {
  const model = ENEMIES[id].model;
  const key = `${model}#${k}`;
  foeLoads[key] ??= loadCharacter(scene, model, { tics: true, calmSpine: model === 'skeleton' ? 0.8 : 0 }).then((ch) => {
    ch.root.visible = false;
    if (ENEMY_WEAPON[model]) {
      const s = makeSockets(ch, { fist: true, shield: false, axis: 'grip', aim: V(0, 0.8, 1) });
      const w = makeWeapon(ENEMY_WEAPON[model], model === 'king' ? 4 : 1);
      s.hand.add(w);
      ch.weapon = w;
      ch.pend = {};
    }
    if (model === 'ghoul') addGhoulEyes(ch);
    ch.home = model;
    foes[key] = ch;
    return ch;
  });
  return foeLoads[key];
}

function addGhoulEyes(ch) {
  const t = textures();
  // Positions mesurées dans la pose de repos du modèle (comme le prototype).
  ch.inRest(() => attachEyes(ch, t));
}

function attachEyes(ch, t) {
  const head = ch.bone('Head');
  const ws = head.getWorldScale(V()).x || 1;
  for (const p of [[-0.041, 1.885, 0.1], [0.047, 1.886, 0.1]]) {
    for (const [s, c, o] of [[0.035, new THREE.Color(6, 0.35, 0.2), 1], [0.16, new THREE.Color(0.8, 0.03, 0.02), 0.4]]) {
      const sp = new THREE.Sprite(glowMat(t.glow, c, o));
      sp.position.copy(head.worldToLocal(V(...p)));
      sp.scale.setScalar(s / ws);
      head.add(sp);
    }
  }
}

async function boot() {
  const loaded = Save.load();
  G.profile = loaded.profile;
  G.run = loaded.run;
  applySettings();
  progress(0.1, 'Le héros se réveille…');
  hero = G.hero = await loadCharacter(scene, 'hero', { tics: true });
  makeSockets(hero);
  dressHero(hero, G.profile.equipped, G.profile.items, lookOf);
  fx.weapon = hero.weapon;
  cape = makeCape(scene, hero);
  makeFur(hero);
  progress(0.45, 'Les morts s’agitent…');
  let n = 0;
  const ids = ['ghoul', 'skeleton', 'jailer', 'king'];
  // La goule d’abord (premier étage), le reste en arrière-plan.
  await loadFoe('ghoul');
  progress(0.6);
  const rest = Promise.all(ids.slice(1).map((id) => loadFoe(id).then(() => progress(0.6 + (++n / 3) * 0.4))));
  if (TEST) await rest;
  // Créatures en double pour les groupes, chargées en arrière-plan.
  rest.then(() => Promise.all([['ghoul', 1], ['skeleton', 1], ['skeleton', 2], ['ghoul', 2]].map(([id, k]) => loadFoe(id, k))));
  progress(0.95, 'Les torches s’allument…');
  await warmUp();
  showTitle();
  $('load').hidden = true;
  requestAnimationFrame(frame);
}

/** Compile une fois tous les shaders (salle, personnages, effets) pendant le chargement. */
async function warmUp() {
  const room = buildRoom(scene, { theme: 'crypt', type: 'shrine', seed: 1, doors: [{ id: 'a', type: 'combat' }], floorIndex: 0, rig });
  const g = foes['ghoul#0'];
  g.root.visible = true;
  g.root.position.set(0.5, 0, 3);
  placeHero(V(0, 0, 4), 0);
  fx.emit(V(0, 1, 4), 10, 'spark');
  fx.emit(V(0, 1, 4), 10, 'blood');
  fx.hit(V(0, 1, 4), 'flesh', 1.5);
  fx.hit(V(0, 1, 4), 'metal', 1.5);
  engine.shot(V(0, 3, 9), V(0, 1, 3), 44, 5);
  engine.snapCamera();
  try {
    await (engine.renderer.compileAsync?.(scene, engine.camera) ?? engine.renderer.compile(scene, engine.camera));
  } catch {}
  engine.render({ dt: 0 });
  room.dispose();
  g.root.visible = false;
  fx.clear();
}

function applySettings() {
  const s = G.profile.settings;
  sfx.setMuted(!s.sound || TEST);
  ui.vibrateOn = s.vibrate;
  $('soundBtn').textContent = 'Son : ' + (s.sound ? 'activé' : 'coupé');
}

function persist() {
  Save.save(G.profile, G.run);
}

// ————— Décors —————
function clearWorld() {
  G.room?.dispose();
  G.room = null;
  G.camp?.dispose();
  G.camp = null;
  for (const f of Object.values(foes)) f.root.visible = false;
  G.foe = null;
  G.pack = [];
  fx.clear();
}

function placeHero(pos, rotY) {
  hero.root.position.copy(pos);
  hero.root.rotation.y = rotY;
  hero.play('stand', 0);
  hero.lean = 0;
  hero.root.updateMatrixWorld(true);
  hero.update(0);
  hero.root.updateMatrixWorld(true);
  cape.snap();
}

function redress() {
  dressHero(hero, G.profile.equipped, G.profile.items, lookOf);
  fx.weapon = hero.weapon;
  G.camp?.setRack(ownedWeapons(), lookOf, levels());
}
const ownedWeapons = () => Object.keys(G.profile.items).filter((id) => ITEMS[id].slot === 'weapon' && G.profile.equipped.weapon !== id);
const levels = () => Object.fromEntries(Object.entries(G.profile.items).map(([k, v]) => [k, v.lvl]));

// ————— Écran titre et camp —————
function campScene() {
  clearWorld();
  G.camp = buildCamp(scene, rig);
  G.camp.setRack(ownedWeapons(), lookOf, levels());
  placeHero(CAMP.hero, -0.5);
  keyTarget = 14;
}

function showTitle() {
  G.state = 'title';
  campScene();
  input.setMode('none');
  ui.show('title');
  ui.show('camp', false);
  $('start').textContent = G.run ? 'Reprendre la descente' : 'Entrer';
  $('titleSub').textContent = G.profile.stats.runs ? `Descente n° ${G.profile.stats.runs + 1}` : 'Descends, meurs, reviens plus fort.';
  engine.shot(V(1.5, 1.6, 6.4), V(-0.1, 1.2, 0.4), 46, 2);
  engine.snapCamera();
}

function showCamp() {
  G.state = 'camp';
  if (!G.camp) campScene();
  sfx.drone('camp');
  input.setMode('none');
  ui.show('title', false);
  ui.show('camp');
  ui.dungeonHud(null, null, false);
  ui.tip('');
  $('campGold').textContent = G.profile.gold;
  engine.shot(V(1.45, 1.55, 4.3), V(-0.15, 1.05, 0.5), 44, 2.4);
  hero.play('stand', 0.3);
}

$('start').onclick = () => {
  sfx.init();
  sfx.ui();
  ui.show('title', false);
  if (G.run) enterRoom({ fromSave: true });
  else showCamp();
};
$('soundBtn').onclick = () => {
  G.profile.settings.sound = !G.profile.settings.sound;
  applySettings();
  persist();
};
$('descend').onclick = () => {
  sfx.ui();
  ui.show('camp', false);
  startRun();
};
$('forgeBtn').onclick = () => {
  ui.show('camp', false);
  ui.forge(
    G.profile,
    (id) => {
      const r = Save.upgrade(G.profile, id);
      if (r.ok) {
        G.profile = r.profile;
        sfx.forge();
        ui.toast(`${ITEMS[id].name} : niveau ${G.profile.items[id].lvl}`);
        redress();
        persist();
      }
      return G.profile;
    },
    showCamp,
  );
  engine.shot(V(0.4, 1.5, 3.4), V(0.6, 0.6, -0.4), 44, 2);
};
$('gearBtn').onclick = () => {
  ui.show('camp', false);
  ui.gear(
    G.profile,
    (id) => {
      G.profile = Save.equip(G.profile, id);
      redress();
      persist();
      return G.profile;
    },
    showCamp,
  );
  engine.shot(V(0.9, 1.4, 3.2), V(0.4, 1.0, 1.0), 40, 2.4);
};
$('statsBtn').onclick = () => {
  ui.show('camp', false);
  ui.chronicle(G.profile, showCamp, () => {
    Save.wipe();
    G.profile = Save.newProfile();
    G.run = null;
    applySettings();
    redress();
    persist();
    showCamp();
  });
};
$('mapBtn').onclick = () => {
  if (G.state !== 'explore' || !G.explore || G.explore.busy) return;
  G.explore.busy = true;
  input.setMode('none');
  ui.map(G.run, () => {
    input.setMode('move');
    G.explore.resume();
  });
};

// ————— Donjon —————
async function startRun() {
  ui.fade(true);
  await sleep(450);
  G.run = Run.newRun(G.profile);
  persist();
  await enterRoom({ newFloor: true });
}

function roomSeed(run) {
  let h = run.seed ^ (run.floorIndex * 7919);
  for (const c of run.at) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h >>> 0;
}

async function enterRoom({ newFloor = false, fromSave = false } = {}) {
  ui.fade(true);
  input.setMode('none');
  await sleep(fromSave ? 0 : 300);
  clearWorld();
  ui.tip('');
  const run = G.run;
  const node = run.floor.nodes[run.at];
  const doors = node.next.map((id) => ({ id, type: run.floor.nodes[id].type }));
  const tb = performance.now();
  G.room = buildRoom(scene, { theme: run.floor.theme, type: node.type, seed: roomSeed(run), doors, floorIndex: run.floorIndex, rig, layout: G.forceLayout });
  G.perf = { build: Math.round(performance.now() - tb) };
  G.perfFrame = true;
  keyTarget = 75;
  sfx.drone(run.floor.theme);
  if (!fromSave) sfx.door();

  // Les créatures de la salle (1 à 3).
  const pack = node.enemy && !node.cleared ? node.pack ?? [node.enemy] : [];
  const seen = {};
  G.pack = [];
  for (const [k, id] of pack.entries()) {
    const m = ENEMIES[id].model;
    const foe = await loadFoe(id, (seen[m] = (seen[m] ?? -1) + 1));
    const def = ENEMIES[id];
    foe.root.visible = true;
    foe.root.position.copy(G.room.foeSpots[k]);
    if (def.boss) foe.root.position.z -= 0.6;
    foe.root.rotation.y = 0;
    foe.root.scale.setScalar(def.scale ?? 1);
    foe.lean = 0;
    foe.push = 0;
    foe.enemyId = id;
    foe.wander = null;
    foe.play('idle', 0, Math.random() * 2);
    foe.update(0);
    G.pack.push(foe);
  }
  const foe = G.pack[0] ?? null;
  G.foe = foe;

  const start = V(G.room.heroStart.x, 0, G.room.heroStart.z + 1.3);
  placeHero(start, Math.PI);
  G.explore = new Explore({
    engine,
    hero,
    input,
    room: G.room,
    foe,
    foes: G.pack,
    cleared: node.cleared,
    foeRange: node.type === 'boss' ? 3.4 : 2.7,
    on: {
      hint: (t) => ui.tip(t),
      foe: () => startCombat(),
      chest: () => doChest(),
      shrine: () => doShrine(),
      stairs: () => doStairs(),
      door: (d) => doDoor(d),
    },
  });
  G.explore.busy = true;
  G.explore.follow(true);
  G.state = 'explore';
  ui.dungeonHud(run, G.profile);
  ui.fade(false);
  if (newFloor) ui.floorIntro(run.floor.name, run.floorIndex);
  else if (node.type === 'elite') ui.msg('Une élite rôde', 'foe', 1.6);
  else if (node.type === 'boss') ui.msg('Le trône', 'big', 1.8);
  else ui.toast(G.room.name, 1.4);
  persist();
  await walk(G.room.heroStart);
  input.setMode('move');
  G.explore.resume();
}

function walk(target, speed) {
  return new Promise((resolve) => {
    const gen = G.explore.walkTo(target, speed);
    gen.next();
    driver = { gen, resolve };
  });
}

async function doDoor(d) {
  input.setMode('none');
  sfx.step();
  await walk(V(d.pos.x, 0, d.pos.z - 1.2), 1.8);
  G.run = Run.moveTo(G.run, d.id);
  await enterRoom();
}

async function doChest() {
  input.setMode('none');
  G.room.props.chest.open();
  sfx.chest();
  await sleep(700);
  const r = Run.openChest(G.run, G.profile);
  G.run = r.run;
  G.profile = r.profile;
  persist();
  ui.dungeonHud(G.run, G.profile);
  if (r.loot.gold) sfx.coin();
  await new Promise((res) =>
    ui.loot(r.loot, G.profile, (eq) => {
      if (eq && r.loot.item) {
        G.profile = Save.equip(G.profile, r.loot.item);
        redress();
        persist();
        ui.dungeonHud(G.run, G.profile);
      }
      res();
    }),
  );
  backToExplore(true);
}

async function doShrine() {
  input.setMode('none');
  G.room.props.shrine.use();
  sfx.holy();
  fx.emit(G.room.props.shrine.pos.clone().add(V(0, 1.1, 0)), 30, 'holy');
  const r = Run.useShrine(G.run, G.profile);
  G.run = r.run;
  persist();
  ui.dungeonHud(G.run, G.profile);
  await sleep(500);
  await new Promise((res) => ui.shrine(r.heal, res));
  backToExplore(true);
}

async function doStairs() {
  input.setMode('none');
  await walk(V(0, 0, -4.6), 1.4);
  ui.fade(true);
  await sleep(500);
  G.run = Run.descend(G.run);
  persist();
  await enterRoom({ newFloor: true });
}

function backToExplore(cleared) {
  if (G.state === 'explore') {
    input.setMode('move');
    G.explore.resume({ cleared });
  }
}

// ————— Combat —————
function startCombat() {
  const run = G.run;
  const node = run.floor.nodes[run.at];
  for (const d of G.room.doors) d.label.visible = false;
  const defs = G.pack.map((ch) => enemyScaled(ch.enemyId, run.floorIndex, G.profile.cycle, G.pack.length));
  const def = defs[0];
  G.state = 'combat';
  ui.dungeonHud(run, G.profile, false);
  ui.tip('');
  input.setMode('gesture');
  keyTarget = 26;
  const t0 = time;
  G.combat = new Combat({
    engine,
    fx,
    ui,
    hero,
    foes: G.pack.map((ch, k) => ({ ch, def: defs[k] })),
    glow: textures().glow,
    stats: heroStats(G.profile, run.skills),
    skills: run.skills,
    hp: run.hp,
    rng: Run.runRng(run),
    auto: G.bot ? { offset: params.has('clumsy') ? 0.3 : 0 } : null,
    onEnd: (r) => {
      G.combatEnd = r;
      (G.fights ??= []).push({ id: def.id, won: r.won, turns: G.combat.s.turn, secs: Math.round(time - t0), hp: r.hp });
    },
  });
  G.combat.start();
}
// Viser une autre créature : toucher son corps pendant le choix d’action.
stage.addEventListener('pointerdown', (e) => {
  const c = G.combat;
  if (!c || c.mode !== 'choose' || c.list.length < 2 || e.target.closest('button')) return;
  const r = stage.getBoundingClientRect();
  let best = -1;
  let bd = 80;
  c.list.forEach((f, i) => {
    if (f.dead || (i !== c.cur && f.ehp <= 0)) return;
    const p = engine.project(f.ch.pos('Spine02'));
    const d = Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top));
    if (d < bd) (bd = d), (best = i);
  });
  if (best >= 0) c.setTarget(best);
});
input.onGesture = (g, t, lag) => (G.combat && G.state === 'combat' ? G.combat.gesture(g, t, lag) : false);

async function endCombat({ won, hp, perfects }) {
  G.combat = null;
  input.setMode('none');
  input.expect = null;
  const node = G.run.floor.nodes[G.run.at];
  if (!won) {
    G.run = { ...G.run, hp: 0, perfects: G.run.perfects + perfects };
    await sleep(600);
    return gameOver(false);
  }
  const r = Run.winCombat(G.run, G.profile, { hp, perfects });
  G.run = r.run;
  G.profile = r.profile;
  persist();
  sfx.coin();
  ui.toast(`+${r.gold} or${r.regen ? ` · +${r.regen} PV` : ''}`);
  await sleep(900);
  // Butin de l’élite ou du roi.
  if (node.type === 'elite' || node.type === 'boss') {
    const c = Run.openChest(G.run, G.profile);
    G.run = c.run;
    G.profile = c.profile;
    persist();
    await new Promise((res) =>
      ui.loot(c.loot, G.profile, (eq) => {
        if (eq && c.loot.item) {
          G.profile = Save.equip(G.profile, c.loot.item);
          redress();
          persist();
        }
        res();
      }),
    );
  }
  if (node.type === 'boss') return gameOver(true);
  // Une compétence au choix parmi trois.
  const offer = offerSkills(G.run.skills, Run.runRng({ ...G.run, rngStep: G.run.rngStep + 50 }));
  if (offer.length) {
    const id = await new Promise((res) => ui.skillPick(offer, G.run.skills, res));
    G.run = Run.pickSkill(G.run, G.profile, id);
    sfx.holy();
    ui.toast(SKILLS[id].name);
    persist();
  }
  G.state = 'explore';
  for (const d of G.room.doors) d.label.visible = true;
  ui.dungeonHud(G.run, G.profile);
  keyTarget = 75;
  G.explore.follow();
  backToExplore(true);
}

async function gameOver(won) {
  const run = G.run;
  G.profile = Run.endRun(run, G.profile, won);
  G.run = null;
  persist();
  G.state = 'end';
  G.log.push({ won, floor: run.floorIndex, rooms: run.rooms, kills: run.kills, gold: run.gold });
  await new Promise((res) => (won ? ui.victory(run, G.profile, res) : ui.death(run, res)));
  ui.fade(true);
  await sleep(500);
  ui.dungeonHud(null, null, false);
  campScene();
  showCamp();
  engine.snapCamera();
  ui.fade(false);
}

// ————— Boucle —————
let last = 0;
let frames = 0;
let acc = 0;
let lowFps = 0;
let time = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  frames++;
  acc += raw * 1000;
  if (acc > 1000) {
    const fps = Math.round((frames * 1000) / acc);
    $('fps').textContent = TEST || params.has('fps') ? fps + ' i/s' : '';
    if (fps < 45 && document.visibilityState === 'visible' && ++lowFps > 2) {
      engine.degrade();
      lowFps = 0;
    }
    frames = acc = 0;
  }
  step(raw * (G.speed || 1));
}

function step(dt) {
  time += dt;
  let sdt = dt;
  if (G.state === 'combat' && G.combat) {
    sdt = G.combat.update(dt);
    input.expect = G.combat?.cue?.g ?? null;
    if (G.combatEnd) {
      const r = G.combatEnd;
      G.combatEnd = null;
      endCombat(r);
    }
  } else if (G.state === 'explore' && G.explore) {
    if (driver) {
      const r = driver.gen.next(dt);
      if (r.done) {
        const d = driver;
        driver = null;
        d.resolve();
      }
    } else {
      if (G.bot) botSteer();
      G.explore.update(dt);
    }
  } else if (G.state === 'title') {
    const a = time * 0.12;
    engine.shot(V(1.2 + Math.sin(a) * 0.6, 1.6, 6.2), V(-0.1, 1.2, 0.4), 46, 2);
  }

  hero.update(sdt);
  for (const f of G.pack ?? []) {
    f.update(sdt);
    if (f.weapon) swingPendulum(f.weapon, sdt, f.pend);
    f.root.updateMatrixWorld(true);
  }
  hero.root.updateMatrixWorld(true);
  cape.update(sdt);
  fx.update(sdt);
  G.room?.update(dt, time, hero.root.position);
  G.camp?.update(dt, time);
  pulseGlow(hero.root, time);

  engine.updateCamera(dt);
  const t = 1 - Math.exp(-dt * 3);
  key.intensity += (keyTarget - key.intensity) * t;
  key.position.copy(engine.camera.position).add(V(1.6, 1.4, 0));
  key.target.position.copy(engine.camLook);
  ui.update(dt);

  let lowHp = 0;
  if (G.state === 'combat' && G.combat) {
    const s = G.combat.s;
    if (s.hp > 0 && s.hp <= s.max * 0.25) lowHp = 0.28 + 0.1 * Math.sin(time * 5);
  } else if (G.run && G.state === 'explore') {
    const max = heroStats(G.profile, G.run.skills).maxHp;
    if (G.run.hp <= max * 0.25) lowHp = 0.18;
  }
  const tr = performance.now();
  engine.render({ dt, lowHp, warm: G.camp ? 1 : 0 });
  if (G.perfFrame) {
    G.perf.frame = Math.round(performance.now() - tr);
    G.perfFrame = false;
  }
}

// ————— Robot de test : joue seul une partie complète —————
function botSteer() {
  const ex = G.explore;
  if (ex.busy) {
    input.stick.x = input.stick.y = 0;
    return;
  }
  const p = hero.root.position;
  const props = G.room.props;
  let target = null;
  if (G.foe && !ex.cleared) target = G.foe.root.position;
  else if (props.chest && !props.chest.opened) target = V(0, 0, -1.4);
  else if (props.shrine && !props.shrine.used) target = V(0, 0, -1.5);
  else if (props.stairs) target = props.stairs.pos;
  else if (G.room.doors.length) {
    const d = G.room.doors[(G.run.rooms + G.run.seed) % G.room.doors.length];
    target = p.z > -3 && Math.abs(p.x - d.pos.x) > 0.3 ? V(d.pos.x, 0, -2.8) : V(d.pos.x, 0, G.room.bounds.z0 - 1);
  }
  if (!target) return;
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const l = Math.hypot(dx, dz) || 1;
  // Contourne les obstacles en glissant sur le côté.
  input.stick.x = dx / l + (Math.abs(dx) < 0.2 && l > 2 ? 0.25 : 0);
  input.stick.y = dz / l;
}

if (G.bot) {
  setInterval(() => {
    const p = $('panel');
    if (!p.hidden) {
      const b = p.querySelector('.skill-card, [data-a=equip], button.go');
      b?.click();
      return;
    }
    if (G.state === 'camp' && !$('camp').hidden) {
      if (G.log.length >= (+params.get('runs') || 1)) return;
      $('descend').click();
    }
    if (G.state === 'title') {
      const st = params.get('start');
      if (st) {
        const [f, t, p] = st.split(':');
        G.goto(+f, t, 7, p ? p.split('-') : null);
        G.state = 'loading';
      } else $('start').click();
    }
  }, 400);
}

if (TEST) {
  G.engine = engine;
  G.equip = (id, lvl) => {
    G.profile = Save.equip({ ...G.profile, items: { ...G.profile.items, [id]: { lvl: lvl ?? G.profile.items[id]?.lvl ?? 1 } } }, id);
    redress();
  };
  // Aide aux tests : aller directement dans une salle d’un étage donné.
  G.sfx = sfx;
  G.goto = async (floorIndex, type, seed = 7, pack = null) => {
    ui.closePanel();
    ui.show('title', false);
    ui.show('camp', false);
    let run = Run.newRun(G.profile, seed);
    while (run.floorIndex < floorIndex) run = Run.descend(run);
    const node = Object.values(run.floor.nodes).find((n) => n.type === type);
    if (!node) return false;
    if (pack) node.pack = pack;
    run = { ...run, at: node.id };
    G.run = run;
    await enterRoom({ fromSave: true });
    return true;
  };
}

document.addEventListener('visibilitychange', () => sfx.suspend(document.hidden));
boot().catch((e) => {
  G.errors.push(String(e?.stack || e));
  progress(0, 'Erreur de chargement : ' + (e?.message || e));
  console.error(e);
});
