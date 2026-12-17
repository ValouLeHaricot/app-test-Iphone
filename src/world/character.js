// Personnages animés (modèles Meshy) : chargement, fondus entre animations,
// et une couche procédurale (respiration, recul aux coups, tics, inclinaison).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp } from '../core/util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LOOPING = new Set(['idle', 'walk', 'run', 'stand']);
const KEEP_ROOT_MOTION = new Set(['death', 'knock']);
const base = import.meta.env?.BASE_URL ?? './';
const url = (f) => `${base}assets/${f}`;
const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

async function loadTex(file, srgb) {
  const t = await texLoader.loadAsync(url(file));
  t.flipY = false;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fabrique une pose « debout, au repos » en moyennant deux poses opposées de la marche. */
function makeStandClip(walk) {
  const clip = walk.clone();
  const D = walk.duration;
  const T = [0.035 * (D / 1.0667), 0.035 * (D / 1.0667) + D / 2];
  clip.name = 'stand';
  for (const k of clip.tracks) {
    const interp = k.createInterpolant();
    const A = Array.from(interp.evaluate(T[0]));
    let B = Array.from(interp.evaluate(T[1]));
    const quat = A.length === 4 && /quaternion$/.test(k.name);
    if (quat && A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] < 0) B = B.map((x) => -x);
    let M = A.map((x, i) => (x + B[i]) / 2);
    if (quat) {
      const h = Math.hypot(...M);
      M = M.map((x) => x / h);
    }
    if (quat && k.name.startsWith('RightHand.')) {
      // Épée pointée vers le sol, en diagonale.
      const [x, y, z, w] = M;
      const s = Math.sin(-0.275);
      const c = Math.cos(-0.275);
      M = [x * c + w * s, y * c + z * s, z * c - y * s, w * c - x * s];
    }
    k.times = new Float32Array([0, D]);
    k.values = new Float32Array([...M, ...M]);
  }
  return clip;
}

/**
 * @param {string} name  nom du fichier (hero, ghoul, skeleton, jailer, king)
 * @param {object} opt   { tics: bool, breathe: fréquence }
 */
const cache = {};
/** Fichiers d’un modèle, chargés une seule fois même pour plusieurs créatures. */
function assets(name) {
  return (cache[name] ??= Promise.all([loader.loadAsync(url(`${name}.glb`)), loadTex(`${name}_base.jpg`, true), loadTex(`${name}_normal.jpg`), loadTex(`${name}_mr.jpg`)]).then(([gltf, baseMap, normalMap, mr]) => ({
    gltf,
    tex: { map: baseMap, normalMap, metalnessMap: mr, roughnessMap: mr },
    users: 0,
    clips: null,
  })));
}

