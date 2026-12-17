// Interface : HUD de combat, HUD du donjon, panneaux (forge, équipement,
// carte, compétences, butin, fin de partie).
import { ITEMS, RARITY, SKILLS, ROOM_TYPES, MAX_ITEM_LEVEL, upgradeCost, ENEMIES } from '../game/data.js';
import { heroStats, itemStat } from '../game/rules.js';
import { sfx } from '../core/audio.js';

const $ = (id) => document.getElementById(id);
const ARROW = { left: 180, right: 0, up: -90, down: 90 };
export const gestureIcon = (g) =>
  g === 'tap' ? '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="8"/></svg>' : `<svg viewBox="0 0 40 40" style="transform:rotate(${ARROW[g]}deg)"><path d="M5 15h17V6l14 14-14 14v-9H5z"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const SLOT_NAMES = { weapon: 'Arme', shield: 'Bouclier', helmet: 'Heaume', armor: 'Armure' };

function statLine(id, lvl) {
  const it = ITEMS[id];
  const parts = [];
  const atk = itemStat(id, lvl, 'atk');
  if (it.slot === 'weapon') parts.push(`Dégâts ×${atk.toFixed(2)}`);
  else if (atk) parts.push(`Dégâts +${Math.round(atk * 100)} %`);
  if (it.slot === 'shield') parts.push(`Blocage ${Math.round(itemStat(id, lvl, 'block') * 100)} %`);
  const hp = itemStat(id, lvl, 'hp');
  if (hp) parts.push(`Vie +${Math.round(hp)}`);
  const focus = itemStat(id, lvl, 'focus');
  if (focus) parts.push(`Timing +${Math.round(focus * 100)} %`);
  const armor = itemStat(id, lvl, 'armor');
  if (armor) parts.push(`Armure ${Math.round(armor * 100)} %`);
  if (it.stats.breath) parts.push(`Souffle +${it.stats.breath}`);
  return parts.join(' · ');
}

export class UI {
  constructor(engine) {
    this.engine = engine;
    this.ringEl = $('ring');
    this.ringOuter = this.ringEl.children[1];
    this.ringIcon = this.ringEl.children[2];
    this.msgT = 0;
    this.combat = null;
  }

  // ————— Général —————
  show(id, on = true) {
    $(id).hidden = !on;
  }
  msg(text, cls = '', t = 1.1) {
    const m = $('msg');
    m.textContent = text;
    m.className = cls;
    m.hidden = false;
    m.style.animation = 'none';
    void m.offsetWidth;
    m.style.animation = '';
    this.msgT = t;
  }
  toast(text, t = 1.8) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = text;
    $('stage').append(d);
    setTimeout(() => d.remove(), t * 1000);
  }
  num(pos3d, text, cls) {
    const b = document.createElement('b');
    b.className = 'num ' + cls;
    b.textContent = text;
    const p = this.engine.project(pos3d);
    b.style.left = Math.min(Math.max(p.x, 74), this.engine.w - 74) + 'px';
    b.style.top = Math.max(p.y, 150) + 'px';
    $('fx').append(b);
    setTimeout(() => b.remove(), 1000);
  }
  vibrate(ms) {
    if (this.vibrateOn !== false) navigator.vibrate?.(ms);
  }
  tip(text) {
    const t = $('tip');
    t.hidden = !text;
    if (text) t.textContent = text;
  }
  fade(on) {
    $('fade').classList.toggle('on', on);
  }
  update(dt) {
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) $('msg').hidden = true;
    }
  }

  // ————— Combat —————
  bindCombat(c) {
    this.combat = c;
  }
  showCombatHud(on) {
    $('hud').hidden = !on;
    if (!on) {
      $('acts').hidden = true;
      $('seq').hidden = true;
      document.body.classList.remove('low');
    }
  }
  combatBars(s, def) {
    $('foeName').textContent = def.name;
    $('hhp').style.width = (s.hp / s.max) * 100 + '%';
    $('ehp').style.width = (s.ehp / s.emax) * 100 + '%';
    $('hn').textContent = Math.ceil(s.hp);
    $('en').innerHTML = [0, 1, 2, 3].map((i) => `<i class="${i < s.breath ? 'on' : ''}"></i>`).join('');
    const fx = [];
    if (s.poison) fx.push(`☠ poison ${s.poison}`);
    if (s.burn) fx.push(`✦ brûlure ${s.burn}`);
    if (s.stun) fx.push('étourdi');
    if (s.phase2) fx.push('fureur');
    $('foeFx').textContent = fx.join(' · ');
    document.body.classList.toggle('low', s.hp <= s.max * 0.25 && s.hp > 0);
    for (const b of $('acts').querySelectorAll('button')) b.disabled = (+b.dataset.cost || 0) > s.breath;
  }
  actions(list, breath, cb) {
    const a = $('acts');
    if (!list) {
      a.hidden = true;
      return;
    }
    a.className = list.length > 3 ? 'many' : '';
    a.innerHTML = '';
    list.forEach((x, i) => {
      const b = document.createElement('button');
      b.className = (i === 0 ? 'main ' : '') + (x.skill ? 'skill' : '');
      b.dataset.cost = x.cost ?? 0;
      b.dataset.act = x.id;
      b.innerHTML = `${esc(x.name)}<small>${esc(x.sub)}</small>`;
      b.disabled = (x.cost ?? 0) > breath;
      b.onclick = () => {
        sfx.ui();
        cb(x.id);
      };
      a.append(b);
    });
    a.hidden = false;
  }
  seq(list, foe) {
    const s = $('seq');
    if (!list) {
      s.hidden = true;
      return;
    }
    this.seqI = 0;
    s.innerHTML = list.map((g, i) => `<span class="${i ? '' : 'cur'}">${gestureIcon(g)}</span>`).join('');
    s.className = foe ? 'foe' : '';
    s.hidden = false;
  }
  seqMark(res) {
    const c = $('seq').children;
    if (c[this.seqI]) c[this.seqI].className = res;
    this.seqI++;
    if (c[this.seqI]) c[this.seqI].className = 'cur';
  }
  ring(cue) {
    if (!cue) {
      this.ringEl.hidden = true;
      return;
    }
    this.ringEl.className = (cue.kind === 'foe' ? 'parry ' : '') + (cue.g === 'tap' ? '' : 'swipe');
    this.ringIcon.innerHTML = cue.g === 'tap' ? '' : gestureIcon(cue.g);
    this.ringEl.hidden = false;
  }
  ringResult(res) {
    this.ringEl.classList.add(res);
  }
  ringFollow(cue, pos3d) {
    const p = this.engine.project(pos3d);
    const k = (cue.T - cue.t) / cue.T;
    p.x = Math.min(Math.max(p.x, 62), this.engine.w - 62);
    p.y = Math.min(Math.max(p.y, 150), this.engine.h - 260);
    this.ringEl.style.transform = `translate(${p.x}px,${p.y}px)`;
    this.ringOuter.style.transform = `scale(${Math.max(0.8, 1 + k * 1.9)})`;
    this.ringOuter.style.opacity = Math.min(1, Math.max(0, (1 - k) * 5));
  }

  // ————— Donjon —————
  dungeonHud(run, profile, on = true) {
    $('dhud').hidden = !on;
    if (!on) return;
    const st = heroStats(profile, run.skills);
    $('floorName').textContent = run.floor.name;
    $('gold').textContent = profile.gold;
    $('dhp').style.width = (run.hp / st.maxHp) * 100 + '%';
    $('dhpn').textContent = `${Math.ceil(run.hp)} / ${st.maxHp}`;
    $('skillIcons').innerHTML = Object.entries(run.skills)
      .map(([k, l]) => `<span title="${esc(SKILLS[k].name)}">${SKILLS[k].icon}${l > 1 ? `<sup>${l}</sup>` : ''}</span>`)
      .join('');
  }

  // ————— Panneaux —————
  panel(html, onClick) {
    const p = $('panel');
    p.innerHTML = html;
    p.hidden = false;
    p.onclick = (e) => {
      const b = e.target.closest('[data-a]');
      if (b && !b.disabled) {
        sfx.ui();
        onClick?.(b.dataset.a, b.dataset.v, b);
      }
    };
  }
  closePanel() {
    $('panel').hidden = true;
    $('panel').innerHTML = '';
  }
  get panelOpen() {
    return !$('panel').hidden;
  }

  skillPick(offer, skills, cb) {
    const cards = offer
      .map((id) => {
        const s = SKILLS[id];
        const lvl = (skills[id] ?? 0) + 1;
        return `<button class="skill-card" data-a="pick" data-v="${id}"><span class="ic">${s.icon}</span><h3>${esc(s.name)}<small>${lvl > 1 ? 'niveau ' + lvl : s.active ? 'nouvelle attaque' : ''}</small></h3><p>${esc(s.desc(lvl))}</p></button>`;
      })
      .join('');
    this.panel(`<h2>Une compétence</h2><p class="sub">Choisis-en une. Elle dure jusqu’à ta mort.</p><div class="skills">${cards}</div>`, (a, v) => {
      if (a === 'pick') {
        this.closePanel();
        cb(v);
      }
    });
  }

  loot({ gold, item, kind }, profile, cb) {
    let body = `<div class="big gold">${gold}</div><p>pièces d’or</p>`;
    if (item) {
      const it = ITEMS[item];
      const lvl = profile.items[item]?.lvl ?? 1;
      body += `<div class="card on" style="width:100%"><h3 style="color:${RARITY[it.rarity].color}">${esc(it.name)}</h3><span class="rar">${SLOT_NAMES[it.slot]}</span><p class="desc">${kind === 'new' ? 'Nouvel objet ! Tu peux l’équiper au camp ou tout de suite.' : kind === 'level' ? `Déjà possédé : il passe au niveau ${lvl}.` : 'Déjà au niveau maximal : transformé en or.'}</p><p class="stats">${statLine(item, lvl)}</p></div>`;
    }
    const canEquip = item && kind === 'new';
    this.panel(`<h2>Le coffre</h2><div class="loot">${body}</div><div class="foot">${canEquip ? `<button class="go" data-a="equip">Équiper</button><button class="ghost" data-a="ok">Garder pour plus tard</button>` : '<button class="go" data-a="ok">Continuer</button>'}</div>`, (a) => {
      this.closePanel();
      cb(a === 'equip');
    });
  }

  shrine(heal, cb) {
    this.panel(`<h2>L’autel de sang</h2><div class="loot"><p>Tu bois au calice.</p><div class="big" style="color:#cfe0cf">+${heal} PV</div></div><div class="foot"><button class="go" data-a="ok">Continuer</button></div>`, () => {
      this.closePanel();
      cb();
    });
  }

  map(run, cb) {
    const f = run.floor;
    const L = f.layers.length;
    const pos = (n) => ({ x: 10 + n.x * 80, y: 92 - (n.layer / (L - 1)) * 84 });
    const here = f.nodes[run.at];
    let lines = '';
    let nodes = '';
    for (const n of Object.values(f.nodes)) {
      const a = pos(n);
      for (const m of n.next) {
        const b = pos(f.nodes[m]);
        const lit = n.id === run.at || (n.visited && f.nodes[m].visited);
        lines += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${lit ? '#e4dfd6' : '#57524c'}" stroke-width="${lit ? 0.6 : 0.35}" ${lit ? '' : 'stroke-dasharray="1.2 1"'}/>`;
      }
      const cls = [n.type, n.id === run.at ? 'here' : '', n.visited && n.id !== run.at ? 'done' : '', here.next.includes(n.id) ? 'next' : ''].join(' ');
      nodes += `<span class="node ${cls}" style="left:${a.x}%;top:${a.y}%">${ROOM_TYPES[n.type].icon || '●'}</span>`;
    }
    const legend = ['combat', 'elite', 'chest', 'shrine', 'stairs', 'boss'].map((k) => `<span>${ROOM_TYPES[k].icon} ${ROOM_TYPES[k].name}</span>`).join('');
    this.panel(`<h2>${esc(f.name)}</h2><p class="sub">Étage ${run.floorIndex + 1} sur 3. Choisis ta porte au fond de chaque salle.</p><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div><div class="legend">${legend}</div><div class="foot"><button class="go" data-a="ok">Fermer</button></div>`, () => {
      this.closePanel();
      cb?.();
    });
  }

  gear(profile, onEquip, onClose, tab = 'weapon') {
    const render = (tab) => {
      const tabs = Object.entries(SLOT_NAMES).map(([k, v]) => `<button data-a="tab" data-v="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('');
      const list = Object.entries(ITEMS)
        .filter(([, it]) => it.slot === tab)
        .map(([id, it]) => {
          const own = profile.items[id];
          const on = profile.equipped[tab] === id;
          if (!own) return `<div class="card locked"><h3>???</h3><span class="rar" style="color:${RARITY[it.rarity].color}">${RARITY[it.rarity].name}</span><p class="desc">${it.bossOnly ? 'Trophée du Roi sans tombe.' : 'À trouver dans les coffres du donjon.'}</p></div>`;
          const lv = Array.from({ length: MAX_ITEM_LEVEL }, (_, i) => `<i class="${i < own.lvl ? 'on' : ''}"></i>`).join('');
          return `<div class="card ${on ? 'on' : ''}"><h3 style="color:${RARITY[it.rarity].color}">${esc(it.name)}</h3><span class="lvl">${lv}</span>${it.desc ? `<p class="desc">${esc(it.desc)}</p>` : ''}<p class="stats">${statLine(id, own.lvl)}</p><div class="btns">${on ? '<button disabled>Équipé</button>' : `<button data-a="equip" data-v="${id}">Équiper</button>`}</div></div>`;
        })
        .join('');
      const st = heroStats(profile, {});
      this.panel(`<h2>Équipement</h2><p class="sub">Vie ${st.maxHp} · Dégâts ×${st.atk.toFixed(2)} · Blocage ${Math.round(st.block * 100)} %</p><div class="tabs">${tabs}</div><div class="scroll">${list}</div><div class="foot"><button class="go" data-a="close">Retour</button></div>`, (a, v) => {
        if (a === 'tab') render(v);
        if (a === 'equip') {
          profile = onEquip(v);
          render(tab);
        }
        if (a === 'close') {
          this.closePanel();
          onClose();
        }
      });
    };
    render(tab);
  }

  forge(profile, onUpgrade, onClose) {
    const render = () => {
      const list = Object.entries(ITEMS)
        .filter(([id]) => profile.items[id])
        .sort((a, b) => (profile.equipped[a[1].slot] === a[0] ? -1 : 0) - (profile.equipped[b[1].slot] === b[0] ? -1 : 0))
        .map(([id, it]) => {
          const own = profile.items[id];
          const cost = upgradeCost(id, own.lvl);
          const lv = Array.from({ length: MAX_ITEM_LEVEL }, (_, i) => `<i class="${i < own.lvl ? 'on' : ''}"></i>`).join('');
          const next = cost == null ? '' : `<p class="stats">Niveau ${own.lvl + 1} : ${statLine(id, own.lvl + 1)}${own.lvl + 1 === 4 ? ' · runes rouges' : ''}</p>`;
          return `<div class="card ${profile.equipped[it.slot] === id ? 'on' : ''}"><h3 style="color:${RARITY[it.rarity].color}">${esc(it.name)}</h3><span class="lvl">${lv}</span><p class="stats">${SLOT_NAMES[it.slot]} · ${statLine(id, own.lvl)}</p>${next}<div class="btns">${cost == null ? '<button disabled>Niveau maximal</button>' : `<button class="buy" data-a="up" data-v="${id}" ${profile.gold < cost ? 'disabled' : ''}>Améliorer · ◆ ${cost}</button>`}</div></div>`;
        })
        .join('');
      this.panel(`<h2>La Forge</h2><p class="sub">Ton or : <span class="gold">${profile.gold}</span>. L’équipement amélioré change d’aspect.</p><div class="scroll">${list}</div><div class="foot"><button class="go" data-a="close">Retour</button></div>`, (a, v) => {
        if (a === 'up') {
          profile = onUpgrade(v);
          render();
        }
        if (a === 'close') {
          this.closePanel();
          onClose();
        }
      });
    };
    render();
  }

  chronicle(profile, onClose, onReset) {
    const s = profile.stats;
    const rows = [
      ['Descentes', s.runs],
      ['Morts', s.deaths],
      ['Victoires sur le roi', s.wins],
      ['Étage le plus profond', s.bestFloor || '—'],
      ['Créatures tuées', s.kills],
      ['Gestes parfaits', s.perfects],
      ['Cycle', profile.cycle ? `${profile.cycle + 1} (ennemis renforcés)` : '1'],
    ];
    this.panel(`<h2>Chroniques</h2><div class="stats-list">${rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div><div class="scroll"></div><div class="foot"><button class="go" data-a="close">Retour</button><button class="ghost small" data-a="reset">Effacer la sauvegarde</button></div>`, (a, v, el) => {
      if (a === 'close') {
        this.closePanel();
        onClose();
      }
      if (a === 'reset') {
        if (el.dataset.sure) {
          this.closePanel();
          onReset();
        } else {
          el.dataset.sure = 1;
          el.textContent = 'Toucher encore pour tout effacer';
          el.style.color = '#ff6a5c';
        }
      }
    });
  }

  death(run, cb) {
    const lost = Object.keys(run.skills).map((k) => SKILLS[k].name);
    this.panel(`<h2 class="red">Tu es mort</h2><div class="end-sum"><p>${esc(run.floor.name)}, salle ${run.rooms}.</p><p><span class="gold">${run.gold}</span> gagnés pendant cette descente, gardés au camp.</p><p>${run.kills} créature${run.kills > 1 ? 's' : ''} tuée${run.kills > 1 ? 's' : ''}, ${run.perfects} geste${run.perfects > 1 ? 's' : ''} parfait${run.perfects > 1 ? 's' : ''}.</p>${lost.length ? `<p class="lost">Compétences perdues : ${esc(lost.join(', '))}.</p>` : ''}<p class="lost">Améliore ton équipement à la forge, puis redescends.</p></div><div class="foot"><button class="go" data-a="ok">Retour au camp</button></div>`, () => {
      this.closePanel();
      cb();
    });
  }

  victory(run, profile, cb) {
    this.panel(`<h2>Le roi est tombé</h2><div class="end-sum"><p>Le Roi sans tombe retourne à la poussière.</p><p><span class="gold">${run.gold}</span> gagnés pendant cette descente.</p><p>Tu emportes sa couronne brisée.</p><p class="lost">Le donjon se réveille, plus cruel : cycle ${profile.cycle + 1}.</p></div><div class="foot"><button class="go" data-a="ok">Retour au camp</button></div>`, () => {
      this.closePanel();
      cb();
    });
  }

  floorIntro(name, index) {
    this.msg(name, 'big', 2.2);
    this.toast(`Étage ${index + 1} sur 3`, 2);
  }

  enemyName(id) {
    return ENEMIES[id]?.name ?? '';
  }
}
