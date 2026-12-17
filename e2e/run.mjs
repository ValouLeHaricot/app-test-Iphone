// Test de bout en bout : un robot joue des parties complètes dans un vrai navigateur.
// Usage : npm run build && node e2e/run.mjs [--runs 1] [--shots] [--url ...]
import { createRequire } from 'node:module';
import { preview } from 'vite';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node22/lib/node_modules/playwright'));
}
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1] ?? true;
};
const runs = +arg('runs', 1);
const shots = process.argv.includes('--shots');
const seed = arg('seed', '');
const timeout = +arg('timeout', 900) * 1000;
fs.mkdirSync('e2e/out', { recursive: true });

const server = await preview({ preview: { port: 4174, strictPort: true } });
const url = arg('url', 'http://localhost:4174/') + `?test&bot${process.argv.includes('--clumsy') ? '&clumsy' : ''}&speed=${arg('speed', 1)}&runs=${runs}${seed ? '&seed=' + seed : ''}${arg('start') ? '&start=' + arg('start') : ''}`;
const exe = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
const browser = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()));
await page.goto(url);
await page.waitForFunction(() => window.G?.state === 'title' || window.G?.errors?.length, null, { timeout: 120000 });

const t0 = Date.now();
let lastState = '';
let lastKey = '';
let n = 0;
let stuck = 0;
while (Date.now() - t0 < timeout) {
  await page.waitForTimeout(1500);
  const s = await page.evaluate(() => ({
    state: G.state,
    log: G.log,
    errors: G.errors,
    at: G.run ? `${G.run.floorIndex}:${G.run.at}:${G.run.floor.nodes[G.run.at].type}` : '',
    hp: G.run?.hp,
    pos: window.G && G.state === 'explore' ? 0 : 0,
    fps: document.getElementById('fps').textContent,
    panel: !document.getElementById('panel').hidden,
  }));
  const key = s.state + s.at;
  if (key !== lastKey) {
    console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${s.state} ${s.at} pv=${s.hp ?? ''} ${s.fps}`);
    if (shots) await page.screenshot({ path: `e2e/out/${String(n++).padStart(3, '0')}-${s.state}.png` });
    lastKey = key;
    stuck = 0;
  } else if (shots && arg('every') && s.state === 'combat' && stuck % +arg('every') === 0) {
    await page.screenshot({ path: `e2e/out/${String(n++).padStart(3, '0')}-combat-mid.png` });
    stuck++;
  } else if (++stuck > 240) {
    console.log('BLOQUÉ dans', key);
    await page.screenshot({ path: 'e2e/out/stuck.png' });
    break;
  }
  if (s.errors.length || errors.length) break;
  if (s.log.length >= runs) break;
}
const res = await page.evaluate(() => ({ log: G.log, errors: G.errors, fights: G.fights }));
console.log('Combats :', JSON.stringify(res.fights));
await browser.close();
await server.close();
const all = [...errors, ...res.errors];
console.log('Parties :', JSON.stringify(res.log));
if (all.length) {
  console.log('ERREURS :\n' + all.join('\n'));
  process.exit(1);
}
if (res.log.length < runs) {
  console.log('Pas assez de parties terminées');
  process.exit(1);
}
console.log('OK');