export async function loadCharacter(scene, name, opt = {}) {
  const A = await assets(name);
  // Chaque créature reçoit sa copie (os et maillage) ; l’original reste intact.
  A.users++;
  const src = cloneSkinned(A.gltf.scene);
  const gltf = { scene: src, animations: A.gltf.animations };
  const mat = new THREE.MeshStandardMaterial({ ...A.tex, metalness: 1, roughness: 1, envMapIntensity: 1.5 });
  const root = new THREE.Group();
  root.add(gltf.scene);
  scene.add(root);
  let mesh;
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) {
      mesh = o;
      o.geometry = o.geometry.clone(); // les poings serrés déforment le maillage
      o.material = mat;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  gltf.scene.updateMatrixWorld(true);
  // Pose de repos du fichier (avant toute animation), pour placer des objets.
  const rest = mesh.skeleton.bones.map((b) => [b, b.position.clone(), b.quaternion.clone()]);
  const bone = (n) => gltf.scene.getObjectByName(n);
  const armature = bone('Hips').parent;
  const armQ = armature.getWorldQuaternion(new THREE.Quaternion());
  const armQi = armQ.clone().invert();
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const act = {};
  if (!A.clips) {
    const clips = gltf.animations.slice();
    const walk = clips.find((c) => c.name === 'walk');
    if (walk && !clips.find((c) => c.name === 'stand')) clips.push(makeStandClip(walk));
    for (const clip of clips) {
      // Le déplacement au sol est géré par le jeu : on retire la translation
      // horizontale des hanches (sauf pour les chutes).
      const tr = clip.tracks.find((t) => /^Hips\.position/.test(t.name));
      if (!tr) continue;
      const p = V();
      const first = V();
      for (let i = 0; i < tr.values.length; i += 3) {
        p.fromArray(tr.values, i).applyQuaternion(armQ);
        if (!i) first.copy(p);
        if (KEEP_ROOT_MOTION.has(clip.name)) {
          p.x -= first.x;
          p.z -= first.z;
        } else p.x = p.z = 0;
        p.applyQuaternion(armQi).toArray(tr.values, i);
      }
    }
    A.clips = clips;
  }
  for (const clip of A.clips) {
    const a = mixer.clipAction(clip);
    a.play();
    a.setEffectiveWeight(0);
    a.enabled = true;
    if (!LOOPING.has(clip.name)) {
      a.setLoop(THREE.LoopOnce);
      a.clampWhenFinished = true;
    }
    act[clip.name] = a;
  }

  const ch = {
    name,
    root,
    mesh,
    mat,
    bone,
    mixer,
    act,
    cur: act.idle ? 'idle' : Object.keys(act)[0],
    w: {},
    fadeT: 0.18,
    lean: 0,
    squash: 0,
    push: 0,
    pushDir: V(),
    ground: false,
    has: (n) => !!act[n],
    duration: (n) => act[n]?.getClip().duration ?? 0,
    attach(boneName, obj, pos, quat) {
      const b = bone(boneName);
      const m = new THREE.Matrix4().compose(pos, quat, V(1, 1, 1));
      m.premultiply(b.matrixWorld.clone().invert());
      m.decompose(obj.position, obj.quaternion, obj.scale);
      b.add(obj);
    },
    play(n, fade = 0.18, at) {
      if (!act[n]) n = act.idle ? 'idle' : 'stand';
      ch.cur = n;
      ch.fadeT = fade;
      const a = act[n];
      a.timeScale = 1;
      a.paused = false;
      a.enabled = true;
      if (at != null) a.time = at;
      else if (a.loop === THREE.LoopOnce) a.time = 0;
    },
    /** Exécute fn dans la pose de repos du fichier, puis rétablit la pose. */
    inRest(fn) {
      const cur = rest.map(([b]) => [b.position.clone(), b.quaternion.clone()]);
      for (const [b, p, q] of rest) b.position.copy(p), b.quaternion.copy(q);
      root.updateMatrixWorld(true);
      fn();
      rest.forEach(([b], i) => (b.position.copy(cur[i][0]), b.quaternion.copy(cur[i][1])));
      root.updateMatrixWorld(true);
    },
    pos(n, out = V()) {
      return bone(n).getWorldPosition(out);
    },
  };
  ch.w[ch.cur] = 1;

  const ease = (x) => x * x * (3 - 2 * x);
  const mixUpdate = (dt) => {
    let total = 0;
    for (const k in act) {
      ch.w[k] ??= 0;
      const target = k === ch.cur ? 1 : 0;
      ch.w[k] = ch.fadeT ? clamp(ch.w[k] + (Math.sign(target - ch.w[k]) * dt) / ch.fadeT) : target;
      total += ch.w[k];
    }
    // Fondu adouci (smoothstep) : départ et arrivée sans cassure.
    let tot = 0;
    for (const k in act) tot += ease(ch.w[k]);
    for (const k in act) act[k].setEffectiveWeight(ease(ch.w[k]) / (tot || 1));
    mixer.update(dt);
  };

  // Couche procédurale : un ressort sur le buste reçoit les impacts.
  const spine = ['Spine', 'Spine01', 'Spine02', 'neck', 'Head'].map(bone);
  const saved = spine.map((b) => b.quaternion.clone());
  const restQ = spine.map((b) => rest.find(([r]) => r === b)?.[2].clone() ?? b.quaternion.clone());
  const hips = bone('Hips');
  const hipsSaved = hips.position.clone();
  const off = V();
  const vel = V();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const axis = V();
  const up = V(0, 1, 0);
  let phase = Math.random() * 9;
  let lastPos = null;
  let lastYaw = root.rotation.y;
  const lastVel = V();
  const mv = V();
  const acc = V();
  const loc = V();
  const angDelta = (a, b) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  let ticT = 1;
  let ticTarget = 0;
  let tic = 0;
  const rotateBone = (b, x, y, z) => {
    const a = Math.hypot(x, y, z);
    if (a < 1e-4) return;
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(qa);
    axis.set(x / a, y / a, z / a).applyQuaternion(root.quaternion).applyQuaternion(qa.invert());
    b.quaternion.premultiply(qb.setFromAxisAngle(axis, a));
  };
  ch.imp = (x, y, z) => {
    vel.x += x;
    vel.y += y;
    vel.z += z;
  };
  const hv = V();
  ch.hy = () => hv.copy(hips.position).applyQuaternion(armQ).y / 100;
  ch.update = (dt) => {
    spine.forEach((b, i) => b.quaternion.copy(saved[i]));
    hips.position.copy(hipsSaved);
    mixUpdate(dt);
    // Buste trop tordu dans certaines animations : on le ramène vers la pose droite.
    if (opt.calmSpine) {
      const atk = ['attack', 'spin', 'thrust'].reduce((m, k) => m + (ch.w[k] ?? 0), 0);
      const k = opt.calmSpine * (1 - 0.5 * Math.min(1, atk));
      for (let i = 0; i < 3; i++) spine[i].quaternion.slerp(restQ[i], k);
    }
    spine.forEach((b, i) => saved[i].copy(b.quaternion));
    hipsSaved.copy(hips.position);
    for (let t = dt; t > 0; t -= 0.008) {
      const s = Math.min(t, 0.008);
      vel.addScaledVector(off, -170 * s).multiplyScalar(Math.exp(-13 * s));
      off.addScaledVector(vel, s);
    }
    // Inertie : le buste traîne derrière les accélérations et les virages.
    if (dt > 0) {
      const yaw = root.rotation.y;
      if (lastPos) {
        mv.subVectors(root.position, lastPos).divideScalar(dt);
        acc.subVectors(mv, lastVel).divideScalar(dt).clampLength(0, 40);
        lastVel.copy(mv);
        const yr = angDelta(lastYaw, yaw) / dt;
        loc.copy(acc).applyQuaternion(qa.copy(root.quaternion).invert());
        const k = (opt.inertia ?? 1) * dt;
        vel.x -= loc.z * 0.6 * k;
        vel.z += loc.x * 0.45 * k;
        vel.y -= clamp(yr, -12, 12) * 4 * k;
      } else lastPos = V();
      lastPos.copy(root.position);
      lastYaw = yaw;
    }
    off.clampLength(0, 0.75);
    phase += dt;
    const br = Math.sin(phase * (opt.breathe ?? 2.2));
    const dead = ch.cur === 'death' || ch.cur === 'knock';
    const live = dead ? 0 : 1;
    if (opt.tics) {
      ticT -= dt;
      if (ticT < 0) {
        ticT = 0.5 + Math.random() * 2.2;
        ticTarget = (Math.random() - 0.5) * 1.1;
      }
      tic += (ticTarget - tic) * Math.min(1, dt * 26);
      ticTarget *= Math.exp(-dt * 5);
    }
    const L = ch.lean * live;
    rotateBone(spine[0], L * 0.3 + off.x * 0.2, off.y * 0.25, off.z * 0.25);
    rotateBone(spine[1], L * 0.35 + off.x * 0.3 + br * 0.018 * live, off.y * 0.35, off.z * 0.3);
    rotateBone(spine[2], L * 0.35 + off.x * 0.35 + br * 0.02 * live, off.y * 0.4, off.z * 0.3);
    rotateBone(spine[3], -L * 0.45 + off.x * 0.3, tic * 0.3 * live, tic * 0.4 * live);
    rotateBone(spine[4], -L * 0.35 + off.x * 0.5, off.y * 0.3 + tic * 0.5 * live, tic * 0.5 * live);
    ch.squash *= Math.exp(-dt * 9);
    let dy = -ch.lean * 0.12 * live - ch.squash * 0.12;
    const rise = ch.hy() - ch.hy0;
    if (ch.ground) dy -= Math.max(0, rise);
    else if ((ch.cur === 'leap' || ch.cur === 'knock') && rise > 0) dy -= rise * 0.6 * ch.w[ch.cur];
    if (dy) hips.position.addScaledVector(up.set(0, 1, 0).applyQuaternion(armQi), dy * 100);
    if (ch.push > 0) {
      const p = ch.push * Math.min(1, dt * 14);
      ch.push -= p;
      if (ch.push < 0.004) ch.push = 0;
      root.position.addScaledVector(ch.pushDir, p);
    }
    ch.post?.(dt);
  };
  ch.hy0 = ch.hy();

  // Vitesse naturelle des pieds dans la marche et la course (pour éviter les glissades).
  ch.nat = {};
  for (const n of ['walk', 'run']) {
    const a = act[n];
    if (!a) continue;
    for (const k in act) act[k].setEffectiveWeight(k === n ? 1 : 0);
    const feet = ['LeftFoot', 'RightFoot'].map(bone);
    const prev = feet.map(() => V());
    const speeds = [];
    const D = a.getClip().duration;
    for (let i = 0; i <= 40; i++) {
      a.time = (i / 40) * D * 0.999;
      mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      feet.forEach((f, j) => {
        const old = prev[j].clone();
        f.getWorldPosition(prev[j]);
        if (i) speeds.push(-(prev[j].z - old.z) / (D / 40));
      });
    }
    speeds.sort((x, y) => y - x);
    ch.nat[n] = Math.max(0.2, speeds[Math.floor(speeds.length * 0.18)]);
    a.time = 0;
    a.setEffectiveWeight(0);
  }
  for (const k in act) act[k].setEffectiveWeight(k === ch.cur ? 1 : 0);
  mixer.update(0);
  return ch;
}

