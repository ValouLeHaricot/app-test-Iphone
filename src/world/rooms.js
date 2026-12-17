// Construction des salles en code, selon le thème de l’étage : cryptes,
// prisons ou salle du trône. Les blocs de pierre sont fusionnés en un seul
// maillage pour rester fluide sur téléphone.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { textures, canvasTexture } from '../render/textures.js';
import { makeRng, clamp, lerp, smooth } from '../core/util.js';
import { ROOM_TYPES } from '../game/data.js';

export const ROOM = { x0: -4.6, x1: 4.6, z0: -8, z1: 9, heroStart: new THREE.Vector3(-0.1, 0, 5.6), enemySpot: new THREE.Vector3(0.25, 0, -2.6) };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function boxUV(g, s = 0.42) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    uv.set(ay > ax && ay > az ? [x * s, z * s] : ax > az ? [z * s, y * s] : [x * s, y * s], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function shade(g, tint, ao) {
  const p = g.attributes.position;
  g.computeBoundingBox();
  const b = g.boundingBox;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = tint * lerp(1 - ao, 1, smooth(((p.getY(i) - b.min.y) / Math.max(0.01, b.max.y - b.min.y)) * 1.4));
    c.set([v, v, v], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

export class Builder {
  constructor(rng) {
    this.rng = rng;
    this.stone = [];
    this.floor = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
  }
  push(list, geo, x, y, z, rx = 0, ry = 0, rz = 0, tint = 1, ao = 0.25) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(this.m.compose(V(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), V(1, 1, 1)));
    boxUV(g);
    shade(g, tint, ao);
    list.push(g);
  }
  block(x, y, z, w, h, d, o = {}) {
    const r = this.rng;
    this.push(o.list || this.stone, new RoundedBoxGeometry(w, h, d, 1, o.r ?? Math.min(0.035, h * 0.2)), x, y, z, (o.rx || 0) + r.range(-0.012, 0.012), (o.ry || 0) + r.range(-0.03, 0.03), (o.rz || 0) + r.range(-0.012, 0.012), (o.t || 1) * r.range(0.7, 1.1), o.ao ?? 0.25);
  }
  floorTiles() {
    const r = this.rng;
    for (let z = ROOM.z0 - 0.2; z < ROOM.z1; ) {
      const d = r.range(0.62, 0.95);
      for (let x = ROOM.x0; x < ROOM.x1; ) {
        const w = r.range(0.6, 1.2);
        if (!r.chance(0.04)) this.block(x + w / 2, -0.13 + r.range(-0.02, 0.018), z + d / 2, w - 0.035, 0.26, d - 0.035, { list: this.floor, r: 0.03, ao: 0.6 });
        x += w;
      }
      z += d;
    }
  }
  wall(x0, z0, x1, z1, heightFn, gaps = []) {
    const r = this.rng;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    for (let y = 0; y < 6; y += 0.46)
      for (let s = ((y / 0.46) % 2) * -0.3; s < len; ) {
        const w = r.range(0.6, 1.05);
        const c = s + w / 2;
        const t = c / len;
        const wx = lerp(x0, x1, t);
        const wz = lerp(z0, z1, t);
        const inGap = gaps.some((g) => Math.abs(wx - g.x) < g.w / 2 && y < g.h);
        if (t > 0 && t < 1 && !inGap && y < heightFn(t) + r.range(-0.3, 0.3)) this.block(wx, y + 0.23, wz, w - 0.02, 0.44, 0.5, { ry, t: 0.8 });
        s += w;
      }
  }
  pillar(x, z, h, rad = 0.34) {
    const r = this.rng;
    this.push(this.stone, new RoundedBoxGeometry(rad * 3.1, 0.3, rad * 3.1, 1, 0.04), x, 0.15, z, 0, 0, 0, 0.9);
    this.push(this.stone, new RoundedBoxGeometry(rad * 2.6, 0.22, rad * 2.6, 1, 0.04), x, 0.4, z, 0, 0, 0, 0.85);
    let y = 0.5;
    while (y < h) {
      const s = r.range(0.5, 0.75);
      this.push(this.stone, new THREE.CylinderGeometry(rad * 0.98, rad, s - 0.015, 10), x + r.range(-0.012, 0.012), y + s / 2, z, 0, r.next() * 3, 0, r.range(0.65, 1), 0.1);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.push(this.stone, new THREE.CylinderGeometry(rad * 0.3, rad * 0.3, s - 0.01, 6), x + a * rad, y + s / 2, z + b * rad, 0, 0, 0, r.range(0.65, 1), 0.1);
      y += s;
    }
    if (h > 3.4) {
      this.push(this.stone, new THREE.CylinderGeometry(rad * 1.7, rad * 1.05, 0.34, 8), x, y + 0.17, z, 0, 0.39, 0, 0.95);
      this.push(this.stone, new RoundedBoxGeometry(rad * 3.2, 0.2, rad * 3.2, 1, 0.03), x, y + 0.43, z, 0, 0, 0, 0.9);
    }
  }
  arch(x0, x1, z, y, k) {
    const w = x1 - x0;
    const c = (x0 + x1) / 2;
    const R = w * 0.95;
    for (const s of [-1, 1]) {
      const cx = c - s * (R - w / 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 7) * Math.acos(clamp((R - w / 2) / R, -1, 1));
        this.block(cx + s * Math.cos(a) * R, y + Math.sin(a) * R * k, z, 0.34, 0.36, 0.55, { rz: s * a, t: 0.9 });
      }
    }
  }
  statue(x, z, ry) {
    const parts = [];
    const add = (g, px, py, pz, rx = 0, ryy = 0, rz = 0, t = 1) => this.push(parts, g, px, py, pz, rx, ryy, rz, t, 0.35);
    add(new RoundedBoxGeometry(1.25, 0.5, 1.15, 1, 0.05), 0, 0.25, 0, 0, 0, 0, 0.9);
    add(new RoundedBoxGeometry(1.05, 0.35, 0.95, 1, 0.05), 0, 0.66, 0);
    const prof = [[0.43, 0], [0.44, 0.25], [0.37, 0.8], [0.33, 1.25], [0.38, 1.6], [0.36, 1.8], [0.2, 1.97], [0.02, 2]].map((p) => new THREE.Vector2(...p));
    const robe = new THREE.LatheGeometry(prof, 40);
    const pa = robe.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const a = Math.atan2(pa.getZ(i), pa.getX(i));
      const yy = pa.getY(i);
      const f = 1 + (0.09 * Math.sin(a * 9 + yy * 1.3) + 0.05 * Math.sin(a * 15 - yy)) * clamp(1.5 - yy);
      pa.setX(i, pa.getX(i) * f);
      pa.setZ(i, pa.getZ(i) * f * 0.78);
    }
    robe.computeVertexNormals();
    add(robe, 0, 0.83, 0);
    const head = new THREE.SphereGeometry(0.23, 20, 16);
    const ph = head.attributes.position;
    for (let i = 0; i < ph.count; i++) {
      const hx = ph.getX(i);
      const hy = ph.getY(i);
      const hz = ph.getZ(i);
      const hood = hz > 0.08 && Math.abs(hx) < 0.15 && hy < 0.13 && hy > -0.2;
      ph.setZ(i, hood ? -0.02 : hz * 1.12);
      ph.setY(i, hy * 1.25 + (hz < 0 ? 0.02 : 0));
    }
    head.computeVertexNormals();
    add(head, 0, 2.94, 0.05, 0.28);
    for (const s of [-1, 1]) {
      add(new THREE.CapsuleGeometry(0.115, 0.42, 4, 10), s * 0.35, 2.28, 0.1, -0.35, 0, s * 0.2);
      add(new THREE.CapsuleGeometry(0.09, 0.3, 4, 10), s * 0.19, 2.07, 0.33, 0, 0, s * 1.15);
    }
    add(new THREE.SphereGeometry(0.1, 10, 8), 0, 2.08, 0.4);
    add(new RoundedBoxGeometry(0.09, 1.15, 0.03, 1, 0.01), 0, 1.43, 0.42);
    add(new RoundedBoxGeometry(0.42, 0.06, 0.07, 1, 0.015), 0, 1.96, 0.42);
    const g = mergeGeometries(parts);
    g.applyMatrix4(this.m.compose(V(x, 0, z), this.q.setFromEuler(this.e.set(0, ry, 0)), V(1.05, 1.05, 1.05)));
    this.stone.push(g);
  }
  build(group) {
    const t = textures();
    const wallMat = new THREE.MeshStandardMaterial({ map: t.stone, normalMap: t.stoneNormal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: t.stoneRough, vertexColors: true, envMapIntensity: 0.5 });
    const floorMat = wallMat.clone();
    floorMat.roughnessMap = t.floorRough;
    floorMat.envMapIntensity = 1.1;
    floorMat.normalScale = new THREE.Vector2(0.38, 0.38);
    floorMat.color.set(0x777777);
    const walls = new THREE.Mesh(mergeGeometries(this.stone), wallMat);
    const floor = new THREE.Mesh(mergeGeometries(this.floor), floorMat);
    walls.castShadow = walls.receiveShadow = floor.receiveShadow = true;
    group.add(walls, floor);
    this.stone.forEach((g) => g.dispose());
    this.floor.forEach((g) => g.dispose());
    return { walls, floor };
  }
}

