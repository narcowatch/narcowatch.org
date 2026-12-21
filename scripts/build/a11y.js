// Auditoría de accesibilidad (WCAG 2.2 AA) sin dependencias externas, con Playwright.
// Uso: node scripts/build/a11y.js   (después de construir; usa NW_BASE / NW_OUT como build.js)
// Revisa en escritorio (1280 px) y móvil (320 px): idioma, título, encabezados, regiones,
// enlace para saltar al contenido, nombres accesibles, etiquetas de formularios, ids repetidos,
// referencias ARIA, contraste de texto (1.4.3) y de componentes (1.4.11), tamaño de objetivos (2.5.8),
// foco visible (2.4.7), reajuste a 320 px (1.4.10), tablas y gráficos.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const CFG = require('./config.js');
const BASE = CFG.base, OUT = path.join(ROOT, CFG.out);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  return new Promise((res) => {
    const srv = http.createServer((q, s) => {
      const p = decodeURIComponent(q.url.split('?')[0]);
      let f = p.startsWith('/assets/') ? path.join(ROOT, p) : path.join(OUT, BASE ? p.slice(BASE.length) : p);
      if (!path.resolve(f).startsWith(ROOT)) f = '';
      if (f && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!f || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
      s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(s);
    });
    srv.listen(0, '127.0.0.1', () => res(srv));
  });
}

