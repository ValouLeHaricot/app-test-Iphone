// Construction des salles en code. Chaque salle tire au hasard sa taille et
// une disposition propre à son étage : nef, ossuaire, sarcophages, crypte
// inondée ; cellules, torture, puits, corps de garde ; galerie, antichambre.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { textures } from '../render/textures.js';
import { makeRng, clamp, smooth } from '../core/util.js';
import { ROOM_TYPES } from '../game/data.js';
import { Builder, mats, glowMat, labelSprite, disposeGroup } from './builder.js';

export { Builder, glowMat, labelSprite };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const LAYOUTS = {
  crypt: ['nef', 'ossuaire', 'sarcophages', 'inondee'],
  prison: ['cellules', 'torture', 'puits', 'garde'],
  throne: ['galerie', 'antichambre'],
};
export const LAYOUT_NAMES = {
  nef: 'La nef',
  ossuaire: 'L’ossuaire',
  sarcophages: 'Les tombeaux',
  inondee: 'La crypte inondée',
  cellules: 'Les cellules',
  torture: 'La salle des tourments',
  puits: 'Le puits',
  garde: 'Le corps de garde',
  galerie: 'La galerie',
  antichambre: 'L’antichambre',
  trone: 'Le trône',
};

let linkGeo = null;

/**
 * Construit une salle.
 * @param scene  scène three.js
 * @param opt    { theme, type, seed, doors: [{id, type}], floorIndex, rig, layout? }
 */
