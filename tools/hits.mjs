// Rafale de captures pendant un combat joué par le robot, pour juger les effets de coups.
// usage: OUTDIR=dist node tools/hits.mjs out/ 1:combat:jailer [secondes]
import { preview } from 'vite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const out = process.argv[2] || 'e2e/hits';
const start = process.argv[3] || '0:combat:skeleton';
const secs = +(process.argv[4] || 40);
fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4181 }, build: { outDir: process.env.OUTDIR || 'dist' } });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 852 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:4181/?test&bot&speed=0.5&runs=1&start=${start}`);
const t0 = Date.now();
let n = 0;
while (Date.now() - t0 < secs * 1000) {
  const st = await p.evaluate(() => window.G?.state);
  if (st === 'combat') await p.screenshot({ path: `${out}/${String(n++).padStart(3, '0')}.png` });
  else await p.waitForTimeout(300);
}
console.log('frames', n);
await b.close();
await server.close();
