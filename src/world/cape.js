// Cape en tissu simulé (grille de points + contraintes), attachée au haut du dos.
// La collision suit l’orientation réelle du buste et des hanches.
import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';
import { textures } from '../render/textures.js';

const COLS = 9;
const ROWS = 13;
const N = COLS * ROWS;

export function makeCape(scene, ch, { color = 0xff9b90, length = 1.16 } = {}) {
  const pts = [];
  const prev = [];
  const pinned = [];
  const anchor = ch.bone('Spine02');
  const inv = anchor.matrixWorld.clone().invert();
  const neck = ch.pos('neck');
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1) - 0.5;
      const v = r / (ROWS - 1);
      const p = new THREE.Vector3(u * lerp(0.5, 0.98, v), neck.y - 0.02 - Math.abs(u) * 0.1 - v * length, -0.17 - 0.07 * v + Math.abs(u) * 0.12 * (1 - v));
      pts.push(p);
      prev.push(p.clone());
      if (!r) pinned.push(p.clone().applyMatrix4(inv));
    }
  const dist = (a, b) => pts[a].distanceTo(pts[b]);
  const links = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (c < COLS - 1) links.push([i, i + 1, dist(i, i + 1)]);
      if (r < ROWS - 1) links.push([i, i + COLS, dist(i, i + COLS)]);
      if (c < COLS - 1 && r < ROWS - 1) links.push([i, i + COLS + 1, dist(i, i + COLS + 1)]);
    }
  const geo = new THREE.PlaneGeometry(1, 1, COLS - 1, ROWS - 1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: textures().cloth(10, 0.2), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }));
  mesh.material.color.set(color);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);

  const fwd = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const d = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const rel = new THREE.Vector3();
  const windV = new THREE.Vector3();
  const hip = new THREE.Vector3();
  const chest = new THREE.Vector3();
  const L1 = new THREE.Vector3();
  const R1 = new THREE.Vector3();
  const L2 = new THREE.Vector3();
  const R2 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  let time = 0;
  let accum = 0;
  let wind = 1;

  const bodyForward = () => {
    ch.pos('LeftArm', L1);
    ch.pos('RightArm', R1);
    ch.pos('LeftUpLeg', L2);
    ch.pos('RightUpLeg', R2);
    L1.sub(R1).add(L2.sub(R2));
    fwd.crossVectors(L1, UP);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1).applyQuaternion(ch.root.quaternion);
    else fwd.normalize();
  };

  const step = (dt) => {
    time += dt;
    anchor.updateWorldMatrix(true, false);
    bodyForward();
    ch.pos('Hips', hip);
    ch.pos('Spine02', chest);
    // Vent (rafales qui se propagent le long du tissu).
    const gx = Math.sin(time * 1.3) * 0.6 + Math.sin(time * 3.7 + 1) * 0.3;
    windV.set((0.35 + gx * 0.5) * wind, 0, (0.25 + Math.sin(time * 0.9) * 0.3) * wind);
    for (let i = COLS; i < N; i++) {
      const p = pts[i];
      const o = prev[i];
      const r = (i / COLS) | 0;
      const c = i % COLS;
      d.subVectors(p, o);
      // Normale locale du tissu (voisins), pour la portance : le tissu
      // se gonfle et ondule quand l'air le frappe de face.
      tmp.subVectors(pts[i + (c < COLS - 1 ? 1 : 0)], pts[i - (c > 0 ? 1 : 0)]);
      nrm.subVectors(pts[Math.min(i + COLS, N - 1 - (COLS - 1 - c))], pts[i - COLS]);
      nrm.cross(tmp);
      const nl = nrm.length();
      acc.set(0, -9.8, 0);
      if (nl > 1e-6) {
        nrm.divideScalar(nl);
        const flutter = Math.sin(time * 6.5 - r * 0.9 + c * 0.6) * 0.6 + Math.sin(time * 11 - r * 1.7) * 0.25;
        rel.copy(windV).multiplyScalar(1 + flutter * 0.6).addScaledVector(d, -60);
        acc.addScaledVector(nrm, nrm.dot(rel) * 2.6);
      }
      o.copy(p);
      p.addScaledVector(d, 0.985).addScaledVector(acc, dt * dt);
    }
    for (let i = 0; i < COLS; i++) {
      pts[i].copy(pinned[i]).applyMatrix4(anchor.matrixWorld);
      prev[i].copy(pts[i]);
    }
    for (let it = 0; it < 3; it++) {
      for (const [a, b, rest] of links) {
        d.subVectors(pts[b], pts[a]);
        const len = d.length() || 1e-5;
        const k = ((len - rest) / len) * 0.5;
        const pa = a < COLS;
        const pb = b < COLS;
        if (pa && pb) continue;
        if (pa) pts[b].addScaledVector(d, -k * 2);
        else if (pb) pts[a].addScaledVector(d, k * 2);
        else {
          pts[a].addScaledVector(d, k);
          pts[b].addScaledVector(d, -k);
        }
      }
      for (let i = COLS; i < N; i++) {
        const p = pts[i];
        const h = clamp((p.y - hip.y) / (chest.y - hip.y), -1.2, 1);
        const cx = h > 0 ? lerp(hip.x, chest.x, h) : hip.x;
        const cz = h > 0 ? lerp(hip.z, chest.z, h) : hip.z;
        tmp.set(p.x - cx, 0, p.z - cz);
        const along = tmp.dot(fwd);
        const lim = h > 0 ? -0.19 : -0.24;
        if (along > lim) p.addScaledVector(fwd, lim - along);
        if (p.y < 0.03) p.y = 0.03;
      }
    }
  };

  return {
    mesh,
    set wind(v) {
      wind = v;
    },
    snap() {
      ch.root.updateMatrixWorld(true);
      bodyForward();
      for (let i = 0; i < N; i++) {
        const r = (i / COLS) | 0;
        pts[i].copy(pinned[i % COLS]).applyMatrix4(anchor.matrixWorld);
        pts[i].y -= r * 0.09;
        pts[i].addScaledVector(fwd, -0.01 * r);
        prev[i].copy(pts[i]);
      }
      for (let i = 0; i < 40; i++) step(1 / 60);
      this.update(0);
    },
    update(dt) {
      accum = Math.min(accum + dt, 0.05);
      while (accum >= 1 / 60) {
        step(1 / 60);
        accum -= 1 / 60;
      }
      const a = geo.attributes.position;
      for (let i = 0; i < N; i++) a.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
      a.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

/** Col de fourrure sur les épaules. */
export function makeFur(ch, { color = 0x3b3532, count = 230 } = {}) {
  const geos = [];
  const neck = ch.pos('neck');
  const q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const ang = -2.5 + Math.random() * 5;
    const t = Math.random();
    const rad = lerp(0.1, 0.235, t);
    const g = new THREE.ConeGeometry(0.009 + Math.random() * 0.009, 0.07 + Math.random() * 0.06, 4);
    g.translate(0, 0.045, 0);
    const dir = new THREE.Vector3(Math.sin(ang), lerp(0.55, -0.55, t) + (Math.random() - 0.5) * 0.4, -Math.cos(ang) * 0.9 + (Math.random() - 0.5) * 0.4).normalize();
    g.applyQuaternion(q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(Math.sin(ang) * rad * 1.12, neck.y + lerp(0.035, -0.045, t) - Math.abs(Math.sin(ang)) * t * 0.03, neck.z - Math.cos(ang) * rad * 0.75 - 0.015);
    const shade = 0.5 + Math.random() * 0.8;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(shade), 3));
    g.deleteAttribute('uv');
    geos.push(g);
  }
  const merged = mergeSimple(geos);
  const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color, roughness: 1, vertexColors: true }));
  mesh.castShadow = true;
  ch.attach('Spine02', mesh, new THREE.Vector3(), new THREE.Quaternion());
  return mesh;
}

/** Fusion de géométries non indexées ayant les mêmes attributs. */
export function mergeSimple(geos) {
  const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = list[0].attributes[n].itemSize;
    const total = list.reduce((s, g) => s + g.attributes[n].count, 0);
    const arr = new Float32Array(total * size);
    let off = 0;
    for (const g of list) {
      arr.set(g.attributes[n].array, off);
      off += g.attributes[n].count * size;
    }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