export function buildRoom(scene, opt) {
  const rng = makeRng(opt.seed ?? 1);
  const t = textures();
  const M = mats();
  const rig = opt.rig;
  rig.reset();
  const group = new THREE.Group();
  const b = new Builder(rng);
  const updaters = [];
  const obstacles = [];
  const candles = [];
  const theme = opt.theme;
  const type = opt.type;
  const layout = type === 'boss' ? 'trone' : opt.layout ?? rng.pick(LAYOUTS[theme]);

  // ————— Dimensions —————
  const narrow = layout === 'ossuaire' || layout === 'puits';
  const hw = narrow ? rng.range(2.8, 3.1) : layout === 'galerie' || layout === 'trone' ? 3.7 : rng.range(3.0, 3.6);
  const z0 = type === 'boss' ? -9 : -rng.range(type === 'stairs' ? 8 : 6.9, 9.4);
  const z1 = 8.6;
  const B = { x0: -hw, x1: hw, z0, z1 };
  const bounds = { x0: -hw + 0.6, x1: hw - 0.6, z0: z0 + 0.75, z1: z1 - 0.8 };
  const heroStart = V(-0.1, 0, 5.6);
  const foeSpots = [V(0.25, 0, -2.6), V(-1.5, 0, -3.8), V(1.6, 0, -4.1)].map((p) => {
    p.x = clamp(p.x, bounds.x0 + 0.3, bounds.x1 - 0.3);
    p.z = Math.max(p.z, z0 + 2.2);
    return p;
  });
  const fog = theme === 'prison' ? 0x14120f : theme === 'throne' ? 0x120d0e : layout === 'inondee' ? 0x111519 : 0x15161a;
  scene.fog.color.set(fog);
  scene.fog.density = theme === 'throne' ? 0.04 : layout === 'inondee' ? 0.06 : 0.05;

  b.floorTiles(B, theme === 'prison' ? 'cobbles' : theme === 'throne' ? 'checker' : 'slabs');
  const sideH = (k) => (s) => 1.4 + k * s + Math.sin(s * 17) * 0.5;
  b.wall(-hw, z1, -hw, z0, sideH(3.6));
  b.wall(hw, z0, hw, z1, (s) => 4.8 - 3.4 * s + Math.sin(s * 13) * 0.5);

  // ————— Portes au fond —————
  const doors = [];
  const n = opt.doors.length;
  const spread = Math.min(2.4, hw - 1.0);
  const doorXs = n === 0 ? [] : n === 1 ? [0] : n === 2 ? [-spread * 0.62, spread * 0.62] : [-spread, 0, spread];
  b.wall(-hw, z0, hw, z0, () => 5.5, doorXs.map((x) => ({ x, w: 1.5, h: 2.6 })));
  for (const [i, x] of doorXs.entries()) {
    b.pillar(x - 1.0, z0 + 0.05, 3, 0.2);
    b.pillar(x + 1.0, z0 + 0.05, 3, 0.2);
    b.arch(x - 0.95, x + 0.95, z0, 2.9, 0.6);
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3), M.dark);
    dark.position.set(x, 1.4, z0 - 0.3);
    group.add(dark);
    const info = ROOM_TYPES[opt.doors[i].type];
    const danger = opt.doors[i].type === 'boss' || opt.doors[i].type === 'elite';
    const sp = labelSprite(info.icon, info.name, danger ? '#ff5a4a' : '#e4dfd6');
    sp.position.set(x, 3.75, z0 + 0.4);
    sp.scale.set(1.5, 0.94, 1);
    group.add(sp);
    const glow = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1.2, 0.15, 0.08), 0));
    glow.position.set(x, 0.1, z0 + 0.9);
    glow.scale.set(2.2, 1.2, 1);
    group.add(glow);
    doors.push({ id: opt.doors[i].id, type: opt.doors[i].type, pos: V(x, 0, z0 + 0.9), label: sp, glow });
  }

  // ————— Éléments réutilisables —————
  const flame = (x, y, z, sx, sy, c = new THREE.Color(5, 1.5, 0.6)) => {
    const f = new THREE.Sprite(glowMat(t.glow, c, 1));
    f.position.set(x, y, z);
    f.scale.set(sx, sy, 1);
    group.add(f);
    return f;
  };
  const halo = (x, y, z, s, o = 0.35) => {
    const h = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1, 0.14, 0.05), o));
    h.position.set(x, y, z);
    h.scale.setScalar(s);
    group.add(h);
    return h;
  };
  const candleCluster = (x, z, y0 = 0, light = true) => {
    const flames = [];
    for (const [dx, dz, h] of [[-0.22, 0.05, 0.34], [0.02, -0.08, 0.24], [0.2, 0.12, 0.15], [-0.02, 0.2, 0.1]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, h, 8), M.candle);
      c.position.set(x + dx, y0 + h / 2, z + dz);
      c.castShadow = true;
      group.add(c);
      flames.push(flame(x + dx, y0 + h + 0.06, z + dz, 0.07, 0.15));
      halo(x + dx, y0 + h + 0.06, z + dz, 0.8);
    }
    if (light) candles.push({ L: rig.point(0xff3a1c, 7, 6, 1.7, V(x, y0 + 0.62, z + 0.1)), flames, base: 7 });
    else candles.push({ L: null, flames, base: 0 });
  };
  const altar = (x, z) => {
    b.block(x, 0.3, z, 0.85, 0.6, 0.7, { ry: 0.1 });
    b.block(x, 0.66, z, 1, 0.14, 0.85, { ry: 0.1 });
    obstacles.push([x, z, 0.8]);
    candleCluster(x, z, 0.73);
  };
  const torch = (x, z, side) => {
    b.block(x, 1.95, z, 0.12, 0.3, 0.12, { t: 0.6 });
    b.block(x - side * 0.08, 1.8, z, 0.18, 0.06, 0.06, { list: b.iron });
    const f = flame(x, 2.15, z, 0.22, 0.4, new THREE.Color(5, 1.3, 0.4));
    halo(x, 2.15, z, 1.4, 0.4);
    candles.push({ L: rig.point(0xff4a1a, 8, 7, 1.6, V(x + side * 0.4, 2.3, z)), flames: [f], base: 8 });
  };
  const brazier = (x, z) => {
    b.cyl(x, 0.45, z, 0.32, 0.18, 0.18, { list: b.iron, seg: 12 });
    b.cyl(x, 0.22, z, 0.05, 0.08, 0.44, { list: b.iron });
    for (const a of [0, 2.1, 4.2]) b.cyl(x + Math.cos(a) * 0.2, 0.2, z + Math.sin(a) * 0.2, 0.025, 0.025, 0.45, { list: b.iron, rz: Math.cos(a) * 0.3, rx: Math.sin(a) * 0.3 });
    const f = flame(x, 0.85, z, 0.5, 0.7, new THREE.Color(6, 1.2, 0.3));
    halo(x, 0.8, z, 1.8, 0.45);
    candles.push({ L: rig.point(0xff3010, 10, 8, 1.5, V(x, 1.4, z)), flames: [f], base: 10 });
    obstacles.push([x, z, 0.5]);
  };
  const banners = [];
  const banner = (x, y, z, w, h, ry, k = 0) => {
    const g = new THREE.PlaneGeometry(w, h, 6, 10);
    g.translate(0, -h / 2, 0);
    const m = new THREE.Mesh(g, M.bannerMats[k % M.bannerMats.length]);
    m.position.set(x, y + 0.8, z + 0.45);
    m.rotation.y = ry;
    m.castShadow = true;
    m.userData.p = g.attributes.position.array.slice();
    group.add(m);
    banners.push(m);
  };
  const chain = (x, z, len, top = 5.6) => {
    linkGeo ??= new THREE.TorusGeometry(0.03, 0.009, 5, 10);
    const c = new THREE.Group();
    for (let k = 0; k < len / 0.07; k++) {
      const l = new THREE.Mesh(linkGeo, M.iron);
      l.position.y = -k * 0.07;
      l.rotation.y = (k % 2) * Math.PI / 2;
      c.add(l);
    }
    c.position.set(x, top, z);
    group.add(c);
    const ph = rng.next() * 6;
    updaters.push((dt, time) => (c.rotation.z = Math.sin(time * 0.8 + ph) * 0.05));
    return c;
  };
  const water = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.water);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.06, z);
    m.receiveShadow = true;
    group.add(m);
  };
  const sideX = (k = 1.0) => hw - k;
  const zs = (step, from = z0 + 2, to = z1 - 2) => {
    const out = [];
    for (let z = from; z < to; z += step) out.push(z);
    return out;
  };
  // Le chemin central (x de -1.4 à 1.4) reste libre pour marcher jusqu’aux portes.

  // ————— Dispositions —————
  // A : contre le mur ; C : ligne de décor ; le chemin central (|x| < 1.2) reste libre.
  const A = hw - 0.55;
  const C = hw - 1.05;
  const L = {
    nef() {
      for (const s of [-1, 1]) for (const z of [z0 + 3.4, 0.2, 4.4]) b.pillar(s * C, z + (s > 0 ? 1 : 0), 4.6, 0.3);
      for (const s of [-1, 1]) {
        b.statue(s * C, z0 + 1.6, -s * 0.5);
        obstacles.push([s * C, z0 + 1.6, 0.75]);
      }
      for (const s of [-1, 1]) for (const z of [z0 + 3.4, 0.2, 4.4]) obstacles.push([s * C, z + (s > 0 ? 1 : 0), 0.5]);
      banner(A, 3.4, -3, 0.9, 2.3, -0.25, 0);
      banner(-A, 3.3, 2.2, 0.9, 2, 0.3, 2);
      if (type !== 'chest' && type !== 'shrine') {
        altar(-C, -1.6);
        altar(C, 2.6);
      }
    },
    ossuaire() {
      for (const z of zs(1.5, z0 + 1.4, z1 - 1.4)) {
        b.niche(-hw + 0.35, z, -1);
        b.niche(hw - 0.35, z, 1);
      }
      for (let i = 0; i < 5; i++) b.bonePile(rng.pick([-1, 1]) * rng.range(1.5, C), rng.range(z0 + 2, 6), 10);
      b.pillar(-C + 0.2, 2.5, 4, 0.28, true);
      b.pillar(C - 0.2, -1.5, 4, 0.28, true);
      obstacles.push([-C + 0.2, 2.5, 0.55], [C - 0.2, -1.5, 0.55]);
      candleCluster(-C, -0.4, 0, true);
      candleCluster(C, 3.6, 0, true);
      candleCluster(C - 0.2, z0 + 1.6, 0, false);
    },
    sarcophages() {
      for (const s of [-1, 1])
        for (const z of zs(2.7, z0 + 2.6, z1 - 2.2)) {
          const x = s * (A - 0.35);
          b.sarcophagus(x, z, 0, rng.chance(0.3));
          obstacles.push([x, z - 0.6, 0.7], [x, z + 0.6, 0.7]);
        }
      candleCluster(-1.3, 1.0, 0, true);
      candleCluster(1.35, -3.6, 0, true);
      banner(-A, 3.2, -1, 0.8, 2.2, 0.25, 1);
      banner(A, 3.0, 3.5, 0.8, 2.0, -0.25, 3);
    },
    inondee() {
      water(-hw + (hw - 1.3) / 2, (z0 + z1) / 2, hw - 1.3, z1 - z0);
      water(hw - (hw - 1.3) / 2, (z0 + z1) / 2, hw - 1.3, z1 - z0);
      for (const z of [z0 + 3, 1.5]) {
        b.pillar(-C, z, 4.6, 0.3, rng.chance(0.5));
        b.pillar(C, z + 1.3, 4.6, 0.3, rng.chance(0.5));
        obstacles.push([-C, z, 0.55], [C, z + 1.3, 0.55]);
      }
      b.rubble(-C, 4.6, 10, 0.6);
      b.rubble(C, -3.2, 8, 0.6);
      b.coffin(-C, -1.4, 0.3);
      candleCluster(1.4, 3.6, 0, true);
      candleCluster(-1.4, -4, 0, true);
    },
    cellules() {
      for (const side of [-1, 1])
        for (let z = z0 + 1.5; z < z1 - 2.5; z += 2.6) {
          b.pillar(side * (hw - 0.1), z, 3.6, 0.2);
          for (let k = 1; k < 7; k++) b.cyl(side * (hw - 0.45), 1.3, z + k * 0.36, 0.02, 0.02, 2.6, { list: b.iron, seg: 5 });
          b.block(side * (hw - 0.45), 2.55, z + 1.3, 0.06, 0.06, 2.5, { list: b.iron, plain: true });
          if (rng.chance(0.5)) b.bonePile(side * (hw - 0.1), z + 1.3, 5);
          if (rng.chance(0.4)) b.strawPile(side * (hw - 0.15), z + 1.0, 0.7);
        }
      for (let i = 0; i < 4; i++) chain(rng.range(-1.6, 1.6), rng.range(-6, 4), rng.range(1, 2.4));
      torch(-hw + 0.3, -2.5, -1);
      torch(hw - 0.3, 2.2, 1);
      banner(0, 4.6, z0 + 0.4, 1.2, 2.4, 0, 1);
    },
    torture() {
      b.rack(-C + 0.1, -0.4, 0);
      obstacles.push([-C + 0.1, -1.0, 0.6], [-C + 0.1, 0.2, 0.6]);
      b.table(C, 2.8, Math.PI / 2);
      obstacles.push([C, 2.4, 0.55], [C, 3.2, 0.55]);
      b.cage(C, z0 + 2.4);
      obstacles.push([C, z0 + 2.4, 0.6]);
      chain(-1.6, 3.6, 1.3, 5.6);
      b.cage(-1.6, 3.6, 3.15, 0.7);
      brazier(-C, z0 + 2.4);
      brazier(C, -1.6);
      for (let i = 0; i < 3; i++) chain(rng.range(-1.5, 1.5), rng.range(-5, 2), rng.range(1.2, 2.2));
      b.bonePile(-1.6, 5.4, 6);
      b.strawPile(C, 5.4);
    },
    puits() {
      b.grate(0, 1.6, 2.0, 2.0);
      for (const [x, z] of [[-1.15, 0.55], [1.15, 0.55], [-1.15, 2.65], [1.15, 2.65]]) b.block(x, 0.2, z, 0.28, 0.4, 0.28, { t: 0.8 });
      for (let i = 0; i < 4; i++) chain(rng.range(-0.7, 0.7), 1.6 + rng.range(-0.7, 0.7), rng.range(2.4, 3.6));
      for (let i = 0; i < 5; i++) b.barrel(rng.pick([-1, 1]) * rng.range(C, A - 0.1), rng.range(z0 + 2, 6), rng.chance(0.3));
      torch(-hw + 0.3, -1, -1);
      torch(hw - 0.3, 3.8, 1);
      b.rubble(C, z0 + 2.2, 9, 0.5);
      const pit = halo(0, -0.2, 1.6, 2.4, 0.25);
      updaters.push((dt, time) => (pit.material.opacity = 0.2 + Math.sin(time * 1.3) * 0.06));
    },
    garde() {
      b.table(-C, 1.2, 0.1);
      obstacles.push([-C, 0.6, 0.55], [-C, 1.8, 0.55]);
      for (let i = 0; i < 4; i++) b.barrel(rng.range(C, A - 0.1), rng.range(z0 + 2, 5), rng.chance(0.25));
      for (let i = 0; i < 5; i++) b.crate(rng.pick([-1, 1]) * rng.range(C, A - 0.15), rng.range(z0 + 2, 6), rng.range(0.4, 0.6));
      b.weaponRack(-hw + 0.4, -2.5, Math.PI / 2);
      b.weaponRack(hw - 0.4, 4, -Math.PI / 2);
      torch(-hw + 0.3, 4, -1);
      brazier(C, -2.2);
      b.strawPile(-C, z0 + 2);
    },
    galerie() {
      for (const s of [-1, 1]) for (const z of [-5.5, -1.5, 2.5]) {
        b.pillar(s * C, z, 5.6, 0.36);
        obstacles.push([s * C, z, 0.55]);
      }
      const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.9, z1 - z0), M.carpet);
      carpet.rotation.x = -Math.PI / 2;
      carpet.position.set(0, 0.012, (z0 + z1) / 2);
      carpet.receiveShadow = true;
      group.add(carpet);
      brazier(-1.6, -3.6);
      brazier(1.6, -3.6);
      for (const s of [-1, 1]) for (const z of [-3.5, 0.5, 4.5]) banner(s * A, 4.2, z, 0.8, 2.6, -s * 0.3, z > 0 ? 0 : 2);
    },
    antichambre() {
      for (const [x, z, br] of [[-C, -4, false], [C, -3, true], [-C, 1.5, true], [C, 3.5, false]]) {
        b.statue(x, z, x < 0 ? 0.6 : -0.6, br);
        obstacles.push([x, z, 0.75]);
      }
      const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 9), M.carpet);
      carpet.rotation.x = -Math.PI / 2;
      carpet.position.set(0, 0.012, 1.5);
      group.add(carpet);
      b.rubble(1.5, 0.5, 10, 0.5);
      b.rubble(-1.5, -1.5, 6, 0.5);
      brazier(-1.5, z0 + 2.2);
      brazier(1.5, z0 + 2.2);
      banner(-A, 3.6, -1.5, 0.9, 2.8, 0.25, 3);
      banner(A, 3.6, 1.0, 0.9, 2.8, -0.25, 1);
    },
    trone() {
      L.galerie();
    },
  };
  L[layout]();

  // ————— Objets propres au type de salle —————
  const props = {};
  if (type === 'chest') props.chest = makeChest(group);
  if (type === 'shrine') props.shrine = makeShrine(group, t, candles, rig);
  if (type === 'stairs') props.stairs = makeStairs(group, b);
  if (type === 'boss') props.throne = makeThrone(b, z0);
  for (const p of Object.values(props)) if (p?.obstacle) obstacles.push(p.obstacle);

  // Os épars et flaques de sang.
  for (let i = 0; i < 3; i++) b.bonePile(rng.range(-hw + 0.8, hw - 0.8), rng.range(z0 + 3, 4.5), 4);
  for (let i = 0; i < 4; i++) {
    const s = rng.range(0.8, 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), M.blood);
    m.rotation.set(-Math.PI / 2, 0, rng.next() * 6);
    m.position.set(rng.range(-hw + 1, hw - 1), 0.025, rng.range(z0 + 3, 3));
    m.receiveShadow = true;
    group.add(m);
  }

  b.build(group, { floorMat: theme === 'throne' ? M.polished : M.floor });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 50), M.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  group.add(ground);

  // ————— Lune, rayons, brume, poussière —————
  rig.sky({
    hemiI: theme === 'throne' ? 0.4 : 0.5,
    moonColor: theme === 'prison' ? 0xd9d2cc : 0xdfe6ff,
    moonI: theme === 'prison' ? 2.4 : layout === 'inondee' ? 2.8 : 3.4,
    moonPos: [-4.5, 9, -9],
    box: [-hw - 1, hw + 1, 9.5, -9.5],
  });
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.glow, color: new THREE.Color(0.95, 1, 1.1), opacity: theme === 'crypt' ? 0.8 : 0.35, transparent: true, depthWrite: false, fog: false }));
  back.position.set(-0.6, 4.2, z0 - 8);
  back.scale.set(15, 13, 1);
  group.add(back);
  const rays = [];
  const nRays = theme === 'prison' ? 2 : layout === 'ossuaire' ? 1 : 5;
  for (let i = 0; i < nRays; i++) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + i * 0.22, 11), rayMat());
    r.position.set(-hw * 0.6 + i * hw * 0.28, 3, z0 + 2.4);
    r.rotation.set(0.62, 0, 0.42);
    group.add(r);
    rays.push(r);
  }
  const mists = [];
  const nMist = layout === 'inondee' ? 22 : 16;
  for (let i = 0; i < nMist; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.smoke, color: 0x8c929c, opacity: 0.13, transparent: true, depthWrite: false, rotation: rng.next() * 6 }));
    const far = i < 9;
    const sz = rng.range(3, 4.6);
    s.position.set(rng.range(-4, 4), sz * (layout === 'inondee' && !far ? 0.15 : 0.3), far ? rng.range(z0 - 1, z0 + 3) : rng.range(-3, 7));
    s.scale.set(sz, sz * 0.6, 1);
    s.material.opacity = far ? 0.2 : layout === 'inondee' ? 0.07 : 0.035;
    group.add(s);
    mists.push({ s, v: rng.range(-0.12, 0.12), o: s.material.opacity });
  }
  const dustGeo = new THREE.BufferGeometry();
  const dust = new Float32Array(140 * 3);
  for (let i = 0; i < 140; i++) dust.set([rng.range(-hw, hw), rng.range(0.2, 4.5), rng.range(z0 + 1, 6)], i * 3);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  group.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: t.glow, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xc8d0e0 })));

  scene.add(group);

  const update = (dt, time, heroPos) => {
    candles.forEach((c, i) => {
      const f = 0.85 + Math.sin(time * 11 + i * 4) * 0.07 + Math.sin(time * 23 + i) * 0.06;
      if (c.L) c.L.intensity = c.base * f;
      c.flames.forEach((s, k) => {
        s.userData.h ??= s.scale.y;
        s.scale.y = s.userData.h * (0.9 + Math.sin(time * 13 + k * 2 + i) * 0.14);
      });
    });
    mists.forEach((m) => {
      m.s.position.x += m.v * dt;
      if (Math.abs(m.s.position.x) > 5) m.v *= -1;
      m.s.material.opacity = m.o * (0.8 + 0.2 * Math.sin(time * 0.5 + m.v * 90));
    });
    rays.forEach((r, i) => (r.material.uniforms.o.value = 0.085 + 0.03 * Math.sin(time * 0.4 + i * 1.7)));
    for (let i = 0; i < 140; i++) {
      dust[i * 3] += Math.sin(time * 0.3 + i) * 0.0015;
      dust[i * 3 + 1] -= dt * 0.04;
      if (dust[i * 3 + 1] < 0.05) dust[i * 3 + 1] = 4.5;
    }
    dustGeo.attributes.position.needsUpdate = true;
    banners.forEach((m, k) => {
      const p = m.geometry.attributes.position;
      const o = m.userData.p;
      // Courant d'air : vagues qui descendent le long du tissu, bas qui
      // flotte et se recourbe, rafale quand le héros passe à côté.
      const wp = m.userData.wp ?? (m.userData.wp = m.getWorldPosition(new THREE.Vector3()));
      const near = heroPos ? clamp(1.6 - Math.hypot(heroPos.x - wp.x, heroPos.z - wp.z) * 0.45) : 0;
      m.userData.gust = (m.userData.gust ?? 0) + (near - (m.userData.gust ?? 0)) * Math.min(1, dt * 1.5);
      const g = 1 + m.userData.gust * 2.2;
      for (let i = 0; i < p.count; i++) {
        const x = o[i * 3];
        const d = -o[i * 3 + 1];
        const t = time + k * 2.3;
        const wave = Math.sin(t * 1.7 - d * 2.6 + x * 1.5) * 0.05 + Math.sin(t * 3.9 - d * 5 + x * 4) * 0.018 + Math.sin(t * 0.6 + x) * 0.03;
        p.setZ(i, (wave * g + 0.012 * g * d) * d);
        p.setX(i, x * (1 - 0.04 * d * Math.sin(t * 1.3 - d * 2)) + Math.sin(t * 1.1 - d * 1.4) * 0.025 * d * d * g);
        p.setY(i, o[i * 3 + 1] + Math.abs(wave) * 0.06 * d);
      }
      p.needsUpdate = true;
      m.geometry.computeVertexNormals();
    });
    if (heroPos)
      for (const d of doors) {
        const dist = Math.hypot(heroPos.x - d.pos.x, heroPos.z - d.pos.z);
        d.glow.material.opacity = clamp(1.6 - dist * 0.5) * (0.55 + 0.15 * Math.sin(time * 4));
      }
    for (const u of updaters) u(dt, time);
    for (const p of Object.values(props)) p?.update?.(dt, time);
  };

  const dispose = () => {
    scene.remove(group);
    disposeGroup(group);
    rig.reset();
  };

  return { group, doors, props, obstacles, update, dispose, theme, layout, name: LAYOUT_NAMES[layout], bounds, heroStart, foeSpots };
}

