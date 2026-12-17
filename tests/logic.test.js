import { describe, it, expect } from 'vitest';
import { generateFloor, reachableFromStart } from '../src/game/dungeon.js';
import { FLOORS, ITEMS, SKILLS, ENEMIES, ENEMY_ATTACKS, upgradeCost, MAX_ITEM_LEVEL, GESTURES } from '../src/game/data.js';
import { heroStats, judge, damageTaken, heroHitDamage, offerSkills, addSkill, rollChest, grantItem, enemyScaled } from '../src/game/rules.js';
import { newProfile, migrate, upgrade, equip, load, save } from '../src/game/save.js';
import { newRun, moveTo, choices, winCombat, openChest, useShrine, descend, endRun, pickSkill } from '../src/game/run.js';
import { makeRng } from '../src/core/util.js';

describe('donjon', () => {
  for (let f = 0; f < FLOORS.length; f++)
    it(`étage ${f + 1} : toutes les salles sont atteignables, sur 300 graines`, () => {
      for (let seed = 1; seed <= 300; seed++) {
        const fl = generateFloor(f, seed);
        const all = Object.keys(fl.nodes);
        expect(reachableFromStart(fl).size).toBe(all.length);
        const last = fl.layers.at(-1);
        expect(last.length).toBe(1);
        expect(fl.nodes[last[0]].type).toBe(FLOORS[f].boss ? 'boss' : 'stairs');
        for (const id of all) {
          const n = fl.nodes[id];
          if (n.layer < fl.layers.length - 1) expect(n.next.length).toBeGreaterThan(0);
          if (['combat', 'elite', 'boss'].includes(n.type)) expect(ENEMIES[n.enemy]).toBeTruthy();
          expect(n.next.length).toBeLessThanOrEqual(3);
        }
        // La première salle après l’entrée est toujours un combat.
        for (const id of fl.nodes[fl.start].next) expect(fl.nodes[id].type).toBe('combat');
      }
    });

  it('même graine, même étage', () => {
    expect(generateFloor(1, 42)).toEqual(generateFloor(1, 42));
  });

  it('le roi est précédé d’un autel', () => {
    const fl = generateFloor(2, 9);
    const pre = fl.layers.at(-2);
    expect(pre.length).toBe(1);
    expect(fl.nodes[pre[0]].type).toBe('shrine');
  });
});

describe('données', () => {
  it('chaque attaque ennemie existe et utilise des gestes connus', () => {
    for (const e of Object.values(ENEMIES))
      for (const a of e.attacks) {
        const atk = ENEMY_ATTACKS[a];
        expect(atk, a).toBeTruthy();
        for (const h of atk.hits) expect(GESTURES).toContain(h.g);
      }
  });
  it('coûts de forge croissants et bornés', () => {
    for (const id of Object.keys(ITEMS)) {
      let prev = 0;
      for (let l = 1; l < MAX_ITEM_LEVEL; l++) {
        const c = upgradeCost(id, l);
        expect(c).toBeGreaterThan(prev);
        prev = c;
      }
      expect(upgradeCost(id, MAX_ITEM_LEVEL)).toBeNull();
    }
  });
  it('chaque compétence a une description pour chaque niveau', () => {
    for (const s of Object.values(SKILLS)) for (let l = 1; l <= s.max; l++) expect(s.desc(l).length).toBeGreaterThan(10);
  });
});

