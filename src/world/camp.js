// Le camp : la nuit, devant la porte du donjon. Un feu, une enclume, un
// râtelier qui montre les armes possédées.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Builder, glowMat } from './rooms.js';
import { textures } from '../render/textures.js';
import { makeRng } from '../core/util.js';
import { makeWeapon } from './gear.js';

export const CAMP = { hero: new THREE.Vector3(0.55, 0, 1.2), fire: new THREE.Vector3(-0.7, 0, 0.6) };

export function buildCamp(scene) {
  const rng = makeRng(77);
  const t = textures();
  const group = new THREE.Group();
  const b = new Builder(rng);
  scene.fog.color.set(0x0c0d12);
  scene.fog.density = 0.045;

  // Sol de terre et dalles éparses.
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(16, 40), new THREE.MeshStandardMaterial({ map: t.stone, color: 0x3a3532, roughness: 1, normalMap: t.stoneNormal, normalScale: new THREE.Vector2(0.6, 0.6) }));
  dirt.material.map = t.stone.clone();
  dirt.material.map.repeat.set(6, 6);
  dirt.material.map.needsUpdate = true;
  dirt.rotation.x = -Math.PI / 2;
  dirt.receiveShadow = true;
  group.add(dirt);
  for (let i = 0; i < 40; i++) {
    const x = rng.range(-3.5, 3.5);
    const z = rng.range(-3, 3.5);
    if (Math.hypot(x - CAMP.fire.x, z - CAMP.fire.z) < 1) continue;
    b.block(x, -0.08, z, rng.range(0.4, 0.8), 0.2, rng.range(0.4, 0.8), { list: b.floor, ao: 0.6, ry: rng.next() * 3 });
  }

  // La porte du donjon : immense arche dans une falaise de pierre.
  b.wall(-6, -5.5, 6, -5.5, () => 6.5, [{ x: 0, w: 2.6, h: 3.8 }]);
  b.pillar(-1.6, -5.3, 4.2, 0.36);
  b.pillar(1.6, -5.3, 4.2, 0.36);
  b.arch(-1.55, 1.55, -5.3, 4.1, 0.7);
  b.statue(-3.4, -4.6, 0.3);
  b.statue(3.4, -4.6, -0.3);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.2), new THREE.MeshBasicMaterial({ color: 0 }));
  dark.position.set(0, 2, -5.75);
  group.add(dark);
  const gateGlow = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1.2, 0.08, 0.04), 0.5));
  gateGlow.position.set(0, 1.2, -5.5);
  gateGlow.scale.set(3, 2.4, 1);
  group.add(gateGlow);

  // Feu de camp.
  const fire = CAMP.fire;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.block(fire.x + Math.cos(a) * 0.45, 0.06, fire.z + Math.sin(a) * 0.45, 0.22, 0.16, 0.2, { ry: a, t: 0.6 });
  }
  const logMat = new THREE.MeshStandardMaterial({ color: 0x1c120c, roughness: 0.9, emissive: 0x2a0500 });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 8), logMat);
    log.position.set(fire.x, 0.12, fire.z);
    log.rotation.set(Math.PI / 2 - 0.35, (i / 4) * Math.PI, 0);
    log.castShadow = true;
    group.add(log);
  }
  const fireLight = new THREE.PointLight(0xff5a1a, 16, 9, 1.4);
  fireLight.position.set(fire.x, 0.9, fire.z);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(512, 512);
  group.add(fireLight);
  const flames = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Sprite(glowMat(t.glow, new THREE.Color(5, 1.4 + i * 0.1, 0.4), 0.9));
    f.position.set(fire.x + rng.range(-0.12, 0.12), 0.3, fire.z + rng.range(-0.12, 0.12));
    f.userData = { ph: rng.next() * 6, s: rng.range(0.25, 0.45) };
    group.add(f);
    flames.push(f);
  }
  const halo = new THREE.Sprite(glowMat(t.glow, new THREE.Color(1.2, 0.3, 0.08), 0.5));
  halo.position.set(fire.x, 0.5, fire.z);
  halo.scale.setScalar(3);
  group.add(halo);
  // Braises.
  const emberGeo = new THREE.BufferGeometry();
  const embers = new Float32Array(40 * 3);
  const emberV = [];
  for (let i = 0; i < 40; i++) {
    embers.set([fire.x, rng.range(0.2, 2.5), fire.z], i * 3);
    emberV.push(rng.range(0.4, 1.1));
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(embers, 3));
  group.add(new THREE.Points(emberGeo, new THREE.PointsMaterial({ map: t.glow, size: 0.05, color: 0xff6a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  // Enclume sur une souche.
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 1, roughness: 0.4, envMapIntensity: 1.6 });
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x2b1c14, roughness: 0.9 }));
  stump.position.set(2.2, 0.25, -0.6);
  const anvil = new THREE.Group();
  const top = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.14, 0.24, 2, 0.02), iron);
  top.position.y = 0.2;
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 10), iron);
  horn.rotation.z = Math.PI / 2;
  horn.position.set(0.45, 0.22, 0);
  const waist = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.2, 0.18, 1, 0.02), iron);
  waist.position.y = 0.06;
  anvil.add(top, horn, waist);
  anvil.position.set(2.2, 0.5, -0.6);
  anvil.rotation.y = 0.5;
  group.add(stump, anvil);

  // Râtelier d’armes (rempli selon l’équipement possédé).
  const rack = new THREE.Group();
  const woodM = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.85 });
  for (const x of [-0.8, 0.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.4, 8), woodM);
    post.position.set(x, 0.7, 0);
    rack.add(post);
  }
  for (const y of [0.35, 1.2]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), woodM);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = y;
    rack.add(bar);
  }
  rack.position.set(-2.6, 0, -1.3);
  rack.rotation.y = 0.55;
  const rackSlots = new THREE.Group();
  rack.add(rackSlots);
  group.add(rack);

  // Arbres morts en silhouette.
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 1 });
  for (const [x, z, h] of [[-5, -3, 6], [5.2, -2.6, 5], [-6, 1.5, 4.5], [6, 2, 5.5]]) {
    const tr = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, h, 7), treeMat);
    trunk.position.y = h / 2;
    tr.add(trunk);
    for (let i = 0; i < 6; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.06, rng.range(0.8, 1.6), 5), treeMat);
      br.position.y = h * rng.range(0.45, 0.95);
      br.rotation.set(rng.range(-1, 1), rng.next() * 6, rng.range(0.6, 1.2) * (rng.chance(0.5) ? 1 : -1));
      br.translateY(0.5);
      tr.add(br);
    }
    tr.position.set(x, 0, z);
    group.add(tr);
  }

  b.build(group);
  group.add(new THREE.HemisphereLight(0x6a7590, 0x120c08, 0.35));
  const moon = new THREE.DirectionalLight(0xbfcaff, 1.2);
  moon.position.set(4, 10, 6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  group.add(moon, moon.target);
  const moonDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.glow, color: new THREE.Color(2.4, 2.5, 2.8), fog: false, depthWrite: false, transparent: true }));
  moonDisc.position.set(2.5, 9, -16);
  moonDisc.scale.setScalar(2.4);
  group.add(moonDisc);
  scene.add(group);

  return {
    group,
    setRack(weaponIds, lookOf, levels) {
      for (const c of [...rackSlots.children]) rackSlots.remove(c);
      weaponIds.slice(0, 4).forEach((id, i) => {
        const w = makeWeapon(lookOf(id), levels[id] ?? 1);
        w.position.set(-0.55 + i * 0.37, 0.18, 0.06);
        w.rotation.z = 0.08;
        rackSlots.add(w);
      });
    },
    update(dt, time) {
      fireLight.intensity = 15 + Math.sin(time * 9) * 2 + Math.sin(time * 23) * 1.5;
      flames.forEach((f) => {
        const k = (time * 1.4 + f.userData.ph) % 1;
        f.position.y = 0.2 + k * 0.7;
        f.scale.set(f.userData.s * (1 - k * 0.7), f.userData.s * 1.8 * (1 - k * 0.5), 1);
        f.material.opacity = 0.9 * (1 - k);
      });
      for (let i = 0; i < 40; i++) {
        embers[i * 3 + 1] += emberV[i] * dt;
        embers[i * 3] += Math.sin(time * 2 + i) * dt * 0.2;
        if (embers[i * 3 + 1] > 3) {
          embers[i * 3 + 1] = 0.2;
          embers[i * 3] = fire.x + (Math.random() - 0.5) * 0.3;
          embers[i * 3 + 2] = fire.z + (Math.random() - 0.5) * 0.3;
        }
      }
      emberGeo.attributes.position.needsUpdate = true;
      gateGlow.material.opacity = 0.4 + Math.sin(time * 1.3) * 0.12;
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose?.();
      });
    },
  };
}
