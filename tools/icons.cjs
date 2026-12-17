// Génère les icônes de l'application (écran d'accueil iPhone).
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const s of [192, 512]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100">
      <defs><radialGradient id="g" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="#5a0d08"/><stop offset="1" stop-color="#050506"/></radialGradient></defs>
      <rect width="100" height="100" fill="url(#g)"/>
      <path d="M50 12 L55 62 L50 70 L45 62 Z" fill="#d9d4cc"/>
      <rect x="34" y="60" width="32" height="5" rx="1.5" fill="#8a7c6a"/>
      <rect x="47.5" y="65" width="5" height="15" fill="#3b2a20"/>
      <circle cx="50" cy="83" r="4" fill="#ff3a20"/>
    </svg></body>`);
    await p.screenshot({ path: `public/icon-${s}.png` });
  }
  await b.close();
})();