describe('règles', () => {
  it('statistiques de départ', () => {
    const s = heroStats(newProfile());
    expect(s.maxHp).toBe(120);
    expect(s.atk).toBe(1);
    expect(s.block).toBeCloseTo(0.3);
  });
  it('le timing', () => {
    expect(judge(true, 0.02, 'light')).toBe('perfect');
    expect(judge(true, 0.12, 'light')).toBe('good');
    expect(judge(true, 0.3, 'light')).toBe('miss');
    expect(judge(false, 0, 'light')).toBe('miss');
    expect(judge(true, 0.08, 'light', 0.1)).toBe('perfect');
  });
  it('dégâts reçus', () => {
    const stats = heroStats(newProfile());
    expect(damageTaken({ dmg: 20, result: 'perfect', stats })).toBe(0);
    const good = damageTaken({ dmg: 20, result: 'good', stats });
    const miss = damageTaken({ dmg: 20, result: 'miss', stats });
    expect(good).toBeLessThan(miss);
    expect(damageTaken({ dmg: 20, result: 'miss', stats, guard: true })).toBeLessThan(miss);
  });
  it('fureur et bourreau', () => {
    const stats = heroStats(newProfile());
    const base = heroHitDamage({ base: 10, result: 'perfect', stats, hp: 100, maxHp: 100, rand: 0 });
    expect(heroHitDamage({ base: 10, result: 'perfect', stats, skills: { fureur: 2 }, hp: 20, maxHp: 100, rand: 0 })).toBeGreaterThan(base);
    expect(heroHitDamage({ base: 10, result: 'perfect', stats, skills: { bourreau: 1 }, finisher: true, hp: 100, maxHp: 100, rand: 0 })).toBeGreaterThan(base);
  });
  it('compétences : 3 au choix, jamais au-delà du maximum', () => {
    const rng = makeRng(3);
    let skills = {};
    for (let i = 0; i < 40; i++) {
      const offer = offerSkills(skills, rng);
      if (!offer.length) break;
      expect(new Set(offer).size).toBe(offer.length);
      skills = addSkill(skills, offer[0]);
    }
    for (const [k, v] of Object.entries(skills)) expect(v).toBeLessThanOrEqual(SKILLS[k].max);
  });
  it('les ennemis grossissent avec les étages', () => {
    expect(enemyScaled('ghoul', 2).maxHp).toBeGreaterThan(enemyScaled('ghoul', 0).maxHp);
  });
  it('coffres : un objet déjà possédé monte de niveau', () => {
    let p = newProfile();
    const r1 = grantItem(p, 'epee_rouillee');
    expect(r1.kind).toBe('level');
    expect(r1.profile.items.epee_rouillee.lvl).toBe(2);
    const r2 = grantItem(p, 'hache_bourreau');
    expect(r2.kind).toBe('new');
    const rng = makeRng(5);
    for (let i = 0; i < 50; i++) {
      const c = rollChest(p, 1, rng);
      expect(c.gold).toBeGreaterThan(0);
      if (c.item) expect(ITEMS[c.item].bossOnly).toBeFalsy();
    }
    expect(rollChest(p, 2, rng, { boss: true }).item).toBe('couronne_brisee');
  });
});

describe('sauvegarde', () => {
  it('répare une sauvegarde abîmée', () => {
    const p = migrate({ gold: '12', items: { faux: { lvl: 3 }, hache_bourreau: { lvl: 9 } }, equipped: { weapon: 'hache_bourreau', shield: 'faux' } });
    expect(p.gold).toBe(12);
    expect(p.items.faux).toBeUndefined();
    expect(p.items.hache_bourreau.lvl).toBe(MAX_ITEM_LEVEL);
    expect(p.equipped.weapon).toBe('hache_bourreau');
    expect(p.equipped.shield).toBe('bouclier_rond');
  });
  it('forge et équipement', () => {
    let p = { ...newProfile(), gold: 1000 };
    const r = upgrade(p, 'epee_rouillee');
    expect(r.ok).toBe(true);
    expect(r.profile.items.epee_rouillee.lvl).toBe(2);
    expect(r.profile.gold).toBe(1000 - r.cost);
    expect(upgrade({ ...p, gold: 0 }, 'epee_rouillee').ok).toBe(false);
    expect(equip(p, 'hache_bourreau')).toBe(p); // pas possédée
  });
  it('aller-retour dans le stockage', () => {
    const mem = new Map();
    const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
    const p = { ...newProfile(), gold: 77 };
    save(p, { x: 1 }, st);
    const l = load(st);
    expect(l.profile.gold).toBe(77);
    expect(l.run).toEqual({ x: 1 });
  });
});

