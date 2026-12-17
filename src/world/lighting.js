// Éclairage partagé par toutes les salles et le camp. Le nombre de lumières
// reste toujours le même : sinon three.js recompile tous les shaders à chaque
// changement de salle (c’était la cause principale des temps de chargement).
import * as THREE from 'three';

const POOL = 4;

export function makeRig(scene) {
  const hemi = new THREE.HemisphereLight(0xaeb9c8, 0x15100f, 0.5);
  const moon = new THREE.DirectionalLight(0xdfe6ff, 3.4);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1536, 1536);
  moon.shadow.bias = -6e-4;
  moon.shadow.normalBias = 0.03;
  scene.add(hemi, moon, moon.target);
  const points = [];
  for (let i = 0; i < POOL; i++) {
    const L = new THREE.PointLight(0xff3a1c, 0, 6, 1.7);
    L.position.set(0, -50, 0);
    scene.add(L);
    points.push(L);
  }
  let used = 0;
  return {
    hemi,
    moon,
    /** Prend une lumière ponctuelle libre (ou une lumière factice si le budget est dépassé). */
    point(color, intensity, distance, decay, pos) {
      const L = used < POOL ? points[used++] : new THREE.PointLight();
      L.color.set(color);
      L.intensity = intensity;
      L.distance = distance;
      L.decay = decay;
      if (pos) L.position.copy(pos);
      return L;
    },
    /** Lune et ciel : réglages d’une ambiance. */
    sky({ hemiSky = 0xaeb9c8, hemiGround = 0x15100f, hemiI = 0.5, moonColor = 0xdfe6ff, moonI = 3.4, moonPos = [-4.5, 9, -9], box = [-6, 6, 9, -9] } = {}) {
      hemi.color.set(hemiSky);
      hemi.groundColor.set(hemiGround);
      hemi.intensity = hemiI;
      moon.color.set(moonColor);
      moon.intensity = moonI;
      moon.position.set(...moonPos);
      moon.target.position.set(0, 0, 0);
      Object.assign(moon.shadow.camera, { left: box[0], right: box[1], top: box[2], bottom: box[3], near: 1, far: 34 });
      moon.shadow.camera.updateProjectionMatrix();
    },
    reset() {
      for (const L of points) {
        L.intensity = 0;
        L.position.set(0, -50, 0);
      }
      used = 0;
    },
  };
}