// Se ejecuta dentro de la página.
function audit() {
  const out = [];
  const add = (rule, el, msg) => out.push({ rule, el: el ? describe(el) : '', msg });
  function describe(el) {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    const t = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return t ? `${s} "${t}"` : s;
  }
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden],[aria-hidden="true"]'); };
  const name = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) return lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return l.textContent.trim(); }
    const wrap = el.closest('label'); if (wrap) return wrap.textContent.trim();
    if (el.tagName === 'IMG') return (el.getAttribute('alt') || '').trim();
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return (el.getAttribute('title') || '').trim();
    const svgT = el.querySelector && el.querySelector(':scope > title'); if (svgT) return svgT.textContent.trim();
    return (el.innerText || el.textContent || '').trim() || (el.querySelector('img[alt]')?.getAttribute('alt') || '') || (el.getAttribute('title') || '');
  };
  // documento
  if (!document.documentElement.lang) add('3.1.1 idioma', null, 'html sin lang');
  if (!document.title.trim()) add('2.4.2 título', null, 'sin <title>');
  const h1 = [...document.querySelectorAll('h1')].filter(visible);
  if (h1.length !== 1) add('1.3.1 encabezados', null, `${h1.length} h1 visibles`);
  let prev = 0;
  [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).forEach((h) => { const n = +h.tagName[1]; if (prev && n > prev + 1) add('1.3.1 encabezados', h, `salta de h${prev} a h${n}`); prev = n; if (!h.textContent.trim()) add('2.4.6 encabezados', h, 'encabezado vacío'); });
  if (!document.querySelector('main')) add('1.3.1 regiones', null, 'sin <main>');
  if (document.querySelectorAll('main').length > 1) add('1.3.1 regiones', null, 'más de un <main>');
  const skip = document.querySelector('a[href^="#"]');
  if (!skip || !/salta|skip|ir para|naar de inhoud|aller au contenu/i.test(skip.textContent)) add('2.4.1 saltar bloques', null, 'el primer enlace no es "saltar al contenido"');
  else if (!document.getElementById(skip.getAttribute('href').slice(1))) add('2.4.1 saltar bloques', skip, 'destino inexistente');
  const navs = [...document.querySelectorAll('nav')];
  if (navs.length > 1) navs.forEach((n) => { if (!n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')) add('1.3.1 regiones', n, 'varios <nav> sin nombre'); });
  // ids
  const seen = {};
  document.querySelectorAll('[id]').forEach((e) => { seen[e.id] = (seen[e.id] || 0) + 1; });
  Object.entries(seen).filter(([, n]) => n > 1).forEach(([id]) => add('4.1.1 ids', null, `id repetido: ${id}`));
  // referencias ARIA
  document.querySelectorAll('[aria-labelledby],[aria-describedby],[aria-controls]').forEach((e) => {
    ['aria-labelledby', 'aria-describedby', 'aria-controls'].forEach((a) => { const v = e.getAttribute(a); if (v) v.split(/\s+/).forEach((id) => { if (!document.getElementById(id)) add('4.1.2 aria', e, `${a} apunta a #${id} inexistente`); }); });
  });
  // nombres accesibles
  document.querySelectorAll('a[href],button,[role=button],[role=link],[role=tab],[role=option],summary').forEach((e) => { if (visible(e) && !name(e)) add('4.1.2 nombre', e, 'control sin nombre accesible'); });
  document.querySelectorAll('input:not([type=hidden]),select,textarea').forEach((e) => { if (!name(e)) add('1.3.1/4.1.2 etiqueta', e, 'campo sin etiqueta'); });
  document.querySelectorAll('img').forEach((e) => { if (!e.hasAttribute('alt')) add('1.1.1 alternativa', e, 'img sin alt'); });
  document.querySelectorAll('svg').forEach((e) => {
    if (e.closest('[aria-hidden="true"]') || e.getAttribute('aria-hidden') === 'true') return;
    const r = e.getAttribute('role');
    if (r === 'img' && !name(e)) add('1.1.1 alternativa', e, 'svg role=img sin nombre');
    if (!r && e.getBoundingClientRect().width > 40) add('1.1.1 alternativa', e, 'svg sin role=img ni aria-hidden');
  });
  // tablas
  document.querySelectorAll('table').forEach((t) => { if (!t.querySelector('th')) add('1.3.1 tablas', t, 'tabla sin encabezados'); });
  // contraste
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.backgroundImage !== 'none' && !/gradient/.test(cs.backgroundImage)) return null; const c = parse(cs.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) bg = blend(c, bg); return bg; };
  const textEls = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (t) => t.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  while (walker.nextNode()) { const p = walker.currentNode.parentElement; if (p && !p.closest('svg')) textEls.add(p); }
  // la infografía del boletín pinta sus propios fondos (rect); su contraste se revisó a mano: data-contrast="revisado"
  const svgText = [...document.querySelectorAll('svg:not([data-contrast="revisado"]) text')];
  [...textEls, ...svgText].forEach((el) => {
    if (!visible(el) || el.closest('.sr,.sr-only') ) return;
    const cs = getComputedStyle(el);
    let fg = el.tagName === 'text' || el.closest('svg') ? parse(cs.fill) : parse(cs.color);
    if (!fg) return;
    const bg = bgOf(el.closest('svg') || el); if (!bg) return;
    fg = blend({ ...fg, a: fg.a * (+cs.opacity || 1) }, bg);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5, r = ratio(fg, bg);
    if (r < need - 0.01) add('1.4.3 contraste', el, `${r.toFixed(2)}:1 (mínimo ${need}) ${cs.color} sobre rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`);
  });
  // contraste de bordes de campos (1.4.11)
  document.querySelectorAll('input:not([type=hidden]),select,textarea').forEach((e) => {
    if (!visible(e)) return; const cs = getComputedStyle(e); const bc = parse(cs.borderTopColor); const bg = bgOf(e.parentElement); if (!bc || !bg || parseFloat(cs.borderTopWidth) === 0) return;
    const own = parse(cs.backgroundColor); const r1 = ratio(blend(bc, bg), bg); const r2 = own && own.a ? ratio(blend(own, bg), bg) : 1;
    if (Math.max(r1, r2) < 3) add('1.4.11 contraste no textual', e, `borde ${r1.toFixed(2)}:1`);
  });
  // tamaño de objetivos (2.5.8): 24x24, salvo enlaces dentro de un texto o con espacio suficiente
  // (excepción de espaciado: un círculo de 24 px centrado en el objetivo no toca otro objetivo).
  const targets = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,summary,[role=button]')].filter(visible).map((e) => ({ e, r: e.getBoundingClientRect() }));
  targets.forEach(({ e, r }) => {
    if (r.width >= 24 && r.height >= 24) return;
    if (e.closest('[data-a11y-equivalent]')) return; // excepción "equivalente": la misma función está en la tabla alternativa
    const cs = getComputedStyle(e);
    if (e.tagName === 'A' && cs.display === 'inline') { const p = e.parentElement; const txt = (p.textContent || '').trim().length; if (txt > (e.textContent || '').trim().length + 3) return; }
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const near = targets.find((o) => { if (o.e === e || o.e.contains(e) || e.contains(o.e)) return false; const dx = Math.max(o.r.left - cx, 0, cx - o.r.right), dy = Math.max(o.r.top - cy, 0, cy - o.r.bottom); const ocx = o.r.left + o.r.width / 2, ocy = o.r.top + o.r.height / 2; const small = o.r.width < 24 || o.r.height < 24; return small ? Math.hypot(ocx - cx, ocy - cy) < 24 : Math.hypot(dx, dy) < 12; });
    if (near) add('2.5.8 tamaño del objetivo', e, `${Math.round(r.width)}×${Math.round(r.height)} px, cerca de ${describe(near.e)}`);
  });
  // reajuste
  if (document.documentElement.scrollWidth > window.innerWidth + 1) add('1.4.10 reajuste', null, `desplazamiento horizontal: ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  return out;
}

async function focusCheck(pg) {
  // recorre con Tab los primeros 30 elementos y comprueba un indicador de foco visible
  const bad = [];
  await pg.keyboard.press('Tab');
  for (let i = 0; i < 30; i++) {
    const r = await pg.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const ok = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || (cs.boxShadow && cs.boxShadow !== 'none');
      const rect = e.getBoundingClientRect();
      return { ok, d: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30) + '"', off: rect.bottom < 0 || rect.right < 0 };
    });
    if (r && !r.ok) bad.push({ rule: '2.4.7 foco visible', el: r.d, msg: 'sin indicador de foco' });
    await pg.keyboard.press('Tab');
  }
  return bad;
}

async function main() {
  const srv = await serve();
  const port = srv.address().port;
  const L = ['es', 'en', 'pt', 'nl', 'fr'];
  const paths = ['/', '/latest/', '/incidents/', '/countries/', '/countries/guyana/', '/modes/', '/operations/', '/analysis/', '/analysis/countries/suriname/', '/reports/', '/report/', '/data/', '/methodology/', '/about/'];
  const inc = JSON.parse(fs.readFileSync(path.join(ROOT, 'db', 'incidents.json'), 'utf8'))[0].id;
  const reps = JSON.parse(fs.readFileSync(path.join(ROOT, 'db', 'reports.json'), 'utf8'));
  paths.push(`/incidents/${inc}/`, ...['boletin', 'semanal', 'mensual', 'diario', 'especial'].map((t) => reps.find((r) => r.tipo === t)).filter(Boolean).map((r) => `/reports/${r.id}/`));
  const browser = await chromium.launch();
  const found = {};
  for (const vp of [{ width: 1280, height: 900 }, { width: 320, height: 720 }]) {
    const pg = await browser.newPage({ viewport: vp });
    for (const l of L) for (const p of paths) {
      const url = `http://127.0.0.1:${port}${BASE}/${l}${p}`;
      await pg.goto(url, { waitUntil: 'networkidle' });
      const issues = [...await pg.evaluate(audit), ...(vp.width === 1280 && l === 'es' ? await focusCheck(pg) : [])];
      for (const x of issues) { const k = `${x.rule} | ${x.msg.replace(/[\d.]+:1.*|\d+×\d+ px.*|: \d+ > \d+/g, '')}`; (found[k] = found[k] || []).push(`${vp.width}px ${l}${p} ${x.el} ${x.msg}`); }
    }
    await pg.close();
  }
  await browser.close(); srv.close();
  const keys = Object.keys(found).sort();
  if (!keys.length) { console.log('Sin problemas detectados.'); return; }
  for (const k of keys) {
    console.log(`\n## ${k} (${found[k].length})`);
    // agrupa por elemento y mensaje; muestra la primera página donde aparece
    const g = {};
    found[k].forEach((x) => { const m = x.match(/^(\S+ \S+) (.*)$/); const key = m[2].replace(/^(\/\S*)\s/, ''); (g[key] = g[key] || []).push(m[1] + ' ' + (m[2].match(/^\/\S*/) || [''])[0]); });
    Object.entries(g).slice(0, 25).forEach(([m, w]) => console.log(`  - ${m}  [${w.length}× p.ej. ${w[0]}]`));
  }
  process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(2); });