const RAY_VS = 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const RAY_FS = 'varying vec2 u;uniform float o;void main(){float a=sin(u.x*3.1416);a*=a*smoothstep(0.,.5,u.y)*smoothstep(1.,.8,u.y);gl_FragColor=vec4(vec3(.8,.88,1.)*a*o,a*o);}';
const rayMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { o: { value: 0.1 } }, vertexShader: RAY_VS, fragmentShader: RAY_FS });

function makeChest(group) {
  const M = mats();
  const g = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.5, 0.62, 2, 0.03), M.wood);
  box.position.y = 0.25;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.5, -0.31);
  const lidGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.95, 16, 1, false, 0, Math.PI);
  lidGeo.rotateZ(Math.PI / 2);
  lidGeo.translate(0, 0, 0.31);
  const lid = new THREE.Mesh(lidGeo, M.wood);
  lidPivot.add(lid);
  for (const x of [-0.33, 0, 0.33]) {
    const band = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.52, 0.64, 1, 0.01), M.iron);
    band.position.set(x, 0.25, 0);
    g.add(band);
    const lb = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.012, 4, 20, Math.PI), M.iron);
    lb.rotation.y = Math.PI / 2;
    lb.position.set(x, 0, 0.31);
    lidPivot.add(lb);
  }
  const lock = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.14, 0.05, 1, 0.01), M.iron);
  lock.position.set(0, 0.42, 0.32);
  const inner = new THREE.Sprite(glowMat(textures().glow, new THREE.Color(1.6, 0.3, 0.1), 0));
  inner.position.set(0, 0.7, 0);
  inner.scale.setScalar(1.6);
  g.add(box, lidPivot, lock, inner);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      // Le bois et le fer partagés utilisent des couleurs de sommet.
      if (!o.geometry.attributes.color) o.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count * 3).fill(0.9), 3));
    }
  });
  g.position.set(0, 0, -2.4);
  group.add(g);
  let open = 0;
  let opening = false;
  return {
    pos: g.position,
    obstacle: [0, -2.4, 0.7],
    open() {
      opening = true;
    },
    get opened() {
      return opening;
    },
    update(dt) {
      if (opening && open < 1) open = Math.min(1, open + dt * 1.6);
      lidPivot.rotation.x = -smooth(open) * 1.9;
      inner.material.opacity = open * 0.9;
    },
  };
}

