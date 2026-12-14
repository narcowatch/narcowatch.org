// Genera el PDF de cada informe a partir de su página ya construida.
// Uso (desde la raíz, después de node scripts/build/build.js):
//   node scripts/build/pdf.js && node scripts/build/build.js
// La segunda construcción agrega el enlace "Descargar PDF" a las páginas.
// Solo vuelve a generar un PDF si el contenido del informe cambió (huella en db/pdf/index.json).
// Necesita Playwright con Chromium (preinstalado en las sesiones en la nube).
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const CFG = require('./config.js');
const BASE = CFG.base;
const OUT = path.join(ROOT, CFG.out);
const PDF_DIR = path.join(ROOT, 'db', 'pdf');
const CSS = fs.readFileSync(path.join(__dirname, 'platform.css'), 'utf8'); // si cambia el diseño, se rehacen los PDF
const REPS = JSON.parse(fs.readFileSync(path.join(ROOT, 'db', 'reports.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      let file = null;
      if (BASE && p.startsWith(BASE + '/')) file = path.join(OUT, p.slice(BASE.length));
      else if (p.startsWith('/assets/')) file = path.join(ROOT, p);
      else if (!BASE) file = path.join(OUT, p);
      if (file && !path.resolve(file).startsWith(path.resolve(ROOT))) file = null;
      if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function main() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { console.error('Playwright no está disponible: no se generan PDF.'); process.exit(1); }
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const idxPath = path.join(PDF_DIR, 'index.json');
  const idx = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : {};
  const srv = await serve();
  const port = srv.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let made = 0, kept = 0;
  const wanted = new Set();
  for (const r of REPS) {
    for (const L of r.tipo === 'boletin' ? ['es', 'en', 'pt', 'nl', 'fr'] : ['es', 'en']) {
      const name = `${r.id}-${L}.pdf`;
      wanted.add(name);
      const html = path.join(OUT, L, 'reports', r.id, 'index.html');
      if (!fs.existsSync(html)) continue;
      // huella del contenido del informe (sin el enlace al PDF, que cambia entre construcciones)
      const art = (fs.readFileSync(html, 'utf8').match(/<article[\s\S]*?<\/article>/) || [''])[0].replace(/<a class="btn" href="[^"]*\.pdf" download[^>]*>[^<]*<\/a> ?/g, '').replace(/ ?<a href="[^"]*\.png" download>[^<]*<\/a>/g, '');
      const hash = crypto.createHash('sha1').update(art).update(CSS).digest('hex');
      if (r.tipo === 'boletin') wanted.add(`${r.id}-${L}.png`);
      if (idx[name] === hash && fs.existsSync(path.join(PDF_DIR, name)) && (r.tipo !== 'boletin' || fs.existsSync(path.join(PDF_DIR, `${r.id}-${L}.png`)))) { kept++; continue; }
      await page.goto(`http://127.0.0.1:${port}${BASE}/${L}/reports/${r.id}/`, { waitUntil: 'networkidle' });
      await page.emulateMedia({ media: 'print' });
      await page.pdf({
        path: path.join(PDF_DIR, name), format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' },
        displayHeaderFooter: true, headerTemplate: '<span></span>',
        footerTemplate: `<div style="font:8px sans-serif;width:100%;padding:0 16mm;color:#4F5D6B;display:flex;justify-content:space-between"><span>NarcoWatch · narcowatch.org · ${r.id} · CC BY 4.0</span><span class="pageNumber"></span></div>`,
      });
      idx[name] = hash; made++;
      if (r.tipo === 'boletin') {
        // infografía en PNG (1080×1350) para compartir; misma huella que el PDF
        const png = `${r.id}-${L}.png`;
        await page.emulateMedia({ media: 'screen' });
        await page.setViewportSize({ width: 1200, height: 1500 });
        await page.evaluate(() => { const svg = document.querySelector('.bol-fig svg'); document.body.innerHTML = ''; document.body.style.margin = '0'; svg.style.cssText = 'width:1080px;height:1350px;max-width:none;box-shadow:none;border-radius:0;margin:0'; document.body.appendChild(svg); });
        await page.evaluate(() => document.fonts.ready);
        await page.locator('svg.bol-svg').screenshot({ path: path.join(PDF_DIR, png) });
        await page.setViewportSize({ width: 1280, height: 720 });
        idx[png] = hash;
      }
    }
  }
  // informes que ya no existen
  for (const f of fs.readdirSync(PDF_DIR)) if ((f.endsWith('.pdf') || f.endsWith('.png')) && !wanted.has(f)) { fs.unlinkSync(path.join(PDF_DIR, f)); delete idx[f]; }
  fs.writeFileSync(idxPath, JSON.stringify(idx, null, 1) + '\n');
  await browser.close(); srv.close();
  console.log(`PDF: ${made} generados, ${kept} sin cambios`);
}
main().catch((e) => { console.error(e); process.exit(1); });
