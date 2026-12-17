// Génération des étages : un graphe de salles en couches, comme une carte.
// Chaque salle mène à 1 ou 2 salles de la couche suivante ; le joueur choisit
// sa porte. Pur et déterministe pour une graine donnée.

import { FLOORS } from './data.js';
import { makeRng } from '../core/util.js';

export function generateFloor(floorIndex, seed) {
  const def = FLOORS[floorIndex];
  const rng = makeRng(seed * 7919 + floorIndex * 104729 + 13);
  const L = def.layers;
  const layers = [];
  const nodes = {};
  let uid = 0;
  const add = (layer, type) => {
    const id = `f${floorIndex}n${uid++}`;
    const n = { id, layer, type, next: [], x: 0, enemy: null, visited: false, cleared: false };
    nodes[id] = n;
    layers[layer] ??= [];
    layers[layer].push(n);
    return n;
  };

  add(0, 'start');
  for (let l = 1; l < L - 1; l++) {
    const count = l === 1 ? 2 : rng.weighted([[2, 5], [3, 3], [1, 1]]);
    for (let i = 0; i < count; i++) add(l, 'combat');
  }
  add(L - 1, def.boss ? 'boss' : 'stairs');
  if (def.boss) {
    // Juste avant le roi : une seule salle de repos, pour arriver soigné.
    const pre = layers[L - 2];
    pre.splice(0, pre.length);
    for (const k of Object.keys(nodes)) if (nodes[k].layer === L - 2) delete nodes[k];
    add(L - 2, 'shrine');
  }

  // Positions horizontales (0..1) pour l’affichage de la carte.
  for (const layer of layers) layer.forEach((n, i) => (n.x = layer.length === 1 ? 0.5 : i / (layer.length - 1)));

  // Liens sans croisement : chaque salle va vers la (ou les) plus proches.
  for (let l = 0; l < L - 1; l++) {
    const cur = layers[l];
    const nxt = layers[l + 1];
    const hit = new Set();
    cur.forEach((n, i) => {
      const t = cur.length === 1 ? null : i / (cur.length - 1);
      let targets;
      if (t === null) targets = nxt.map((_, j) => j);
      else {
        const pos = t * (nxt.length - 1);
        const a = Math.floor(pos + 1e-9);
        const b = Math.ceil(pos - 1e-9);
        targets = [...new Set([a, b])];
        if (targets.length === 1 && nxt.length > 1 && rng.chance(0.45)) {
          const extra = a + (rng.chance(0.5) ? 1 : -1);
          if (extra >= 0 && extra < nxt.length) targets.push(extra);
        }
      }
      targets.sort((x, y) => x - y);
      for (const j of targets) {
        n.next.push(nxt[j].id);
        hit.add(j);
      }
    });
    // Toute salle doit être atteignable.
    nxt.forEach((m, j) => {
      if (hit.has(j)) return;
      const t = nxt.length === 1 ? 0.5 : j / (nxt.length - 1);
      let best = cur[0];
      for (const c of cur) if (Math.abs(c.x - t) < Math.abs(best.x - t)) best = c;
      best.next.push(m.id);
      best.next.sort((p, q) => nodes[p].x - nodes[q].x);
    });
  }

  // Types de salles du milieu : surtout des combats, avec coffres, autels et élites.
  const middle = Object.values(nodes).filter((n) => n.type === 'combat' && n.layer >= 2);
  const shuffled = rng.shuffle(middle);
  const chests = Math.min(shuffled.length, floorIndex === 2 ? 1 : 2);
  let k = 0;
  for (let i = 0; i < chests; i++) shuffled[k++].type = 'chest';
  if (floorIndex < 2 && k < shuffled.length && rng.chance(0.8)) shuffled[k++].type = 'shrine';
  if (def.elite) {
    const elites = floorIndex === 1 ? 1 : 2;
    for (let i = 0; i < elites && k < shuffled.length; i++) shuffled[k++].type = 'elite';
  }
  // Une couche ne doit pas être entièrement sans combat sur toutes ses portes ? Pas
  // nécessaire : un chemin calme reste un choix stratégique.

  for (const n of Object.values(nodes)) {
    if (n.type === 'combat') {
      n.enemy = rng.weighted(def.enemies);
      // Groupes : seul dans la première salle, puis jusqu’à 2 ou 3 créatures.
      const max = n.layer <= 1 ? 1 : def.pack ?? 2;
      const size = 1 + (rng.chance(0.55) ? 1 : 0) + (max > 2 && rng.chance(0.3) ? 1 : 0);
      n.pack = [n.enemy];
      while (n.pack.length < Math.min(max, size)) n.pack.push(rng.weighted(def.enemies));
    } else if (n.type === 'elite') {
      n.enemy = def.elite;
      n.pack = rng.chance(0.5) ? [def.elite, 'skeleton'] : [def.elite];
    } else if (n.type === 'boss') {
      n.enemy = def.boss;
      n.pack = [def.boss];
    }
  }

  return { index: floorIndex, name: def.name, theme: def.theme, layers: layers.map((l) => l.map((n) => n.id)), nodes, start: layers[0][0].id };
}

/** Tous les chemins existent-ils du départ jusqu’à la fin ? (utilisé par les tests) */
export function reachableFromStart(floor) {
  const seen = new Set([floor.start]);
  const stack = [floor.start];
  while (stack.length) {
    const n = floor.nodes[stack.pop()];
    for (const m of n.next) if (!seen.has(m)) seen.add(m), stack.push(m);
  }
  return seen;
}
