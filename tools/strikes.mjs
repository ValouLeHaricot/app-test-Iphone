// Analyse des animations : instants où la main (ou l'arme) va le plus vite.
// usage: node tools/strikes.mjs ghoul
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'node:fs';
const name = process.argv[2];
const buf = fs.readFileSync(`public/assets/${name}.glb`);
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
const scene = gltf.scene;
const mixer = new THREE.AnimationMixer(scene);
const hand = scene.getObjectByName('RightHand');
const lhand = scene.getObjectByName('LeftHand');
const hips = scene.getObjectByName('Hips');
for (const clip of gltf.animations) {
  const a = mixer.clipAction(clip);
  mixer.stopAllAction();
  a.reset().play();
  const D = clip.duration, N = Math.round(D * 60);
  const pr = new THREE.Vector3(), pl = new THREE.Vector3(), r = new THREE.Vector3(), l = new THREE.Vector3(), h = new THREE.Vector3();
  const sp = [];
  for (let i = 0; i <= N; i++) {
    a.time = (i / N) * D; mixer.update(0); scene.updateMatrixWorld(true);
    hand.getWorldPosition(r); lhand.getWorldPosition(l); hips.getWorldPosition(h);
    r.sub(h); l.sub(h);
    if (i) sp.push([a.time, Math.max(r.distanceTo(pr), l.distanceTo(pl)) * 60, r.z, l.z]);
    pr.copy(r); pl.copy(l);
  }
  // pics : maximum local, au-dessus de 45% du max
  const mx = Math.max(...sp.map((s) => s[1]));
  const peaks = [];
  for (let i = 3; i < sp.length - 3; i++) {
    const v = sp[i][1];
    if (v > mx * 0.45 && sp.slice(i - 3, i + 4).every((s) => s[1] <= v)) peaks.push(+sp[i][0].toFixed(2) + '@' + v.toFixed(1));
  }
  console.log(name, clip.name.padEnd(8), 'durée', D.toFixed(2), 'pics', peaks.join(' '));
}
