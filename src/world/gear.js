// Équipement visible, fabriqué en code : armes, boucliers, ornements de heaume,
// teinte d’armure. Le niveau change l’aspect : rouillé, net, puis runes rouges.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { textures } from '../render/textures.js';
import { curlFist } from './character.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Matériaux métal selon le niveau (1 rouillé … 5 runique). */
export function metal(level = 1, { dark = false } = {}) {
  const t = textures();
  const rust = level <= 1;
  const glow = level >= 4;
  const m = new THREE.MeshStandardMaterial({
    color: dark ? 0x2b2b30 : rust ? 0x7d7468 : 0xb4b8be,
    metalness: 1,
    roughness: rust ? 0.62 : dark ? 0.4 : 0.32 - (level - 2) * 0.04,
    normalMap: t.stoneNormal,
    normalScale: new THREE.Vector2(rust ? 0.45 : 0.18, rust ? 0.45 : 0.18),
    envMapIntensity: rust ? 1.3 : 2.2,
  });
  if (glow) {
    m.emissive = new THREE.Color(0xff2a12);
    m.emissiveMap = t.runes;
    m.emissiveIntensity = level >= 5 ? 3.2 : 2;
    m.userData.glow = m.emissiveIntensity;
  }
  return m;
}
const dark = () => new THREE.MeshStandardMaterial({ color: 0x4a3d35, metalness: 0.85, roughness: 0.5, normalMap: textures().stoneNormal, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.6 });
const leather = () => new THREE.MeshStandardMaterial({ color: 0x2a1712, roughness: 0.8 });
const bone = () => new THREE.MeshStandardMaterial({ color: 0xcfc6b0, roughness: 0.7 });
const red = () => new THREE.MeshStandardMaterial({ color: 0x8a0d08, roughness: 0.6, emissive: 0x220000 });

function blade(shape, depth, mat, y = 0.1) {
  const s = new THREE.Shape();
  s.moveTo(shape[0][0], shape[0][1]);
  for (const p of shape.slice(1)) s.lineTo(p[0], p[1]);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.016, bevelSegments: 1 });
  g.translate(0, y, -depth / 2);
  return new THREE.Mesh(g, mat);
}

function finish(group, tipY, midY) {
  group.traverse((o) => o.isMesh && (o.castShadow = true));
  group.tip = new THREE.Object3D();
  group.tip.position.y = tipY;
  group.mid = new THREE.Object3D();
  group.mid.position.y = midY;
  group.add(group.tip, group.mid);
  return group;
}

/** Armes : la poignée est à l’origine, la lame vers +Y. */
export function makeWeapon(look, level = 1) {
  const g = new THREE.Group();
  const m = metal(level);
  const d = dark();
  if (look === 'sword' || look === 'runeSword' || look === 'boneSword') {
    const long = look === 'runeSword' ? 1.08 : 1;
    g.add(blade([[-0.034, 0], [-0.028, 0.78 * long], [0, 0.92 * long], [0.028, 0.78 * long], [0.034, 0]], 0.004, look === 'runeSword' ? metal(Math.max(level, 4)) : m));
    const guard = new THREE.Mesh(new RoundedBoxGeometry(look === 'runeSword' ? 0.34 : 0.28, 0.038, 0.045, 2, 0.012), d);
    guard.position.y = 0.09;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.19, 10), leather());
    grip.position.y = -0.01;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), look === 'runeSword' ? red() : d);
    pommel.position.y = -0.125;
    g.add(guard, grip, pommel);
    return finish(g, 1 * long, 0.68 * long);
  }
  if (look === 'axe') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.95, 10), leather());
    haft.position.y = 0.3;
    const head = blade([[0, -0.1], [0.2, -0.17], [0.25, 0], [0.2, 0.17], [0, 0.1]], 0.012, m, 0);
    head.position.set(0.02, 0.68, 0);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.12, 0.05, 1, 0.01), d);
    back.position.set(-0.04, 0.68, 0);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 6), d);
    spike.position.y = 0.83;
    g.add(haft, head, back, spike);
    return finish(g, 0.8, 0.68);
  }
  if (look === 'mace') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.62, 10), leather());
    haft.position.y = 0.18;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), m);
    head.position.y = 0.55;
    g.add(haft, head);
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 5), d);
      const dir = new THREE.Vector3().randomDirection();
      s.position.copy(dir).multiplyScalar(0.09).add(head.position);
      s.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      g.add(s);
    }
    return finish(g, 0.62, 0.5);
  }
  if (look === 'greatsword') {
    g.add(blade([[-0.06, 0], [-0.05, 1.3], [0, 1.5], [0.05, 1.3], [0.06, 0]], 0.008, metal(Math.max(level, 2), { dark: true })));
    const guard = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.06, 0.07, 2, 0.02), dark());
    guard.position.y = 0.09;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.34, 10), leather());
    grip.position.y = -0.08;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), red());
    pommel.position.y = -0.27;
    g.add(guard, grip, pommel);
    return finish(g, 1.55, 1.1);
  }
  if (look === 'flail') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 10), leather());
    haft.position.y = 0.12;
    g.add(haft);
    const links = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const l = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 5, 10), d);
      l.position.y = -i * 0.05;
      l.rotation.y = (i % 2) * Math.PI / 2;
      links.add(l);
    }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), dark());
    ball.position.y = -0.42;
    links.add(ball);
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 5), metal(1));
      const dir = new THREE.Vector3().randomDirection();
      s.position.copy(dir).multiplyScalar(0.11).add(ball.position);
      s.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      links.add(s);
    }
    links.position.y = 0.37;
    g.add(links);
    g.userData.pendulum = links;
    const res = finish(g, 0.0, 0.3);
    res.tip.position.set(0, -0.05, 0);
    links.add(res.tip);
    return res;
  }
  return finish(g, 0.8, 0.6);
}

