// Une descente dans le donjon : de l’entrée des cryptes jusqu’à la mort ou au roi.
// Fonctions pures : elles renvoient de nouveaux objets, le rendu suit.

import { generateFloor } from './dungeon.js';
import { heroStats, rollChest, grantItem, goldFor, addSkill } from './rules.js';
import { FLOORS } from './data.js';
import { makeRng } from '../core/util.js';

export function newRun(profile, seed = (Date.now() % 2147483647) | 0) {
  const stats = heroStats(profile, {});
  const floor = generateFloor(0, seed);
  floor.nodes[floor.start].visited = floor.nodes[floor.start].cleared = true;
  return {
    seed,
    floorIndex: 0,
    floor,
    at: floor.start,
    hp: stats.maxHp,
    skills: {},
    gold: 0,
    kills: 0,
    perfects: 0,
    rooms: 1,
    rngStep: 1,
    log: [],
  };
}

/** Un générateur aléatoire propre à chaque événement, pour des reprises stables. */
export function runRng(run) {
  return makeRng(run.seed * 31 + run.rngStep * 977 + run.floorIndex * 131);
}

export function choices(run) {
  return run.floor.nodes[run.at].next.map((id) => run.floor.nodes[id]);
}

export function canLeave(run) {
  return run.floor.nodes[run.at].cleared;
}

export function moveTo(run, nodeId) {
  const cur = run.floor.nodes[run.at];
  if (!cur.cleared || !cur.next.includes(nodeId)) return run;
  const floor = structuredClone(run.floor);
  floor.nodes[nodeId].visited = true;
  const n = floor.nodes[nodeId];
  if (n.type === 'start' || n.type === 'stairs') n.cleared = n.type === 'start';
  return { ...run, floor, at: nodeId, rooms: run.rooms + 1, rngStep: run.rngStep + 1 };
}

function markCleared(run) {
  const floor = structuredClone(run.floor);
  floor.nodes[run.at].cleared = true;
  return { ...run, floor };
}

/** Victoire en combat : or gagné, ennemi compté, salle terminée. */
export function winCombat(run, profile, { hp, perfects = 0 } = {}) {
  const node = run.floor.nodes[run.at];
  const rng = runRng(run);
  const pack = node.pack ?? [node.enemy];
  const gold = pack.reduce((g, id) => g + goldFor(id, run.floorIndex, rng), 0);
  const regen = 8 * (run.skills.regen ?? 0);
  const maxHp = heroStats(profile, run.skills).maxHp;
  let next = markCleared({ ...run, hp: Math.min(maxHp, (hp ?? run.hp) + regen), gold: run.gold + gold, kills: run.kills + pack.length, perfects: run.perfects + perfects, rngStep: run.rngStep + 1 });
  return { run: next, profile: { ...profile, gold: profile.gold + gold }, gold, regen };
}

export function pickSkill(run, profile, skillId) {
  const before = heroStats(profile, run.skills).maxHp;
  const skills = addSkill(run.skills, skillId);
  const after = heroStats(profile, skills).maxHp;
  return { ...run, skills, hp: run.hp + Math.max(0, after - before) };
}

export function openChest(run, profile) {
  const node = run.floor.nodes[run.at];
  const rng = runRng(run);
  const loot = rollChest(profile, run.floorIndex, rng, { elite: node.type === 'elite', boss: node.type === 'boss' });
  let p = { ...profile, gold: profile.gold + loot.gold };
  let kind = null;
  if (loot.item) ({ profile: p, kind } = grantItem(p, loot.item));
  const r = markCleared({ ...run, gold: run.gold + loot.gold, rngStep: run.rngStep + 1 });
  return { run: r, profile: p, loot: { ...loot, kind } };
}

export function useShrine(run, profile) {
  const maxHp = heroStats(profile, run.skills).maxHp;
  const heal = Math.round(maxHp * 0.4);
  const r = markCleared({ ...run, hp: Math.min(maxHp, run.hp + heal) });
  return { run: r, heal: r.hp - run.hp };
}

export function descend(run) {
  const nextIndex = run.floorIndex + 1;
  if (nextIndex >= FLOORS.length) return run;
  const floor = generateFloor(nextIndex, run.seed);
  floor.nodes[floor.start].visited = floor.nodes[floor.start].cleared = true;
  return { ...run, floorIndex: nextIndex, floor, at: floor.start, rngStep: run.rngStep + 1 };
}

/** Fin de partie : le profil garde l’or et l’équipement, perd les compétences. */
export function endRun(run, profile, won) {
  const s = profile.stats;
  return {
    ...profile,
    cycle: won ? profile.cycle + 1 : profile.cycle,
    stats: {
      ...s,
      runs: s.runs + 1,
      deaths: s.deaths + (won ? 0 : 1),
      wins: s.wins + (won ? 1 : 0),
      bestFloor: Math.max(s.bestFloor, run.floorIndex + 1),
      kills: s.kills + run.kills,
      perfects: s.perfects + run.perfects,
    },
  };
}
