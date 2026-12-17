import { preview } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const server = await preview({ preview: { port: 4178 }, build: { outDir: '/tmp/dist2' } });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 852 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:4178/?test');
await p.waitForFunction(() => window.G?.state === 'title', null, { timeout: 120000 });
for (const [f, t] of [[0,'combat'],[0,'chest'],[1,'combat'],[1,'shrine'],[2,'boss'],[0,'combat']]) {
  const r = await p.evaluate(async ([f, t]) => {
    const t0 = performance.now(); await G.goto(f, t); const t1 = performance.now();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const t2 = performance.now();
    return [JSON.stringify(G.perf), 0];
  }, [f, t]);
  console.log(f, t, 'goto(build+walk)', r[0], 'first frames', r[1]);
}
await b.close(); await server.close();