function makeShrine(group, t, candles, rig) {
  const M = mats();
  const g = new THREE.Group();
  const b = new Builder(makeRng(5));
  b.block(0, 0.15, 0, 1.4, 0.3, 1, { t: 0.8 });
  b.cyl(0, 0.55, 0, 0.13, 0.18, 0.55);
  b.cyl(0, 0.95, 0, 0.42, 0.24, 0.32, { seg: 20 });
  b.block(0, 1.2, -0.45, 0.1, 1.6, 0.1, { t: 0.9 });
  b.block(0, 1.6, -0.45, 0.7, 0.1, 0.1, { t: 0.9 });
  b.build(g);
  const blood = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshStandardMaterial({ color: 0x5a0402, roughness: 0.1, emissive: 0x3a0000, envMapIntensity: 2 }));
  blood.rotation.x = -Math.PI / 2;
  blood.position.y = 1.08;
  const halo = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1.4, 0.12, 0.06), 0.7));
  halo.position.set(0, 1.15, 0);
  halo.scale.setScalar(1.4);
  g.add(blood, halo);
  g.position.set(0, 0, -2.4);
  group.add(g);
  candles.push({ L: rig.point(0xff2a14, 6, 5, 1.6, V(0, 1.5, -2.2)), flames: [], base: 6 });
  let used = false;
  return {
    pos: g.position,
    obstacle: [0, -2.4, 0.8],
    use() {
      used = true;
    },
    get used() {
      return used;
    },
    update(dt, time) {
      halo.material.opacity = used ? Math.max(0.05, halo.material.opacity - dt * 0.6) : 0.55 + Math.sin(time * 2) * 0.15;
      blood.material.emissiveIntensity = used ? 0.2 : 1;
    },
  };
}

