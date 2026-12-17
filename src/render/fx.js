// Effets : étincelles, sang, poussière, traînée de l’arme, éclair d’impact.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { textures } from './textures.js';

const MAX = 320;
const TRAIL = 16;
const MAXS = 260;

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const starTexture = () =>
  canvasTex(128, (g, n) => {
    const h = n / 2;
    const rg = g.createRadialGradient(h, h, 0, h, h, h);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.12, 'rgba(255,240,210,0.8)');
    rg.addColorStop(0.4, 'rgba(255,120,60,0.15)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, n, n);
    g.translate(h, h);
    for (let i = 0; i < 8; i++) {
      const L = i % 2 ? h * 0.55 : h * 0.98;
      const w = i % 2 ? 2.5 : 4;
      const lg = g.createLinearGradient(0, 0, L, 0);
      lg.addColorStop(0, 'rgba(255,255,255,1)');
      lg.addColorStop(1, 'rgba(255,200,140,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(0, -w);
      g.lineTo(L, 0);
      g.lineTo(0, w);
      g.fill();
      g.rotate(Math.PI / 4 + (Math.random() - 0.5) * 0.2);
    }
  });
const ringTexture = () =>
  canvasTex(128, (g, n) => {
    const h = n / 2;
    const rg = g.createRadialGradient(h, h, h * 0.55, h, h, h);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    rg.addColorStop(0.85, 'rgba(255,255,255,0.35)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, n, n);
  });
const splatTexture = () =>
  canvasTex(128, (g, n) => {
    const h = n / 2;
    g.fillStyle = '#fff';
    const blob = (x, y, r) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    blob(h, h, n * 0.2);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * 6.3;
      const d = n * (0.12 + Math.random() * 0.3);
      blob(h + Math.cos(a) * d, h + Math.sin(a) * d, n * (0.015 + Math.random() * 0.06) * (1 - d / n));
    }
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * 6.3;
      g.save();
      g.translate(h, h);
      g.rotate(a);
      g.beginPath();
      g.ellipse(n * 0.22, 0, n * 0.12, n * 0.035, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  });

export class Fx {
  constructor(scene) {
    const t = textures();
    // Deux réserves de points : lueurs (étincelles rondes, braises, poussière)
    // et gouttes (sang, éclats d'os), plus petites et opaques.
    const pool = (size, n) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: t.glow, size, vertexColors: true, transparent: true, depthWrite: false }));
      pts.frustumCulled = false;
      scene.add(pts);
      const parts = [];
      for (let i = 0; i < n; i++) parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), l: 0, m: 1, c: [0, 0, 0], g: 1 });
      return { geo, parts, n, next: 0 };
    };
    this.P = pool(0.07, MAX);
    this.D = pool(0.032, MAX);
    this.parts = this.P.parts;

    this.trailGeo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(TRAIL * 6);
    this.trailCol = new Float32Array(TRAIL * 6);
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    this.trailGeo.setIndex(idx);
    this.trail = new THREE.Mesh(this.trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
    this.samples = [];
    this.trailOn = false;
    this.weapon = null;
    this.trailColor = [0.8, 0.09, 0.05];

    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.glow, color: new THREE.Color(6, 1.2, 0.8), opacity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(this.flashSprite);
    this.flashLight = new THREE.PointLight(0xff3a20, 0, 7, 1.5);
    scene.add(this.flashLight);
    this.flashV = 0;
    this.lightV = 0;
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();

    // Étincelles en traits (s'étirent selon la vitesse, rebondissent au sol).
    this.sparks = [];
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXS * 6), 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXS * 6), 3));
    const lines = new THREE.LineSegments(this.sparkGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    lines.frustumCulled = false;
    scene.add(lines);
    for (let i = 0; i < MAXS; i++) this.sparks.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), l: 0, m: 1, hot: 1 });
    this.nextS = 0;

    // Éclats lumineux en étoile (le « tchac » de l'impact).
    const star = starTexture();
    this.flares = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: 0xffffff, opacity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
      sp.visible = false;
      scene.add(sp);
      this.flares.push({ sp, l: 0, m: 1, s: 1 });
    }
    this.nextF = 0;

    // Ondes de choc au sol.
    const ringTex = ringTexture();
    this.rings = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTex, color: 0xff6a30, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, l: 0, m0: 1, s: 1 });
    }
    this.nextR = 0;

    // Flaques de sang au sol, qui sèchent lentement.
    const splatTex = splatTexture();
    this.splats = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: splatTex, color: 0x5a0303, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.receiveShadow = true;
      scene.add(m);
      this.splats.push({ m, l: 0 });
    }
    this.nextB = 0;
  }

  /** Gerbe d'étincelles en traits. power ≈ 1 normal, 2 énorme. */
  spark(pos, count, dir, power = 1) {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.nextS++ % MAXS];
      s.p.copy(pos);
      s.v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.2, Math.random() - 0.5).normalize().multiplyScalar((2.5 + Math.random() * 6) * power);
      if (dir) s.v.addScaledVector(dir, (1 + Math.random() * 3) * power);
      s.l = s.m = 0.25 + Math.random() * 0.55;
      s.hot = 0.7 + Math.random() * 0.6;
    }
  }

  /** Éclair en étoile à l'impact. */
  flare(pos, size = 1, color = 0xfff0d0) {
    const f = this.flares[this.nextF++ % this.flares.length];
    f.sp.position.copy(pos);
    f.sp.material.color.set(color);
    f.sp.material.rotation = Math.random() * Math.PI;
    f.sp.visible = true;
    f.l = f.m = 0.16 + size * 0.04;
    f.s = size;
  }

  /** Onde de choc qui s'étale au sol. */
  ring(pos, size = 1, color = 0xff6a30) {
    const r = this.rings[this.nextR++ % this.rings.length];
    r.m.position.set(pos.x, 0.05, pos.z);
    r.m.material.color.set(color);
    r.m.visible = true;
    r.l = r.m0 = 0.45;
    r.s = size;
  }

  /** Tache de sang au sol. */
  splat(pos, size = 1) {
    const b = this.splats[this.nextB++ % this.splats.length];
    b.m.position.set(pos.x + (Math.random() - 0.5) * 0.4, 0.02 + this.nextB * 0.0004, pos.z + (Math.random() - 0.5) * 0.4);
    b.m.rotation.z = Math.random() * 6.3;
    b.m.scale.setScalar((0.45 + Math.random() * 0.4) * size);
    b.m.visible = true;
    b.l = 14;
  }

  /** Braises qui montent et clignotent. */
  embers(pos, count = 12) {
    for (let i = 0; i < count; i++) {
      const p = this.P.parts[this.P.next++ % MAX];
      p.p.copy(pos).add(this.a.set((Math.random() - 0.5) * 0.5, Math.random() * 0.4, (Math.random() - 0.5) * 0.5));
      p.v.set((Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2);
      p.l = p.m = 1 + Math.random() * 1.2;
      p.c = [5, 1.3 + Math.random(), 0.3];
      p.g = -0.4;
    }
  }

  /** Éclats d'os / de pierre (gris, lourds). */
  shards(pos, count, dir) {
    for (let i = 0; i < count; i++) {
      const p = this.D.parts[this.D.next++ % MAX];
      p.p.copy(pos);
      p.v.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 3);
      if (dir) p.v.addScaledVector(dir, 1 + Math.random() * 2);
      p.l = p.m = 0.6 + Math.random() * 0.6;
      const g = 0.5 + Math.random() * 0.3;
      p.c = [g, g * 0.95, g * 0.85];
      p.g = 10;
    }
  }

  /**
   * Coup porté : tout l'habillage d'un impact selon la matière touchée.
   * mat : 'flesh' | 'bone' | 'metal' ; k : force (0.5 raté … 2 coup final).
   */
  hit(pos, mat, k = 1, dir) {
    this.impact(pos, k);
    this.flare(pos, 0.8 + k * 0.7, mat === 'metal' ? 0xfff4dc : mat === 'bone' ? 0xffe8c8 : 0xffd0b0);
    if (mat === 'metal') {
      this.spark(pos, Math.round(26 * k), dir, 0.9 + k * 0.3);
      this.emit(pos, Math.round(8 * k), 'spark');
      this.emit(pos, Math.round(10 * k), 'blood', dir);
    } else if (mat === 'bone') {
      this.spark(pos, Math.round(8 * k), dir, 0.7);
      this.shards(pos, Math.round(18 * k), dir);
      this.dust(pos);
    } else {
      this.spark(pos, Math.round(6 * k), dir, 0.6);
      this.emit(pos, Math.round(34 * k), 'blood', dir);
      this.splat(pos, 0.7 + k * 0.3);
    }
    if (k >= 1.3) {
      this.ring(pos, 0.8 + k * 0.6);
      this.embers(pos, Math.round(8 * k));
    }
  }

  emit(pos, count, kind, dir) {
    const pool = kind === 'blood' ? this.D : this.P;
    for (let i = 0; i < count; i++) {
      const p = pool.parts[pool.next++ % MAX];
      p.p.copy(pos);
      p.v.set(Math.random() - 0.5, Math.random() - 0.25, Math.random() - 0.5).normalize().multiplyScalar(kind === 'spark' ? 2 + Math.random() * 5 : kind === 'holy' ? 0.5 + Math.random() : 1 + Math.random() * 3);
      if (dir) p.v.addScaledVector(dir, 1.5 + Math.random() * 2);
      p.l = p.m = kind === 'spark' ? 0.25 + Math.random() * 0.4 : kind === 'holy' ? 0.8 + Math.random() * 0.6 : 0.5 + Math.random() * 0.5;
      p.c = kind === 'spark' ? [6, 1.6, 0.7] : kind === 'holy' ? [4, 0.5, 0.25] : kind === 'gold' ? [4, 2.8, 0.8] : [0.28 + Math.random() * 0.15, 0.004, 0.004];
      p.g = kind === 'spark' ? 5 : kind === 'holy' ? -0.6 : kind === 'gold' ? 4 : 9;
    }
  }

  dust(pos) {
    for (let i = 0; i < 9; i++) {
      const p = this.P.parts[this.P.next++ % MAX];
      const a = Math.random() * 6.3;
      p.p.copy(pos).setY(0.06);
      p.v.set(Math.cos(a) * 1.6, 0.5 + Math.random() * 0.5, Math.sin(a) * 1.6);
      p.l = p.m = 0.5 + Math.random() * 0.3;
      p.c = [0.16, 0.16, 0.17];
      p.g = 1.2;
    }
  }

  impact(pos, strength = 1) {
    this.flashSprite.position.copy(pos);
    this.flashLight.position.copy(pos);
    this.flashV = Math.min(1.5, strength);
    this.lightV = strength;
  }

  update(dt) {
    for (const pool of [this.P, this.D]) {
      const pos = pool.geo.attributes.position.array;
      const col = pool.geo.attributes.color.array;
      for (let i = 0; i < MAX; i++) {
        const p = pool.parts[i];
        if (p.l > 0) {
          p.l -= dt;
          p.v.y -= p.g * dt;
          p.p.addScaledVector(p.v, dt);
          if (p.p.y < 0.03) {
            p.p.y = 0.03;
            p.v.multiplyScalar(0.2);
            if (pool === this.D) p.l = Math.min(p.l, 0.12);
          }
        }
        const k = clamp(p.l / p.m);
        pos[i * 3] = p.p.x;
        pos[i * 3 + 1] = p.l > 0 ? p.p.y : -9;
        pos[i * 3 + 2] = p.p.z;
        col.set([...p.c, Math.min(1, k * 1.6)], i * 4);
      }
      pool.geo.attributes.position.needsUpdate = pool.geo.attributes.color.needsUpdate = true;
    }

    if (this.trailOn && this.weapon?.tip) {
      this.weapon.tip.getWorldPosition(this.a);
      this.weapon.mid.getWorldPosition(this.b);
      this.samples.unshift([this.a.x, this.a.y, this.a.z, this.b.x, this.b.y, this.b.z]);
      if (this.samples.length > TRAIL) this.samples.pop();
    } else if (this.samples.length) this.samples.pop();
    this.trail.visible = this.samples.length > 1;
    const [cr, cg, cb] = this.trailColor;
    for (let i = 0; i < TRAIL; i++) {
      const s = this.samples[Math.min(i, this.samples.length - 1)];
      if (!s) break;
      this.trailPos.set(s, i * 6);
      const f = Math.pow(1 - i / TRAIL, 1.6) * (i < this.samples.length ? 1 : 0);
      // Bord de la lame : cœur presque blanc ; vers la garde : rouge éteint.
      const hot = Math.pow(f, 3) * 1.6;
      this.trailCol.set([cr * f * 1.6 + hot, cg * f * 1.6 + hot * 0.75, cb * f * 1.6 + hot * 0.5, cr * 0.075 * f, cg * 0.03 * f, cb * 0.04 * f], i * 6);
    }
    this.trailGeo.attributes.position.needsUpdate = this.trailGeo.attributes.color.needsUpdate = true;

    const sp = this.sparkGeo.attributes.position.array;
    const sc = this.sparkGeo.attributes.color.array;
    for (let i = 0; i < MAXS; i++) {
      const s = this.sparks[i];
      if (s.l > 0) {
        s.l -= dt;
        s.v.y -= 9 * dt;
        s.v.multiplyScalar(Math.exp(-dt * 1.5));
        s.p.addScaledVector(s.v, dt);
        if (s.p.y < 0.02) {
          s.p.y = 0.02;
          s.v.y = Math.abs(s.v.y) * 0.35;
          s.v.x *= 0.6;
          s.v.z *= 0.6;
        }
      }
      const k = s.l > 0 ? clamp(s.l / s.m) : 0;
      const len = 0.012 + 0.022 * k;
      const o = i * 6;
      sp[o] = s.p.x;
      sp[o + 1] = s.l > 0 ? s.p.y : -9;
      sp[o + 2] = s.p.z;
      sp[o + 3] = s.p.x - s.v.x * len;
      sp[o + 4] = s.l > 0 ? s.p.y - s.v.y * len : -9;
      sp[o + 5] = s.p.z - s.v.z * len;
      // Blanc-jaune brûlant → orange → rouge sombre.
      const h = k * s.hot;
      sc[o] = 3.2 * h + 0.6 * k;
      sc[o + 1] = 2.4 * h * h;
      sc[o + 2] = 1.2 * h * h * h;
      sc[o + 3] = sc[o] * 0.25;
      sc[o + 4] = sc[o + 1] * 0.15;
      sc[o + 5] = 0;
    }
    this.sparkGeo.attributes.position.needsUpdate = this.sparkGeo.attributes.color.needsUpdate = true;

    for (const f of this.flares) {
      if (!f.sp.visible) continue;
      f.l -= dt;
      if (f.l <= 0) {
        f.sp.visible = false;
        continue;
      }
      const k = f.l / f.m;
      f.sp.material.opacity = Math.min(1, k * 1.8);
      f.sp.scale.setScalar(f.s * (0.5 + (1 - k) * 0.9));
    }
    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.l -= dt;
      if (r.l <= 0) {
        r.m.visible = false;
        continue;
      }
      const k = r.l / r.m0;
      r.m.material.opacity = k * k * 1.4;
      r.m.scale.setScalar(r.s * (0.3 + (1 - k * k) * 2.6));
    }
    for (const b of this.splats) {
      if (!b.m.visible) continue;
      b.l -= dt;
      if (b.l <= 0) {
        b.m.visible = false;
        continue;
      }
      // Apparaît vite en s'étalant, puis sèche.
      const age = 14 - b.l;
      b.m.material.opacity = clamp(age * 6) * clamp(b.l / 4) * 0.92;
      if (age < 0.3) b.m.scale.multiplyScalar(1 + dt * 1.5);
    }

    this.flashV *= Math.exp(-dt * 9);
    this.flashSprite.material.opacity = Math.min(1, this.flashV);
    this.flashSprite.scale.setScalar(0.3 + this.flashV * 0.75);
    this.lightV *= Math.exp(-dt * 8);
    this.flashLight.intensity = this.lightV * 22;
  }

  clear() {
    for (const p of this.P.parts) p.l = 0;
    for (const p of this.D.parts) p.l = 0;
    for (const p of this.sparks) p.l = 0;
    for (const b of this.splats) (b.l = 0), (b.m.visible = false);
    for (const f of this.flares) f.sp.visible = false;
    for (const r of this.rings) r.m.visible = false;
    this.samples.length = 0;
    this.trailOn = false;
  }
}