/** Ferme les mains autour de la poignée (déforme le maillage une fois pour toutes). */
export function curlFist(ch, side) {
  const m = ch.mesh;
  const hand = ch.bone(side + 'Hand');
  const bi = m.skeleton.bones.indexOf(hand);
  const g = m.geometry;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const pos = g.attributes.position;
  const toWorld = new THREE.Matrix4().copy(m.matrixWorld).multiply(m.bindMatrixInverse).multiply(hand.matrixWorld).multiply(m.skeleton.boneInverses[bi]).multiply(m.bindMatrix);
  const toLocal = toWorld.clone().invert();
  const origin = V().setFromMatrixPosition(hand.matrixWorld);
  const dir = V(0, 1, 0).transformDirection(hand.matrixWorld);
  const side3 = V(side === 'Right' ? 1 : -1, 0, 0);
  side3.addScaledVector(dir, -side3.dot(dir)).normalize();
  const p = V();
  const palm = 0.085;
  const r = 0.03;
  let count = 0;
  for (let i = 0; i < pos.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
    if (w < 0.6) continue;
    p.fromBufferAttribute(pos, i).applyMatrix4(toWorld).sub(origin);
    const along = p.dot(dir);
    const across = p.dot(side3);
    if (along <= palm) continue;
    const ang = Math.min(((along - palm) / r) * 0.95, 3.9);
    const rad = r - across;
    p.addScaledVector(dir, -along).addScaledVector(side3, -across);
    p.addScaledVector(dir, palm + Math.sin(ang) * rad).addScaledVector(side3, r - Math.cos(ang) * rad);
    p.add(origin).applyMatrix4(toLocal);
    pos.setXYZ(i, p.x, p.y, p.z);
    count++;
  }
  pos.needsUpdate = true;
  return { grip: origin.clone().addScaledVector(dir, palm + 0.004).addScaledVector(side3, r), count, dir: dir.clone(), side: side3.clone() };
}