/** Boucliers : face vers +Y (comme le prototype). */
export function makeShield(look, level = 1) {
  const g = new THREE.Group();
  const m = metal(level);
  const body = dark();
  body.side = THREE.DoubleSide;
  if (look === 'round') {
    const prof = [[0, 0.1], [0.07, 0.095], [0.09, 0.06], [0.2, 0.045], [0.31, 0.01], [0.33, 0.02], [0.355, 0.012], [0.36, -0.015], [0.34, -0.02], [0, 0.02]].map((p) => new THREE.Vector2(p[0], p[1]));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(prof.reverse(), 36), body));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), m);
      r.position.set(Math.cos(a) * 0.335, 0.022, Math.sin(a) * 0.335);
      g.add(r);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78;
      const r = new THREE.Mesh(new RoundedBoxGeometry(0.23, 0.012, 0.03, 1, 0.004), m);
      r.position.set(Math.cos(a) * 0.2, 0.052, Math.sin(a) * 0.2);
      r.rotation.set(0, -a, 0);
      r.rotateZ(-0.2);
      g.add(r);
    }
  } else {
    // Écu (heater) ou pavois (tower) : silhouette extrudée, légèrement bombée.
    const tower = look === 'tower';
    const s = new THREE.Shape();
    if (tower) {
      s.moveTo(-0.27, 0.45);
      s.lineTo(0.27, 0.45);
      s.lineTo(0.27, -0.38);
      s.quadraticCurveTo(0.2, -0.55, 0, -0.6);
      s.quadraticCurveTo(-0.2, -0.55, -0.27, -0.38);
    } else {
      s.moveTo(-0.3, 0.33);
      s.lineTo(0.3, 0.33);
      s.lineTo(0.29, 0.02);
      s.quadraticCurveTo(0.22, -0.32, 0, -0.45);
      s.quadraticCurveTo(-0.22, -0.32, -0.29, 0.02);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.018, bevelSegments: 2, curveSegments: 10 });
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.08 * (1 - (p.getX(i) / 0.3) ** 2));
    geo.computeVertexNormals();
    const shield = new THREE.Mesh(geo, body);
    g.add(shield);
    // Bordure et emblème
    const rim = new THREE.Mesh(new THREE.TorusGeometry(tower ? 0.05 : 0.07, 0.012, 6, 20), m);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.12;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(tower ? 0.05 : 0.065, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), m);
    boss.position.y = 0.11;
    const cross1 = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.02, tower ? 0.9 : 0.62, 1, 0.006), look === 'tower' ? red() : m);
    cross1.position.y = 0.1;
    const cross2 = new THREE.Mesh(new RoundedBoxGeometry(tower ? 0.42 : 0.5, 0.02, 0.05, 1, 0.006), look === 'tower' ? red() : m);
    cross2.position.set(0, 0.1, tower ? -0.1 : -0.05);
    g.add(rim, boss, cross1, cross2);
  }
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  return g;
}

