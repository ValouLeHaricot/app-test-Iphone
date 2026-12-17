// Exploration d'une salle : joystick, marche ou course sans glissade,
// collisions, portes, coffre, autel, escalier et rencontre avec la créature.
import * as THREE from 'three';
import { clamp, lerp, angleDelta } from '../core/util.js';
import { sfx } from '../core/audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Explore {
  /**
   * @param ctx { engine, hero, input, room, foe, cleared, on: { door, foe, chest, shrine, stairs } }
   */
  constructor(ctx) {
    Object.assign(this, ctx);
    this.busy = false;
    this.stepT = 0;
    this.cool = 0.6; // évite de déclencher une porte dès l’arrivée
    this.hint = '';
  }

  /** Caméra en biais qui suit le héros (comme dans le prototype validé). */
  follow(snap = false) {
    const p = this.hero.root.position;
    this.engine.shot(V(p.x * 0.5, 6.7, p.z + 6.2), V(p.x * 0.5, 0.5, p.z - 2.9), 50, 5);
    if (snap) this.engine.snapCamera();
  }

  /** Le héros marche seul jusqu’à un point (entrée dans la salle, porte). */
  *walkTo(target, speed = 1.45) {
    const h = this.hero;
    h.play('walk', 0.2);
    for (;;) {
      const dt = yield;
      const d = V().subVectors(target, h.root.position).setY(0);
      const l = d.length();
      if (l < 0.05) break;
      const step = Math.min(l, speed * dt);
      h.root.position.addScaledVector(d.normalize(), step);
      h.root.rotation.y += angleDelta(h.root.rotation.y, Math.atan2(d.x, d.z)) * Math.min(1, dt * 10);
      if (h.act.walk && h.nat.walk) h.act.walk.timeScale = speed / h.nat.walk;
      this.footsteps(dt, false);
      this.follow();
    }
    h.play('stand', 0.3);
  }

  footsteps(dt, running) {
    this.stepT += dt * (running ? 1.35 : 0.85);
    if (this.stepT > 0.4) {
      this.stepT = 0;
      sfx.step(running);
    }
  }

  setHint(text) {
    if (text === this.hint) return;
    this.hint = text;
    this.on.hint?.(text);
  }

  update(dt) {
    if (this.busy) return;
    this.cool -= dt;
    const h = this.hero;
    const p = h.root.position;
    const st = this.input.stick;
    const mag = Math.hypot(st.x, st.y);
    if (mag > 0.12) {
      const run = mag > 0.72;
      const speed = run ? 2.9 : 1.45 * Math.max(0.4, mag / 0.72);
      const clip = run ? 'run' : 'walk';
      p.x += (st.x / mag) * speed * dt;
      p.z += (st.y / mag) * speed * dt;
      this.collide(p);
      h.root.rotation.y += angleDelta(h.root.rotation.y, Math.atan2(st.x, st.y)) * Math.min(1, dt * 11);
      if (h.cur !== clip) {
        const a = h.act[h.cur];
        const phase = a && h.cur !== 'stand' ? a.time / a.getClip().duration : 0;
        h.play(clip, 0.18, phase * h.duration(clip));
      }
      if (h.nat[clip]) h.act[clip].timeScale = speed / h.nat[clip];
      h.lean = lerp(h.lean, run ? 0.22 : 0.05, Math.min(1, dt * 8));
      this.footsteps(dt, run);
    } else {
      h.lean *= Math.exp(-dt * 9);
      if (h.cur !== 'stand') h.play('stand', 0.3);
    }
    this.follow();

    // Les créatures regardent le héros et attaquent s’il s’approche.
    if (!this.cleared)
      for (const foe of this.foes ?? (this.foe ? [this.foe] : [])) {
        const d = V().subVectors(p, foe.root.position);
        const dist = d.setY(0).length();
        this.prowl(foe, dt, dist);
        if (!foe.wander?.moving) foe.root.rotation.y += angleDelta(foe.root.rotation.y, Math.atan2(d.x, d.z)) * Math.min(1, dt * 3);
        if (dist < (this.foeRange ?? 2.7)) {
          this.busy = true;
          this.setHint('');
          this.on.foe();
          return;
        }
      }
    this.checkProps(p);
  }

  /** Tant que le héros est loin, les créatures rôdent autour de leur place. */
  prowl(foe, dt, dist) {
    const w = (foe.wander ??= { home: foe.root.position.clone(), t: 1 + Math.random() * 2, moving: false, to: V() });
    if (dist < 4.5 && !w.moving) return; // elles fixent le héros qui approche
    w.t -= dt;
    if (!w.moving && w.t < 0 && foe.has('walk')) {
      const a = Math.random() * Math.PI * 2;
      w.to.copy(w.home).add(V(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.7));
      w.moving = true;
      foe.play('walk', 0.3);
    }
    if (w.moving) {
      const d = V().subVectors(w.to, foe.root.position).setY(0);
      const l = d.length();
      const speed = 0.55;
      if (l < 0.05 || dist < 3.2) {
        w.moving = false;
        w.t = 1.5 + Math.random() * 3;
        foe.play('idle', 0.4);
        return;
      }
      foe.root.position.addScaledVector(d.normalize(), Math.min(l, speed * dt));
      foe.root.rotation.y += angleDelta(foe.root.rotation.y, Math.atan2(d.x, d.z)) * Math.min(1, dt * 4);
      if (foe.nat?.walk) foe.act.walk.timeScale = speed / foe.nat.walk;
    }
  }

  collide(p) {
    const B = this.room.bounds;
    p.x = clamp(p.x, B.x0, B.x1);
    p.z = clamp(p.z, B.z0, B.z1);
    const obs = this.room.obstacles.slice();
    if (this.cleared) for (const f of this.foes ?? []) if (f.root.visible) obs.push([f.root.position.x, f.root.position.z, 0.55]);
    for (const [x, z, r] of obs) {
      const dx = p.x - x;
      const dz = p.z - z;
      const l = Math.hypot(dx, dz);
      if (l < r && l > 1e-4) {
        p.x = x + (dx / l) * r;
        p.z = z + (dz / l) * r;
      }
    }
  }

  near(pos, r) {
    const p = this.hero.root.position;
    return Math.hypot(p.x - pos.x, p.z - pos.z) < r;
  }

  checkProps(p) {
    const props = this.room.props;
    let hint = '';
    if (props.chest && !props.chest.opened) {
      hint = 'Approche-toi du coffre';
      if (this.near(V(0, 0, -2.4), 1.55)) return this.trigger('chest');
    }
    if (props.shrine && !props.shrine.used) {
      hint = 'Bois au calice de l’autel';
      if (this.near(props.shrine.pos, 1.5)) return this.trigger('shrine');
    }
    if (props.stairs) {
      hint = 'Descends l’escalier';
      if (this.near(props.stairs.pos, 1.3)) return this.trigger('stairs');
    }
    if (this.cleared && this.room.doors.length) {
      if (!hint) hint = this.room.doors.length > 1 ? 'Choisis une porte au fond' : 'Avance vers la porte';
      if (this.cool <= 0)
        for (const d of this.room.doors)
          if (Math.abs(p.x - d.pos.x) < 0.8 && p.z < d.pos.z + 0.9) {
            this.busy = true;
            this.setHint('');
            this.on.door(d);
            return;
          }
    }
    this.setHint(hint);
  }

  trigger(kind) {
    this.busy = true;
    this.setHint('');
    const h = this.hero;
    h.lean = 0;
    h.play('stand', 0.25);
    this.on[kind]();
  }

  /** Reprend l’exploration après un panneau ou un combat. */
  resume({ cleared } = {}) {
    if (cleared != null) this.cleared = cleared;
    this.busy = false;
    this.cool = 0.3;
    this.hint = '';
  }
}
