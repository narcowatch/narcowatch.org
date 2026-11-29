// Genera assets/og-es.png y assets/og-en.png (1200x630) desde scripts/og/og.html.
// Uso, desde la raíz del repositorio, con un servidor local en el puerto 8770:
//   python3 -m http.server 8770 &   y luego   node scripts/og/render.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const lang of ['es', 'en']) {
    const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await p.goto(`http://localhost:8770/scripts/og/og.html?lang=${lang}`, { waitUntil: 'networkidle' });
    await p.waitForSelector('body[data-ready="1"]');
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `assets/og-${lang}.png` });
    await p.close();
  }
  await b.close();
  console.log('ok');
})();