describe('une partie', () => {
  it('se joue de bout en bout : combats, coffres, autels, escaliers, roi', () => {
    let profile = newProfile();
    let run = newRun(profile, 1234);
    const rng = makeRng(8);
    let guard = 0;
    while (guard++ < 200) {
      const node = run.floor.nodes[run.at];
      if (!node.cleared) {
        if (['combat', 'elite', 'boss'].includes(node.type)) {
          ({ run, profile } = winCombat(run, profile, { hp: run.hp }));
          if (node.type === 'boss') break;
          run = pickSkill(run, profile, offerSkills(run.skills, rng)[0]);
        } else if (node.type === 'chest') ({ run, profile } = openChest(run, profile));
        else if (node.type === 'shrine') ({ run } = useShrine(run, profile));
        else if (node.type === 'stairs') {
          run = descend(run);
          continue;
        }
      }
      const c = choices(run);
      expect(c.length).toBeGreaterThan(0);
      run = moveTo(run, rng.pick(c).id);
    }
    expect(run.floorIndex).toBe(2);
    expect(run.floor.nodes[run.at].type).toBe('boss');
    expect(profile.gold).toBeGreaterThan(100);
    const after = endRun(run, profile, true);
    expect(after.stats.wins).toBe(1);
    expect(after.cycle).toBe(1);
  });
  it('on ne quitte pas une salle non terminée', () => {
    const profile = newProfile();
    let run = newRun(profile, 5);
    run = moveTo(run, choices(run)[0].id);
    const stuck = moveTo(run, run.floor.nodes[run.at].next[0]);
    expect(stuck.at).toBe(run.at);
  });
});

describe('groupes d’ennemis', () => {
  it('chaque salle de combat a un groupe de 1 à 3 créatures, la première salle une seule', () => {
    let multi = 0;
    for (let seed = 1; seed <= 200; seed++)
      for (let f = 0; f < FLOORS.length; f++) {
        const fl = generateFloor(f, seed);
        for (const n of Object.values(fl.nodes)) {
          if (!['combat', 'elite', 'boss'].includes(n.type)) continue;
          expect(n.pack.length).toBeGreaterThanOrEqual(1);
          expect(n.pack.length).toBeLessThanOrEqual(3);
          expect(n.pack[0]).toBe(n.enemy);
          for (const id of n.pack) expect(ENEMIES[id]).toBeTruthy();
          if (n.layer === 1) expect(n.pack.length).toBe(1);
          if (n.type === 'boss') expect(n.pack).toEqual(['king']);
          if (n.pack.length > 1) multi++;
        }
      }
    expect(multi).toBeGreaterThan(100);
  });
  it('en groupe, chaque créature est plus faible', () => {
    const solo = enemyScaled('ghoul', 1, 0, 1);
    const trio = enemyScaled('ghoul', 1, 0, 3);
    expect(trio.maxHp).toBeLessThan(solo.maxHp);
    expect(trio.dmgMul).toBeLessThan(solo.dmgMul);
    expect(trio.maxHp * 3).toBeGreaterThan(solo.maxHp * 1.5);
  });
  it('l’or d’un groupe compte chaque créature', () => {
    const p = newProfile();
    let run = newRun(p, 11);
    const id = run.floor.nodes[run.floor.start].next[0];
    run = moveTo(run, id);
    run.floor.nodes[id].pack = ['ghoul', 'ghoul', 'skeleton'];
    const out = winCombat(run, p, { hp: 50 });
    expect(out.run.kills).toBe(3);
    expect(out.gold).toBeGreaterThanOrEqual(8 + 8 + 10);
  });
});
