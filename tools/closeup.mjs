// Gros plans du héros et des créatures avec leurs armes, dans plusieurs poses.
import { preview } from 'vite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const out = process.argv[2] || 'e2e/shots';
fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4180 }, build: { outDir: process.env.OUTDIR || 'dist' } });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 852 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:4180/?test');
await p.waitForFunction(() => window.G?.state === 'title', null, { timeout: 120000 });
await p.evaluate(() => G.goto(0, 'chest'));
await p.waitForTimeout(2500);
const pose = async (who, clip, t, cam, name) => {
  await p.evaluate(([who, clip, t, cam]) => {
    G.state = 'dbg';
    const ch = who === 'hero' ? G.hero : G.foes[who];
    for (const [k, f] of Object.entries(G.foes)) f.root.visible = k === who;
    if (who !== 'hero') { ch.root.position.set(1.2, 0, 3.2); ch.root.rotation.y = 0.4; G.pack = [ch]; }
    ch.play(clip, 0, t);
    for (const k in ch.act) ch.w[k] = k === clip ? 1 : 0;
    ch.act[clip].timeScale = 0;
    const V = G.hero.root.position.constructor;
    ch.update(0); ch.root.updateMatrixWorld(true);
    const c = ch.pos('RightHand');
    const k = cam[3] ?? 1;
    G.engine.shot(new V(c.x + cam[0] * k, c.y + cam[1] * k, c.z + cam[2] * k), c, 40, 50);
    G.engine.snapCamera();
  }, [who, clip, t, cam]);
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${name}.png` });
};
for (const [id, look] of [['epee_rouillee'], ['hache_bourreau'], ['masse_cloutee']]) {
  await p.evaluate((id) => G.equip(id), id);
  await pose('hero', 'stand', 0, [1.2, 0.5, 1.6], `hero-${id}-stand`);
  await pose('hero', 'idle', 0.5, [1.4, 0.4, 1.4], `hero-${id}-idle`);
  await pose('hero', 'attack', 0.35, [1.5, 0.5, 1.2], `hero-${id}-attack`);
}
await pose('skeleton#0', 'idle', 0.5, [1.4, 0.4, 1.8], 'skeleton-idle');
await pose('skeleton#0', 'attack', 0.6, [1.6, 0.4, 1.6], 'skeleton-attack');
await pose('jailer#0', 'idle', 0.5, [1.6, 0.4, 2.0], 'jailer-idle');
await pose('jailer#0', 'attack', 0.6, [1.8, 0.4, 1.8], 'jailer-attack');
await pose('king#0', 'idle', 0.5, [1.8, 0.5, 2.4], 'king-idle');
await pose('king#0', 'attack', 0.6, [2.0, 0.5, 2.2], 'king-attack');
await b.close(); await server.close();