/** Texte en sprite (icône au-dessus des portes). */
export function labelSprite(text, sub = '', color = '#e4dfd6') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.fillStyle = color;
  g.shadowColor = '#000';
  g.shadowBlur = 12;
  g.font = '700 84px Grenze, Georgia, serif';
  g.fillText(text, 128, 92);
  if (sub) {
    g.font = '600 30px Grenze, Georgia, serif';
    g.fillText(sub, 128, 140);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(1.6, 1, 1);
  return s;
}

export function glowMat(map, color, opacity) {
  return new THREE.SpriteMaterial({ map, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
}

/**
 * Construit une salle.
 * @param scene    scène three.js
 * @param opt      { theme, type, seed, doors: [{id, type}], floorIndex }
 */
export function buildRoom(scene, opt) {
  const rng = makeRng(opt.seed ?? 1);
  const t = textures();
  const group = new THREE.Group();
  const b = new Builder(rng);
  const updaters = [];
  const obstacles = [];
  const lights = [];
  const theme = opt.theme;
  const fog = theme === 'prison' ? 0x14120f : theme === 'throne' ? 0x120d0e : 0x15161a;
  scene.fog.color.set(fog);
  scene.fog.density = theme === 'throne' ? 0.04 : 0.05;

  b.floorTiles();
  // Murs latéraux et mur du fond.
  b.wall(ROOM.x0, ROOM.z1, ROOM.x0, ROOM.z0, (s) => 1.4 + 3.6 * s + Math.sin(s * 17) * 0.5);
  b.wall(ROOM.x1, ROOM.z0, ROOM.x1, ROOM.z1, (s) => 4.8 - 3.4 * s + Math.sin(s * 13) * 0.5);

  // Portes vers les salles suivantes (sur le mur du fond).
  const doors = [];
  const n = opt.doors.length;
  const doorXs = n === 0 ? [] : n === 1 ? [0] : n === 2 ? [-1.6, 1.6] : [-2.6, 0, 2.6];
  const gaps = doorXs.map((x) => ({ x, w: 1.5, h: 2.6 }));
  const backZ = ROOM.z0;
  b.wall(ROOM.x0, backZ, ROOM.x1, backZ, () => 5.5, gaps);
  for (const [i, x] of doorXs.entries()) {
    b.pillar(x - 1.0, backZ + 0.05, 3, 0.2);
    b.pillar(x + 1.0, backZ + 0.05, 3, 0.2);
    b.arch(x - 0.95, x + 0.95, backZ, 2.9, 0.6);
    // Ténèbres derrière la porte.
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    dark.position.set(x, 1.4, backZ - 0.3);
    group.add(dark);
    const info = ROOM_TYPES[opt.doors[i].type];
    const sp = labelSprite(info.icon, info.name, opt.doors[i].type === 'boss' || opt.doors[i].type === 'elite' ? '#ff5a4a' : '#e4dfd6');
    sp.position.set(x, 3.75, backZ + 0.4);
    sp.scale.set(1.5, 0.94, 1);
    group.add(sp);
    const glow = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1.2, 0.15, 0.08), 0));
    glow.position.set(x, 0.1, backZ + 0.9);
    glow.scale.set(2.2, 1.2, 1);
    group.add(glow);
    doors.push({ id: opt.doors[i].id, type: opt.doors[i].type, pos: V(x, 0, backZ + 0.9), label: sp, glow });
  }

  // Décor selon le thème.
  const candles = [];
  const candleMat = new THREE.MeshStandardMaterial({ color: 0x7a0c0a, roughness: 0.45, emissive: 0x3a0402 });
  const addCandles = (x, z, y0 = 0.73) => {
    const L = new THREE.PointLight(0xff3a1c, 7, 6, 1.7);
    L.position.set(x, y0 + 0.62, z + 0.1);
    group.add(L);
    lights.push(L);
    const flames = [];
    for (const [dx, dz, h] of [[-0.22, 0.05, 0.34], [0.02, -0.08, 0.24], [0.2, 0.12, 0.15], [-0.02, 0.2, 0.1]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, h, 10), candleMat);
      c.position.set(x + dx, y0 + h / 2, z + dz);
      c.castShadow = true;
      group.add(c);
      const f = new THREE.Sprite(glowMat(t.glow, new THREE.Color(5, 1.5, 0.6), 1));
      f.position.set(x + dx, y0 + h + 0.06, z + dz);
      f.scale.set(0.07, 0.15, 1);
      const halo = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1, 0.12, 0.05), 0.35));
      halo.position.copy(f.position);
      halo.scale.setScalar(0.8);
      group.add(f, halo);
      flames.push(f);
    }
    candles.push({ L, flames, base: 7 });
  };
  const altar = (x, z) => {
    b.block(x, 0.3, z, 0.85, 0.6, 0.7, { ry: 0.1 });
    b.block(x, 0.66, z, 1, 0.14, 0.85, { ry: 0.1 });
    obstacles.push([x, z, 0.8]);
    addCandles(x, z);
  };
  const banners = [];
  const banner = (x, y, z, w, h, ry, seed) => {
    const g = new THREE.PlaneGeometry(w, h, 8, 12);
    g.translate(0, -h / 2, 0);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t.cloth(seed, 0.16), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
    m.position.set(x, y + 0.8, z + 0.45);
    m.rotation.y = ry;
    m.castShadow = true;
    m.userData.p = g.attributes.position.array.slice();
    group.add(m);
    banners.push(m);
  };

  if (theme === 'crypt') {
    for (const x of [-3.55, 3.55]) for (const z of [-4.4, 0.2]) b.pillar(x, z, 4.6);
    b.pillar(-3.6, 4.6, 1.5);
    b.pillar(3.6, 5, 1);
    b.statue(-2.75, -5.7, 0.5);
    b.statue(2.8, -5.7, -0.5);
    obstacles.push([-2.75, -5.7, 0.8], [2.8, -5.7, 0.8]);
    banner(3.5, 3.4, -4, 0.95, 2.3, -0.25, 60);
    banner(-3.5, 3.3, 0.6, 0.9, 2, 0.3, 140);
    if (opt.type !== 'chest' && opt.type !== 'shrine') {
      altar(-2.35, 1.9);
      altar(2.45, -2.2);
    }
  } else if (theme === 'prison') {
    // Cellules à barreaux le long des murs.
    const iron = new THREE.MeshStandardMaterial({ color: 0x3a3430, metalness: 0.9, roughness: 0.55, envMapIntensity: 1.4 });
    const barGeo = [];
    for (const side of [-1, 1])
      for (let z = -6.5; z < 5.5; z += 2.6) {
        b.pillar(side * 3.9, z, 3.6, 0.22);
        for (let k = 1; k < 7; k++) {
          const g = new THREE.CylinderGeometry(0.02, 0.02, 2.6, 6);
          g.translate(side * 3.6, 1.3, z + k * 0.36);
          barGeo.push(g);
        }
        const g = new THREE.BoxGeometry(0.06, 0.06, 2.5);
        g.translate(side * 3.6, 2.55, z + 1.3);
        barGeo.push(g);
      }
    const bars = new THREE.Mesh(mergeGeometries(barGeo), iron);
    bars.castShadow = true;
    group.add(bars);
    // Chaînes suspendues.
    for (let i = 0; i < 5; i++) {
      const x = rng.range(-2.6, 2.6);
      const z = rng.range(-6, 4);
      const len = rng.range(1, 2.4);
      const chain = new THREE.Group();
      for (let k = 0; k < len / 0.07; k++) {
        const l = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 5, 10), iron);
        l.position.y = -k * 0.07;
        l.rotation.y = (k % 2) * Math.PI / 2;
        chain.add(l);
      }
      chain.position.set(x, 5.6, z);
      group.add(chain);
      const ph = rng.next() * 6;
      updaters.push((dt, time) => (chain.rotation.z = Math.sin(time * 0.8 + ph) * 0.05));
    }
    // Torches murales.
    for (const [x, z] of [[-3.3, -3.5], [3.3, 1.5]]) {
      const L = new THREE.PointLight(0xff4a1a, 8, 7, 1.6);
      L.position.set(x, 2.3, z);
      group.add(L);
      lights.push(L);
      const f = new THREE.Sprite(glowMat(t.glow, new THREE.Color(5, 1.3, 0.4), 1));
      f.position.set(x, 2.15, z);
      f.scale.set(0.22, 0.4, 1);
      const halo = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1, 0.18, 0.05), 0.4));
      halo.position.copy(f.position);
      halo.scale.setScalar(1.4);
      group.add(f, halo);
      candles.push({ L, flames: [f], base: 8 });
      b.block(x, 1.95, z, 0.12, 0.3, 0.12, { t: 0.6 });
    }
    // Paille et pierres au sol.
    for (let i = 0; i < 26; i++) {
      const s = rng.range(0.1, 0.32);
      b.block(rng.pick([-1, 1]) * rng.range(2.5, 3.4), s * 0.25, rng.range(-7, 7), s, s * 0.5, s * rng.range(0.7, 1.3), { ry: rng.next() * 3 });
    }
    banner(0, 4.6, -7.6, 1.2, 2.4, 0, 90);
  } else {
    // Salle du trône : grandes colonnes, tapis, braseros, trône.
    for (const x of [-3.4, 3.4]) for (const z of [-5.5, -1.5, 2.5]) b.pillar(x, z, 5.6, 0.42);
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 15), new THREE.MeshStandardMaterial({ map: t.cloth(30, 0), color: 0xbb3a30, roughness: 0.95 }));
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.012, 1);
    carpet.receiveShadow = true;
    group.add(carpet);
    for (const x of [-2.2, 2.2]) {
      b.block(x, 0.45, -4.2, 0.5, 0.9, 0.5);
      const L = new THREE.PointLight(0xff3010, 10, 8, 1.5);
      L.position.set(x, 1.5, -4.2);
      group.add(L);
      lights.push(L);
      const f = new THREE.Sprite(glowMat(t.glow, new THREE.Color(6, 1.2, 0.3), 1));
      f.position.set(x, 1.15, -4.2);
      f.scale.set(0.5, 0.6, 1);
      group.add(f);
      candles.push({ L, flames: [f], base: 10 });
      obstacles.push([x, -4.2, 0.5]);
    }
    for (const [x, s] of [[-2.6, 70], [2.6, 120]]) banner(x, 5.2, -7.6, 1.1, 3.4, 0, s);
  }

  // Objets propres au type de salle.
  const props = {};
  if (opt.type === 'chest') props.chest = makeChest(group);
  if (opt.type === 'shrine') props.shrine = makeShrine(group, t, candles, lights);
  if (opt.type === 'stairs') props.stairs = makeStairs(group, b);
  if (opt.type === 'boss') props.throne = makeThrone(group, b);
  for (const [k, p] of Object.entries(props)) if (p?.obstacle) obstacles.push(p.obstacle);

  // Os et crânes.
  const boneMat = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.7 });
  const boneGeos = [];
  for (let i = 0; i < 4; i++) {
    const x = rng.range(-2.6, 2.6);
    const z = rng.range(-5, 4.5);
    const skull = new THREE.SphereGeometry(0.1, 12, 10);
    skull.rotateY(rng.next() * 6);
    skull.translate(x, 0.09, z);
    skull.deleteAttribute('uv');
    boneGeos.push(skull);
    for (let k = 0; k < 5; k++) {
      const c = new THREE.CapsuleGeometry(0.018, rng.range(0.15, 0.32), 3, 6);
      c.rotateZ(Math.PI / 2);
      c.rotateY(rng.next() * 3);
      c.translate(x + rng.range(-0.4, 0.4), 0.02, z + rng.range(-0.35, 0.35));
      c.deleteAttribute('uv');
      boneGeos.push(c.toNonIndexed());
    }
  }
  const bones = new THREE.Mesh(mergeGeometries(boneGeos.map((g) => (g.index ? g.toNonIndexed() : g))), boneMat);
  bones.castShadow = bones.receiveShadow = true;
  group.add(bones);

  // Flaques de sang.
  for (let i = 0; i < 4; i++) {
    const s = rng.range(0.8, 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ map: t.blood, transparent: true, roughness: 0.12, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false, envMapIntensity: 1.4 }));
    m.rotation.set(-Math.PI / 2, 0, rng.next() * 6);
    m.position.set(rng.range(-2.5, 2.5), 0.025, rng.range(-5, 3));
    m.receiveShadow = true;
    group.add(m);
  }

  b.build(group);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 50), new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 1, envMapIntensity: 0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  group.add(ground);

  // Lumière de lune et rayons dans la brume.
  group.add(new THREE.HemisphereLight(0xaeb9c8, 0x15100f, theme === 'throne' ? 0.4 : 0.5));
  const moon = new THREE.DirectionalLight(theme === 'prison' ? 0xd9d2cc : 0xdfe6ff, theme === 'prison' ? 2.4 : 3.4);
  moon.position.set(-4.5, 9, -9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1536, 1536);
  Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 9, bottom: -9, near: 1, far: 30 });
  moon.shadow.bias = -6e-4;
  moon.shadow.normalBias = 0.03;
  group.add(moon, moon.target);
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.glow, color: new THREE.Color(0.95, 1, 1.1), opacity: theme === 'crypt' ? 0.8 : 0.35, transparent: true, depthWrite: false, fog: false }));
  back.position.set(-0.6, 4.2, -16);
  back.scale.set(15, 13, 1);
  group.add(back);
  const rays = [];
  const rayMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { o: { value: 0.1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float o;void main(){float a=sin(u.x*3.1416);a*=a*smoothstep(0.,.5,u.y)*smoothstep(1.,.8,u.y);gl_FragColor=vec4(vec3(.8,.88,1.)*a*o,a*o);}' });
  for (let i = 0; i < (theme === 'prison' ? 2 : 5); i++) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + i * 0.22, 11), rayMat());
    r.position.set(-2.6 + i * 1.15, 3, -5.6);
    r.rotation.set(0.62, 0, 0.42);
    group.add(r);
    rays.push(r);
  }
  const mists = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.smoke, color: 0x8c929c, opacity: 0.13, transparent: true, depthWrite: false, rotation: rng.next() * 6 }));
    const far = i < 9;
    const sz = rng.range(3, 4.6);
    s.position.set(rng.range(-4, 4), sz * 0.3, far ? rng.range(-9, -5) : rng.range(-3, 7));
    s.scale.set(sz, sz * 0.6, 1);
    s.material.opacity = far ? 0.2 : 0.035;
    group.add(s);
    mists.push({ s, v: rng.range(-0.12, 0.12), o: s.material.opacity });
  }
  const dustGeo = new THREE.BufferGeometry();
  const dust = new Float32Array(140 * 3);
  for (let i = 0; i < 140; i++) dust.set([rng.range(-4, 4), rng.range(0.2, 4.5), rng.range(-7, 6)], i * 3);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  group.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: t.glow, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xc8d0e0 })));

  scene.add(group);

  const update = (dt, time, heroPos) => {
    candles.forEach((c, i) => {
      const f = 0.85 + Math.sin(time * 11 + i * 4) * 0.07 + Math.sin(time * 23 + i) * 0.06;
      c.L.intensity = c.base * f;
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
      for (let i = 0; i < p.count; i++) {
        const d = -o[i * 3 + 1];
        p.setZ(i, Math.sin(time * 1.1 + d * 2 + k * 2 + o[i * 3] * 2) * 0.035 * d);
      }
      p.needsUpdate = true;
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
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map && o.material.map !== t.glow && o.material.map !== t.smoke && o.material.map !== t.blood && o.material.map !== t.stone) o.material.map.dispose();
        o.material.dispose();
      }
    });
  };

  return { group, doors, props, obstacles, update, dispose, theme };
}