/** Ornements posés sur le heaume (le heaume lui-même fait partie du modèle). */
export function makeHelmetOrnament(look, level = 1) {
  const g = new THREE.Group();
  const m = metal(level);
  if (look === 'horns') {
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push(new THREE.Vector3(s * (0.09 + t * 0.16), 0.02 + Math.sin(t * 2.2) * 0.13, -t * 0.05));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 12, 0.024, 7);
      const p = tube.attributes.position;
      const r = tube.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const t = r.getX(i);
        const c = curve.getPoint(t);
        p.setXYZ(i, c.x + (p.getX(i) - c.x) * (1 - t * 0.85), c.y + (p.getY(i) - c.y) * (1 - t * 0.85), c.z + (p.getZ(i) - c.z) * (1 - t * 0.85));
      }
      tube.computeVertexNormals();
      g.add(new THREE.Mesh(tube, bone()));
    }
  } else if (look === 'crest') {
    const mat = new THREE.MeshStandardMaterial({ color: 0xc01a10, roughness: 0.9 });
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.16 + Math.sin(t * Math.PI) * 0.06, 4), mat);
      c.position.set(0, 0.06 + Math.sin(t * Math.PI) * 0.04, 0.1 - t * 0.28);
      c.rotation.x = -0.6 - t * 0.9;
      g.add(c);
    }
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.04, 0.28, 1, 0.01), m);
    base.position.set(0, 0.04, -0.03);
    g.add(base);
  } else if (look === 'crown') {
    const gold = new THREE.MeshStandardMaterial({ color: 0x8a7440, metalness: 1, roughness: 0.35, envMapIntensity: 2 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.135, 0.05, 20, 1, true), gold);
    ring.material.side = THREE.DoubleSide;
    ring.position.y = 0.02;
    g.add(ring);
    for (let i = 0; i < 7; i++) {
      if (i === 2) continue; // la pointe brisée
      const a = (i / 7) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09 + (i % 2) * 0.04, 4), gold);
      sp.position.set(Math.sin(a) * 0.13, 0.08, Math.cos(a) * 0.13);
      g.add(sp);
      if (i % 2 === 0) {
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), red());
        gem.position.set(Math.sin(a) * 0.135, 0.025, Math.cos(a) * 0.135);
        g.add(gem);
      }
    }
  }
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  return g;
}

/**
 * Installe les « prises » d’un personnage : main droite, avant-bras gauche,
 * sommet du heaume. À appeler juste après le chargement (pose de repos).
 */
export function makeSockets(ch, { fist = true, shield = true, headUp = 0.02, axis = 'world', aim = V(0, 0.12, 1) } = {}) {
  ch.root.updateMatrixWorld(true);
  const sockets = {};
  const fistR = fist ? curlFist(ch, 'Right') : null;
  const grip = fistR ? fistR.grip : ch.pos('RightHand').clone();
  if (fist) curlFist(ch, 'Left');
  let f;
  let r;
  if (axis === 'grip' && fistR) {
    // La lame suit l’axe autour duquel les doigts se referment, côté pouce.
    f = V().crossVectors(fistR.dir, fistR.side).normalize();
    if (f.dot(aim.clone().normalize()) < 0) f.negate();
    r = fistR.dir.clone().addScaledVector(f, -fistR.dir.dot(f)).normalize();
  } else {
    f = aim.clone().normalize();
    r = V().crossVectors(f, V(1, 0, 0)).normalize();
  }
  const u = V().crossVectors(r, f);
  sockets.hand = new THREE.Object3D();
  ch.attach('RightHand', sockets.hand, grip, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, f, u)));
  if (shield) {
    const a = ch.pos('LeftForeArm');
    const b = ch.pos('LeftHand');
    sockets.arm = new THREE.Object3D();
    ch.attach('LeftForeArm', sockets.arm, a.lerp(b, 0.6).add(V(0.1, 0, 0)), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(1, 0.12, 0.1).normalize()));
  }
  const top = ch.pos('head_end');
  sockets.head = new THREE.Object3D();
  ch.attach('Head', sockets.head, top.add(V(0, headUp, 0)), new THREE.Quaternion());
  ch.sockets = sockets;
  const weaponAim = makeWeaponAim(ch);
  const shieldAim = shield ? makeShieldAim(ch) : null;
  ch.post = (dt) => {
    weaponAim(dt);
    shieldAim?.(dt);
  };
  return sockets;
}