function makeStairs(group, b) {
  // Un puits d’escalier qui descend dans le noir, au fond de la salle.
  for (let i = 0; i < 7; i++) b.block(0, -0.05 - i * 0.22, -4.2 - i * 0.42, 2.2, 0.2, 0.45, { t: 0.7 - i * 0.07 });
  for (const s of [-1, 1]) b.block(s * 1.3, 0.35, -5.2, 0.3, 0.7, 3.2, { t: 0.8 });
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), mats().dark);
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(0, -1.6, -5.4);
  group.add(hole);
  const glow = new THREE.Sprite(glowMat(textures().glow, new THREE.Color(1, 0.1, 0.05), 0.5));
  glow.position.set(0, -0.6, -5.6);
  glow.scale.set(3, 1.6, 1);
  group.add(glow);
  const sp = labelSprite('▼', 'Descendre');
  sp.position.set(0, 1.4, -4);
  sp.scale.set(1.3, 0.8, 1);
  group.add(sp);
  return { pos: new THREE.Vector3(0, 0, -3.9), update: (dt, time) => (glow.material.opacity = 0.4 + Math.sin(time * 2) * 0.12) };
}

function makeThrone(b, z0) {
  const z = z0 + 2.2;
  b.block(0, 0.15, z, 3.2, 0.3, 1.6, { t: 0.8 });
  b.block(0, 0.45, z - 0.2, 2.4, 0.3, 1.2, { t: 0.8 });
  b.block(0, 1.2, z - 0.5, 1.2, 1.2, 0.9, { t: 0.7 });
  b.block(0, 2.6, z - 0.85, 1.3, 2.6, 0.25, { t: 0.6 });
  for (const s of [-1, 1]) b.block(s * 0.62, 1.5, z - 0.3, 0.18, 0.5, 0.9, { t: 0.7 });
  return { obstacle: [0, z - 0.2, 1.4] };
}