function makeChest(group) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.75, normalMap: textures().stoneNormal, normalScale: new THREE.Vector2(0.6, 0.6) });
  const iron = new THREE.MeshStandardMaterial({ color: 0x55504a, metalness: 1, roughness: 0.45, envMapIntensity: 1.6 });
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.5, 0.62, 2, 0.03), wood);
  box.position.y = 0.25;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.5, -0.31);
  const lidGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.95, 16, 1, false, 0, Math.PI);
  lidGeo.rotateZ(Math.PI / 2);
  lidGeo.translate(0, 0, 0.31);
  const lid = new THREE.Mesh(lidGeo, wood);
  lidPivot.add(lid);
  for (const x of [-0.33, 0, 0.33]) {
    const band = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.52, 0.64, 1, 0.01), iron);
    band.position.set(x, 0.25, 0);
    g.add(band);
    const lb = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.012, 4, 20, Math.PI), iron);
    lb.rotation.y = Math.PI / 2;
    lb.position.set(x, 0, 0.31);
    lidPivot.add(lb);
  }
  const lock = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.14, 0.05, 1, 0.01), iron);
  lock.position.set(0, 0.42, 0.32);
  const inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().glow, color: new THREE.Color(1.6, 0.3, 0.1), opacity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.position.set(0, 0.7, 0);
  inner.scale.setScalar(1.6);
  g.add(box, lidPivot, lock, inner);
  g.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  g.position.set(0, 0, -2.4);
  g.rotation.y = 0;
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

