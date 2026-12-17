// Effets : étincelles, sang, poussière, traînée de l’arme, éclair d’impact.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { textures } from './textures.js';

const MAX = 320;
const TRAIL = 13;

export class Fx {
  constructor(scene) {
    const t = textures();
    this.parts = [];
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4));
    const pts = new THREE.Points(this.geo, new THREE.PointsMaterial({ map: t.glow, size: 0.07, vertexColors: true, transparent: true, depthWrite: false }));
    pts.frustumCulled = false;
    scene.add(pts);
    for (let i = 0; i < MAX; i++) this.parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), l: 0, m: 1, c: [0, 0, 0], g: 1 });
    this.next = 0;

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
  }

  emit(pos, count, kind, dir) {
    for (let i = 0; i < count; i++) {
      const p = this.parts[this.next++ % MAX];
      p.p.copy(pos);
      p.v.set(Math.random() - 0.5, Math.random() - 0.25, Math.random() - 0.5).normalize().multiplyScalar(kind === 'spark' ? 2 + Math.random() * 5 : kind === 'holy' ? 0.5 + Math.random() : 1 + Math.random() * 3);
      if (dir) p.v.addScaledVector(dir, 1.5 + Math.random() * 2);
      p.l = p.m = kind === 'spark' ? 0.25 + Math.random() * 0.4 : kind === 'holy' ? 0.8 + Math.random() * 0.6 : 0.5 + Math.random() * 0.5;
      p.c = kind === 'spark' ? [6, 1.6, 0.7] : kind === 'holy' ? [4, 0.5, 0.25] : kind === 'gold' ? [4, 2.8, 0.8] : [0.35, 0.005, 0.005];
      p.g = kind === 'spark' ? 5 : kind === 'holy' ? -0.6 : kind === 'gold' ? 4 : 9;
    }
  }

  dust(pos) {
    for (let i = 0; i < 9; i++) {
      const p = this.parts[this.next++ % MAX];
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
    const pos = this.geo.attributes.position.array;
    const col = this.geo.attributes.color.array;
    for (let i = 0; i < MAX; i++) {
      const p = this.parts[i];
      if (p.l > 0) {
        p.l -= dt;
        p.v.y -= p.g * dt;
        p.p.addScaledVector(p.v, dt);
        if (p.p.y < 0.03) {
          p.p.y = 0.03;
          p.v.multiplyScalar(0.2);
        }
      }
      const k = clamp(p.l / p.m);
      pos[i * 3] = p.p.x;
      pos[i * 3 + 1] = p.l > 0 ? p.p.y : -9;
      pos[i * 3 + 2] = p.p.z;
      col.set([...p.c, Math.min(1, k * 1.6)], i * 4);
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;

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
      this.trailCol.set([cr * f, cg * f, cb * f, cr * 0.075 * f, cg * 0.03 * f, cb * 0.04 * f], i * 6);
    }
    this.trailGeo.attributes.position.needsUpdate = this.trailGeo.attributes.color.needsUpdate = true;

    this.flashV *= Math.exp(-dt * 9);
    this.flashSprite.material.opacity = Math.min(1, this.flashV);
    this.flashSprite.scale.setScalar(0.3 + this.flashV * 0.75);
    this.lightV *= Math.exp(-dt * 8);
    this.flashLight.intensity = this.lightV * 22;
  }

  clear() {
    for (const p of this.parts) p.l = 0;
    this.samples.length = 0;
    this.trailOn = false;
  }
}
