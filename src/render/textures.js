// Textures générées en code (pierre, sang, halos, tissu) : rien à télécharger.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/util.js';

/** Bruit fractal tuilable, valeurs 0..1. */
export function fbm(size, octaves, base, seed) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const grid = new Float32Array(cells * cells);
    let s = seed + o * 97;
    for (let i = 0; i < cells * cells; i++) {
      s = (s * 16807) % 2147483647;
      grid[i] = s / 2147483647;
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const ix = fx | 0;
        const iy = fy | 0;
        const tx = smooth(fx - ix);
        const ty = smooth(fy - iy);
        const x1 = (ix + 1) % cells;
        const y1 = (iy + 1) % cells;
        out[y * size + x] += amp * lerp(lerp(grid[iy * cells + ix], grid[iy * cells + x1], tx), lerp(grid[y1 * cells + ix], grid[y1 * cells + x1], tx), ty);
      }
    total += amp;
    amp *= 0.55;
  }
  for (let i = 0; i < size * size; i++) out[i] /= total;
  return out;
}

export function canvasTexture(size, fn, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = fn(i % size, (i / size) | 0, i);
    img.data[i * 4] = v[0];
    img.data[i * 4 + 1] = v[1];
    img.data[i * 4 + 2] = v[2];
    img.data[i * 4 + 3] = v[3] ?? 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const S = 512;
let cache = null;

/** Toutes les textures partagées, créées une seule fois. */
export function textures() {
  if (cache) return cache;
  const n1 = fbm(S, 6, 5, 11);
  const n2 = fbm(S, 5, 14, 23);
  const n3 = fbm(S, 4, 3, 31);
  const height = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) height[i] = n1[i] * 0.8 + Math.abs(n2[i] - 0.5) * -0.9;

  const stone = canvasTexture(S, (x, y, i) => {
    const v = 70 + n1[i] * 95 - Math.abs(n2[i] - 0.5) * 70;
    return [v, v, v * 1.02];
  }, true);
  const stoneNormal = canvasTexture(S, (x, y) => {
    const dx = height[y * S + ((x + 1) % S)] - height[y * S + ((x + S - 1) % S)];
    const dy = height[((y + 1) % S) * S + x] - height[((y + S - 1) % S) * S + x];
    const l = Math.hypot(dx * 9, dy * 9, 1);
    return [((-dx * 9) / l * 0.5 + 0.5) * 255, ((dy * 9) / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  });
  const wetRough = (base) => canvasTexture(S, (x, y, i) => {
    const w = clamp((n3[i] - 0.42) * 5 + n1[i] * 0.5 - 0.2);
    return [0, lerp(base, 235, w), 0];
  });
  const stoneRough = canvasTexture(S, (x, y, i) => [0, 150 + n1[i] * 90, 0]);
  const floorRough = wetRough(70);
  const glow = canvasTexture(128, (x, y) => {
    const d = Math.hypot(x - 64, y - 64) / 64;
    return [255, 255, 255, Math.pow(clamp(1 - d), 2.2) * 255];
  });
  const smoke = canvasTexture(256, (x, y) => {
    const d = Math.hypot(x - 128, y - 128) / 128;
    const v = n1[y * 2 * S + x * 2];
    return [255, 255, 255, Math.pow(clamp(1 - d), 1.4) * clamp((v - 0.3) * 2.2) * 255];
  });
  const blood = canvasTexture(256, (x, y) => {
    const d = Math.hypot(x - 128, y - 128) / 128;
    const a = n1[y * 2 * S + x * 2];
    const b = n2[y * 2 * S + x * 2];
    return [46, 2, 2, clamp((a * 1.1 + b * 0.35 - d * 0.95 - 0.12) * 9) * 225];
  }, true);
  /** Tissu déchiré rouge (cape, bannières). */
  const cloth = (seed, rag) => canvasTexture(256, (x, y) => {
    const a = n2[((y * 2) % S) * S + ((x * 2 + seed) % S)];
    const b = n1[((y >> 2) % S) * S + ((x * 3 + seed) % S)];
    const v = y / 256;
    const e = Math.abs(x / 256 - 0.5) * 2;
    let alpha = 1;
    if (v > 1 - rag * (0.2 + b * 1.5)) alpha = 0;
    if (e > 0.97 - 0.12 * v * b * 2) alpha = 0;
    if (v > 0.35 && a > 0.73 - 0.1 * v) alpha = 0;
    const k = 0.55 + 0.45 * Math.sin((x / 256) * 40 + b * 5) * 0.35 + a * 0.35;
    return [125 * k, 14 * k, 12 * k, alpha * 255];
  }, true);
  /** Runes lumineuses (émissif) pour les armes et armures améliorées. */
  const runes = canvasTexture(256, (x, y) => {
    const gx = x % 32;
    const gy = y % 48;
    const cell = ((x >> 5) * 7 + (y / 48 | 0) * 13) % 5;
    const line = (cell === 0 && Math.abs(gx - 16) < 2 && gy > 8 && gy < 40) || (cell === 1 && Math.abs(gy - 24) < 2 && gx > 6 && gx < 26) || (cell === 2 && Math.abs(gx - gy * 0.5 - 4) < 2 && gy > 8 && gy < 40) || (cell === 3 && Math.abs(gx - 16) < 2 && gy > 8 && gy < 26) || (cell === 3 && Math.abs(gy - 26) < 2 && gx > 8 && gx < 24);
    return line ? [255, 40, 20] : [0, 0, 0];
  }, true);
  cache = { n1, n2, n3, size: S, stone, stoneNormal, stoneRough, floorRough, glow, smoke, blood, cloth, runes };
  return cache;
}
