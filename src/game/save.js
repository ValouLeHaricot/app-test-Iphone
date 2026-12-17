// Sauvegarde : le profil (or, équipement, statistiques) survit à la mort.
// La partie en cours (run) est aussi gardée pour reprendre après fermeture.

import { STARTING_GEAR, ITEMS, upgradeCost, MAX_ITEM_LEVEL } from './data.js';

const KEY = 'la-crypte-save-v1';
export const SAVE_VERSION = 1;

export function newProfile() {
  const items = {};
  for (const id of Object.values(STARTING_GEAR)) items[id] = { lvl: 1 };
  return {
    v: SAVE_VERSION,
    gold: 0,
    items,
    equipped: { ...STARTING_GEAR },
    stats: { runs: 0, deaths: 0, wins: 0, bestFloor: 0, kills: 0, perfects: 0 },
    cycle: 0,
    seenIntro: false,
    settings: { sound: true, vibrate: true },
  };
}

/** Répare une sauvegarde incomplète ou ancienne au lieu de l’effacer. */
export function migrate(data) {
  const base = newProfile();
  if (!data || typeof data !== 'object') return base;
  const p = { ...base, ...data, stats: { ...base.stats, ...(data.stats ?? {}) }, settings: { ...base.settings, ...(data.settings ?? {}) } };
  p.items = {};
  for (const [id, v] of Object.entries(data.items ?? {})) if (ITEMS[id]) p.items[id] = { lvl: Math.min(MAX_ITEM_LEVEL, Math.max(1, v?.lvl | 0 || 1)) };
  for (const id of Object.values(STARTING_GEAR)) p.items[id] ??= { lvl: 1 };
  p.equipped = { ...STARTING_GEAR };
  for (const [slot, id] of Object.entries(data.equipped ?? {})) if (ITEMS[id]?.slot === slot && p.items[id]) p.equipped[slot] = id;
  p.gold = Math.max(0, Math.floor(Number(data.gold) || 0));
  p.v = SAVE_VERSION;
  return p;
}

export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { profile: newProfile(), run: null };
    const data = JSON.parse(raw);
    return { profile: migrate(data.profile), run: data.run ?? null };
  } catch {
    return { profile: newProfile(), run: null };
  }
}

export function save(profile, run, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify({ profile, run }));
  } catch {
    /* stockage plein ou interdit : on continue sans sauvegarder */
  }
}

export function wipe(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(KEY);
  } catch {}
}

export function equip(profile, itemId) {
  const it = ITEMS[itemId];
  if (!it || !profile.items[itemId]) return profile;
  return { ...profile, equipped: { ...profile.equipped, [it.slot]: itemId } };
}

/** Améliore un objet à la forge si l’or suffit. */
export function upgrade(profile, itemId) {
  const cur = profile.items[itemId];
  if (!cur) return { profile, ok: false, reason: 'absent' };
  const cost = upgradeCost(itemId, cur.lvl);
  if (cost == null) return { profile, ok: false, reason: 'max' };
  if (profile.gold < cost) return { profile, ok: false, reason: 'or', cost };
  return { profile: { ...profile, gold: profile.gold - cost, items: { ...profile.items, [itemId]: { lvl: cur.lvl + 1 } } }, ok: true, cost };
}