function makeShrine(group, t, candles, lights) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x6a6866, roughness: 0.8, normalMap: t.stoneNormal });
  const base = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.3, 1, 2, 0.04), stone);
  base.position.y = 0.15;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.32, 20), stone);
  bowl.position.y = 0.95;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.55, 12), stone);
  stem.position.y = 0.55;
  const blood = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshStandardMaterial({ color: 0x5a0402, roughness: 0.1, emissive: 0x3a0000, envMapIntensity: 2 }));
  blood.rotation.x = -Math.PI / 2;
  blood.position.y = 1.08;
  const cross = new THREE.Mesh(new RoundedBoxGeometry(0.1, 1.6, 0.1, 1, 0.02), stone);
  cross.position.set(0, 1.2, -0.45);
  const bar = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.1, 0.1, 1, 0.02), stone);
  bar.position.set(0, 1.6, -0.45);
  const L = new THREE.PointLight(0xff2a14, 6, 5, 1.6);
  L.position.set(0, 1.5, 0.2);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.glow, color: new THREE.Color(1.4, 0.12, 0.06), opacity: 0.7, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.set(0, 1.15, 0);
  halo.scale.setScalar(1.4);
  g.add(base, bowl, stem, blood, cross, bar, L, halo);
  g.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  g.position.set(0, 0, -2.4);
  group.add(g);
  candles.push({ L, flames: [], base: 6 });
  lights.push(L);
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
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(0, -1.6, -5.4);
  group.add(hole);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().glow, color: new THREE.Color(1, 0.1, 0.05), opacity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0, -0.6, -5.6);
  glow.scale.set(3, 1.6, 1);
  group.add(glow);
  const sp = labelSprite('▼', 'Descendre');
  sp.position.set(0, 1.4, -4);
  sp.scale.set(1.3, 0.8, 1);
  group.add(sp);
  return { pos: new THREE.Vector3(0, 0, -3.9), update: (dt, time) => (glow.material.opacity = 0.4 + Math.sin(time * 2) * 0.12) };
}

function makeThrone(group, b) {
  b.block(0, 0.15, -6.6, 3.2, 0.3, 1.6, { t: 0.8 });
  b.block(0, 0.45, -6.8, 2.4, 0.3, 1.2, { t: 0.8 });
  b.block(0, 1.2, -7.1, 1.2, 1.2, 0.9, { t: 0.7 });
  b.block(0, 2.6, -7.45, 1.3, 2.6, 0.25, { t: 0.6 });
  for (const s of [-1, 1]) b.block(s * 0.62, 1.5, -6.9, 0.18, 0.5, 0.9, { t: 0.7 });
  return { obstacle: [0, -6.8, 1.4] };
}