// Tenue de l’arme : les animations ont été faites mains vides, le poignet y
// tourne n’importe comment. On réoriente la main (et donc l’arme) vers une
// direction qui dépend de ce que fait le personnage, avec un léger retard
// pour donner du poids à la lame.
const GUARD = new Set(['idle', 'block', 'parry']);
const CARRY = new Set(['stand', 'walk', 'run']);
const SWING = new Set(['attack', 'slashr', 'upper', 'thrust', 'finish', 'spin', 'slam', 'combo', 'sweep', 'charge', 'reap', 'leap']);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _Y = new THREE.Vector3(0, 1, 0);
// Bouclier sangle sur l'avant-bras : face tournée vers l'extérieur du corps
// (vers l'avant en garde), bord haut le long de l'avant-bras.
function makeShieldAim(ch) {
  const fore = ch.bone('LeftForeArm');
  const hand = ch.bone('LeftHand');
  const sock = ch.sockets.arm;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  const F = new THREE.Vector3();
  const L = new THREE.Vector3();
  const x = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  const N = new THREE.Vector3();
  const P = new THREE.Vector3();
  let ready = false;
  return (dt) => {
    fore.getWorldPosition(a);
    hand.getWorldPosition(b);
    const along = b.sub(a).normalize();
    F.set(0, 0, 1).applyQuaternion(ch.root.quaternion);
    ch.pos('LeftArm', L).sub(ch.pos('RightArm', x)).setY(0).normalize();
    let guard = 0;
    for (const k in ch.w) if (GUARD.has(k) || SWING.has(k)) guard += ch.w[k];
    guard = Math.min(1, guard);
    n.copy(L).multiplyScalar(1 - guard * 0.75).addScaledVector(F, 0.25 + guard * 0.9);
    n.addScaledVector(along, -n.dot(along)).normalize();
    if (!ready || dt <= 0) N.copy(n), (ready = true);
    else N.lerp(n, Math.min(1, dt * 14)).normalize();
    // Centré sur l'avant-bras, décollé vers l'extérieur.
    fore.getWorldPosition(P).lerp(hand.getWorldPosition(x), 0.5).addScaledVector(N, 0.07);
    sock.position.copy(sock.parent.worldToLocal(P));
    // Base : Y = face du bouclier, Z = le long de l'avant-bras.
    x.crossVectors(N, along).normalize();
    const z = a.crossVectors(x, N);
    m.makeBasis(x, N, z);
    q.setFromRotationMatrix(m);
    sock.parent.getWorldQuaternion(pq).invert();
    sock.quaternion.copy(pq.multiply(q));
  };
}

function makeWeaponAim(ch) {
  const hand = ch.bone('RightHand');
  const arm = ch.bone('RightArm');
  const sock = ch.sockets.hand;
  const D = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const F = new THREE.Vector3();
  const out = new THREE.Vector3();
  let ready = false;
  return (dt) => {
    ch.root.updateMatrixWorld(true);
    const cur = sock.getWorldQuaternion(_q1);
    const dCur = _a.copy(_Y).applyQuaternion(cur);
    F.set(0, 0, 1).applyQuaternion(ch.root.quaternion);
    hand.getWorldPosition(_b);
    arm.getWorldPosition(_c);
    out.subVectors(_b, ch.root.position).setY(0);
    out.addScaledVector(F, -out.dot(F));
    if (out.lengthSq() > 1e-6) out.normalize();
    // Mélange des cibles selon le poids de chaque clip joué.
    goal.set(0, 0, 0);
    let wSwing = 0;
    for (const k in ch.w) {
      const w = ch.w[k];
      if (w < 0.01) continue;
      if (GUARD.has(k)) goal.addScaledVector(_b.set(0, 0.8, 0).addScaledVector(F, 0.62).addScaledVector(out, 0.18).normalize(), w * 0.8).addScaledVector(dCur, w * 0.2);
      else if (CARRY.has(k)) goal.addScaledVector(_b.set(0, -0.55, 0).addScaledVector(F, 0.8).addScaledVector(out, 0.3).normalize(), w * 0.85).addScaledVector(dCur, w * 0.15);
      else if (SWING.has(k)) {
        // La lame prolonge le bras, un peu relevée.
        hand.getWorldPosition(_b).sub(_c).normalize();
        _b.y += 0.3;
        _b.addScaledVector(F, 0.25).normalize();
        goal.addScaledVector(_b, w * 0.7).addScaledVector(dCur, w * 0.3);
        wSwing += w;
      } else goal.addScaledVector(dCur, w);
    }
    if (goal.lengthSq() < 1e-6) goal.copy(dCur);
    goal.normalize();
    if (!ready || dt <= 0) D.copy(goal), (ready = true);
    else D.lerp(goal, Math.min(1, dt * (12 + wSwing * 16))).normalize();
    // Rotation à appliquer, limitée pour ne pas tordre le poignet à l’excès.
    const ang = Math.min(dCur.angleTo(D), 1.9);
    if (ang < 1e-3) return;
    _c.crossVectors(dCur, D).normalize();
    _q2.setFromAxisAngle(_c, ang);
    hand.parent.getWorldQuaternion(_q1);
    // main.local = P⁻¹ · Δ · P · main.local
    const P = _q1;
    const delta = new THREE.Quaternion().copy(P).invert().multiply(_q2).multiply(P);
    hand.quaternion.premultiply(delta);
  };
}

