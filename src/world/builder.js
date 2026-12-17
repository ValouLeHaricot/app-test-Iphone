// Outils de construction des décors : blocs de pierre, bois et fer fusionnés
// en quelques maillages (peu d’appels de dessin), matériaux partagés entre
// les salles (pas de recompilation des shaders d’une salle à l’autre).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { textures } from '../render/textures.js';
import { clamp, lerp, smooth } from '../core/util.js';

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

// ————— Matériaux partagés (créés une fois) —————
let M = null;
export function mats() {
  if (M) return M;
  const t = textures();
  const wall = new THREE.MeshStandardMaterial({ map: t.stone, normalMap: t.stoneNormal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: t.stoneRough, vertexColors: true, envMapIntensity: 0.5 });
  const floor = wall.clone();
  floor.roughnessMap = t.floorRough;
  floor.envMapIntensity = 1.1;
  floor.normalScale = new THREE.Vector2(0.38, 0.38);
  floor.color.set(0x777777);
  const polished = floor.clone();
  polished.color.set(0x5a5452);
  polished.roughnessMap = null;
  polished.roughness = 0.32;
  polished.envMapIntensity = 1.6;
  polished.normalScale = new THREE.Vector2(0.15, 0.15);
  const wood = new THREE.MeshStandardMaterial({ map: t.stone, color: 0x6a4630, roughness: 0.82, normalMap: t.stoneNormal, normalScale: new THREE.Vector2(0.5, 0.5), vertexColors: true, envMapIntensity: 0.4 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x4a4440, metalness: 0.92, roughness: 0.5, vertexColors: true, envMapIntensity: 1.4 });
  const bone = new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.65, vertexColors: true });
  const dark = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const blood = new THREE.MeshStandardMaterial({ map: t.blood, transparent: true, roughness: 0.12, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false, envMapIntensity: 1.4 });
  const water = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.12, metalness: 0, envMapIntensity: 0.35, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
  const ground = new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 1, envMapIntensity: 0 });
  const straw = new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 1, vertexColors: true });
  const candle = new THREE.MeshStandardMaterial({ color: 0x7a0c0a, roughness: 0.45, emissive: 0x3a0402 });
  const bannerMats = [60, 90, 140, 200].map((s) => new THREE.MeshStandardMaterial({ map: t.cloth(s, 0.16), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
  const carpet = new THREE.MeshStandardMaterial({ map: t.cloth(30, 0), color: 0xbb3a30, roughness: 0.95 });
  M = { wall, floor, polished, wood, iron, bone, dark, blood, water, ground, straw, candle, bannerMats, carpet };
  return M;
}

export function glowMat(map, color, opacity) {
  return new THREE.SpriteMaterial({ map, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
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
  s.userData.own = true;
  s.scale.set(1.6, 1, 1);
  return s;
}

export class Builder {
  constructor(rng) {
    this.rng = rng;
    this.stone = [];
    this.floor = [];
    this.wood = [];
    this.iron = [];
    this.bone = [];
    this.straw = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
  }
  push(list, geo, x, y, z, rx = 0, ry = 0, rz = 0, tint = 1, ao = 0.25, scale) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(this.m.compose(V(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), scale ?? V(1, 1, 1)));
    boxUV(g);
    shade(g, tint, ao);
    list.push(g);
  }
  block(x, y, z, w, h, d, o = {}) {
    const r = this.rng;
    const geo = o.plain ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, o.r ?? Math.min(0.035, h * 0.2));
    this.push(o.list || this.stone, geo, x, y, z, (o.rx || 0) + r.range(-0.012, 0.012), (o.ry || 0) + r.range(-0.03, 0.03), (o.rz || 0) + r.range(-0.012, 0.012), (o.t || 1) * r.range(0.7, 1.1), o.ao ?? 0.25);
  }
  cyl(x, y, z, r0, r1, h, o = {}) {
    this.push(o.list || this.stone, new THREE.CylinderGeometry(r0, r1, h, o.seg ?? 10), x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, o.t ?? 1, o.ao ?? 0.15);
  }
  /** Dallage. style : slabs (cryptes), cobbles (prisons), checker (trône). */
  floorTiles(b, style = 'slabs') {
    const r = this.rng;
    const [lo, hi] = style === 'cobbles' ? [0.32, 0.5] : style === 'checker' ? [1.1, 1.1] : [0.62, 0.95];
    let row = 0;
    for (let z = b.z0 - 0.2; z < b.z1; row++) {
      const d = style === 'checker' ? 1.1 : r.range(lo, hi);
      let col = 0;
      for (let x = b.x0 - 0.3; x < b.x1 + 0.3; col++) {
        const w = style === 'checker' ? 1.1 : r.range(lo, hi * (style === 'cobbles' ? 1.3 : 1.25));
        const gap = style === 'cobbles' ? 0.05 : 0.035;
        if (style === 'checker') this.block(x + w / 2, -0.13, z + d / 2, w - 0.02, 0.26, d - 0.02, { list: this.floor, r: 0.01, ao: 0.3, t: (row + col) % 2 ? 0.55 : 1.05, plain: true });
        else if (!r.chance(0.04)) this.block(x + w / 2, -0.13 + r.range(-0.02, 0.018), z + d / 2, w - gap, 0.26, d - gap, { list: this.floor, r: style === 'cobbles' ? 0.0 : 0.03, ao: 0.6, plain: style === 'cobbles' });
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
        const inGap = gaps.some((g) => Math.abs((g.alongX === false ? wz : wx) - g.x) < g.w / 2 && y < g.h);
        if (t > 0 && t < 1 && !inGap && y < heightFn(t) + r.range(-0.3, 0.3)) this.block(wx, y + 0.23, wz, w - 0.02, 0.44, 0.5, { ry, t: 0.8 });
        s += w;
      }
  }
  pillar(x, z, h, rad = 0.34, broken = false) {
    const r = this.rng;
    this.push(this.stone, new RoundedBoxGeometry(rad * 3.1, 0.3, rad * 3.1, 1, 0.04), x, 0.15, z, 0, 0, 0, 0.9);
    this.push(this.stone, new RoundedBoxGeometry(rad * 2.6, 0.22, rad * 2.6, 1, 0.04), x, 0.4, z, 0, 0, 0, 0.85);
    let y = 0.5;
    const top = broken ? r.range(0.9, 2.2) : h;
    while (y < top) {
      const s = r.range(0.5, 0.75);
      this.push(this.stone, new THREE.CylinderGeometry(rad * 0.98, rad, s - 0.015, 10), x + r.range(-0.012, 0.012), y + s / 2, z, 0, r.next() * 3, 0, r.range(0.65, 1), 0.1);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.push(this.stone, new THREE.CylinderGeometry(rad * 0.3, rad * 0.3, s - 0.01, 6), x + a * rad, y + s / 2, z + b * rad, 0, 0, 0, r.range(0.65, 1), 0.1);
      y += s;
    }
    if (broken) {
      // Tambours tombés au pied de la colonne.
      for (let i = 0; i < 2; i++) this.push(this.stone, new THREE.CylinderGeometry(rad, rad, 0.6, 10), x + r.range(0.5, 1.1) * r.pick([-1, 1]), rad, z + r.range(-0.8, 0.8), Math.PI / 2, r.next() * 3, 0, 0.8, 0.2);
    } else if (h > 3.4) {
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
  statue(x, z, ry, broken = false) {
    const parts = [];
    const add = (g, px, py, pz, rx = 0, ryy = 0, rz = 0, t = 1) => this.push(parts, g, px, py, pz, rx, ryy, rz, t, 0.35);
    add(new RoundedBoxGeometry(1.25, 0.5, 1.15, 1, 0.05), 0, 0.25, 0, 0, 0, 0, 0.9);
    add(new RoundedBoxGeometry(1.05, 0.35, 0.95, 1, 0.05), 0, 0.66, 0);
    const prof = [[0.43, 0], [0.44, 0.25], [0.37, 0.8], [0.33, 1.25], [0.38, 1.6], [0.36, 1.8], [0.2, 1.97], [0.02, 2]].map((p) => new THREE.Vector2(...p));
    const robe = new THREE.LatheGeometry(prof, 32);
    const pa = robe.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const a = Math.atan2(pa.getZ(i), pa.getX(i));
      const yy = pa.getY(i);
      const f = 1 + (0.09 * Math.sin(a * 9 + yy * 1.3) + 0.05 * Math.sin(a * 15 - yy)) * clamp(1.5 - yy);
      pa.setX(i, pa.getX(i) * f);
      pa.setZ(i, pa.getZ(i) * f * 0.78);
      if (broken && yy > 1.2) pa.setY(i, 1.2 + (yy - 1.2) * 0.15 + Math.sin(a * 5) * 0.08);
    }
    robe.computeVertexNormals();
    add(robe, 0, 0.83, 0);
    if (!broken) {
      const head = new THREE.SphereGeometry(0.23, 16, 12);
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
        add(new THREE.CapsuleGeometry(0.115, 0.42, 4, 8), s * 0.35, 2.28, 0.1, -0.35, 0, s * 0.2);
        add(new THREE.CapsuleGeometry(0.09, 0.3, 4, 8), s * 0.19, 2.07, 0.33, 0, 0, s * 1.15);
      }
      add(new THREE.SphereGeometry(0.1, 10, 8), 0, 2.08, 0.4);
      add(new RoundedBoxGeometry(0.09, 1.15, 0.03, 1, 0.01), 0, 1.43, 0.42);
      add(new RoundedBoxGeometry(0.42, 0.06, 0.07, 1, 0.015), 0, 1.96, 0.42);
    } else {
      add(new THREE.SphereGeometry(0.23, 12, 10), 0.7, 0.2, 0.6);
      add(new RoundedBoxGeometry(0.5, 0.3, 0.4, 1, 0.05), -0.6, 0.15, 0.7, 0.3, 0.5, 0);
    }
    const g = mergeGeometries(parts);
    g.applyMatrix4(this.m.compose(V(x, 0, z), this.q.setFromEuler(this.e.set(0, ry, 0)), V(1.05, 1.05, 1.05)));
    this.stone.push(g);
  }
  // ————— Mobilier —————
  sarcophagus(x, z, ry, open = false) {
    const L = this.stone;
    const rot = (dx, dz) => [x + dx * Math.cos(ry) + dz * Math.sin(ry), z - dx * Math.sin(ry) + dz * Math.cos(ry)];
    const [cx, cz] = rot(0, 0);
    this.block(cx, 0.32, cz, 0.95, 0.64, 2.1, { ry, list: L, t: 0.85 });
    this.block(cx, 0.06, cz, 1.1, 0.12, 2.3, { ry, list: L, t: 0.7 });
    if (open) {
      const [lx, lz] = rot(0.75, 0.2);
      this.block(lx, 0.12, lz, 1.0, 0.16, 2.15, { ry: ry + 0.35, rz: 0.25, list: L, t: 0.95 });
      this.push(this.stone, new THREE.BoxGeometry(0.75, 0.02, 1.85), cx, 0.645, cz, 0, ry, 0, 0.1, 0);
    } else {
      this.block(cx, 0.72, cz, 1.0, 0.16, 2.15, { ry, list: L, t: 1 });
      // Gisant : forme allongée sur le couvercle.
      this.push(L, new THREE.CapsuleGeometry(0.2, 1.2, 4, 8), cx, 0.86, cz, Math.PI / 2, ry, 0, 1.05, 0.2, V(1, 1, 0.6));
      const [hx, hz] = rot(0, -0.85);
      this.push(L, new THREE.SphereGeometry(0.15, 10, 8), hx, 0.92, hz, 0, 0, 0, 1.05, 0.2);
    }
  }
  coffin(x, z, ry) {
    const g = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 6);
    g.scale(1, 1, 2.6);
    this.push(this.wood, g, x, 0.15, z, 0, ry, 0, 0.8, 0.3);
  }
  skull(x, y, z, list = this.bone) {
    const r = this.rng;
    this.push(list, new THREE.SphereGeometry(0.1, 10, 8), x, y + 0.09, z, 0, r.next() * 6, 0, r.range(0.8, 1.05), 0.3, V(1, 0.95, 1.15));
  }
  bonePile(x, z, n = 6) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      if (i % 3 === 0) this.skull(x + r.range(-0.4, 0.4), r.range(0, 0.15), z + r.range(-0.35, 0.35));
      this.push(this.bone, new THREE.CapsuleGeometry(0.02, r.range(0.18, 0.34), 3, 6), x + r.range(-0.5, 0.5), 0.03 + r.range(0, 0.1), z + r.range(-0.4, 0.4), Math.PI / 2, r.next() * 3, r.range(-0.2, 0.2), r.range(0.8, 1.05), 0.3);
    }
  }
  /** Niche murale remplie de crânes (ossuaire). */
  niche(x, z, side) {
    const r = this.rng;
    this.push(this.stone, new THREE.BoxGeometry(0.2, 0.9, 1.1), x, 1.25, z, 0, 0, 0, 0.12, 0);
    for (let k = 0; k < 6; k++) this.skull(x - side * 0.05, 0.85 + (k % 2) * 0.24, z - 0.36 + (k >> 1) * 0.36);
    this.block(x - side * 0.08, 0.75, z, 0.3, 0.1, 1.3, { t: 0.9 });
    this.block(x - side * 0.08, 1.75, z, 0.3, 0.12, 1.3, { t: 0.9 });
  }
  barrel(x, z, lying = false) {
    const r = this.rng;
    this.push(this.wood, new THREE.CylinderGeometry(0.3, 0.3, 0.75, 12), x, lying ? 0.3 : 0.375, z, lying ? Math.PI / 2 : 0, r.next() * 3, 0, r.range(0.7, 1), 0.3, V(1.0, 1, 1.0));
    for (const dy of [-0.25, 0.25]) this.push(this.iron, new THREE.TorusGeometry(0.31, 0.018, 4, 16), x + (lying ? dy : 0), lying ? 0.3 : 0.375 + dy, z, lying ? 0 : Math.PI / 2, lying ? Math.PI / 2 : 0, 0, 1, 0);
  }
  crate(x, z, s = 0.6) {
    const r = this.rng;
    this.block(x, s / 2, z, s, s, s, { list: this.wood, ry: r.next(), t: 0.9, r: 0.02 });
  }
  table(x, z, ry) {
    this.block(x, 0.78, z, 1.8, 0.08, 0.8, { list: this.wood, ry, t: 0.9 });
    for (const [a, b] of [[-0.8, -0.32], [0.8, -0.32], [-0.8, 0.32], [0.8, 0.32]]) this.block(x + a * Math.cos(ry) + b * Math.sin(ry), 0.38, z - a * Math.sin(ry) + b * Math.cos(ry), 0.08, 0.76, 0.08, { list: this.wood, t: 0.7 });
  }
  /** Chevalet de torture. */
  rack(x, z, ry) {
    this.block(x, 0.55, z, 0.9, 0.1, 2.0, { list: this.wood, ry, t: 0.8 });
    for (const s of [-1, 1]) {
      this.block(x, 0.3, z + s * 0.9, 0.9, 0.6, 0.1, { list: this.wood, ry, t: 0.7 });
      this.push(this.wood, new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8), x, 0.72, z + s * 0.95, 0, 0, Math.PI / 2, 0.8, 0.2);
    }
  }
  cage(x, z, y = 0, s = 1) {
    const L = this.iron;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      this.push(L, new THREE.CylinderGeometry(0.015, 0.015, 1.6 * s, 4), x + Math.cos(a) * 0.45 * s, y + 0.8 * s, z + Math.sin(a) * 0.45 * s, 0, 0, 0, 1, 0);
    }
    for (const yy of [0.02, 1.6]) this.push(L, new THREE.TorusGeometry(0.45 * s, 0.025, 4, 16), x, y + yy * s, z, Math.PI / 2, 0, 0, 1, 0);
  }
  grate(x, z, w, d) {
    this.push(this.stone, new THREE.BoxGeometry(w, 0.02, d), x, 0.005, z, 0, 0, 0, 0.05, 0);
    for (let k = -w / 2 + 0.12; k < w / 2; k += 0.18) this.push(this.iron, new THREE.BoxGeometry(0.04, 0.05, d), x + k, 0.03, z, 0, 0, 0, 1, 0);
    this.push(this.iron, new THREE.BoxGeometry(w, 0.05, 0.05), x, 0.03, z, 0, 0, 0, 1, 0);
  }
  rubble(x, z, n = 8, spread = 0.8) {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const s = r.range(0.12, 0.4);
      this.block(x + r.range(-spread, spread), s * 0.35, z + r.range(-spread, spread), s, s * 0.7, s * r.range(0.7, 1.3), { ry: r.next() * 3, rx: r.range(-0.3, 0.3), t: 0.8 });
    }
  }
  strawPile(x, z, w = 1.2) {
    const r = this.rng;
    for (let i = 0; i < 14; i++) this.push(this.straw, new THREE.BoxGeometry(r.range(0.3, 0.6), 0.015, 0.02), x + r.range(-w / 2, w / 2), 0.02 + r.next() * 0.05, z + r.range(-w / 3, w / 3), 0, r.next() * 3, 0, r.range(0.7, 1.1), 0);
  }
  weaponRack(x, z, ry) {
    this.block(x, 0.9, z, 1.3, 0.08, 0.12, { list: this.wood, ry, t: 0.8 });
    this.block(x, 0.3, z, 1.3, 0.08, 0.12, { list: this.wood, ry, t: 0.8 });
    for (let k = 0; k < 4; k++) {
      const dx = -0.45 + k * 0.3;
      this.push(this.iron, new THREE.BoxGeometry(0.05, 1.3, 0.012), x + dx * Math.cos(ry), 0.75, z - dx * Math.sin(ry), 0.08, ry, 0, 1, 0.2);
    }
  }
  /** Fusionne tout ce qui a été posé en quelques maillages. */
  build(group, { floorMat } = {}) {
    const m = mats();
    const out = {};
    const add = (list, mat, name, shadow = true) => {
      if (!list.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      group.add(mesh);
      list.forEach((g) => g.dispose());
      list.length = 0;
      out[name] = mesh;
    };
    add(this.stone, m.wall, 'walls');
    add(this.floor, floorMat ?? m.floor, 'floor', false);
    add(this.wood, m.wood, 'wood');
    add(this.iron, m.iron, 'iron');
    add(this.bone, m.bone, 'bone');
    add(this.straw, m.straw, 'straw', false);
    return out;
  }
}

/**
 * Libère un groupe de décor. Les matériaux ne sont pas libérés : leurs
 * shaders restent prêts pour la salle suivante.
 */
export function disposeGroup(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    if (o.userData.own) o.material.map?.dispose();
  });
}
