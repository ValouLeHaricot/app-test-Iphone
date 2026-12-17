// Capture chaque disposition de salle (vérification visuelle des décors).
import { preview } from 'vite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const out = process.argv[2] || 'e2e/shots';
fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4179 }, build: { outDir: process.env.OUTDIR || 'dist' } });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 852 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:4179/?test');
await p.waitForFunction(() => window.G?.state === 'title', null, { timeout: 120000 });
const list = (process.argv[3] || '0:nef:combat,0:ossuaire:combat,0:sarcophages:chest,0:inondee:combat,1:cellules:combat,1:torture:shrine,1:puits:combat,1:garde:chest,2:galerie:combat,2:antichambre:combat,2:trone:boss').split(',');
for (const it of list) {
  const [f, layout, type] = it.split(':');
  await p.evaluate(async ([f, l, t]) => { G.forceLayout = l; await G.goto(+f, t); G.forceLayout = null; }, [f, layout, type]);
  await p.waitForTimeout(1200);
  // Vue d’ensemble : caméra reculée pour voir toute la salle.
  await p.evaluate(() => { G.explore.busy = true; });
  await p.screenshot({ path: `${out}/${layout}.png` });
  console.log(layout);
}
await b.close(); await server.close();
