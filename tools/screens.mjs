// Captures d’écran des principaux écrans (vérification visuelle).
import { preview } from 'vite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const out = process.argv[2] || 'e2e/shots';
const only = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4176 }, build: { outDir: process.env.OUTDIR || 'dist' } });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 852 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:4176/?test');
await p.waitForFunction(() => window.G?.state === 'title', null, { timeout: 120000 });
const shot = async (n, wait = 1500) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${n}.png` }); console.log(n); };
if (!only || only === 'ui') {
  await shot('01-titre', 2500);
  await p.click('#start'); await shot('02-camp', 2500);
  await p.click('#forgeBtn'); await shot('03-forge');
  await p.click('#panel [data-a=close]'); await p.click('#gearBtn'); await shot('04-equipement');
  await p.click('#panel [data-a=close]'); await p.click('#statsBtn'); await shot('05-chroniques');
  await p.click('#panel [data-a=close]');
}
for (const [f, t, n] of [[0, 'chest', '10-coffre'], [1, 'elite', '11-prison-elite'], [1, 'shrine', '12-prison-autel'], [2, 'boss', '13-trone-roi'], [0, 'stairs', '14-escalier'], [1, 'combat', '15-prison-combat']]) {
  if (only && only !== 'rooms') break;
  await p.evaluate(([f, t]) => G.goto(f, t), [f, t]);
  await shot(n, 4000);
}
await b.close(); await server.close();