function clear(o) {
  for (const c of [...o.children]) {
    o.remove(c);
    c.traverse((x) => {
      if (x.isMesh) {
        x.geometry.dispose();
        x.material.dispose?.();
      }
    });
  }
}

/** Habille le héros selon son équipement. Renvoie l’arme (pour la traînée). */
export function dressHero(ch, gear, items, lookOf) {
  const s = ch.sockets;
  clear(s.hand);
  clear(s.arm);
  clear(s.head);
  const lvl = (slot) => items[gear[slot]]?.lvl ?? 1;
  const weapon = makeWeapon(lookOf(gear.weapon), lvl('weapon'));
  s.hand.add(weapon);
  s.arm.add(makeShield(lookOf(gear.shield), lvl('shield')));
  const orn = lookOf(gear.helmet);
  if (orn !== 'plain') s.head.add(makeHelmetOrnament(orn, lvl('helmet')));
  // Armure : teinte du modèle et runes.
  const armor = lookOf(gear.armor);
  const m = ch.mat;
  m.color.set(armor === 'rags' ? 0x9a8a78 : armor === 'runic' ? 0x4a4650 : 0xffffff);
  m.metalness = armor === 'rags' ? 0.45 : 1;
  m.roughness = armor === 'runic' ? 0.85 : 1;
  m.envMapIntensity = armor === 'runic' ? 2.2 : 1.5;
  if (armor === 'runic') {
    m.emissive = new THREE.Color(0xff2010);
    m.emissiveMap = textures().runes;
    m.emissiveIntensity = 0.5 + 0.25 * (lvl('armor') - 1);
  } else {
    m.emissive = new THREE.Color(0);
    m.emissiveMap = null;
    m.emissiveIntensity = 0;
  }
  m.needsUpdate = true;
  ch.weapon = weapon;
  return weapon;
}

/** Fait pulser les runes. */
export function pulseGlow(root, time) {
  root.traverse((o) => {
    const g = o.material?.userData?.glow;
    if (g) o.material.emissiveIntensity = g * (0.75 + 0.25 * Math.sin(time * 3 + o.id));
  });
}

/** Simule la chaîne d’un fléau : la boule pend vers le sol et suit les mouvements. */
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _down = new THREE.Vector3(0, -1, 0);
export function swingPendulum(weapon, dt, state) {
  const links = weapon?.userData?.pendulum;
  if (!links || dt <= 0) return;
  const L = 0.45;
  links.parent.updateWorldMatrix(true, false);
  const pivot = links.getWorldPosition(new THREE.Vector3());
  if (!state.ball) {
    state.ball = pivot.clone().add(new THREE.Vector3(0, -L, 0));
    state.prev = state.ball.clone();
  }
  // Verlet : inertie amortie + gravité, puis longueur de chaîne fixe.
  const vel = _p.subVectors(state.ball, state.prev).multiplyScalar(Math.exp(-dt * 2.5));
  state.prev.copy(state.ball);
  state.ball.add(vel).add(new THREE.Vector3(0, -9.8 * dt * dt, 0));
  const dir = state.ball.clone().sub(pivot);
  if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0);
  dir.normalize();
  state.ball.copy(pivot).addScaledVector(dir, L);
  // Orienter la chaîne : son axe -Y local suit la direction calculée.
  links.parent.getWorldQuaternion(_q).invert();
  links.quaternion.setFromUnitVectors(_down, dir).premultiply(_q);
}
